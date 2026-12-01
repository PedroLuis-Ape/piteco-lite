/**
 * The trash of the local database. Restoring brings back what was deleted together with the item (same moment or later),
 * so a card deleted on its own before the folder stays in the trash. Permanent deletion only ever runs on trashed rows.
 */
import { openLocalDatabase, withLocalTransaction } from "./database";
import { LOCAL_LIST_INSTITUTION_SQL } from "./libraryRepository";

const OWNER = "local-admin";
const LIMIT = 200;

export type LocalTrashType = "folder" | "list" | "flashcard";

export interface LocalTrashItem {
  id: string;
  type: LocalTrashType;
  title: string;
  deleted_at: string;
  parent_title?: string;
}

/** Items trashed outside any institution show up everywhere: no view is left that would hide them, and restoring places them. */
const inScope = (expression: string, institutionId: string | null) => (institutionId ? `((${expression}) = $2 OR (${expression}) IS NULL)` : `(${expression}) IS NULL`);

export async function listLocalTrash(institutionId: string | null): Promise<LocalTrashItem[]> {
  const db = await openLocalDatabase();
  const args = institutionId ? [OWNER, institutionId] : [OWNER];
  const folders = await db.select<Array<{ id: string; title: string | null; deleted_at: string }>>(
    `SELECT id, title, deleted_at FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL AND ${inScope("institution_id", institutionId)} ORDER BY deleted_at DESC LIMIT ${LIMIT}`,
    args,
  );
  const lists = await db.select<Array<{ id: string; title: string | null; deleted_at: string; parent_title: string | null }>>(
    `SELECT lists.id, lists.title, lists.deleted_at, folders.title AS parent_title FROM lists LEFT JOIN folders ON folders.id = lists.folder_id WHERE lists.owner_id = $1 AND lists.deleted_at IS NOT NULL AND ${inScope(LOCAL_LIST_INSTITUTION_SQL, institutionId)} ORDER BY lists.deleted_at DESC LIMIT ${LIMIT}`,
    args,
  );
  const cards = await db.select<Array<{ id: string; term: string | null; translation: string | null; deleted_at: string; parent_title: string | null }>>(
    `SELECT flashcards.id, flashcards.term, flashcards.translation, flashcards.deleted_at, lists.title AS parent_title FROM flashcards JOIN lists ON lists.id = flashcards.list_id WHERE flashcards.owner_id = $1 AND flashcards.deleted_at IS NOT NULL AND ${inScope(LOCAL_LIST_INSTITUTION_SQL, institutionId)} ORDER BY flashcards.deleted_at DESC LIMIT ${LIMIT}`,
    args,
  );
  return [
    ...folders.map((row): LocalTrashItem => ({ id: row.id, type: "folder", title: row.title || "Pasta sem nome", deleted_at: row.deleted_at })),
    ...lists.map((row): LocalTrashItem => ({ id: row.id, type: "list", title: row.title || "Lista sem nome", deleted_at: row.deleted_at, parent_title: row.parent_title ?? undefined })),
    ...cards.map((row): LocalTrashItem => ({ id: row.id, type: "flashcard", title: `${row.term || "?"} → ${row.translation || "?"}`, deleted_at: row.deleted_at, parent_title: row.parent_title ?? undefined })),
  ];
}

const RESTORE_NEEDS_INSTITUTION = "Escolha a instituição para onde este item volta.";

async function deletedAtOf(table: "folders" | "lists" | "flashcards", id: string): Promise<string> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ deleted_at: string | null }>>(`SELECT deleted_at FROM ${table} WHERE id = $1 AND owner_id = $2 LIMIT 1`, [id, OWNER]);
  if (!rows[0]?.deleted_at) throw new Error("Este item não está mais na lixeira.");
  return rows[0].deleted_at;
}

