/**
 * The generated voice shared between the owner's devices, through the personal cloud (bucket "piteco-voice").
 *
 * The PC generates each phrase on its GPU in about a second; a phone needs its 256 MB model and many seconds. So every
 * audio a device stores on disk is also sent to <account>/<sha256>.opus, and a device that lacks an audio downloads
 * it before thinking of generating it. The name is the hash of the phrase and the voice choices (see cacheKey in
 * offlineNeuralTts.ts), so the same phrase is the same file everywhere, as long as the devices share those choices:
 * they travel in <account>/settings.json.
 *
 * Nothing here runs unless this device is linked to the account ("Conta e sincronização") and signed in. Every
 * failure is silent: without the cloud, the voice is generated on the device as before.
 */
import { audioFileStore } from "./audioFileStore";
import {
  applyNeuralVoiceKeySettings,
  readNeuralVoiceKeySettings,
  subscribeNeuralVoiceSettings,
  type NeuralVoiceKeySettings,
} from "./neuralVoiceSettings";

export const VOICE_BUCKET = "piteco-voice";

/**
 * A phone. There the voice model runs on the processor (WASM, one thread) and keeps it busy for seconds per phrase,
 * which froze the app while the library queue generated in the background. On a phone the model loads only for a
 * phrase the student asked to hear and the cloud does not have.
 */
export function isAndroidDevice(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent ?? "");
}
const SETTINGS_FILE = "settings.json";
const LIST_PAGE = 1000;
/** A click waits this long for the cloud before the device generates the phrase itself. */
export const CLOUD_FETCH_TIMEOUT_MS = 2500;
/** Uploads are background work: two at a time, with a breath between them, so studying never waits on them. */
const UPLOAD_CONCURRENCY = 2;
const PAUSE_BETWEEN_UPLOADS_MS = 120;
/** How long a read list of names is trusted to say an audio is not in the cloud. */
const NAMES_FRESH_MS = 10 * 60_000;
/** A device with at least this many audios is the one whose voice choices name the shared library. */
export const LIBRARY_OWNER_MIN_AUDIOS = 500;

export interface VoiceCloudBackend {
  /** The account this device is linked and signed in to, or null. */
  owner(): Promise<string | null>;
  /** One page of the names in the account's folder. */
  list(folder: string, offset: number, limit: number): Promise<string[]>;
  download(path: string): Promise<Blob | null>;
  upload(path: string, body: Blob, contentType: string, upsert: boolean): Promise<void>;
}

interface StoredVoiceSettings extends NeuralVoiceKeySettings { updatedAt: string }

const SETTINGS_APPLIED_KEY = "piteco.cloud-voice.settings-at";

const hashOfKey = (key: string) => key.split(":")[2] ?? "";
const fileName = (hash: string) => `${hash}.opus`;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(null); });
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function readLocal(key: string): string | null {
  try { return typeof localStorage === "undefined" ? null : localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string): void {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(key, value); } catch { /* best effort */ }
}

export interface CloudVoiceStatus { remote: number; uploaded: number; downloaded: number; pending: number; lastError: string | null }

