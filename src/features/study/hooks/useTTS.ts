import { useCallback, useEffect, useRef, useState } from "react";
import { cleanTextForTTS } from "@/features/study/lib/speech";
import { normalizeLangCode, toBCP47 } from "@/features/study/lib/languages";
import { buildDidacticSpeechPlan } from "@/features/study/lib/didacticPronunciation";
import {
  hasQuotedSpan,
  resolveTtsRequest,
  resolveTtsSegments,
  type TtsLanguageConfidence,
  type TtsLanguageContext,
  type TtsLanguageStatus,
} from "@/features/study/lib/resolveTtsRequest";
import {
  cancelOfflineNeuralTts,
  getOfflineNeuralTtsStatus,
  speakWithOfflineNeuralTts,
  speakWithOfflineNeuralTtsSegments,
  type NeuralGenerationBreakdown,
  type NeuralRequestPlan,
  type OfflineNeuralTtsStatus,
} from "@/features/study/lib/offlineNeuralTts";
import { recordVoicePlay } from "@/features/study/lib/voicePlayLog";
import {
  getTtsEngineMode,
  type TtsDiagnosticStatus,
  type TtsEngineMode,
} from "@/features/study/lib/ttsDiagnostics";
import { isDesktopLocalRuntime } from "@/local";
import { isAndroidDevice } from "@/features/study/lib/cloudVoice";
import { lastNativeVoiceInfo, speakNativeVoice, stopNativeVoice } from "@/features/study/lib/nativeVoice";
import { playbackSpeechRate } from "@/features/study/lib/speechRate";
import { toast } from "sonner";

export type SpeechMode = "natural" | "word-by-word";

export interface PlayOptions {
  langOverride?: string;
  /** Additional metadata for the physical side being spoken. */
  languageContext?: Omit<TtsLanguageContext, "sideLanguage">;
  rate?: number;
  pitch?: number;
  mode?: SpeechMode;
  startTimeoutMs?: number;
  /** Select neural-only for QA, or native for an explicit local fallback. */
  engine?: TtsEngineMode;
  /** No toast when the voice fails: the caller shows its own state (a lesson goes on with captions). */
  quiet?: boolean;
}

export interface SpeechPlaybackResult {
  success: boolean;
  provider: "native" | "neural";
  reason: "completed" | "cancelled" | "unsupported" | "empty" | "start-timeout" | "error" | "language-undetermined" | "no-compatible-voice";
  language: string;
  languageStatus: TtsLanguageStatus;
  languageConfidence: TtsLanguageConfidence;
  startedAt: number | null;
  endedAt: number;
  errorCode?: string;
  voiceName?: string;
  diagnosticStatus?: TtsDiagnosticStatus;
  model?: string;
  fallbackReason?: string;
  /** Neural playback telemetry used to verify cache behavior in the installed app. */
  cacheHit?: boolean;
  generationMs?: number;
  timeToPlaybackMs?: number;
  /** Neural only, when this playback generated the audio (see NeuralGenerationBreakdown). */
  generationBreakdown?: NeuralGenerationBreakdown;
  /** What the neural engine was asked: text, language code, voice, speed, steps and cache key. */
  plan?: NeuralRequestPlan;
  /** How many parts a phrase with a quotation in another language was spoken in. */
  segments?: number;
  /** The phone's voice, when Android's own voice spoke (name and language as Android reported them). */
  phoneVoice?: string;
  phoneLocale?: string;
}

/** The phone's own voice is announced once per app session, so the student knows why it sounds different. */
let phoneVoiceAnnounced = false;

/** Test hook. */
export function resetPhoneVoiceNoticeForTests(): void {
  phoneVoiceAnnounced = false;
}

function pickVoice(lang: string, voices: SpeechSynthesisVoice[]) {
  const requested = toBCP47(lang).toLowerCase();
  const prefix = requested.split("-")[0];
  const rank = (pool: SpeechSynthesisVoice[]) =>
    pool.find((v) => v.name.toLowerCase().includes("google")) ||
    pool.find((v) => /microsoft|natural|neural|enhanced/i.test(v.name)) ||
    pool[0] || null;

  return rank(voices.filter((v) => v.lang.toLowerCase() === requested)) ||
    rank(voices.filter((v) => v.lang.toLowerCase().startsWith(`${prefix}-`)));
}