/** `institutionId` is where an item trashed outside any institution comes back to. */
export async function restoreLocalTrashItem(item: Pick<LocalTrashItem, "id" | "type">, institutionId?: string | null): Promise<void> {
  const db = await openLocalDatabase();
  if (item.type === "flashcard") {
    const deletedAt = await deletedAtOf("flashcards", item.id);
    const [card] = await db.select<Array<{ list_deleted: string | null; parent_card_id: string | null }>>(
      "SELECT lists.deleted_at AS list_deleted, flashcards.parent_card_id FROM flashcards JOIN lists ON lists.id = flashcards.list_id WHERE flashcards.id = $1 LIMIT 1",
      [item.id],
    );
    if (card?.list_deleted) throw new Error("A lista deste card está na lixeira. Restaure a lista primeiro.");
    await withLocalTransaction(async (tx) => {
      await tx.execute(
        "UPDATE flashcards SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND (id = $2 OR (parent_card_id = $2 AND deleted_at >= $3))",
        [OWNER, item.id, deletedAt],
      );
      if (card?.parent_card_id) {
        await tx.execute("UPDATE flashcards SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2", [OWNER, card.parent_card_id]);
      }
    });
    return;
  }
  if (item.type === "list") {
    const deletedAt = await deletedAtOf("lists", item.id);
    const [list] = await db.select<Array<{ folder_deleted: string | null; folder_id: string | null; institution_id: string | null }>>(
      "SELECT folders.deleted_at AS folder_deleted, lists.folder_id, lists.institution_id FROM lists LEFT JOIN folders ON folders.id = lists.folder_id WHERE lists.id = $1 LIMIT 1",
      [item.id],
    );
    if (list?.folder_deleted) throw new Error("A pasta desta lista está na lixeira. Restaure a pasta primeiro.");
    if (!list?.folder_id && !list?.institution_id && !institutionId) throw new Error(RESTORE_NEEDS_INSTITUTION);
    await withLocalTransaction(async (tx) => {
      await tx.execute("UPDATE lists SET deleted_at = NULL, institution_id = COALESCE(institution_id, $3), updated_at = datetime('now') WHERE owner_id = $1 AND id = $2", [OWNER, item.id, list?.folder_id ? null : institutionId ?? null]);
      await tx.execute("UPDATE flashcards SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND list_id = $2 AND deleted_at >= $3", [OWNER, item.id, deletedAt]);
    });
    return;
  }
  const deletedAt = await deletedAtOf("folders", item.id);
  const [folder] = await db.select<Array<{ institution_id: string | null }>>("SELECT institution_id FROM folders WHERE id = $1 LIMIT 1", [item.id]);
  const home = folder?.institution_id ?? institutionId ?? null;
  if (!home) throw new Error(RESTORE_NEEDS_INSTITUTION);
  const descendants = "WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE owner_id = $1 AND id = $2 UNION SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id WHERE folders.owner_id = $1)";
  await withLocalTransaction(async (tx) => {
    await tx.execute(`${descendants} UPDATE flashcards SET deleted_at = NULL, updated_at = datetime('now') WHERE deleted_at >= $3 AND list_id IN (SELECT lists.id FROM lists JOIN descendants ON lists.folder_id = descendants.id WHERE lists.deleted_at >= $3)`, [OWNER, item.id, deletedAt]);
    await tx.execute(`${descendants} UPDATE lists SET deleted_at = NULL, updated_at = datetime('now') WHERE deleted_at >= $3 AND folder_id IN (SELECT id FROM descendants)`, [OWNER, item.id, deletedAt]);
    await tx.execute(`${descendants} UPDATE folders SET deleted_at = NULL, institution_id = COALESCE(institution_id, $4), updated_at = datetime('now') WHERE deleted_at >= $3 AND id IN (SELECT id FROM descendants)`, [OWNER, item.id, deletedAt, home]);
  });
}

/**
 * Deleting for good is off: foreign keys would take the study history with the row, and history must survive. It stays
 * refused here, not only hidden on the screen, until the history no longer depends on the card row.
 */
export const TRASH_PURGE_BLOCKED_MESSAGE = "Excluir definitivamente está desligado para proteger seu histórico de estudo. Nada foi apagado.";

export interface TrashPurgeOptions {
  /** Only for tests of the deletion itself. */
  studyHistoryMayBeLost?: boolean;
}

function assertPurgeAllowed(options: TrashPurgeOptions) {
  if (!options.studyHistoryMayBeLost) throw new Error(TRASH_PURGE_BLOCKED_MESSAGE);
}

/** Foreign keys take the study history and the children of a trashed row with it. */
export async function deleteLocalTrashItem(item: Pick<LocalTrashItem, "id" | "type">, options: TrashPurgeOptions = {}): Promise<void> {
  assertPurgeAllowed(options);
  const table = item.type === "folder" ? "folders" : item.type === "list" ? "lists" : "flashcards";
  const db = await openLocalDatabase();
  await db.execute(`DELETE FROM ${table} WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL`, [item.id, OWNER]);
}

/** Everything in the trash of one institution, which can be far more than the screen lists. */
export async function countLocalTrash(institutionId: string | null): Promise<number> {
  const db = await openLocalDatabase();
  const args = institutionId ? [OWNER, institutionId] : [OWNER];
  const count = async (sql: string) => Number((await db.select<Array<{ n: number }>>(sql, args))[0]?.n ?? 0);
  const [folders, lists, cards] = await Promise.all([
    count(`SELECT COUNT(*) AS n FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL AND ${inScope("institution_id", institutionId)}`),
    count(`SELECT COUNT(*) AS n FROM lists WHERE owner_id = $1 AND deleted_at IS NOT NULL AND ${inScope(LOCAL_LIST_INSTITUTION_SQL, institutionId)}`),
    count(`SELECT COUNT(*) AS n FROM flashcards JOIN lists ON lists.id = flashcards.list_id WHERE flashcards.owner_id = $1 AND flashcards.deleted_at IS NOT NULL AND ${inScope(LOCAL_LIST_INSTITUTION_SQL, institutionId)}`),
  ]);
  return folders + lists + cards;
}

