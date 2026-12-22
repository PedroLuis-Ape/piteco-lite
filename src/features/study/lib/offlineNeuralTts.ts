import { convertFileSrc } from "@tauri-apps/api/core";
import { resourceDir, resolveResource } from "@tauri-apps/api/path";
import { normalizeLangCode } from "./languages";
import { cleanTextForTTS } from "./speech";
import { isNeuralLanguageSupported } from "./resolveTtsRequest";
import { AudioWorkScheduler, isAbortLike, type AudioPriority } from "./audioWorkScheduler";
import { withoutDeadAir } from "./wavSilence";
import { audioFileStore } from "./audioFileStore";
import { CLOUD_FETCH_TIMEOUT_MS, cloudVoice, isAndroidDevice } from "./cloudVoice";
import { waitForQuietDevice } from "./deviceQuiet";
import { LEGACY_CACHE_NAME, legacyGet, legacyHas, legacyPut, legacyRemove } from "./legacyAudioCache";
import { verifyOpus, wavToOpus } from "./opusEncode";
import { canUseWorkerEngine, createWorkerEngine, engineThreadCount, WorkerGenerationTimeoutError } from "./supertonicWorkerEngine";
import { ttsTrace } from "./ttsTrace";
import { generationSpeechRate, playbackSpeechRate } from "./speechRate";
import { getGenerateVoiceHere, getNeuralPauseMode, getNeuralSteps, NEURAL_LANGUAGES, neuralVoiceForLanguage } from "./neuralVoiceSettings";
import { CLIP_MARGIN_MS, hasClauseBreaks, joinWithPauses, splitClauses, trimSilence, type PauseMode } from "./clausePauses";
import { logVoiceTiming } from "./voiceTimingLog";
import type { NeuralSynthesisModel } from "./neuralSynthesisModel";

export const SUPERTONIC_MODEL_VERSION = "supertonic-3";
export const SUPERTONIC_MODEL_REVISION = "aafc6e32416a594460b32413efc49d7fe4ce6d46";

export type OfflineNeuralTtsReason = "completed" | "cancelled" | "unsupported" | "no-compatible-voice" | "error";

export interface OfflineNeuralTtsStatus {
  available: boolean;
  model: string;
  modelRevision: string;
  assetBaseUrl: string | null;
  reason?: "assets-not-installed" | "probe-failed" | "runtime-error";
  supportedLanguages: string[];
}

export interface OfflineNeuralTtsPlaybackResult {
  provider: "neural";
  success: boolean;
  reason: OfflineNeuralTtsReason;
  language: string;
  startedAt: number | null;
  endedAt: number;
  errorCode?: string;
  cacheHit?: boolean;
  generationMs?: number;
  timeToPlaybackMs?: number;
  /** Only when this playback generated the audio: where the generation time went. */
  generationBreakdown?: NeuralGenerationBreakdown;
  /** What was asked of the engine, for the voice diagnostics: the exact text, code, voice and cache key. */
  plan?: NeuralRequestPlan;
}

/** Everything that decides one neural audio: what the engine is given and the key it is stored under. */
export interface NeuralRequestPlan {
  /** The text exactly as the engine receives it (after cleanTextForTTS). */
  text: string;
  /** The language code given to Supertonic ("en", "pt", ...). */
  language: string;
  voice: string;
  rate: number;
  steps: number;
  pauses: PauseMode;
  key: string;
  model: string;
  revision: string;
}

/**
 * Timings of the generation job that produced an audio. A click that joins a job already queued
 * or running (the same phrase being prefetched) reports that job's numbers, so queueMs can be
 * longer or shorter than the click's own wait (generationMs).
 */
export interface NeuralGenerationBreakdown {
  /** From the job's first request to the moment the engine started it (other jobs ahead). */
  queueMs: number;
  /** Loading the ONNX model; near zero when it was already loaded. */
  modelMs: number;
  modelWasLoaded: boolean;
  voiceStyleMs: number;
  inferenceMs: number;
  encodeMs: number;
  /** "worker" keeps the screen responsive; "page" means the fallback on the interface thread. */
  engine?: NeuralEngineInfo["mode"];
  provider?: NeuralEngineInfo["provider"];
  threads?: number;
}

export interface OfflineNeuralTtsOptions {
  rate?: number;
  /** Pauses at the punctuation. Default: what the language is set to (the model's own when nothing was chosen). */
  pauses?: PauseMode;
  voice?: string;
  signal?: AbortSignal;
  /** P0 (a click) .. P6. Playback defaults to 0 and background preloading to 4. */
  priority?: AudioPriority;
  /**
   * False for a tap on a phone: when the phrase is neither on this device nor in the cloud, do not wait for the model;
   * resolve at once with errorCode "neural-not-ready" (the caller speaks with Android's own voice) and make the
   * neural audio in the background for the next tap.
   */
  waitForEngine?: boolean;
}

export type OfflineNeuralTtsPreparationState = "idle" | "preparing" | "ready" | "error";

export interface OfflineNeuralTtsPreparation {
  state: OfflineNeuralTtsPreparationState;
  error?: string;
}

export interface OfflineNeuralTtsSegment {
  text: string;
  language: string;
}

