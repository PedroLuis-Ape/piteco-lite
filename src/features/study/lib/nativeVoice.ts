/**
 * Android's own voice (the phone's text-to-speech), through the app's native plugin. Used only for a tap whose neural
 * audio is neither on this device nor in the cloud: a plain voice at once instead of the seconds the 256 MB model
 * takes to load and generate. The neural audio is made in the background for the next tap.
 */
import { invoke } from "@tauri-apps/api/core";

export type NativeVoiceOutcome = "completed" | "cancelled" | "error";

/** The phone's voice the last phrase used, or why it was not spoken ("language-unavailable", "language-mismatch:pt-BR"). */
export interface NativeVoiceInfo {
  voice?: string;
  locale?: string;
  error?: string;
}

let lastInfo: NativeVoiceInfo | null = null;

export function lastNativeVoiceInfo(): NativeVoiceInfo | null {
  return lastInfo;
}

/**
 * Speaks with the phone's voice of this language. Android refuses (and this resolves to "error") when the phone has no
 * voice for it or would read it with another language's voice: the app then waits for the neural audio instead.
 */
export async function speakNativeVoice(text: string, language: string, rate = 1): Promise<NativeVoiceOutcome> {
  lastInfo = null;
  try {
    const result = await invoke<{ state?: string; voice?: string; locale?: string }>("plugin:update-installer|speak_native", { request: { text, language, rate } });
    lastInfo = { voice: result?.voice || undefined, locale: result?.locale || undefined };
    return result?.state === "completed" ? "completed" : result?.state === "cancelled" ? "cancelled" : "error";
  } catch (error) {
    lastInfo = { error: error instanceof Error ? error.message : String(error) };
    return "error";
  }
}

export function stopNativeVoice(): void {
  void invoke("plugin:update-installer|stop_native").catch(() => { /* nothing was playing */ });
}
