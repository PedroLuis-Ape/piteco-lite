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
  /** For each duplicate, the stored card it repeats ("list") or the entry it repeats ("input"). */
  sameAs: Map<number, { storedId?: string; entryId?: number }>;
  /** Cards whose front already exists with another back. They are not skipped; the student may want both meanings. */
  sameFront: Set<number>;
}

export function findDuplicates(cards: readonly StoredCard[], existing: ReadonlyArray<{ id?: string; term: string; translation: string }>): DuplicateReport {
  const seenPairs = new Map<string, number>();
  const seenFronts = new Set<string>();
  const inList = new Map<string, string | undefined>();
  for (const card of existing) {
    const key = pairKey(card.term, card.translation);
    if (!inList.has(key)) inList.set(key, card.id);
    seenFronts.add(normalizeCardText(card.term));
  }
  const duplicates = new Map<number, DuplicateKind>();
  const sameAs: DuplicateReport["sameAs"] = new Map();
  const sameFront = new Set<number>();
  for (const card of cards) {
    const key = pairKey(card.front, card.back);
    const front = normalizeCardText(card.front);
    if (inList.has(key)) {
      duplicates.set(card.id, "list");
      sameAs.set(card.id, { storedId: inList.get(key) });
    } else if (seenPairs.has(key)) {
      duplicates.set(card.id, "input");
      sameAs.set(card.id, { entryId: seenPairs.get(key) });
    } else {
      if (seenFronts.has(front)) sameFront.add(card.id);
      seenPairs.set(key, card.id);
    }
    seenFronts.add(front);
  }
  return { duplicates, sameAs, sameFront };
}
