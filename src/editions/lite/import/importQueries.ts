/** Reads the Lite importer needs and the local repositories do not have in one call. */
import { openLocalDatabase } from "@/local/database";
import type { ExistingCard } from "./importPlan";

export interface ImportListOption {
  id: string;
  title: string;
  folderId: string | null;
  folderTitle: string | null;
  langA: string | null;
  langB: string | null;
  cardCount: number;
}

export interface ImportFolderOption {
  id: string;
  title: string;
  /** The folder it is inside of, to tell two folders with the same title apart. */
  parentTitle: string | null;
  listCount: number;
}

/** Every list of the student's library (the Lite has one library), not the Reforço helper lists. */
export async function listImportDestinations(ownerId: string): Promise<{ lists: ImportListOption[]; folders: ImportFolderOption[] }> {
  const db = await openLocalDatabase();
  const lists = await db.select<Array<{ id: string; title: string; folder_id: string | null; folder_title: string | null; lang_a: string | null; lang_b: string | null; card_count: number }>>(
    `SELECT l.id, l.title, l.folder_id, f.title AS folder_title, l.lang_a, l.lang_b,
            (SELECT COUNT(*) FROM flashcards c WHERE c.list_id = l.id AND c.deleted_at IS NULL) AS card_count
       FROM lists l LEFT JOIN folders f ON f.id = l.folder_id
      WHERE l.owner_id = $1 AND l.deleted_at IS NULL AND l.system_kind IS NULL
      ORDER BY f.title COLLATE NOCASE, l.title COLLATE NOCASE`,
    [ownerId],
  );
  const folders = await db.select<Array<{ id: string; title: string; parent_title: string | null; list_count: number }>>(
    `SELECT f.id, f.title, p.title AS parent_title,
            (SELECT COUNT(*) FROM lists l WHERE l.folder_id = f.id AND l.deleted_at IS NULL) AS list_count
       FROM folders f LEFT JOIN folders p ON p.id = f.parent_id AND p.deleted_at IS NULL
      WHERE f.owner_id = $1 AND f.deleted_at IS NULL AND f.system_kind IS NULL ORDER BY f.title COLLATE NOCASE`,
    [ownerId],
  );
  return {
    lists: lists.map((l) => ({ id: l.id, title: l.title, folderId: l.folder_id, folderTitle: l.folder_title, langA: l.lang_a, langB: l.lang_b, cardCount: Number(l.card_count) })),
    folders: folders.map((f) => ({ id: f.id, title: f.title, parentTitle: f.parent_title, listCount: Number(f.list_count) })),
  };
}

/** Every live card of a list, to find what the import repeats and which meanings are missing. */
export async function listExistingCards(ownerId: string, listId: string): Promise<ExistingCard[]> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ id: string; term: string; translation: string; word_hints_json: string | null }>>(
    "SELECT id, term, translation, word_hints_json FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL ORDER BY rowid",
    [ownerId, listId],
  );
  return rows.map((row) => ({ id: row.id, term: row.term, translation: row.translation, wordHintsJson: row.word_hints_json }));
}
