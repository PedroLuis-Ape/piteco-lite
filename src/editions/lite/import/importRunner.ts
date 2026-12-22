/**
 * Writes a checked plan: one list after the other, one SQLite transaction per batch, progress after each batch.
 *
 * A new folder and a new list are written in the transaction of the list's first cards, so a failure never leaves an
 * empty list or folder behind.
 *
 * Retry safety: the ids of folders, lists and cards are derived from the attempt id, so a retry of the same attempt first
 * asks the database what is already there and writes only the rest. A batch that failed was rolled back as a whole; a
 * batch that committed is never written twice. Meanings added to existing cards are compared with the card at that moment.
 */
import { insertLocalCards } from "@/local/cardWrites";
import { openLocalDatabase, withLocalTransaction, type LocalTransaction } from "@/local/database";
import { prepareLocalFolder, prepareLocalList } from "@/local/libraryRepository";
import { completeStoredHints } from "./cardMeanings";
import { listLanguages } from "./languageOptions";
import type { PlannedCard, PlannedCompletion, PlannedDestination } from "./importPlan";

export type RunnerDestination = Pick<
  PlannedDestination,
  "key" | "folderKey" | "folderId" | "folderTitle" | "listId" | "listTitle" | "langA" | "langB" | "setLanguages" | "cards" | "completions"
>;

export interface RunImportOptions {
  ownerId: string;
  institutionId: string | null;
  destinations: readonly RunnerDestination[];
  /** A UUID created once per confirmed import and kept for retries. */
  attemptId: string;
  batchSize?: number;
  onProgress?: (done: number, total: number) => void;
}

export interface ListOutcome {
  /** PlannedDestination.key */
  key: string;
  listId: string;
  listTitle: string;
  folderTitle: string;
  /** Cards of this attempt that are in the list, written now or by an earlier try. */
  saved: number;
  total: number;
  /** Meanings that are in the list because of this attempt. */
  glossaryLinks: number;
}

export interface RunImportResult {
  imported: number;
  /** Of the imported cards, how many an earlier try had already written. */
  alreadySaved: number;
  glossaryLinks: number;
  lists: ListOutcome[];
}

export class ImportRunError extends Error {
  /** Cards of this attempt that are safely in the library (earlier tries + batches committed before the failure). */
  readonly saved: number;
  constructor(message: string, readonly lists: ListOutcome[], readonly cause?: unknown) {
    super(message);
    this.name = "ImportRunError";
    this.saved = lists.reduce((sum, list) => sum + list.saved, 0);
  }
}

export const IMPORT_BATCH_SIZE = 250;

/** attemptId is a UUID; the last 12 hex digits are replaced by the card's key, which keeps the id a valid UUID. */
export function cardIdFor(attemptId: string, key: number): string {
  const head = attemptId.replace(/-/g, "").slice(0, 20);
  const hex = `${head}${key.toString(16).padStart(12, "0")}`;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

// Keys of cards are positions in the file, far below these.
const LIST_KEYS = 0xe00000000000;
const FOLDER_KEYS = 0xf00000000000;

/** The ids of this attempt that a table already has, deleted rows included: a card deleted meanwhile does not come back. */
async function committedIds(table: "folders" | "lists" | "flashcards", attemptId: string): Promise<Set<string>> {
  const db = await openLocalDatabase();
  const prefix = cardIdFor(attemptId, 0).slice(0, 24);
  const rows = await db.select<Array<{ id: string }>>(`SELECT id FROM ${table} WHERE id >= $1 AND id < $2`, [prefix, `${prefix}g`]);
  return new Set(rows.map((row) => row.id));
}

function batchesOf<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let from = 0; from < items.length; from += size) batches.push(items.slice(from, from + size));
  return batches;
}

async function writeCompletions(tx: LocalTransaction, ownerId: string, batch: readonly PlannedCompletion[], stored: ReadonlyMap<string, string | null>) {
  for (const { cardId, hints } of batch) {
    const before = stored.get(cardId) ?? null;
    const { json } = completeStoredHints(before, hints);
    if (!json) continue;
    // `IS $4`: a card edited after it was read is left as the student wrote it.
    await tx.execute(
      "UPDATE flashcards SET word_hints_json = $1, updated_at = datetime('now') WHERE owner_id = $2 AND id = $3 AND deleted_at IS NULL AND word_hints_json IS $4",
      [json, ownerId, cardId, before],
    );
  }
}

async function readStoredHints(cardIds: readonly string[]): Promise<Map<string, string | null>> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ id: string; word_hints_json: string | null }>>(
    `SELECT id, word_hints_json FROM flashcards WHERE id IN (${cardIds.map((_, i) => `$${i + 1}`).join(", ")})`,
    [...cardIds],
  );
  return new Map(rows.map((row) => [row.id, row.word_hints_json]));
}