/**
 * Empties the trash of the institution on screen, never the others. A trashed folder stays while something
 * that was not emptied still hangs from it: deleting it would cascade to child folders and strand their lists.
 */
export async function emptyLocalTrash(institutionId: string | null, options: TrashPurgeOptions = {}): Promise<void> {
  assertPurgeAllowed(options);
  const args = [OWNER, institutionId];
  await withLocalTransaction(async (tx) => {
    await tx.execute(
      `DELETE FROM flashcards WHERE owner_id = $1 AND deleted_at IS NOT NULL AND list_id IN (SELECT lists.id FROM lists WHERE (${LOCAL_LIST_INSTITUTION_SQL}) IS $2)`,
      args,
    );
    await tx.execute(`DELETE FROM lists WHERE owner_id = $1 AND deleted_at IS NOT NULL AND (${LOCAL_LIST_INSTITUTION_SQL}) IS $2`, args);
    await tx.execute(
      `WITH RECURSIVE kept(id) AS (
         SELECT folders.id FROM folders
         WHERE folders.owner_id = $1 AND (folders.deleted_at IS NULL OR folders.institution_id IS NOT $2 OR EXISTS (SELECT 1 FROM lists WHERE lists.folder_id = folders.id))
         UNION
         SELECT folders.parent_id FROM folders JOIN kept ON folders.id = kept.id WHERE folders.parent_id IS NOT NULL
       )
       DELETE FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL AND institution_id IS $2 AND id NOT IN (SELECT id FROM kept)`,
      args,
    );
  });
}

export type TrashEntryType = LocalTrashType | "rule";

/** One thing the trash screen offers to bring back, with where it was and what comes back with it. */
export interface TrashEntry {
  id: string;
  type: TrashEntryType;
  title: string;
  deleted_at: string;
  /** "Instituição › Pasta › Lista", as far as it is known. */
  where: string | null;
  /** For a folder or a list: what comes back with it. */
  lists?: number;
  cards?: number;
}

const institutionName = "(SELECT name FROM institutions WHERE institutions.id = %s)";
/** Like PLAYABLE_CARD_SQL, for trashed rows: the head of a layered card that comes back with its layers is not a card. */
const PLAYABLE_IN_TRASH = "NOT EXISTS (SELECT 1 FROM flashcards AS layer WHERE layer.list_id = flashcards.list_id AND layer.parent_card_id = flashcards.id)";
const joinWhere = (...parts: Array<string | null | undefined>) => parts.filter((part) => part && part.trim()).join(" › ") || null;

/**
 * Everything in the local trash, from every institution, that can be restored right now, with no cap. A list inside a
 * folder that is also in the trash, a card inside a trashed list and the folders of a trashed institution are not
 * repeated on their own: they come back with what holds them, and the entry says how many.
 */
