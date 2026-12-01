/**
 * Where the neural voice is, step by step, with timestamps (ms since the page started).
 * Kept on `window.__PITECO_TTS_TRACE__` (capped) so a stuck preparation can be read from the
 * installed app by QA instead of guessed at. Diagnostic only; nothing depends on it.
 */
export interface TtsTraceEntry { at: number; name: string; detail?: Record<string, unknown> }

const LIMIT = 120;

export function ttsTrace(name: string, detail?: Record<string, unknown>): void {
  try {
    const target = globalThis as unknown as { __PITECO_TTS_TRACE__?: TtsTraceEntry[] };
    const trace = (target.__PITECO_TTS_TRACE__ ??= []);
    if (trace.length < LIMIT) trace.push({ at: Math.round(performance.now()), name, detail });
  } catch {
    /* diagnostics must never break the voice */
  }
}
