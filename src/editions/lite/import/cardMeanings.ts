/** Puts the meanings of an import into the word hints of a card, without touching what the card already has. */
import { parseWordHints, type WordHint } from "@/features/study/lib/wordHints";
import { normalizeCardText } from "./duplicates";
import type { GlossaryPair } from "./glossarySyntax";

const sideOf = (hint: Pick<WordHint, "side">) => hint.side ?? "A";
const expressionKey = (hint: WordHint) => `${sideOf(hint)}\u0001${normalizeCardText(hint.text)}`;
const meaningKey = (hint: WordHint) => `${expressionKey(hint)}\u0001${normalizeCardText(hint.translation)}`;

/** The stored form of a pair. The side follows the text, so it changes when the sides are stored inverted. */
export function hintFromPair(pair: Pick<GlossaryPair, "of" | "text" | "translation" | "note">, swapped: boolean): WordHint {
  return {
    text: pair.text,
    translation: pair.translation,
    ...(pair.note ? { note: pair.note } : {}),
    side: (pair.of === "left") === swapped ? "B" : "A",
    scope: "contextual",
  };
}

/** Meanings of `incoming` that `hints` does not have yet, without repeats. */
export function newMeanings(hints: readonly WordHint[], incoming: readonly WordHint[]): WordHint[] {
  const seen = new Set(hints.map(meaningKey));
  return incoming.filter((hint) => {
    const key = meaningKey(hint);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface HintCompletion {
  /** What goes into the card. */
  add: WordHint[];
  /** Meanings left out because the card already explains that word in another way: the student's text wins. */
  keptStudentText: WordHint[];
  /** The new content of `word_hints_json`, or null when nothing changes. */
  json: string | null;
}

export function completeStoredHints(storedJson: string | null | undefined, incoming: readonly WordHint[]): HintCompletion {
  let stored: unknown[] = [];
  if (storedJson?.trim()) {
    try {
      const parsed: unknown = JSON.parse(storedJson);
      if (Array.isArray(parsed)) stored = parsed;
      else return { add: [], keptStudentText: [...incoming], json: null };
    } catch {
      // Unreadable content belongs to the student too: it is not replaced.
      return { add: [], keptStudentText: [...incoming], json: null };
    }
  }
  const hints = parseWordHints(stored);
  const explained = new Set(hints.map(expressionKey));
  const fresh = newMeanings(hints, incoming);
  const add = fresh.filter((hint) => !explained.has(expressionKey(hint)));
  return {
    add,
    keptStudentText: fresh.filter((hint) => explained.has(expressionKey(hint))),
    json: add.length ? JSON.stringify([...stored, ...add]) : null,
  };
}