function splitNaturalSpeech(text: string, maxLength = 180): string[] {
  if (text.length <= maxLength) return [text];
  const sentences = text.match(/[^.!?]+[.!?]?/g) ?? [text];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = `${current} ${sentence}`.trim();
    if (candidate.length <= maxLength) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    current = sentence.trim();
  }
  if (current) chunks.push(current);
  return chunks;
}

// Voice inventory shared by every useTTS instance. Components such as InteractiveText mount
// one hook each, and each used to read getVoices(), start three retry timers and register
// its own "voiceschanged" listener, so a screen with many of them paid that many times.
const voiceStore = {
  voices: [] as SpeechSynthesisVoice[],
  listeners: new Set<() => void>(),
  started: false,
};

function readSharedVoices(): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  voiceStore.voices = window.speechSynthesis.getVoices();
  voiceStore.listeners.forEach((listener) => listener());
}

function startSharedVoices(): void {
  if (voiceStore.started || typeof window === "undefined" || !window.speechSynthesis) return;
  voiceStore.started = true;
  readSharedVoices();
  // Chromium fills the inventory a moment after load: a few bounded retries, once for the app.
  [100, 400, 1000].forEach((delay) => setTimeout(readSharedVoices, delay));
  window.speechSynthesis.addEventListener?.("voiceschanged", readSharedVoices);
}

/** Test hook: forget the shared inventory (a new fake speechSynthesis per test). */
export function resetSharedVoicesForTests(): void {
  voiceStore.voices = [];
  voiceStore.listeners.clear();
  voiceStore.started = false;
}

/** Whether Android's own voice may be speaking a phrase this app started (a tap the neural voice was not ready for). */
let nativeVoiceActive = false;

