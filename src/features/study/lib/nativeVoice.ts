/**
 * Android's own voice (the phone's text-to-speech), through the app's native plugin. Used only for a tap whose neural
 * audio is neither on this device nor in the cloud: a plain voice at once instead of the seconds the 256 MB model
 * takes to load and generate. The neural audio is made in the background for the next tap.
 */
import { invoke } from "@tauri-apps/api/core";

export type NativeVoiceOutcome = "completed" | "cancelled" | "error";

export async function speakNativeVoice(text: string, language: string, rate = 1): Promise<NativeVoiceOutcome> {
  try {
    const result = await invoke<{ state?: string }>("plugin:update-installer|speak_native", { request: { text, language, rate } });
    return result?.state === "completed" ? "completed" : result?.state === "cancelled" ? "cancelled" : "error";
  } catch {
    return "error";
  }
}

export function stopNativeVoice(): void {
  void invoke("plugin:update-installer|stop_native").catch(() => { /* nothing was playing */ });
}
