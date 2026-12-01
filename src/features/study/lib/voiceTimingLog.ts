export interface VoiceTimingEntry {
  ms: number;
  chars: number;
  audioSeconds: number;
  language: string;
  voice: string;
  steps: number;
  priority: number;
  engine?: string;
  provider?: string;
  threads?: number;
}

/** One line of the voice log. It records timings and sizes, never the phrase itself. */
export function formatVoiceTiming(entry: VoiceTimingEntry, at = new Date()): string {
  return [
    at.toISOString(),
    `ms=${Math.round(entry.ms)}`,
    `audio_s=${entry.audioSeconds.toFixed(2)}`,
    `chars=${entry.chars}`,
    `lang=${entry.language}`,
    `voice=${entry.voice}`,
    `steps=${entry.steps}`,
    `priority=${entry.priority}`,
    `engine=${entry.engine ?? "?"}`,
    `provider=${entry.provider ?? "?"}`,
    `threads=${entry.threads ?? "?"}`,
  ].join(" ");
}

/** Appends to logs\voice-timings.log in the app's data folder. A log failure never affects the voice. */
export function logVoiceTiming(entry: VoiceTimingEntry): void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  void import("@tauri-apps/api/core")
    .then(({ invoke }) => invoke("append_voice_log", { line: formatVoiceTiming(entry) }))
    .catch(() => { /* best effort */ });
}
