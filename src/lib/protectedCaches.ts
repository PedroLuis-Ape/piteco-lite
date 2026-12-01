/**
 * Browser caches that belong to the app and must survive every cleanup.
 *
 * The boot cleanups were written for the web product's old service workers and delete EVERY cache once per build.
 * In the Windows edition that cache is where the generated voice lives: each install threw away every audio the
 * background queue had spent hours making. Anything that clears caches has to leave these alone.
 */
export const NEURAL_TTS_CACHE_PREFIX = "piteco-neural-tts";

const PROTECTED_PREFIXES = [NEURAL_TTS_CACHE_PREFIX] as const;

export function isProtectedCache(name: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/** The caches a cleanup may delete. */
export function removableCaches(names: readonly string[]): string[] {
  return names.filter((name) => !isProtectedCache(name));
}
