/**
 * "Minhas listas": the folder a Lite list goes to when the student does not pick one.
 *
 * The shared library screens show lists inside folders, so a list without a folder would be invisible in the
 * Biblioteca. The importer files new lists here, and the library gate moves any list left without a folder (for
 * example from an older Lite) into it. Nothing is deleted or renamed.
 */
import { openLocalDatabase } from "@/local/database";
import { createLocalFolder } from "@/local/libraryRepository";

export const DEFAULT_FOLDER_TITLE = "Minhas listas";

export async function ensureDefaultFolder(ownerId: string, institutionId: string | null): Promise<string> {
  const database = await openLocalDatabase();
  const rows = await database.select<{ id: string }[]>(
    "SELECT id FROM folders WHERE owner_id = $1 AND title = $2 AND parent_id IS NULL AND deleted_at IS NULL AND (institution_id = $3 OR ($3 IS NULL AND institution_id IS NULL)) ORDER BY created_at LIMIT 1",
    [ownerId, DEFAULT_FOLDER_TITLE, institutionId],
  );
  if (rows[0]?.id) return rows[0].id;
  return createLocalFolder({ owner_id: ownerId, title: DEFAULT_FOLDER_TITLE, institution_id: institutionId ?? undefined });
}

/** Moves lists that have no folder into "Minhas listas". Returns how many moved. */
export async function adoptLooseLists(ownerId: string, institutionId: string): Promise<number> {
  const database = await openLocalDatabase();
  const loose = await database.select<{ n: number }[]>(
    "SELECT COUNT(*) AS n FROM lists WHERE owner_id = $1 AND folder_id IS NULL AND deleted_at IS NULL AND (system_kind IS NULL OR system_kind = '')",
    [ownerId],
  );
  if (!loose[0]?.n) return 0;
  const folderId = await ensureDefaultFolder(ownerId, institutionId);
  const result = await database.execute(
    "UPDATE lists SET folder_id = $1, institution_id = COALESCE(institution_id, $2) WHERE owner_id = $3 AND folder_id IS NULL AND deleted_at IS NULL AND (system_kind IS NULL OR system_kind = '')",
    [folderId, institutionId, ownerId],
  );
  return result.rowsAffected ?? 0;
}