const SUPPORTED_LANGUAGES = NEURAL_LANGUAGES;
// Recent phrases only: the deck pregeneration passes through every audio of the library.
const MEMORY_CACHE_ENTRIES = 64;
const memoryCache = new Map<string, Blob>();
// The engine runs one inference at a time and a running one cannot be interrupted, so every
// generation goes through one priority queue: a click (P0) is served before any background
// preparation that has not started, and background work nobody wants any more never starts.
const generationScheduler = new AudioWorkScheduler({ concurrency: 1, maxQueued: 8 });
const voiceStyleCache = new Map<string, Promise<unknown>>();
const CACHE_NAME = LEGACY_CACHE_NAME;
const CACHE_INDEX_KEY = "piteco.neural-tts.cache-index";
const CACHE_LIMIT_KEY = "piteco.neural-tts.cache-limit-bytes";
// Room for every card of a real library (14,000 audios, about 3.6 GB) and the terms heard while studying.
const DEFAULT_CACHE_LIMIT_BYTES = 6 * 1024 * 1024 * 1024;

interface LoadedModel extends NeuralSynthesisModel {
  base: string;
  /** Present when the engine runs in a worker: the voice style is loaded there. */
  loadStyle?: (url: string) => Promise<unknown>;
}

/** Where and how the engine runs; reported with every generation. */
export interface NeuralEngineInfo {
  mode: "worker" | "page";
  /** "webgpu" runs on the graphics card; "wasm" on the processor. */
  provider: "webgpu" | "wasm";
  /** Why the graphics card was not used. */
  gpuFallbackReason?: string;
  threads: number;
  crossOriginIsolated: boolean;
  /** Why the worker could not be used, when the engine fell back to the page thread. */
  fallbackReason?: string;
}

let statusPromise: Promise<OfflineNeuralTtsStatus> | null = null;
let modelPromise: Promise<LoadedModel> | null = null;
let modelLoaded = false;
let engineInfo: NeuralEngineInfo | null = null;
let workerLoadFailure: string | null = null;
let activeWorkerEngine: { terminate(): void } | null = null;
let preparation: OfflineNeuralTtsPreparation = { state: "idle" };
const preparationListeners = new Set<() => void>();

function setPreparation(next: OfflineNeuralTtsPreparation): void {
  preparation = next;
  preparationListeners.forEach((listener) => listener());
}

let urgentGenerations = 0;
const urgentListeners = new Set<() => void>();

function setUrgentGenerations(next: number): void {
  urgentGenerations = next;
  urgentListeners.forEach((listener) => listener());
}

/** Audio someone is waiting for right now: a card on screen that had none ready. */
export function getUrgentNeuralGenerations(): number {
  return urgentGenerations;
}

export function subscribeUrgentNeuralGenerations(listener: () => void): () => void {
  urgentListeners.add(listener);
  return () => urgentListeners.delete(listener);
}

export function getOfflineNeuralTtsPreparation(): OfflineNeuralTtsPreparation {
  return preparation;
}

export function subscribeOfflineNeuralTtsPreparation(listener: () => void): () => void {
  preparationListeners.add(listener);
  return () => preparationListeners.delete(listener);
}

export function getNeuralEngineInfo(): NeuralEngineInfo | null {
  return engineInfo;
}
const generationBreakdowns = new WeakMap<Blob, NeuralGenerationBreakdown>();
let activeAudio: HTMLAudioElement | null = null;

/** Whether a phrase is playing now. */
export function isNeuralAudioPlaying(): boolean {
  return Boolean(activeAudio && !activeAudio.paused && !activeAudio.ended);
}
let activeObjectUrl: string | null = null;

function configuredAssetBase(): string | null {
  const injected = (globalThis as { __PITECO_TTS_ASSET_BASE__?: unknown }).__PITECO_TTS_ASSET_BASE__;
  if (typeof injected === "string" && injected.trim()) return injected.replace(/\/$/, "");
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_PITECO_TTS_ASSET_BASE;
  if (env?.trim()) return env.replace(/\/$/, "");
  return null;
}

async function reachable(base: string): Promise<boolean> {
  try {
    const response = await fetch(`${base}/onnx/tts.json`, { cache: "no-store" });
    return response.ok;
  } catch {
    return false;
  }
}

/** The state of the voice downloaded into the app's data folder (tts_model.rs). */
export interface VoiceModelState {
  installed: boolean;
  path: string;
  totalBytes: number;
  missingBytes: number;
}

export async function voiceModelState(): Promise<VoiceModelState | null> {
  if (!(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<VoiceModelState>("tts_model_status");
  } catch {
    return null;
  }
}

/**
 * Downloads the voice once into the data folder, each file checked by its SHA-256 (tts_model.rs). Files already in
 * place are kept, so a cut download continues. Afterwards the app finds the voice there.
 */
export async function installVoiceModel(onProgress?: (doneBytes: number, totalBytes: number) => void): Promise<VoiceModelState> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const stop = await listen<{ doneBytes: number; totalBytes: number }>("tts-model-progress", (event) => onProgress?.(event.payload.doneBytes, event.payload.totalBytes));
  try {
    const state = await invoke<VoiceModelState>("tts_model_install");
    statusPromise = null;
    return state;
  } finally {
    stop();
  }
}

/**
 * Where the voice is read from, first that answers.
 * - Android has a fixed address (/tts/supertonic-3) served by the app's own streaming reader, from the APK or, when
 *   the APK no longer carries it, from the voice downloaded into the data folder. It never falls back to the asset
 *   protocol: on Android that reads a whole file into memory, and the 256 MB model file crashed the app.
 * - Windows: the installer's resources, then the voice downloaded once into the data folder.
 * Null only when none has it: the screen then offers the one-time download.
 */
