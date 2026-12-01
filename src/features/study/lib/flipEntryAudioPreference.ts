/**
 * @deprecated Não há mais espera artificial antes do áudio de entrada do Flip.
 * Mantido em 0 apenas para compatibilidade de importações antigas.
 */
export const FLIP_ENTRY_AUDIO_DELAY_MS = 0;

const STORAGE_KEY = "ape:study:flip-entry-audio:v1";
const KNOWLEDGE_STORAGE_KEY = "ape:study:flip-entry-audio:knowledge:v1";

/** Knowledge lists only speak when asked: reading every question aloud is a choice there, not the default. */
export type FlipEntryAudioKind = "language" | "knowledge";

const keyOf = (kind: FlipEntryAudioKind) => (kind === "knowledge" ? KNOWLEDGE_STORAGE_KEY : STORAGE_KEY);

export function readFlipEntryAudioPreference(kind: FlipEntryAudioKind = "language"): boolean {
  const fallback = kind === "language";
  if (typeof window === "undefined") return fallback;

  try {
    const stored = window.localStorage.getItem(keyOf(kind));
    if (stored === null) return fallback;
    return stored === "true";
  } catch {
    return fallback;
  }
}

export function writeFlipEntryAudioPreference(enabled: boolean, kind: FlipEntryAudioKind = "language"): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(keyOf(kind), String(enabled));
  } catch {
    // Storage can be unavailable in private/restricted browser contexts.
  }
}