export class CloudVoice {
  private ownerPromise: Promise<string | null> | null = null;
  private names: Set<string> | null = null;
  private namesAt = 0;
  private namesPromise: Promise<Set<string> | null> | null = null;
  private queue: string[] = [];
  private queued = new Set<string>();
  private workers = 0;
  private stats: CloudVoiceStatus = { remote: 0, uploaded: 0, downloaded: 0, pending: 0, lastError: null };
  private settingsPush: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly backend: VoiceCloudBackend) {}

  status(): CloudVoiceStatus {
    return { ...this.stats, remote: this.names?.size ?? 0, pending: this.queue.length };
  }

  /** Forgets the account and the names read, e.g. after signing in or out. */
  reset(): void {
    this.ownerPromise = null;
    this.names = null;
    this.namesPromise = null;
  }

  private owner(): Promise<string | null> {
    this.ownerPromise ??= this.backend.owner().catch(() => null).then((owner) => {
      if (!owner) this.ownerPromise = null; // not linked yet: ask again next time
      return owner;
    });
    return this.ownerPromise;
  }

  /** Whether this device takes its voice from the cloud (linked and signed in). */
  async active(): Promise<boolean> {
    return Boolean(await this.owner());
  }

  /** The audio names in the cloud, read once per session in pages of a thousand. */
  remoteNames(): Promise<Set<string> | null> {
    if (this.names) return Promise.resolve(this.names);
    this.namesPromise ??= (async () => {
      const owner = await this.owner();
      if (!owner) return null;
      const found = new Set<string>();
      // Until an empty page, not a short one: the server may cap a page below what was asked.
      for (let offset = 0; ;) {
        const page = await this.backend.list(owner, offset, LIST_PAGE);
        if (page.length === 0) break;
        for (const name of page) if (name.endsWith(".opus")) found.add(name.slice(0, -".opus".length));
        offset += page.length;
      }
      this.names = found;
      this.namesAt = Date.now();
      return found;
    })().catch((error) => {
      this.stats.lastError = error instanceof Error ? error.message : String(error);
      return null;
    }).finally(() => { this.namesPromise = null; });
    return this.namesPromise;
  }

  /**
   * The audio for a key from the cloud, stored on this device's disk, or null (not in the cloud, offline, too slow).
   * Never throws: the caller generates the phrase when this gives nothing.
   */
  async fetch(key: string, timeoutMs = CLOUD_FETCH_TIMEOUT_MS, options: { force?: boolean } = {}): Promise<Blob | null> {
    const hash = hashOfKey(key);
    if (!hash) return null;
    const work = (async () => {
      const owner = await this.owner();
      if (!owner) return null;
      // Once the names are known, an audio that is not there costs no request. Before that (the first seconds of a
      // session on a phone), asking directly is cheaper than waiting for the whole list.
      // A tap asks the cloud itself: the list read earlier may predate what the PC sent since, and one request costs
      // far less than generating the phrase here.
      if (!options.force && this.names && !this.names.has(hash)) {
        // Another device may have sent it since the list was read: read the list again, now and then.
        if (Date.now() - this.namesAt > NAMES_FRESH_MS) { this.names = null; void this.remoteNames(); }
        return null;
      }
      if (!this.names) void this.remoteNames();
      const blob = await this.backend.download(`${owner}/${fileName(hash)}`);
      if (blob && blob.size > 0) this.names?.add(hash);
      return blob && blob.size > 0 ? blob : null;
    })();
    const blob = await withTimeout(work, timeoutMs);
    if (!blob) return null;
    const typed = blob.type.startsWith("audio/") ? blob : new Blob([await blob.arrayBuffer()], { type: "audio/ogg; codecs=opus" });
    try { await audioFileStore()?.put(key, typed); } catch { /* it still plays from memory */ }
    this.stats.downloaded += 1;
    return typed;
  }

  /**
   * Sends this device's copy of an audio to the cloud even when the cloud already has one: for an audio that was made
   * again because the stored one was bad. Resolves to whether it was sent.
   */
  async replace(key: string): Promise<boolean> {
    const hash = hashOfKey(key);
    if (!hash) return false;
    const owner = await this.owner();
    if (!owner) return false;
    const blob = await audioFileStore()?.get(key);
    if (!blob) return false;
    await this.backend.upload(`${owner}/${fileName(hash)}`, blob, "audio/ogg", true);
    this.names?.add(hash);
    this.stats.uploaded += 1;
    return true;
  }

  /** Sends a stored audio to the cloud in the background, unless it is already there. */
  enqueueUpload(key: string): void {
    const hash = hashOfKey(key);
    if (!hash || this.queued.has(hash) || this.names?.has(hash)) return;
    this.queued.add(hash);
    this.queue.push(hash);
    this.pump();
  }

  private pump(): void {
    while (this.workers < UPLOAD_CONCURRENCY && this.queue.length) {
      this.workers += 1;
      void this.work().finally(() => { this.workers -= 1; });
    }
  }

  private async work(): Promise<void> {
    while (this.queue.length) {
      const hash = this.queue.shift()!;
      try {
        const owner = await this.owner();
        if (!owner) { this.queue.length = 0; this.queued.clear(); return; }
        const names = await this.remoteNames();
        if (names?.has(hash)) continue;
        const blob = await audioFileStore()?.get(`supertonic-3:sha256:${hash}`);
        if (!blob) continue;
        await this.backend.upload(`${owner}/${fileName(hash)}`, blob, "audio/ogg", false);
        names?.add(hash);
        this.stats.uploaded += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Another device sent the same phrase first: it is there, which is all that matters.
        if (/already exists|duplicate|409/i.test(message)) this.names?.add(hash);
        else this.stats.lastError = message;
      } finally {
        this.queued.delete(hash);
      }
      await sleep(PAUSE_BETWEEN_UPLOADS_MS);
    }
  }

  /** Puts every audio this device has and the cloud lacks in the upload queue. Resolves to how many. */
  async backfill(): Promise<number> {
    const store = audioFileStore();
    if (!store?.list || !(await this.owner())) return 0;
    const names = await this.remoteNames();
    if (!names) return 0;
    const local = await store.list();
    let added = 0;
    for (const hash of local) {
      if (names.has(hash) || this.queued.has(hash)) continue;
      this.queued.add(hash);
      this.queue.push(hash);
      added += 1;
    }
    this.pump();
    return added;
  }

  /**
   * Makes this device name its audio like the others: takes the choices in the cloud when they are newer than the
   * ones it last took. With nothing in the cloud yet, only the device holding the library (the PC, with thousands of
   * audios) writes its own, so a fresh phone's defaults never rename everything the PC made.
   */
  async syncSettings(localAudioCount: number): Promise<"applied" | "sent" | "kept" | "off"> {
    const owner = await this.owner();
    if (!owner) return "off";
    const path = `${owner}/${SETTINGS_FILE}`;
    let remote: StoredVoiceSettings | null = null;
    try {
      const blob = await this.backend.download(path);
      remote = blob ? JSON.parse(await blob.text()) as StoredVoiceSettings : null;
    } catch {
      remote = null;
    }
    if (remote?.updatedAt) {
      if (remote.updatedAt !== readLocal(SETTINGS_APPLIED_KEY)) {
        applyNeuralVoiceKeySettings(remote);
        writeLocal(SETTINGS_APPLIED_KEY, remote.updatedAt);
        return "applied";
      }
      return "kept";
    }
    if (localAudioCount < LIBRARY_OWNER_MIN_AUDIOS) return "kept";
    await this.pushSettings();
    return "sent";
  }

  /** Writes this device's voice choices as the account's. */
  async pushSettings(): Promise<void> {
    const owner = await this.owner();
    if (!owner) return;
    const settings: StoredVoiceSettings = { ...readNeuralVoiceKeySettings(), updatedAt: new Date().toISOString() };
    await this.backend.upload(`${owner}/${SETTINGS_FILE}`, new Blob([JSON.stringify(settings)], { type: "application/json" }), "application/json", true);
    writeLocal(SETTINGS_APPLIED_KEY, settings.updatedAt);
  }

  /** Sends the choices again shortly after the student changes one here. */
  watchSettings(): () => void {
    return subscribeNeuralVoiceSettings(() => {
      if (this.settingsPush) clearTimeout(this.settingsPush);
      this.settingsPush = setTimeout(() => { void this.pushSettings().catch(() => {}); }, 1500);
    });
  }
}