const linksOf = (items: ReadonlyArray<Pick<PlannedCard, "hints">>) => items.reduce((sum, item) => sum + item.hints.length, 0);

export async function runImport(options: RunImportOptions): Promise<RunImportResult> {
  const { ownerId, institutionId, attemptId, onProgress } = options;
  const batchSize = Math.max(1, options.batchSize ?? IMPORT_BATCH_SIZE);
  const destinations = options.destinations.filter((d) => d.cards.length > 0 || d.completions.length > 0);
  const total = destinations.reduce((sum, d) => sum + d.cards.length + d.completions.length, 0);

  let folders: Set<string>;
  let lists: Set<string>;
  let cards: Set<string>;
  try {
    [folders, lists, cards] = [await committedIds("folders", attemptId), await committedIds("lists", attemptId), await committedIds("flashcards", attemptId)];
  } catch (error) {
    throw new ImportRunError("Não consegui conferir o que já foi salvo.", [], error);
  }

  const newFolderKeys = [...new Set(destinations.filter((d) => !d.folderId).map((d) => d.folderKey))];
  const work = destinations.map((destination, index) => {
    const pending = destination.cards.filter((card) => !cards.has(cardIdFor(attemptId, card.key)));
    const written = destination.cards.filter((card) => cards.has(cardIdFor(attemptId, card.key)));
    const outcome: ListOutcome = {
      key: destination.key,
      listId: destination.listId ?? cardIdFor(attemptId, LIST_KEYS + index),
      listTitle: destination.listTitle,
      folderTitle: destination.folderTitle,
      saved: written.length,
      total: destination.cards.length,
      glossaryLinks: linksOf(written),
    };
    const folderId = destination.folderId ?? cardIdFor(attemptId, FOLDER_KEYS + newFolderKeys.indexOf(destination.folderKey));
    return { destination, pending, outcome, folderId };
  });
  const outcomes = work.map((item) => item.outcome);
  const alreadySaved = outcomes.reduce((sum, outcome) => sum + outcome.saved, 0);
  let done = alreadySaved;
  onProgress?.(done, total);

  // Runs one batch and lets the screen paint the progress bar before the next one.
  const step = async (size: number, write: (tx: LocalTransaction) => Promise<void>) => {
    await withLocalTransaction(write);
    done += size;
    onProgress?.(done, total);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  };

  try {
    for (const { destination, pending, outcome, folderId } of work) {
      const { listId } = outcome;
      const languages = listLanguages(destination.langA, destination.langB);
      const createFolder = !destination.folderId && !folders.has(folderId)
        ? await prepareLocalFolder({ owner_id: ownerId, title: destination.folderTitle, institution_id: institutionId ?? undefined }, folderId)
        : null;
      const createList = !destination.listId && !lists.has(listId)
        ? await prepareLocalList({
            owner_id: ownerId, title: destination.listTitle, folder_id: folderId, institution_id: institutionId,
            ...languages,
          }, listId)
        : null;
      let first = true;
      const prepareList = async (tx: LocalTransaction) => {
        if (!first) return;
        if (createFolder) await tx.execute(createFolder.query, createFolder.values);
        if (createList) await tx.execute(createList.query, createList.values);
        if (destination.listId && destination.setLanguages) {
          await tx.execute(
            "UPDATE lists SET lang_a = $1, lang_b = $2, updated_at = datetime('now') WHERE owner_id = $3 AND id = $4 AND deleted_at IS NULL",
            [languages.lang_a, languages.lang_b, ownerId, listId],
          );
        }
      };

      for (const batch of batchesOf(pending, batchSize)) {
        await step(batch.length, async (tx) => {
          await prepareList(tx);
          await insertLocalCards(tx, batch.map((card) => ({
            id: cardIdFor(attemptId, card.key),
            list_id: listId,
            owner_id: ownerId,
            term: card.front,
            translation: card.back,
            word_hints_json: card.hints.length ? JSON.stringify(card.hints) : null,
          })));
        });
        first = false;
        folders.add(folderId);
        outcome.saved += batch.length;
        outcome.glossaryLinks += linksOf(batch);
      }
      for (const batch of batchesOf(destination.completions, batchSize)) {
        const stored = await readStoredHints(batch.map((completion) => completion.cardId));
        await step(batch.length, async (tx) => {
          await prepareList(tx);
          await writeCompletions(tx, ownerId, batch, stored);
        });
        first = false;
        outcome.glossaryLinks += linksOf(batch);
      }
    }
  } catch (error) {
    throw new ImportRunError("Não foi possível salvar todos os flashcards.", outcomes, error);
  }
  return {
    imported: outcomes.reduce((sum, outcome) => sum + outcome.saved, 0),
    alreadySaved,
    glossaryLinks: outcomes.reduce((sum, outcome) => sum + outcome.glossaryLinks, 0),
    lists: outcomes,
  };
}