async function resolveAssetBase(): Promise<string | null> {
  const configured = configuredAssetBase();
  if (configured) return (await reachable(configured)) ? configured : null;
  if (!(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) return null;
  const candidates: string[] = [];
  try {
    // resolveResource is authoritative for both a bundled installer and a
    // no-bundle release build. resourceDir alone may point one level above
    // `resources` on Windows, which previously made the probe miss the model.
    const marker = await resolveResource(`tts/${SUPERTONIC_MODEL_VERSION}/onnx/tts.json`);
    if (marker) {
      candidates.push(convertFileSrc(marker.replace(/[\\/]onnx[\\/]tts\.json$/i, "")).replace(/\/$/, ""));
    }
  } catch {
    // Fall through to the two known Tauri resource layouts for older builds.
  }
  try {
    const dir = await resourceDir();
    const normalized = dir.replace(/[\\/]$/, "");
    candidates.push(
      convertFileSrc(`${normalized}/tts/${SUPERTONIC_MODEL_VERSION}`).replace(/\/$/, ""),
      convertFileSrc(`${normalized}/resources/tts/${SUPERTONIC_MODEL_VERSION}`).replace(/\/$/, ""),
    );
  } catch {
    // No path API available in a browser preview.
  }
  for (const candidate of candidates) {
    if (await reachable(candidate)) return candidate;
  }
  const downloaded = await voiceModelState();
  if (downloaded?.installed) {
    const base = convertFileSrc(downloaded.path).replace(/\/$/, "");
    if (await reachable(base)) return base;
  }
  return null;
}

async function probeAssets(base: string | null): Promise<OfflineNeuralTtsStatus> {
  if (!base) {
    return { available: false, model: SUPERTONIC_MODEL_VERSION, modelRevision: SUPERTONIC_MODEL_REVISION, assetBaseUrl: null, reason: "assets-not-installed", supportedLanguages: SUPPORTED_LANGUAGES };
  }
  try {
    const response = await fetch(`${base}/onnx/tts.json`, { cache: "no-store" });
    if (!response.ok) throw new Error(`tts.json:${response.status}`);
    return { available: true, model: SUPERTONIC_MODEL_VERSION, modelRevision: SUPERTONIC_MODEL_REVISION, assetBaseUrl: base, supportedLanguages: SUPPORTED_LANGUAGES };
  } catch {
    return { available: false, model: SUPERTONIC_MODEL_VERSION, modelRevision: SUPERTONIC_MODEL_REVISION, assetBaseUrl: base, reason: "probe-failed", supportedLanguages: SUPPORTED_LANGUAGES };
  }
}

export function getOfflineNeuralTtsStatus(): Promise<OfflineNeuralTtsStatus> {
  if (!statusPromise) {
    statusPromise = resolveAssetBase().then(probeAssets).then((status) => {
      // Do not memoize transient probe failures for the lifetime of the app.
      // A later user retry can recover from a short WebView/resource startup race.
      if (!status.available) statusPromise = null;
      return status;
    }, (error) => {
      statusPromise = null;
      throw error;
    });
  }
  return statusPromise;
}

// Background work never loads or runs the engine on the page thread, where it freezes the screen:
// only a click may, once the worker engine has failed.
async function loadModel(allowPageEngine: boolean): Promise<LoadedModel> {
  try {
    return await startModelLoad(allowPageEngine);
  } catch (error) {
    if (!allowPageEngine || !workerLoadFailure) throw error;
    return startModelLoad(true);
  }
}

/** Drops the engine, so the next phrase starts a new one: after a stuck generation or a lost graphics device. */
export function resetNeuralEngine(): void {
  activeWorkerEngine?.terminate();
  activeWorkerEngine = null;
  modelPromise = null;
  modelLoaded = false;
  engineInfo = null;
  voiceStyleCache.clear();
  setPreparation({ state: "idle" });
}

export function pageEngineIsBackgroundBlocked(): boolean {
  return canUseWorkerEngine() && (workerLoadFailure !== null || engineInfo?.mode === "page");
}

function startModelLoad(allowPageEngine: boolean): Promise<LoadedModel> {
  if (!modelPromise) {
    setPreparation({ state: "preparing" });
    modelPromise = (async () => {
      ttsTrace("load-model-start");
      const status = await getOfflineNeuralTtsStatus();
      ttsTrace("status", { available: status.available, reason: status.reason ?? null, base: status.assetBaseUrl });
      if (!status.available || !status.assetBaseUrl) throw new Error(status.reason || "tts-assets-unavailable");
      const onnxDir = `${status.assetBaseUrl}/onnx`;
      let fallbackReason: string | undefined;
      // Preferred: the engine in its own worker, so a generation never freezes the screen.
      if (canUseWorkerEngine()) {
        try {
          if (workerLoadFailure) throw new Error(`tts-worker:provider-cycle-disabled:${workerLoadFailure}`);
          const engine = await createWorkerEngine(onnxDir);
          activeWorkerEngine = engine;
          ttsTrace("engine-ready", { mode: "worker", provider: engine.provider, threads: engine.threads, loadMs: engine.loadMs, gpuFallbackReason: engine.gpuFallbackReason ?? null });
          engineInfo = { mode: "worker", provider: engine.provider, gpuFallbackReason: engine.gpuFallbackReason, threads: engine.threads, crossOriginIsolated: engine.crossOriginIsolated };
          modelLoaded = true;
          setPreparation({ state: "ready" });
          return { textToSpeech: engine.textToSpeech, cfgs: engine.cfgs, base: status.assetBaseUrl, loadStyle: engine.loadStyle };
        } catch (error) {
          // The Worker is already terminated. Do not repeat the same provider cycle on every
          // click; a later app restart is the explicit recovery boundary.
          fallbackReason = error instanceof Error ? error.message : String(error);
          workerLoadFailure ??= fallbackReason;
          ttsTrace("worker-unavailable", { reason: fallbackReason });
          if (!allowPageEngine) throw error;
          console.warn("[offlineNeuralTts] worker engine unavailable, generating on the page thread:", fallbackReason);
        }
      }
      const runtime = await import("./supertonicWebRuntime");
      const threads = runtime.configureOrtThreads(engineThreadCount());
      const result = await runtime.loadTextToSpeech(onnxDir, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
      engineInfo = { mode: "page", provider: "wasm", threads, crossOriginIsolated: globalThis.crossOriginIsolated === true, fallbackReason };
      modelLoaded = true;
      setPreparation({ state: "ready" });
      return { ...result, base: status.assetBaseUrl };
    })().catch((error) => {
      modelPromise = null;
      modelLoaded = false;
      setPreparation({ state: "error", error: error instanceof Error ? error.message : String(error) });
      throw error;
    });
  }
  return modelPromise;
}

async function cacheKey(text: string, lang: string, voice: string, rate: number, steps: number, pauses: PauseMode = "off"): Promise<string> {
  const canonical = JSON.stringify({
    text: text.normalize("NFKC").replace(/\s+/g, " ").trim(),
    language: lang,
    voice,
    rate: Number(rate.toFixed(2)),
    steps,
    // Only when pauses are on: every audio made before they existed keeps the key it has.
    ...(pauses !== "off" ? { pauses } : {}),
    model: SUPERTONIC_MODEL_VERSION,
    revision: SUPERTONIC_MODEL_REVISION,
  });
  if (!globalThis.crypto?.subtle) throw new Error("sha256-unavailable");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${SUPERTONIC_MODEL_VERSION}:sha256:${hash}`;
}

/** For tests: the key an audio is stored under. */
export const cacheKeyForTests = cacheKey;

interface CacheIndexEntry { key: string; bytes: number; lastAccess: number; }

function readCacheIndex(): CacheIndexEntry[] {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(CACHE_INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry.key === "string") : [];
  } catch { return []; }
}

function writeCacheIndex(entries: CacheIndexEntry[]): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(entries));
  } catch { /* best effort */ }
}

function cacheLimitBytes(): number {
  const configured = Number(typeof localStorage === "undefined" ? "" : localStorage.getItem(CACHE_LIMIT_KEY) || "");
  return Number.isFinite(configured) && configured >= 8 * 1024 * 1024 ? configured : DEFAULT_CACHE_LIMIT_BYTES;
}

async function touchCacheIndex(key: string, bytes?: number): Promise<void> {
  const entries = readCacheIndex().filter((entry) => entry.key !== key);
  entries.push({ key, bytes: bytes ?? 0, lastAccess: Date.now() });
  writeCacheIndex(entries);
}

let indexReconciled = false;

/** The index lives in localStorage and the audios in the cache: forget the entries whose audio is no longer there. */
async function reconcileCacheIndex(cache: Cache): Promise<void> {
  if (indexReconciled) return;
  indexReconciled = true;
  try {
    const stored = new Set((await cache.keys()).map((request) => decodeURIComponent(new URL(request.url).pathname.replace(/^\/tts\//, ""))));
    const entries = readCacheIndex();
    const kept = entries.filter((entry) => stored.has(entry.key));
    if (kept.length !== entries.length) writeCacheIndex(kept);
  } catch {
    // The index only decides when to make room; a wrong one is not worse than before.
  }
}

async function enforceCacheLimit(cache: Cache): Promise<void> {
  await reconcileCacheIndex(cache);
  const entries = readCacheIndex().sort((a, b) => a.lastAccess - b.lastAccess);
  let total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  const limit = cacheLimitBytes();
  while (total > limit && entries.length > 1) {
    const oldest = entries.shift();
    if (!oldest) break;
    await cache.delete(new Request(`https://piteco.local/tts/${encodeURIComponent(oldest.key)}`));
    memoryCache.delete(oldest.key);
    total -= oldest.bytes;
  }
  writeCacheIndex(entries);
}

function rememberAudio(key: string, blob: Blob): void {
  memoryCache.delete(key);
  memoryCache.set(key, blob);
  if (memoryCache.size > MEMORY_CACHE_ENTRIES) memoryCache.delete(memoryCache.keys().next().value as string);
}

/**
 * Where a generated audio is kept. In the desktop app it is a small Opus file on disk, named by its key (see
 * audioFileStore.ts). What was generated before that, and anywhere the file store does not exist, is a WAV in the browser
 * cache; it is still read from there and moves to disk in the background (audioMigration.ts).
 */
const filesWritten = { count: 0 };
const ENFORCE_LIMIT_EVERY_WRITES = 100;

/** Whether an audio is ready, without reading it into memory. */
async function isAudioCached(key: string): Promise<boolean> {
  if (memoryCache.has(key)) return true;
  const files = audioFileStore();
  if (files && (await files.has(key))) return true;
  return legacyHas(key);
}

async function readPersistentCache(key: string): Promise<Blob | null> {
  const memory = memoryCache.get(key);
  if (memory) return memory;
  const files = audioFileStore();
  const fromDisk = files ? await files.get(key) : null;
  if (fromDisk) {
    rememberAudio(key, fromDisk);
    return fromDisk;
  }
  const blob = await legacyGet(key);
  if (!blob) return null;
  rememberAudio(key, blob);
  await touchCacheIndex(key, blob.size);
  return blob;
}

/** The audio as a file: Opus, decoded back and checked before it is trusted. Null when this runtime cannot do it. */
async function storeAsFile(key: string, wav: Blob): Promise<boolean> {
  const files = audioFileStore();
  if (!files) return false;
  try {
    const encoded = await wavToOpus(await wav.arrayBuffer());
    if (!encoded || !(await verifyOpus(encoded.blob, encoded.seconds))) return false;
    await files.put(key, encoded.blob);
    // The other devices download it instead of generating it (cloudVoice.ts).
    cloudVoice()?.enqueueUpload(key);
    filesWritten.count += 1;
    if (filesWritten.count % ENFORCE_LIMIT_EVERY_WRITES === 0) void files.enforceLimit(cacheLimitBytes());
    return true;
  } catch {
    return false;
  }
}

async function writePersistentCache(key: string, blob: Blob, keepInMemory = true): Promise<void> {
  if (keepInMemory) rememberAudio(key, blob);
  // Whatever cannot be made into a file is kept as it is, so no generated audio is ever lost.
  if (await storeAsFile(key, blob)) return;
  try {
    await legacyPut(key, blob);
    await touchCacheIndex(key, blob.size);
    if (typeof caches !== "undefined") await enforceCacheLimit(await caches.open(CACHE_NAME));
  } catch {
    // The in-memory cache remains a safe fallback for WebView profiles that
    // disable CacheStorage.
  }
}

// Resolves the in-flight playback as cancelled when the app stops it.
let cancelActivePlayback: (() => void) | null = null;
// Each component owns its own useTTS, so a click elsewhere does not abort a request that is still generating.
// There is one audio output: when that request finishes, it must not replace what the student asked for since.
let latestSpeakRequest = 0;

function stopActiveAudio(): void {
  // Pausing and clearing src makes a pending play() reject (AbortError) and can
  // fire the element's error event. Both are the app's own interruption (next
  // card, new utterance), not a voice failure, so settle the request as
  // cancelled first; otherwise the student sees "could not generate the neural
  // audio" every time they advance during playback.
  const cancel = cancelActivePlayback;
  cancelActivePlayback = null;
  cancel?.();
  activeAudio?.pause();
  if (activeAudio) activeAudio.src = "";
  activeAudio = null;
  if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
  activeObjectUrl = null;
}

export function cancelOfflineNeuralTts(): void {
  // Invalidate a generation that has not created an Audio element yet. Stopping
  // the current element alone cannot prevent a pending inference from starting
  // playback after an explicit cancel.
  latestSpeakRequest += 1;
  stopActiveAudio();
}

export function setOfflineNeuralTtsCacheLimit(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes < 8 * 1024 * 1024) throw new Error("cache-limit-too-small");
  if (typeof localStorage !== "undefined") localStorage.setItem(CACHE_LIMIT_KEY, String(Math.floor(bytes)));
}