export async function listTrashOverview(): Promise<TrashEntry[]> {
  const db = await openLocalDatabase();
  const liveInstitution = (expression: string) => `NOT EXISTS (SELECT 1 FROM institutions WHERE institutions.id = (${expression}) AND institutions.deleted_at IS NOT NULL)`;

  const folders = await db.select<Array<{ id: string; title: string | null; deleted_at: string; institution: string | null; parent: string | null }>>(
    `SELECT folders.id, folders.title, folders.deleted_at, ${institutionName.replace("%s", "folders.institution_id")} AS institution, parent.title AS parent
     FROM folders LEFT JOIN folders AS parent ON parent.id = folders.parent_id
     WHERE folders.owner_id = $1 AND folders.deleted_at IS NOT NULL AND (parent.id IS NULL OR parent.deleted_at IS NULL) AND ${liveInstitution("folders.institution_id")}`,
    [OWNER],
  );
  const folderEntries: TrashEntry[] = [];
  for (const folder of folders) {
    const descendants = "WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE id = $1 UNION SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id)";
    const [inside] = await db.select<Array<{ lists: number; cards: number }>>(
      `${descendants} SELECT
         (SELECT COUNT(*) FROM lists WHERE folder_id IN (SELECT id FROM descendants) AND deleted_at >= $2) AS lists,
         (SELECT COUNT(*) FROM flashcards WHERE deleted_at >= $2 AND ${PLAYABLE_IN_TRASH} AND list_id IN (SELECT id FROM lists WHERE folder_id IN (SELECT id FROM descendants) AND deleted_at >= $2)) AS cards`,
      [folder.id, folder.deleted_at],
    );
    folderEntries.push({ id: folder.id, type: "folder", title: folder.title || "Pasta sem nome", deleted_at: folder.deleted_at, where: joinWhere(folder.institution, folder.parent), lists: Number(inside?.lists ?? 0), cards: Number(inside?.cards ?? 0) });
  }

  const lists = await db.select<Array<{ id: string; title: string | null; deleted_at: string; institution: string | null; folder: string | null; cards: number }>>(
    `SELECT lists.id, lists.title, lists.deleted_at, ${institutionName.replace("%s", LOCAL_LIST_INSTITUTION_SQL)} AS institution, folders.title AS folder,
       (SELECT COUNT(*) FROM flashcards WHERE flashcards.list_id = lists.id AND flashcards.deleted_at >= lists.deleted_at AND ${PLAYABLE_IN_TRASH}) AS cards
     FROM lists LEFT JOIN folders ON folders.id = lists.folder_id
     WHERE lists.owner_id = $1 AND lists.deleted_at IS NOT NULL AND folders.deleted_at IS NULL AND ${liveInstitution(LOCAL_LIST_INSTITUTION_SQL)}`,
    [OWNER],
  );

  const cards = await db.select<Array<{ id: string; term: string | null; translation: string | null; deleted_at: string; institution: string | null; folder: string | null; list: string | null }>>(
    `SELECT flashcards.id, flashcards.term, flashcards.translation, flashcards.deleted_at, ${institutionName.replace("%s", LOCAL_LIST_INSTITUTION_SQL)} AS institution, folders.title AS folder, lists.title AS list
     FROM flashcards JOIN lists ON lists.id = flashcards.list_id LEFT JOIN folders ON folders.id = lists.folder_id
     LEFT JOIN flashcards AS parent ON parent.id = flashcards.parent_card_id
     WHERE flashcards.owner_id = $1 AND flashcards.deleted_at IS NOT NULL AND lists.deleted_at IS NULL AND folders.deleted_at IS NULL AND ${liveInstitution(LOCAL_LIST_INSTITUTION_SQL)} AND (parent.id IS NULL OR parent.deleted_at IS NULL OR parent.deleted_at > flashcards.deleted_at)`,
    [OWNER],
  );

  const rules = await db.select<Array<{ id: string; title: string | null; regra: string | null; deleted_at: string; institution: string | null; folder: string | null; list: string | null }>>(
    `SELECT knowledge_items.id, knowledge_items.title, json_extract(knowledge_items.fields_json, '$.regra') AS regra, knowledge_items.deleted_at,
       ${institutionName.replace("%s", LOCAL_LIST_INSTITUTION_SQL)} AS institution, folders.title AS folder, lists.title AS list
     FROM knowledge_items JOIN lists ON lists.id = knowledge_items.list_id LEFT JOIN folders ON folders.id = lists.folder_id
     WHERE knowledge_items.owner_id = $1 AND knowledge_items.deleted_at IS NOT NULL AND lists.deleted_at IS NULL AND folders.deleted_at IS NULL AND ${liveInstitution(LOCAL_LIST_INSTITUTION_SQL)}`,
    [OWNER],
  );

  const entries: TrashEntry[] = [
    ...folderEntries,
    ...lists.map((row): TrashEntry => ({ id: row.id, type: "list", title: row.title || "Lista sem nome", deleted_at: row.deleted_at, where: joinWhere(row.institution, row.folder), cards: Number(row.cards ?? 0) })),
    ...cards.map((row): TrashEntry => ({ id: row.id, type: "flashcard", title: `${row.term || "?"} → ${row.translation || "?"}`, deleted_at: row.deleted_at, where: joinWhere(row.institution, row.folder, row.list) })),
    ...rules.map((row): TrashEntry => ({ id: row.id, type: "rule", title: row.regra || row.title || "Regra sem título", deleted_at: row.deleted_at, where: joinWhere(row.institution, row.folder, row.list) })),
  ];
  return entries.sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : a.deleted_at > b.deleted_at ? -1 : 0));
}

/** Brings one entry of listTrashOverview back. A rule is a study item; the rest follow restoreLocalTrashItem. */
export async function restoreTrashEntry(entry: Pick<TrashEntry, "id" | "type">, institutionId?: string | null): Promise<void> {
  if (entry.type === "rule") {
    await (await openLocalDatabase()).execute("UPDATE knowledge_items SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2", [OWNER, entry.id]);
    return;
  }
  await restoreLocalTrashItem(entry as Pick<LocalTrashItem, "id" | "type">, institutionId);
}