export function useTTS() {
  const desktopRuntime = isDesktopLocalRuntime();
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeMode, setActiveMode] = useState<SpeechMode | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const sessionRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingResolveRef = useRef<((result: SpeechPlaybackResult) => void) | null>(null);
  const neuralAbortRef = useRef<AbortController | null>(null);
  // True only while THIS instance has speech in flight. Another component's unmount, or a
  // page event, must not cancel speech that this instance did not start.
  const ownsSpeechRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const stop = useCallback(() => {
    ownsSpeechRef.current = false;
    sessionRef.current += 1;
    clearTimer();
    neuralAbortRef.current?.abort();
    neuralAbortRef.current = null;
    cancelOfflineNeuralTts();
    if (nativeVoiceActive) { nativeVoiceActive = false; stopNativeVoice(); }
    // Native Web Speech is retained only for the browser build. The Tauri
    // desktop build must cancel through the neural coordinator exclusively.
    if (!isDesktopLocalRuntime() && typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    pendingResolveRef.current?.({
      success: false,
      provider: desktopRuntime ? "neural" : "native",
      reason: "cancelled",
      language: "",
      languageStatus: "uncertain",
      languageConfidence: "low",
      startedAt: null,
      endedAt: Date.now(),
    });
    pendingResolveRef.current = null;
    setIsSpeaking(false);
    setActiveMode(null);
  }, [clearTimer, desktopRuntime]);

  useEffect(() => {
    if (isDesktopLocalRuntime()) return;
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const sync = () => {
      voicesRef.current = voiceStore.voices;
      setVoicesLoaded(voiceStore.voices.length > 0);
    };
    voiceStore.listeners.add(sync);
    startSharedVoices();
    sync();
    return () => { voiceStore.listeners.delete(sync); };
  }, []);

  // Unmounting stops only speech this instance started.
  useEffect(() => () => { if (ownsSpeechRef.current) stop(); }, [stop]);

  useEffect(() => {
    const cancel = () => { if (ownsSpeechRef.current) stop(); };
    window.addEventListener("pagehide", cancel);
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && ownsSpeechRef.current) stop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [stop]);

  const speakNow = useCallback((text: string, options?: PlayOptions): Promise<SpeechPlaybackResult> => {
    const desktop = isDesktopLocalRuntime();
    const cleaned = cleanTextForTTS(text);
    if (!cleaned) {
      return Promise.resolve({ success: false, provider: desktop ? "neural" : "native", reason: "empty", language: "", languageStatus: "uncertain", languageConfidence: "low", startedAt: null, endedAt: Date.now() });
    }
    const resolution = resolveTtsRequest(cleaned, {
      ...options?.languageContext,
      sideLanguage: options?.langOverride,
    });
    const lang = resolution.language || toBCP47(normalizeLangCode(options?.langOverride || ""));
    const record = (result: SpeechPlaybackResult) => {
      if (result.reason === "cancelled" && result.startedAt === null) return;
      recordVoicePlay({
        at: Date.now(),
        original: text,
        spoken: cleaned,
        registered: options?.langOverride ?? null,
        listLanguage: options?.languageContext?.listLanguage ?? null,
        folderLanguage: options?.languageContext?.folderLanguage ?? null,
        resolved: result.language,
        source: resolution.source,
        reason: resolution.reason ?? resolution.status,
        textSignal: resolution.textSignal ? `${resolution.textSignal.code} (${resolution.textSignal.confidence})` : undefined,
        provider: result.provider,
        plan: result.plan,
        phoneVoice: result.phoneVoice,
        phoneLocale: result.phoneLocale,
        origin: !result.success ? "none" : result.provider === "native" ? "phone-voice" : result.cacheHit ? "stored" : "generated",
        segments: result.segments,
        success: result.success,
        outcome: result.reason,
        fallbackReason: result.fallbackReason,
        generationMs: result.generationMs,
        timeToPlaybackMs: result.timeToPlaybackMs,
        error: result.errorCode,
      });
    };
    if (!resolution.language || resolution.status !== "identified") {
      const result: SpeechPlaybackResult = {
        success: false,
        provider: desktop ? "neural" : "native",
        reason: "language-undetermined",
        language: lang,
        languageStatus: resolution.status,
        languageConfidence: resolution.confidence,
        startedAt: null,
        endedAt: Date.now(),
        errorCode: resolution.reason,
        diagnosticStatus: desktop ? (resolution.status === "unsupported" ? "NO_COMPATIBLE_VOICE" : "NEURAL_UNAVAILABLE") : undefined,
      };
      if (desktop && !options?.quiet) toast.info("Não consegui identificar o idioma deste texto. Corrija o idioma do card e tente de novo.");
      record(result);
      return Promise.resolve(result);
    }
    stop();
    ownsSpeechRef.current = true;
    const session = sessionRef.current;
    const mode = options?.mode ?? ((options?.rate ?? 1) <= 0.5 ? "word-by-word" : "natural");
    // Never permit a caller, stale localStorage value, or legacy component to
    // select Windows Speech in the installed desktop application.
    const engineMode: TtsEngineMode = desktop
      ? "neural-only"
      : options?.engine ?? getTtsEngineMode();
    setIsSpeaking(true);
    setActiveMode(mode);
    let neuralStatusAtPlayback: OfflineNeuralTtsStatus | null = null;
    let neuralFailureReason: string | undefined;
    const playback = (async (): Promise<SpeechPlaybackResult> => {
      let neuralStatus: OfflineNeuralTtsStatus | null = null;
      try {
        neuralStatus = engineMode === "windows" ? null : await getOfflineNeuralTtsStatus();
      } catch (error) {
        const errorCode = error instanceof Error ? error.message : "neural-status-error";
        setIsSpeaking(false);
        setActiveMode(null);
        if (desktop && !options?.quiet) toast.error("A voz neural está indisponível. Tente novamente.");
        return {
          success: false,
          provider: desktop ? "neural" : "native",
          reason: "error",
          language: lang,
          languageStatus: resolution.status,
          languageConfidence: resolution.confidence,
          startedAt: null,
          endedAt: Date.now(),
          errorCode,
          diagnosticStatus: desktop ? "NEURAL_ERROR" : undefined,
        };
      }
      neuralStatusAtPlayback = neuralStatus;
      if (sessionRef.current !== session) {
        return { success: false, provider: desktop ? "neural" : "native", reason: "cancelled", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: null, endedAt: Date.now() };
      }

      if (engineMode === "neural-only" && (!neuralStatus?.available || !neuralStatus.assetBaseUrl)) {
        setIsSpeaking(false);
        setActiveMode(null);
        if (desktop && !options?.quiet) toast.error("A voz neural está indisponível. Tente novamente.");
        return {
          success: false,
          provider: "neural",
          reason: "unsupported",
          language: lang,
          languageStatus: resolution.status,
          languageConfidence: resolution.confidence,
          startedAt: null,
          endedAt: Date.now(),
          errorCode: `neural-unavailable:${neuralStatus?.reason ?? "not-requested"}`,
          diagnosticStatus: "NEURAL_UNAVAILABLE" as const,
        };
      }

      if (neuralStatus?.available) {
        const controller = new AbortController();
        neuralAbortRef.current = controller;
        // Only a quoted phrase in another language is ever spoken with another voice (neuralAudioQueue makes the same
        // split for the background audio, so a tap finds what was prepared).
        const mixedSegments = hasQuotedSpan(cleaned)
          ? resolveTtsSegments(cleaned, { ...options?.languageContext, sideLanguage: options?.langOverride })
          : [];
        // A phone never makes a tap wait for the voice model (seconds): without the audio ready, Android's own voice
        // speaks at once and the neural audio is made in the background for the next time.
        const waitForEngine = !(desktop && isAndroidDevice());
        const neural = mixedSegments.length > 1
          ? await speakWithOfflineNeuralTtsSegments(mixedSegments.map(({ text: segmentText, language }) => ({ text: segmentText, language })), { rate: options?.rate, signal: controller.signal, waitForEngine })
          : await speakWithOfflineNeuralTts(cleaned, lang, { rate: options?.rate, signal: controller.signal, waitForEngine });
        if (neural?.errorCode === "neural-not-ready" && sessionRef.current === session) {
          const startedAt = Date.now();
          nativeVoiceActive = true;
          const outcome = await speakNativeVoice(cleaned, lang, playbackSpeechRate(Math.max(0.5, Math.min(2, options?.rate ?? 1))));
          nativeVoiceActive = false;
          const phone = lastNativeVoiceInfo();
          if (outcome !== "error") {
            setIsSpeaking(false);
            setActiveMode(null);
            if (!phoneVoiceAnnounced && !options?.quiet) {
              phoneVoiceAnnounced = true;
              toast.info("Voz do celular enquanto a voz neural desta frase é preparada.", { duration: 3000 });
            }
            return {
              success: outcome === "completed",
              provider: "native",
              reason: outcome === "completed" ? "completed" : "cancelled",
              language: lang,
              languageStatus: resolution.status,
              languageConfidence: resolution.confidence,
              startedAt,
              endedAt: Date.now(),
              fallbackReason: "neural-not-ready",
              plan: neural.plan,
              phoneVoice: phone?.voice,
              phoneLocale: phone?.locale,
            };
          }
          // No phone voice for this language (or only another language's voice): wait for the neural one, never read it
          // with the wrong accent.
          if (!options?.quiet) toast.info("A voz desta palavra está sendo preparada. Toque de novo em alguns segundos.");
          setIsSpeaking(false);
          setActiveMode(null);
          const waited: SpeechPlaybackResult = { success: false, provider: "neural", reason: "error", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: null, endedAt: Date.now(), errorCode: "neural-not-ready", fallbackReason: phone?.error ? `phone-voice-refused:${phone.error}` : "phone-voice-failed", plan: neural.plan };
          record(waited);
          return { ...waited, reason: "cancelled" };
        }
        if (neuralAbortRef.current === controller) neuralAbortRef.current = null;
        if (sessionRef.current !== session || neural?.reason === "cancelled") {
          setIsSpeaking(false);
          setActiveMode(null);
          return { success: false, provider: "neural", reason: "cancelled", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: neural?.startedAt ?? null, endedAt: Date.now(), errorCode: neural?.errorCode };
        }
        if (!neural?.success) neuralFailureReason = neural?.errorCode ?? neural?.reason ?? "neural-no-result";
        if (neural && (neural.success || engineMode === "neural-only")) {
          setIsSpeaking(false);
          setActiveMode(null);
          if (desktop && !neural.success && !options?.quiet) {
            if (neural.reason === "no-compatible-voice") toast.info("Este idioma ainda não tem uma voz neural disponível.");
            // The phrase took long to make, and the phone no longer counts the tap as permission to play. It is saved
            // now, so the next tap plays at once.
            else if (neural.errorCode?.startsWith("audio-play-rejected:NotAllowedError")) toast.info("A voz ficou pronta. Toque de novo para ouvir.");
            else toast.error("Não foi possível gerar o áudio neural. Tente novamente.");
          }
          return {
            success: neural.success,
            provider: "neural",
            reason: neural.reason,
            language: lang,
            languageStatus: resolution.status,
            languageConfidence: resolution.confidence,
            startedAt: neural.startedAt,
            endedAt: neural.endedAt,
            errorCode: neural.errorCode,
            cacheHit: neural.cacheHit,
            generationMs: neural.generationMs,
            timeToPlaybackMs: neural.timeToPlaybackMs,
            generationBreakdown: neural.generationBreakdown,
            plan: neural.plan,
            segments: mixedSegments.length > 1 ? mixedSegments.length : undefined,
            diagnosticStatus: neural.success
              ? "NEURAL_ACTIVE" as const
              : neural.reason === "no-compatible-voice" ? "NO_COMPATIBLE_VOICE" as const
                : neural.reason === "error" ? "NEURAL_ERROR" as const : "NEURAL_UNAVAILABLE" as const,
          };
        }
        const nativeVoices = typeof window !== "undefined" && window.speechSynthesis
          ? (voicesRef.current.length ? voicesRef.current : window.speechSynthesis.getVoices())
          : [];
        const nativeVoice = pickVoice(lang, nativeVoices);
        if (neural && (!nativeVoice && neural.reason !== "error")) {
          setIsSpeaking(false);
          setActiveMode(null);
          return {
            success: neural.success,
            provider: "neural",
            reason: neural.reason,
            language: lang,
            languageStatus: resolution.status,
            languageConfidence: resolution.confidence,
            startedAt: neural.startedAt,
            endedAt: neural.endedAt,
            errorCode: neural.errorCode,
            diagnosticStatus: "NEURAL_UNAVAILABLE" as const,
          };
        }
      }

      if (engineMode === "neural-only") {
        setIsSpeaking(false);
        setActiveMode(null);
        if (desktop && !options?.quiet) toast.error("A geração neural falhou. Tente novamente.");
        return {
          success: false,
          provider: "neural",
          reason: "error",
          language: lang,
          languageStatus: resolution.status,
          languageConfidence: resolution.confidence,
          startedAt: null,
          endedAt: Date.now(),
          errorCode: "neural-runtime-did-not-return-a-result",
          diagnosticStatus: "NEURAL_ERROR" as const,
        };
      }

      if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") {
        setIsSpeaking(false);
        setActiveMode(null);
        return { success: false, provider: "native", reason: "unsupported", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: null, endedAt: Date.now() };
      }

      const synth = window.speechSynthesis;
      const availableVoices = voicesRef.current.length ? voicesRef.current : synth.getVoices();
      const voice = pickVoice(lang, availableVoices);
      // Chromium can expose an empty voice inventory briefly (and some test
      // profiles never enumerate voices). Let the engine try the requested
      // locale in that state; a non-empty inventory with no match is a real
      // no-compatible-voice result.
      if (!voice && availableVoices.length > 0) {
        setIsSpeaking(false);
        setActiveMode(null);
        return {
          success: false,
          provider: "native",
          reason: "no-compatible-voice",
          language: lang,
          languageStatus: resolution.status,
          languageConfidence: resolution.confidence,
          startedAt: null,
          endedAt: Date.now(),
          errorCode: "voice-not-installed",
        };
      }

      return await new Promise<SpeechPlaybackResult>((resolve) => {
      pendingResolveRef.current = resolve;
      let startedAt: number | null = null;
      let settled = false;

      const finish = (result: SpeechPlaybackResult) => {
        if (settled || sessionRef.current !== session) return;
        settled = true;
        clearTimer();
        pendingResolveRef.current = null;
        setIsSpeaking(false);
        setActiveMode(null);
        resolve(result);
      };

      const failStart = () => {
        synth.cancel();
        finish({ success: false, provider: "native", reason: "start-timeout", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: null, endedAt: Date.now(), voiceName: voice?.name });
      };

      const markStarted = () => {
        if (startedAt === null) startedAt = Date.now();
        clearTimer();
      };

      const make = (value: string, rate: number, pitch = options?.pitch ?? 1) => {
        const utterance = new SpeechSynthesisUtterance(value);
        utterance.lang = voice?.lang || lang;
        if (voice) utterance.voice = voice;
        utterance.rate = rate;
        utterance.pitch = pitch;
        utterance.volume = 1;
        utterance.onstart = markStarted;
        return utterance;
      };

      setIsSpeaking(true);
      setActiveMode(mode);
      timerRef.current = setTimeout(failStart, options?.startTimeoutMs ?? 1800);

      if (mode === "natural") {
        const chunks = splitNaturalSpeech(cleaned);
        const playChunk = (index: number) => {
          if (sessionRef.current !== session) return;
          const utterance = make(chunks[index], options?.rate ?? 1);
          utterance.onerror = (event) => finish({ success: false, provider: "native", reason: "error", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt, endedAt: Date.now(), errorCode: event.error, voiceName: voice?.name });
          utterance.onend = () => {
            if (index < chunks.length - 1) playChunk(index + 1);
            else finish({ success: true, provider: "native", reason: "completed", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt, endedAt: Date.now(), voiceName: voice?.name });
          };
          synth.speak(utterance);
        };
        playChunk(0);
        return;
      }

      const steps = buildDidacticSpeechPlan(cleaned, lang);
      if (steps.length === 0) {
        finish({ success: false, provider: "native", reason: "empty", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt: null, endedAt: Date.now(), voiceName: voice?.name });
        return;
      }

      const playStep = (index: number) => {
        if (sessionRef.current !== session) return;
        const step = steps[index];
        const utterance = make(step.text, step.rate, step.pitch);
        utterance.onerror = (event) => finish({ success: false, provider: "native", reason: "error", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt, endedAt: Date.now(), errorCode: event.error, voiceName: voice?.name });
        utterance.onend = () => {
          if (index === steps.length - 1) {
            finish({ success: true, provider: "native", reason: "completed", language: lang, languageStatus: resolution.status, languageConfidence: resolution.confidence, startedAt, endedAt: Date.now(), voiceName: voice?.name });
            return;
          }
          timerRef.current = setTimeout(() => playStep(index + 1), step.pauseAfterMs);
        };
        synth.speak(utterance);
      };
      playStep(0);
      });
    })();
    return playback.then((result) => {
      if (sessionRef.current === session) ownsSpeechRef.current = false;
      // A card can start an entry utterance and immediately receive a manual
      // click. The older request resolves as cancelled after the newer one;
      // it must not overwrite the visible diagnostic for the current session.
      if (sessionRef.current !== session && result.reason === "cancelled") return result;
      const diagnosticStatus = result.diagnosticStatus ?? (result.provider === "neural"
        ? (result.success ? "NEURAL_ACTIVE" : result.reason === "no-compatible-voice" ? "NO_COMPATIBLE_VOICE" : result.reason === "error" ? "NEURAL_ERROR" : "NEURAL_UNAVAILABLE")
        : "WINDOWS_FALLBACK");
      const enriched = {
        ...result,
        diagnosticStatus,
        model: neuralStatusAtPlayback?.model,
        fallbackReason: result.provider === "native"
          ? neuralFailureReason ?? neuralStatusAtPlayback?.reason ?? (engineMode === "windows" ? "forced-native" : result.errorCode ?? "neural-not-used")
          : undefined,
      };
      const diagnostics = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_PITECO_TTS_DIAGNOSTICS === "1";
      if (diagnostics && typeof document !== "undefined") {
        const cache = enriched.cacheHit === undefined ? "cache=na" : `cache=${enriched.cacheHit ? "hit" : "miss"}`;
        const latency = enriched.timeToPlaybackMs === undefined ? "play=na" : `play=${enriched.timeToPlaybackMs}ms`;
        const generation = enriched.generationMs === undefined ? "gen=na" : `gen=${enriched.generationMs}ms`;
        document.title = `Piteco · TTS ${enriched.diagnosticStatus}/${enriched.reason}/${enriched.language}/${cache}/${latency}/${generation}/${enriched.fallbackReason ?? enriched.errorCode ?? "ok"}`;
      }
      (globalThis as { __PITECO_TTS_LAST_RESULT__?: SpeechPlaybackResult }).__PITECO_TTS_LAST_RESULT__ = enriched;
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("pitecoTtsDiagnostic", { detail: enriched }));
      }
      record(enriched);
      return enriched;
    });
  }, [clearTimer, stop]);

  const speak = speakNow;

  return {
    speak,
    stop,
    voicesLoaded,
    isSpeaking,
    activeMode,
    isSupported: desktopRuntime || (typeof window !== "undefined" && "speechSynthesis" in window),
  };
}