export function getOfflineNeuralTtsCacheInfo(): { entries: number; bytes: number; limitBytes: number } {
  const entries = readCacheIndex();
  return { entries: entries.length, bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0), limitBytes: cacheLimitBytes() };
}

// A voice style is a small JSON of tensors that never changes during a session. It used to
// be fetched and parsed again for every phrase.
async function loadCachedVoiceStyle(base: string, voice: string): Promise<unknown> {
  const cacheKey = `${base}|${voice}`;
  let pending = voiceStyleCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const url = `${base}/voice_styles/${voice}.json`;
      const model = await startModelLoad(false);
      if (model.loadStyle) return model.loadStyle(url);
      const runtime = await import("./supertonicWebRuntime");
      return runtime.loadVoiceStyle([url]);
    })();
    voiceStyleCache.set(cacheKey, pending);
    pending.catch(() => { if (voiceStyleCache.get(cacheKey) === pending) voiceStyleCache.delete(cacheKey); });
  }
  return pending;
}

function generateCachedAudio(
  key: string,
  text: string,
  lang: string,
  voice: string,
  rate: number,
  steps: number,
  priority: AudioPriority = 0,
  signal?: AbortSignal,
  pauses: PauseMode = "off",
): Promise<Blob> {
  const requestedAt = performance.now();
  return generationScheduler.schedule<Blob>({
    key: `gen:${key}`,
    priority,
    signal,
    run: async () => {
      // Queued before a click moved the engine to the page thread.
      if (priority !== 0 && pageEngineIsBackgroundBlocked()) throw new DOMException("page-engine-is-for-clicks", "AbortError");
      const startedAt = performance.now();
      ttsTrace("generate-start", { key: key.slice(-12), priority });
      const modelWasLoaded = modelLoaded;
      const { textToSpeech, cfgs, base } = await loadModel(priority === 0 || !canUseWorkerEngine());
      const modelAt = performance.now();
      const runtime = await import("./supertonicWebRuntime");
      const style = await loadCachedVoiceStyle(base, voice);
      const styleAt = performance.now();
      let result: { wav: Float32Array | number[] };
      try {
        if (pauses !== "off" && hasClauseBreaks(text, pauses)) {
          // Each piece is spoken alone and the silence between them is set here, not left to the model.
          const clauses = splitClauses(text, pauses);
          const parts: Float32Array[] = [];
          for (const clause of clauses) {
            const spoken = await textToSpeech.call(clause.text, lang, style, steps, rate);
            parts.push(trimSilence(spoken.wav instanceof Float32Array ? spoken.wav : Float32Array.from(spoken.wav), cfgs.ae.sample_rate));
          }
          result = { wav: joinWithPauses(parts, clauses.map((clause) => Math.max(0, clause.pauseAfterMs - CLIP_MARGIN_MS)), cfgs.ae.sample_rate) };
        } else {
          result = await textToSpeech.call(text, lang, style, steps, rate);
        }
      } catch (error) {
        // The timeout already terminated the Worker: the next phrase needs a new engine.
        if (error instanceof WorkerGenerationTimeoutError) resetNeuralEngine();
        throw error;
      }
      const inferredAt = performance.now();
      const wav = result.wav instanceof Float32Array ? result.wav : Float32Array.from(result.wav);
      const blob = new Blob([runtime.writeWavFile(wav, cfgs.ae.sample_rate)], { type: "audio/wav" });
      ttsTrace("generate-end", { key: key.slice(-12), ms: Math.round(performance.now() - startedAt) });
      logVoiceTiming({
        ms: inferredAt - styleAt,
        chars: text.length,
        audioSeconds: wav.length / cfgs.ae.sample_rate,
        language: lang,
        voice,
        steps,
        priority,
        engine: engineInfo?.mode,
        provider: engineInfo?.provider,
        threads: engineInfo?.threads,
      });
      generationBreakdowns.set(blob, {
        queueMs: Math.round(startedAt - requestedAt),
        modelMs: Math.round(modelAt - startedAt),
        modelWasLoaded,
        voiceStyleMs: Math.round(styleAt - modelAt),
        inferenceMs: Math.round(inferredAt - styleAt),
        encodeMs: Math.round(performance.now() - inferredAt),
        engine: engineInfo?.mode,
        provider: engineInfo?.provider,
        threads: engineInfo?.threads,
      });
      return blob;
    },
  });
}

