/**
 * Duplicate detection for the importer, and the orientation (which side the text before the slash is stored on).
 * Two cards are the same when front and back match after trimming, collapsing spaces and ignoring case.
 */
import type { ParsedEntry } from "./parseSimpleCards";

export interface StoredCard {
  /** ParsedEntry.id */
  id: number;
  line: number;
  front: string;
  back: string;
}

/** Orientation: swapped=false stores the text before the slash as the front (side A). */
export function toStoredCard(entry: Pick<ParsedEntry, "id" | "line" | "left" | "right">, swapped: boolean): StoredCard {
  return swapped
    ? { id: entry.id, line: entry.line, front: entry.right, back: entry.left }
    : { id: entry.id, line: entry.line, front: entry.left, back: entry.right };
}

export function normalizeCardText(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
}

const pairKey = (front: string, back: string) => `${normalizeCardText(front)}\u0001${normalizeCardText(back)}`;

export type DuplicateKind = "input" | "list";

export interface DuplicateReport {
  /** Cards that repeat an earlier line of the input ("input") or a card already in the list ("list"). */
  duplicates: Map<number, DuplicateKind>;
  /** Cards whose front already exists with another back. They are not skipped; the student may want both meanings. */
  sameFront: Set<number>;
}

export function findDuplicates(cards: readonly StoredCard[], existing: ReadonlyArray<{ term: string; translation: string }>): DuplicateReport {
  const seenPairs = new Set<string>();
  const seenFronts = new Set<string>();
  const inList = new Set<string>();
  for (const card of existing) {
    inList.add(pairKey(card.term, card.translation));
    seenFronts.add(normalizeCardText(card.term));
  }
  const duplicates = new Map<number, DuplicateKind>();
  const sameFront = new Set<number>();
  for (const card of cards) {
    const key = pairKey(card.front, card.back);
    const front = normalizeCardText(card.front);
    if (inList.has(key)) duplicates.set(card.id, "list");
    else if (seenPairs.has(key)) duplicates.set(card.id, "input");
    else if (seenFronts.has(front)) sameFront.add(card.id);
    seenPairs.add(key);
    seenFronts.add(front);
  }
  return { duplicates, sameFront };
}
