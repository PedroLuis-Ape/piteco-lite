/**
 * Writes the checked cards into a list. One SQLite transaction per batch, progress after each batch.
 *
 * Retry safety: card ids are derived from an attempt id (`attemptId` + position), so a retry of the same attempt first
 * asks the database which of those ids already exist and writes only the rest. A batch that failed was rolled back as a
 * whole; a batch that committed is never written twice.
 */
import { insertLocalCard } from "@/local/cardWrites";
import { openLocalDatabase, withLocalTransaction } from "@/local/database";

export interface RunnerCard {
  /** Position of the card in the attempt; with attemptId it gives the card its id. */
  key: number;
  front: string;
  back: string;
}

export interface RunImportOptions {
  ownerId: string;
  listId: string;
  cards: readonly RunnerCard[];
  /** A UUID created once per confirmed import and kept for retries. */
  attemptId: string;
  batchSize?: number;
  onProgress?: (done: number, total: number) => void;
}

export interface RunImportResult {
  /** Cards now in the list from this attempt (written now or by an earlier try). */
  imported: number;
  /** Of those, how many an earlier try had already written. */
  alreadySaved: number;
}

export class ImportRunError extends Error {
  /** Cards of this attempt that are safely in the list (earlier tries + batches committed before the failure). */
  readonly saved: number;
  constructor(message: string, saved: number, readonly cause?: unknown) {
    super(message);
    this.name = "ImportRunError";
    this.saved = saved;
  }
}

export const IMPORT_BATCH_SIZE = 250;

/** attemptId is a UUID; the last 12 hex digits are replaced by the card's key, which keeps the id a valid UUID. */
export function cardIdFor(attemptId: string, key: number): string {
  const head = attemptId.replace(/-/g, "").slice(0, 20);
  const hex = `${head}${key.toString(16).padStart(12, "0")}`;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function idPrefix(attemptId: string): string {
  const id = cardIdFor(attemptId, 0);
  return id.slice(0, 24);
}

async function committedKeys(listId: string, attemptId: string): Promise<Set<string>> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ id: string }>>(
    "SELECT id FROM flashcards WHERE list_id = $1 AND id LIKE $2",
    [listId, `${idPrefix(attemptId)}%`],
  );
  return new Set(rows.map((r) => r.id));
}

export async function runImport(options: RunImportOptions): Promise<RunImportResult> {
  const { ownerId, listId, cards, attemptId, onProgress } = options;
  const batchSize = Math.max(1, options.batchSize ?? IMPORT_BATCH_SIZE);
  const total = cards.length;
  let existing: Set<string>;
  try {
    existing = await committedKeys(listId, attemptId);
  } catch (error) {
    throw new ImportRunError("Não consegui conferir o que já foi salvo.", 0, error);
  }
  const alreadySaved = cards.filter((c) => existing.has(cardIdFor(attemptId, c.key))).length;
  const pending = cards.filter((c) => !existing.has(cardIdFor(attemptId, c.key)));
  let saved = alreadySaved;
  onProgress?.(saved, total);
  for (let from = 0; from < pending.length; from += batchSize) {
    const batch = pending.slice(from, from + batchSize);
    try {
      await withLocalTransaction(async (tx) => {
        for (const card of batch) {
          await insertLocalCard(tx, {
            id: cardIdFor(attemptId, card.key),
            list_id: listId,
            owner_id: ownerId,
            term: card.front,
            translation: card.back,
          });
        }
      });
    } catch (error) {
      throw new ImportRunError("Não foi possível salvar todos os flashcards.", saved, error);
    }
    saved += batch.length;
    onProgress?.(saved, total);
    // Lets the screen paint the progress bar between batches.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return { imported: saved, alreadySaved };
}
