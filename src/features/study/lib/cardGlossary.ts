/**
 * The light glossary of a card: the word and expression meanings stored in the card itself (`word_hints`), read
 * offline. Nothing here looks at a folder, list or global glossary.
 *
 * Unlike the layered glossary of the Personal edition, the text is cut into pieces that never overlap and the longest
 * expression wins: in "I give up", "give up" is one piece, and "give" is only listed inside it.
 */
import {
  definitionsFromMergedHints,
  definitionsFromWordHints,
  resolveHintMatches,
  type LayeredHintMatch,
} from "./glossaryLayers";
import { splitGlossaryAlternatives, type MergedHint } from "./glossaryMerge";
import { parseWordHints } from "./wordHints";

export interface CardGlossaryMeaning {
  text: string;
  note?: string;
}

export interface CardGlossaryEntry {
  /** The word or expression, as the glossary has it. */
  text: string;
  meanings: CardGlossaryMeaning[];
}

export interface CardGlossarySegment {
  value: string;
  startIndex: number;
  endIndex: number;
  /** Empty for plain text. The first entry is the piece itself; the others are shorter entries inside it. */
  entries: CardGlossaryEntry[];
}

const normalize = (value: string) =>
  value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

function addEntry(entries: CardGlossaryEntry[], match: LayeredHintMatch) {
  const text = match.expression ?? match.text;
  let entry = entries.find((candidate) => normalize(candidate.text) === normalize(text));
  if (!entry) {
    entry = { text, meanings: [] };
    entries.push(entry);
  }
  for (const translation of match.translations) {
    if (!entry.meanings.some((meaning) => normalize(meaning.text) === normalize(translation.text))) {
      entry.meanings.push({ text: translation.text, note: translation.note });
    }
  }
}

/** The hints that belong to one side of the card. A hint with no side is of the front (the legacy default). */
export function cardHintsOfSide(raw: unknown, side: "A" | "B") {
  return parseWordHints(raw).filter((hint) => (hint.side ?? "A") === side);
}

export function segmentCardGlossary(
  text: string,
  source: { mergedHints?: MergedHint[]; wordHints?: unknown; side: "A" | "B" },
): CardGlossarySegment[] {
  const plain = [{ value: text, startIndex: 0, endIndex: text.length, entries: [] }];
  if (!text) return plain;
  const definitions = source.mergedHints
    ? definitionsFromMergedHints(source.mergedHints)
    : definitionsFromWordHints(cardHintsOfSide(source.wordHints, source.side));
  if (definitions.length === 0) return plain;

  // Longest first: an expression takes its place before the words inside it are looked at.
  const taken: Array<{ startIndex: number; endIndex: number; entries: CardGlossaryEntry[] }> = [];
  for (const match of resolveHintMatches(text, definitions)) {
    const owner = taken.find((piece) => match.startIndex < piece.endIndex && match.endIndex > piece.startIndex);
    const piece = owner ?? { startIndex: match.startIndex, endIndex: match.endIndex, entries: [] };
    if (!owner) taken.push(piece);
    addEntry(piece.entries, match);
  }
  if (taken.length === 0) return plain;

  const segments: CardGlossarySegment[] = [];
  let cursor = 0;
  for (const piece of taken.sort((a, b) => a.startIndex - b.startIndex)) {
    if (piece.startIndex > cursor) {
      segments.push({ value: text.slice(cursor, piece.startIndex), startIndex: cursor, endIndex: piece.startIndex, entries: [] });
    }
    segments.push({ ...piece, value: text.slice(piece.startIndex, piece.endIndex) });
    cursor = piece.endIndex;
  }
  if (cursor < text.length) segments.push({ value: text.slice(cursor), startIndex: cursor, endIndex: text.length, entries: [] });
  return segments;
}

/** Whether a meaning is the whole answer of the card, so showing it before the answer would give the answer away. */
export function meaningGivesAnswer(meaning: string, answer: string | null | undefined): boolean {
  const target = normalize(answer ?? "");
  if (!target) return false;
  return normalize(meaning) === target || splitGlossaryAlternatives(meaning).some((part) => normalize(part) === target);
}
