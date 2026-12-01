/** Reads the Lite importer needs and the local repositories do not have in one call. */
import { openLocalDatabase } from "@/local/database";

export interface ImportListOption {
  id: string;
  title: string;
  folderId: string | null;
  folderTitle: string | null;
  langA: string | null;
  langB: string | null;
}

export interface ImportFolderOption {
  id: string;
  title: string;
}

/** Every list of the student's library (the Lite has one library), not the Reforço helper lists. */
export async function listImportDestinations(ownerId: string): Promise<{ lists: ImportListOption[]; folders: ImportFolderOption[] }> {
  const db = await openLocalDatabase();
  const lists = await db.select<Array<{ id: string; title: string; folder_id: string | null; folder_title: string | null; lang_a: string | null; lang_b: string | null }>>(
    `SELECT l.id, l.title, l.folder_id, f.title AS folder_title, l.lang_a, l.lang_b
       FROM lists l LEFT JOIN folders f ON f.id = l.folder_id
      WHERE l.owner_id = $1 AND l.deleted_at IS NULL AND l.system_kind IS NULL
      ORDER BY f.title COLLATE NOCASE, l.title COLLATE NOCASE`,
    [ownerId],
  );
  const folders = await db.select<ImportFolderOption[]>(
    "SELECT id, title FROM folders WHERE owner_id = $1 AND deleted_at IS NULL AND system_kind IS NULL ORDER BY title COLLATE NOCASE",
    [ownerId],
  );
  return {
    lists: lists.map((l) => ({ id: l.id, title: l.title, folderId: l.folder_id, folderTitle: l.folder_title, langA: l.lang_a, langB: l.lang_b })),
    folders,
  };
}

/** Front and back of every live card of a list, to find what the paste repeats. */
export async function listExistingPairs(ownerId: string, listId: string): Promise<Array<{ term: string; translation: string }>> {
  const db = await openLocalDatabase();
  return db.select<Array<{ term: string; translation: string }>>(
    "SELECT term, translation FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL",
    [ownerId, listId],
  );
}
