/**
 * Where "Ver de novo" (Ajustes > Tutoriais) takes the student for a tour that needs real content: a folder, a list
 * with cards. It reads the student's own library; it never creates anything. With nothing to show it answers null
 * and Ajustes says what to create first.
 */
import { openLocalDatabase } from "@/local";
import { LITE_OWNER_ID } from "../liteLibrary";

async function firstId(sql: string): Promise<string | null> {
  try {
    const db = await openLocalDatabase();
    const rows = await db.select<{ id: string }[]>(sql, [LITE_OWNER_ID]);
    return rows[0]?.id ?? null;
  } catch {
    return null;
  }
}

/** A folder to open, preferring the one with the most lists. */
export async function firstFolderPath(): Promise<string | null> {
  const id = await firstId(
    "SELECT folders.id AS id FROM folders WHERE folders.owner_id = $1 AND folders.deleted_at IS NULL "
    + "ORDER BY (SELECT COUNT(*) FROM lists WHERE lists.folder_id = folders.id AND lists.deleted_at IS NULL) DESC LIMIT 1",
  );
  return id ? `/folder/${id}` : null;
}

/** A list to open (preferring the one with the most cards), with an optional suffix such as "/games" or "/study". */
export async function firstListPath(suffix = ""): Promise<string | null> {
  const id = await firstId(
    "SELECT lists.id AS id FROM lists WHERE lists.owner_id = $1 AND lists.deleted_at IS NULL AND lists.system_kind IS NULL "
    + "ORDER BY (SELECT COUNT(*) FROM flashcards WHERE flashcards.list_id = lists.id AND flashcards.deleted_at IS NULL) DESC LIMIT 1",
  );
  return id ? `/list/${id}${suffix}` : null;
}
