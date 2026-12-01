export type TtsEngineMode = "auto" | "neural-only" | "windows";

export const TTS_ENGINE_MODE_KEY = "piteco.tts.engine-mode";
const TTS_ENGINE_MODE_EVENT = "pitecoTtsEngineModeChanged";

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    // Sandboxed/test WebViews may expose window without a usable storage area.
    return null;
  }
}

export function getTtsEngineMode(): TtsEngineMode {
  // The Windows/Tauri build is deliberately neural-only.  Keep the setting
  // available for browser QA, but never allow a desktop session to opt into
  // the legacy Web Speech provider.
  if (typeof window === "undefined") return "auto";
  if ("__TAURI_INTERNALS__" in window) return "neural-only";
  const value = getBrowserStorage()?.getItem(TTS_ENGINE_MODE_KEY);
  return value === "neural-only" || value === "windows" ? value : "auto";
}

export function setTtsEngineMode(mode: TtsEngineMode): void {
  if (typeof window === "undefined") return;
  if ("__TAURI_INTERNALS__" in window) mode = "neural-only";
  const storage = getBrowserStorage();
  if (mode === "auto") storage?.removeItem(TTS_ENGINE_MODE_KEY);
  else storage?.setItem(TTS_ENGINE_MODE_KEY, mode);
  if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent(TTS_ENGINE_MODE_EVENT, { detail: mode }));
  }
}

export function subscribeTtsEngineMode(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = () => listener();
  window.addEventListener(TTS_ENGINE_MODE_EVENT, handler);
  return () => window.removeEventListener(TTS_ENGINE_MODE_EVENT, handler);
}

export type TtsDiagnosticStatus =
  | "NEURAL_ACTIVE"
  | "WINDOWS_FALLBACK"
  | "NEURAL_UNAVAILABLE"
  | "NEURAL_ERROR"
  | "NO_COMPATIBLE_VOICE";