/**
 * Loads the model and the default voice into memory, at low priority, without generating or
 * playing anything. The first phrase of a session no longer pays the model load.
 */
export async function warmOfflineNeuralTts(options: { signal?: AbortSignal; voice?: string } = {}): Promise<boolean> {
  try {
    const status = await getOfflineNeuralTtsStatus();
    if (!status.available || !status.assetBaseUrl || pageEngineIsBackgroundBlocked()) return false;
    // On a phone, or with the voice coming from the cloud, the model (256 MB, many seconds on a phone) loads only for a
    // phrase the student asked for and nobody made yet, never just in case.
    if (isAndroidDevice() || (await cloudVoice()?.active())) return false;
    const voice = options.voice || neuralVoiceForLanguage("en");
    await generationScheduler.schedule<boolean>({
      key: `warm:${voice}`,
      priority: 5,
      signal: options.signal,
      run: async () => {
        const { base } = await loadModel(!canUseWorkerEngine());
        await loadCachedVoiceStyle(base, voice);
        return true;
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * What the engine would be asked for this text in this language with the current settings, and the key the audio is
 * stored under. The same computation playback, preloading and downloading use. Null for empty text or a language the
 * model does not have.
 */
export async function planOfflineNeuralTts(text: string, language: string, options: OfflineNeuralTtsOptions = {}): Promise<NeuralRequestPlan | null> {
  const code = normalizeLangCode(language).split("-")[0];
  const cleaned = cleanTextForTTS(text);
  if (!cleaned || !SUPPORTED_LANGUAGES.includes(code) || !isNeuralLanguageSupported(code)) return null;
  const rate = generationSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
  const voice = options.voice || neuralVoiceForLanguage(code);
  const steps = getNeuralSteps();
  const pauses = options.pauses ?? getNeuralPauseMode(code);
  return { text: cleaned, language: code, voice, rate, steps, pauses, key: await cacheKey(cleaned, code, voice, rate, steps, pauses), model: SUPERTONIC_MODEL_VERSION, revision: SUPERTONIC_MODEL_REVISION };
}

/** Removes one stored audio from this device (memory, file, old browser cache). Other audios are not touched. */
export async function forgetOfflineNeuralAudio(key: string): Promise<boolean> {
  let removed = memoryCache.delete(key);
  try { removed = Boolean(await audioFileStore()?.remove(key)) || removed; } catch { /* nothing stored there */ }
  try { if (await legacyHas(key)) { await legacyRemove(key); removed = true; } } catch { /* no browser cache */ }
  return removed;
}

/**
 * Makes one audio again from scratch: the stored copy is removed, the engine generates it now (never from the cloud,
 * whose copy may be the bad one) and the new file replaces the cloud copy too. Nothing else is touched.
 */
export async function regenerateOfflineNeuralTts(text: string, language: string, options: OfflineNeuralTtsOptions = {}): Promise<{ ok: boolean; plan: NeuralRequestPlan | null; generationMs?: number; error?: string }> {
  const plan = await planOfflineNeuralTts(text, language, options);
  if (!plan) return { ok: false, plan, error: "language-not-in-model-or-empty" };
  return regenerateOfflineNeuralAudio(plan, options.signal);
}

/** The same, for an audio whose plan is known (the voice diagnostics keep the plan of each audio played). */
export async function regenerateOfflineNeuralAudio(plan: NeuralRequestPlan, signal?: AbortSignal): Promise<{ ok: boolean; plan: NeuralRequestPlan; generationMs?: number; error?: string }> {
  const status = await getOfflineNeuralTtsStatus();
  if (!status.available) return { ok: false, plan, error: `neural-unavailable:${status.reason ?? "unknown"}` };
  await forgetOfflineNeuralAudio(plan.key);
  const startedAt = Date.now();
  try {
    const blob = await generateCachedAudio(plan.key, plan.text, plan.language, plan.voice, plan.rate, plan.steps, 0, signal, plan.pauses);
    await writePersistentCache(plan.key, blob);
    try { await cloudVoice()?.replace(plan.key); } catch { /* the cloud keeps the old copy until the next regeneration */ }
    return { ok: true, plan, generationMs: Date.now() - startedAt };
  } catch (error) {
    return { ok: false, plan, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Whether this text already has its audio with the current settings. Reads nothing into memory. */
export async function isOfflineNeuralAudioCached(text: string, language: string, options: OfflineNeuralTtsOptions = {}): Promise<boolean> {
  const code = normalizeLangCode(language).split("-")[0];
  const cleaned = cleanTextForTTS(text);
  if (!cleaned) return true;
  const rate = generationSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
  return isAudioCached(await cacheKey(cleaned, code, options.voice || neuralVoiceForLanguage(code), rate, getNeuralSteps(), options.pauses ?? getNeuralPauseMode(code)));
}

/**
 * Brings a phrase's audio from the cloud to this device's disk when another device made it. Never generates.
 * Resolves to whether the audio is now on this device.
 */
export async function downloadOfflineNeuralTts(text: string, language: string, options: OfflineNeuralTtsOptions = {}): Promise<boolean> {
  const code = normalizeLangCode(language).split("-")[0];
  const cleaned = cleanTextForTTS(text);
  if (!cleaned || !SUPPORTED_LANGUAGES.includes(code) || !isNeuralLanguageSupported(code)) return false;
  const rate = generationSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
  const key = await cacheKey(cleaned, code, options.voice || neuralVoiceForLanguage(code), rate, getNeuralSteps(), options.pauses ?? getNeuralPauseMode(code));
  if (await isAudioCached(key)) return true;
  if (options.signal?.aborted) return false;
  return Boolean(await cloudVoice()?.fetch(key, 8000, { force: true }));
}

/** Generate and persist an audio file without blocking the current study view. */
export async function preloadOfflineNeuralTts(text: string, language: string, options: OfflineNeuralTtsOptions = {}): Promise<boolean> {
  if (options.signal?.aborted) return false;
  const status = await getOfflineNeuralTtsStatus();
  const code = normalizeLangCode(language).split("-")[0];
  const cleaned = cleanTextForTTS(text);
  if (!status.available || !cleaned || !SUPPORTED_LANGUAGES.includes(code) || !isNeuralLanguageSupported(code)) return false;
  const rate = generationSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
  const voice = options.voice || neuralVoiceForLanguage(code);
  const steps = getNeuralSteps();
  const pauses = options.pauses ?? getNeuralPauseMode(code);
  const key = await cacheKey(cleaned, code, voice, rate, steps, pauses);
  if (await isAudioCached(key)) return true;
  if (options.signal?.aborted) return false;
  // Made on another device (the PC): downloading a small file beats loading the model and generating it here.
  if (await cloudVoice()?.fetch(key)) return true;
  const background = (options.priority ?? 4) !== 0;
  // Turned off in Configurações → Voz: this device only downloads what the others made.
  if (background && !getGenerateVoiceHere()) return false;
  // A phone runs the model on its processor: background work waits until nobody is touching the screen and no audio
  // plays, so it never competes with studying (that froze the app). One phrase at a time, in the Worker.
  if (background && isAndroidDevice()) {
    const quiet = await waitForQuietDevice({ signal: options.signal, isBusy: isNeuralAudioPlaying });
    if (!quiet) return false;
    // Another device may have sent it while this one waited.
    if (await isAudioCached(key)) return true;
  }
  if (options.signal?.aborted || pageEngineIsBackgroundBlocked()) return false;
  try {
    const blob = await generateCachedAudio(key, cleaned, code, voice, rate, steps, options.priority ?? 4, options.signal, pauses);
    // Finished work is worth keeping even if the card has moved on: it is a cache entry.
    // The queue passes through the whole library, so its audio goes to disk and not to memory.
    await writePersistentCache(key, blob, (options.priority ?? 4) < 5);
    return true;
  } catch (error) {
    if (isAbortLike(error)) return false;
    throw error;
  }
}

export async function speakWithOfflineNeuralTts(
  text: string,
  language: string,
  options: OfflineNeuralTtsOptions = {},
): Promise<OfflineNeuralTtsPlaybackResult | null> {
  const requestedAt = Date.now();
  const status = await getOfflineNeuralTtsStatus();
  if (!status.available || !status.assetBaseUrl) return null;
  const code = normalizeLangCode(language).split("-")[0];
  if (!isNeuralLanguageSupported(code) || !SUPPORTED_LANGUAGES.includes(code)) {
    return { provider: "neural", success: false, reason: "no-compatible-voice", language, startedAt: null, endedAt: Date.now(), errorCode: "language-not-in-model" };
  }
  const cleaned = cleanTextForTTS(text);
  if (!cleaned) return { provider: "neural", success: false, reason: "error", language, startedAt: null, endedAt: Date.now(), errorCode: "empty-text" };
  if (options.signal?.aborted) return { provider: "neural", success: false, reason: "cancelled", language, startedAt: null, endedAt: Date.now() };

  const speakRequest = ++latestSpeakRequest;
  const voice = options.voice || neuralVoiceForLanguage(code);
  const rate = generationSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
  const steps = getNeuralSteps();
  const pauses = options.pauses ?? getNeuralPauseMode(code);
  const key = await cacheKey(cleaned, code, voice, rate, steps, pauses);
  const plan: NeuralRequestPlan = { text: cleaned, language: code, voice, rate, steps, pauses, key, model: SUPERTONIC_MODEL_VERSION, revision: SUPERTONIC_MODEL_REVISION };
  try {
    let blob = await readPersistentCache(key);
    if (!blob && !options.signal?.aborted) {
      blob = (await cloudVoice()?.fetch(key, CLOUD_FETCH_TIMEOUT_MS, { force: true })) ?? null;
      if (blob) rememberAudio(key, blob);
    }
    if (!blob && options.waitForEngine === false) {
      void preloadOfflineNeuralTts(text, language, { rate: options.rate, voice: options.voice, pauses: options.pauses, priority: 1 }).catch(() => false);
      return { provider: "neural", success: false, reason: "error", language, startedAt: null, endedAt: Date.now(), errorCode: "neural-not-ready", plan };
    }
    const cacheHit = Boolean(blob);
    const generationStartedAt = cacheHit ? null : Date.now();
    if (!blob) {
      setUrgentGenerations(urgentGenerations + 1);
      try {
        blob = await generateCachedAudio(key, cleaned, code, voice, rate, steps, options.priority ?? 0, options.signal, pauses);
      } finally {
        setUrgentGenerations(urgentGenerations - 1);
      }
      // The audio is played from memory right away; making it a file is not worth a delay before the voice.
      void writePersistentCache(key, blob);
    }
    const generationMs = generationStartedAt === null ? 0 : Date.now() - generationStartedAt;
    const generationBreakdown = cacheHit ? undefined : generationBreakdowns.get(blob);
    // The stored clip keeps its silence; playing it does not. The voice starts about a third of a second sooner.
    const playable = await withoutDeadAir(blob);
    if (options.signal?.aborted || speakRequest !== latestSpeakRequest) return { provider: "neural", success: false, reason: "cancelled", language, startedAt: null, endedAt: Date.now() };
    stopActiveAudio();
    const url = URL.createObjectURL(playable);
    const audio = new Audio(url);
    // Faster speeds play the same stored audio quicker (pitch is kept), so changing speed never regenerates anything.
    audio.playbackRate = playbackSpeechRate(Math.max(0.5, Math.min(2, options.rate ?? 1)));
    activeAudio = audio;
    activeObjectUrl = url;
    const startedAt = Date.now();
    return await new Promise<OfflineNeuralTtsPlaybackResult>((resolve) => {
      let started = false;
      let settled = false;
      const finish = (result: OfflineNeuralTtsPlaybackResult) => {
        if (settled) return;
        settled = true;
        if (cancelActivePlayback === cancelThis) cancelActivePlayback = null;
        if (activeAudio === audio) stopActiveAudio();
        resolve(result);
      };
      const cancelThis = () => finish({ provider: "neural", success: false, reason: "cancelled", language, startedAt: started ? startedAt : null, endedAt: Date.now() });
      cancelActivePlayback = cancelThis;
      audio.onplaying = () => { started = true; };
      audio.onended = () => finish({ provider: "neural", success: true, reason: "completed", language, startedAt: started ? startedAt : null, endedAt: Date.now(), cacheHit, generationMs, timeToPlaybackMs: started ? startedAt! - requestedAt : undefined, generationBreakdown, plan });
      audio.onerror = () => finish({ provider: "neural", success: false, reason: "error", language, startedAt: started ? startedAt : null, endedAt: Date.now(), errorCode: "audio-playback-error", cacheHit, generationMs, timeToPlaybackMs: started ? startedAt! - requestedAt : undefined, generationBreakdown, plan });
      if (options.signal) {
        options.signal.addEventListener("abort", () => {
          audio.pause();
          finish({ provider: "neural", success: false, reason: "cancelled", language, startedAt: started ? startedAt : null, endedAt: Date.now() });
        }, { once: true });
      }
      void audio.play().catch((error: unknown) => finish({
        provider: "neural",
        success: false,
        reason: "error",
        language,
        startedAt: started ? startedAt : null,
        endedAt: Date.now(),
        errorCode: `audio-play-rejected:${error instanceof Error ? error.name : "unknown"}`,
      }));
    });
  } catch (error) {
    // The student moved on (or the queue shed this request): that is a cancellation, not a failure.
    if (isAbortLike(error)) return { provider: "neural", success: false, reason: "cancelled", language, startedAt: null, endedAt: Date.now() };
    return { provider: "neural", success: false, reason: "error", language, startedAt: null, endedAt: Date.now(), errorCode: error instanceof Error ? error.message : "runtime-error", plan };
  }
}

/** Speak confidently identified mixed-language segments in sequence. */
export async function speakWithOfflineNeuralTtsSegments(
  segments: OfflineNeuralTtsSegment[],
  options: OfflineNeuralTtsOptions = {},
): Promise<OfflineNeuralTtsPlaybackResult | null> {
  if (segments.length === 0) return null;
  let startedAt: number | null = null;
  let endedAt = Date.now();
  let cacheHit = true;
  let generationMs = 0;
  let timeToPlaybackMs: number | undefined;
  for (const segment of segments) {
    if (options.signal?.aborted) {
      return { provider: "neural", success: false, reason: "cancelled", language: segment.language, startedAt, endedAt: Date.now() };
    }
    const result = await speakWithOfflineNeuralTts(segment.text, segment.language, options);
    if (!result) return null;
    startedAt ??= result.startedAt;
    endedAt = result.endedAt;
    cacheHit = cacheHit && result.cacheHit !== false;
    generationMs += result.generationMs ?? 0;
    timeToPlaybackMs ??= result.timeToPlaybackMs;
    if (!result.success) return result;
  }
  return {
    provider: "neural",
    success: true,
    reason: "completed",
    language: segments.map(({ language }) => language).join(","),
    startedAt,
    endedAt,
    cacheHit,
    generationMs,
    timeToPlaybackMs,
  };
}