/** The real backend: Supabase Storage of the personal project, only for a linked, signed-in device. */
function supabaseBackend(): VoiceCloudBackend {
  const modules = () => Promise.all([
    import("@/features/personal-progress/cloudBackup"),
    import("@/features/personal-progress/cloudLibrarySync"),
    import("@/local/cloudRowSync"),
  ]);
  return {
    async owner() {
      const [{ personalProgressClient }, { localSyncDatabase }, { isLinked }] = await modules();
      const { data } = await personalProgressClient.auth.getSession();
      const id = data.session?.user?.id ?? null;
      if (!id || !(await isLinked(localSyncDatabase))) return null;
      return id;
    },
    async list(folder, offset, limit) {
      const [{ personalProgressClient }] = await modules();
      const { data, error } = await personalProgressClient.storage.from(VOICE_BUCKET).list(folder, { limit, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      return (data ?? []).map((item) => item.name);
    },
    async download(path) {
      const [{ personalProgressClient }] = await modules();
      const { data, error } = await personalProgressClient.storage.from(VOICE_BUCKET).download(path);
      if (error) return null;
      return data ?? null;
    },
    async upload(path, body, contentType, upsert) {
      const [{ personalProgressClient }] = await modules();
      const { error } = await personalProgressClient.storage.from(VOICE_BUCKET).upload(path, body, { contentType, upsert, cacheControl: "31536000" });
      if (error) throw error;
    },
  };
}

let shared: CloudVoice | null | undefined;

/** The cloud voice of this device, or null outside the installed app (a browser, the tests). */
export function cloudVoice(): CloudVoice | null {
  if (shared === undefined) {
    const installedApp = typeof globalThis !== "undefined" && Boolean((globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
    shared = installedApp && audioFileStore() ? new CloudVoice(supabaseBackend()) : null;
  }
  return shared;
}

export function setCloudVoiceForTests(next: CloudVoice | null | undefined): void {
  shared = next;
}

/**
 * Starts the cloud voice on this device: takes the shared voice choices first (so this device names its audio like the
 * others before anything looks for one), then, a little later, sends what the cloud lacks. `ready` settles once the
 * choices are settled or the cloud did not answer in time; it never rejects.
 */
export function startCloudVoice(options: { settingsTimeoutMs?: number; backfillDelayMs?: number } = {}): { ready: Promise<void>; stop: () => void } {
  const voice = cloudVoice();
  if (!voice) return { ready: Promise.resolve(), stop: () => {} };
  let stopped = false;
  const stopWatching = voice.watchSettings();
  const settings = (async () => {
    if (!(await voice.active())) return false;
    const local = (await audioFileStore()?.list?.().catch(() => [] as string[])) ?? [];
    await voice.syncSettings(local.length).catch(() => "off");
    return true;
  })().catch(() => false);
  const ready = withTimeout(settings, options.settingsTimeoutMs ?? 8000).then(() => undefined);
  void settings.then(async (active) => {
    if (!active) return;
    // A few seconds after the app opens, so the first screen does not share the network with the uploads.
    await sleep(options.backfillDelayMs ?? 5000);
    if (!stopped) await voice.backfill().catch(() => 0);
  });
  return { ready, stop: () => { stopped = true; stopWatching(); } };
}
