import { flipWordHintSides, insertLocalCard, type LocalCardRow } from "./cardWrites";
import { openLocalDatabase, withLocalTransaction } from "./database";
import { measureRuntimeAsync } from "../lib/runtimePerformance";
import { parseStudyImageReference } from "./studyImageReference";

export type LocalFolder = {
  id: string;
  owner_id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  visibility?: string;
  labels_a?: string | null;
  labels_b?: string | null;
  lang_a?: string | null;
  lang_b?: string | null;
  study_type?: string | null;
  tts_enabled?: boolean | number;
  order_index?: number;
  institution_id?: string | null;
  emoji?: string | null;
};

export type LocalList = {
  id: string;
  owner_id: string;
  folder_id: string | null;
  title: string;
  description: string | null;
  lang_a: string | null;
  lang_b: string | null;
  study_type: string | null;
  primary_side: string | null;
  order_index: number;
  labels_a?: string | null;
  labels_b?: string | null;
  tts_enabled?: boolean | number;
  visibility?: string;
  reference_id?: string | null;
  system_kind?: string | null;
  card_count?: number;
  institution_id?: string | null;
  emoji?: string | null;
  study_image_ref?: string | null;
};

export type LocalCollection = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  visibility: string;
};

export type LocalFavoriteResourceType = "flashcard" | "list" | "folder";
export type LocalFavoriteScope = {
  listId?: string;
  collectionId?: string;
  folderId?: string;
  institutionId?: string;
};

export type LocalFlashcard = {
  id: string;
  list_id: string;
  owner_id: string;
  term: string;
  translation: string;
  hint: string | null;
  image_url_a: string | null;
  image_url_b: string | null;
  audio_path_a: string | null;
  audio_path_b: string | null;
  status_group_uid: string | null;
  parent_card_id: string | null;
  layer_index: number | null;
  example_text?: string | null;
  example_translation?: string | null;
  short_explanation?: string | null;
  detailed_explanation?: string | null;
  usage_notes?: string | null;
  common_mistakes?: string | null;
  note_text?: string | null;
  word_hints_json?: string | null;
  accepted_answers_en_json?: string | null;
  accepted_answers_pt_json?: string | null;
};

function newId(): string {
  return typeof crypto?.randomUUID === "function"
    ? crypto.randomUUID()
    : `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * The hub a list belongs to, as a SQL expression over `lists`. A list in a folder follows the folder, like the cloud
 * library: moving a folder changes only the folder, and the list's own column can disagree with it.
 */
/**
 * A card the student sees. The head of a layered card only groups its layers (the study deck skips it), so it does
 * not count: "make up" with five layers is five cards, not six. Expects the outer table to be named `flashcards`.
 */
export const PLAYABLE_CARD_SQL =
  "NOT EXISTS (SELECT 1 FROM flashcards AS layer WHERE layer.list_id = flashcards.list_id AND layer.parent_card_id = flashcards.id AND layer.deleted_at IS NULL) AND "
  + "NOT EXISTS (SELECT 1 FROM local_reinforcement_members AS rm JOIN local_reinforcement_points AS rp ON rp.id = rm.point_id JOIN local_reinforcement_areas AS ra ON ra.list_id = rp.list_id LEFT JOIN reinforcement_mastery AS mastery ON mastery.owner_id = ra.owner_id AND mastery.item_id = rp.id AND mastery.item_kind = CASE WHEN ra.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END WHERE rm.card_id = flashcards.id AND (rp.active = 0 OR rp.status <> 'active' OR mastery.state = 'confirmed'))";

/**
 * A card that a study session may load. A card of the Reforço (a word's or a sentence's group, migration 020) is played
 * only while its word or sentence is active: pending, confirmed (not yet prepared) and inactive ones never enter a
 * session. Every other card always passes. Expects the outer table to be named `flashcards`.
 */
export const IN_PRACTICE_SQL =
  "NOT EXISTS (SELECT 1 FROM local_reinforcement_members AS rm JOIN local_reinforcement_points AS rp ON rp.id = rm.point_id JOIN local_reinforcement_areas AS ra ON ra.list_id = rp.list_id LEFT JOIN reinforcement_mastery AS mastery ON mastery.owner_id = ra.owner_id AND mastery.item_id = rp.id AND mastery.item_kind = CASE WHEN ra.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END WHERE rm.card_id = flashcards.id AND (rp.active = 0 OR rp.status <> 'active' OR mastery.state = 'confirmed'))";

export const LOCAL_LIST_INSTITUTION_SQL =
  "CASE WHEN lists.folder_id IS NOT NULL THEN (SELECT owner_folder.institution_id FROM folders AS owner_folder WHERE owner_folder.id = lists.folder_id) ELSE lists.institution_id END";

export async function listLocalFolders(ownerId: string, parentId: string | null = null): Promise<LocalFolder[]> {
  const db = await openLocalDatabase();
  return db.select<LocalFolder[]>(
    "SELECT id, owner_id, parent_id, title, description, visibility, labels_a, labels_b, lang_a, lang_b, study_type, tts_enabled, institution_id, emoji FROM folders WHERE owner_id = $1 AND deleted_at IS NULL AND parent_id IS $2 ORDER BY title COLLATE NOCASE",
    [ownerId, parentId],
  );
}

export const INSTITUTION_REQUIRED_MESSAGE = "Escolha uma instituição: toda pasta e lista precisa de uma.";

type InstitutionDefaults = { study_kind: string; lang_a: string | null; lang_b: string | null; tts_enabled: number };

async function institutionDefaults(ownerId: string, institutionId: string): Promise<InstitutionDefaults> {
  const rows = await (await openLocalDatabase()).select<InstitutionDefaults[]>(
    "SELECT study_kind, lang_a, lang_b, tts_enabled FROM institutions WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1",
    [ownerId, institutionId],
  );
  if (!rows[0]) throw new Error("Esta instituição não existe mais.");
  return rows[0];
}

const studyTypeOf = (kind: string) => (kind === "knowledge" ? "general" : null);

export type CreateLocalFolderInput = Pick<LocalFolder, "owner_id" | "title"> & Partial<Pick<LocalFolder, "parent_id" | "description" | "institution_id">>;

/** A row ready to be written, for callers that must write it in the same transaction as something else. */
export interface PreparedInsert {
  id: string;
  query: string;
  values: unknown[];
}

export async function createLocalFolder(input: CreateLocalFolderInput): Promise<string> {
  const { id, query, values } = await prepareLocalFolder(input, newId());
  await (await openLocalDatabase()).execute(query, values);
  return id;
}

export async function prepareLocalFolder(input: CreateLocalFolderInput, id: string): Promise<PreparedInsert> {
  const parent = input.parent_id ? await getLocalFolder(input.owner_id, input.parent_id) : null;
  const institutionId = input.institution_id ?? parent?.institution_id ?? null;
  if (!institutionId) throw new Error(INSTITUTION_REQUIRED_MESSAGE);
  const defaults = await institutionDefaults(input.owner_id, institutionId);
  return {
    id,
    query: "INSERT INTO folders (id, owner_id, parent_id, title, description, institution_id, study_type, lang_a, lang_b, tts_enabled) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
    values: [id, input.owner_id, input.parent_id ?? null, input.title.trim(), input.description ?? null, institutionId, studyTypeOf(defaults.study_kind), defaults.lang_a, defaults.lang_b, defaults.tts_enabled],
  };
}

/**
 * The Reforço folders and lists (system_kind 'reinforcement' and 'word_reinforcement') are ghosts: they are reached from the
 * Home page only, never listed in the Library, and they have a state of their own. Nobody can delete, move or empty them
 * as folders or lists (the owner, 28/11/2026): only their cards can be deleted. Every path (screen, MCP) goes through here.
 */
export const GHOST_COLLECTION_KINDS = ["reinforcement", "word_reinforcement"] as const;
export const GHOST_KINDS_SQL = "('reinforcement', 'word_reinforcement')";
export class GhostCollectionError extends Error {
  constructor() {
    super("Esta pasta é do Reforço: ela tem um estado próprio e não pode ser apagada nem movida. Você pode apagar os cards dela.");
    this.name = "GhostCollectionError";
  }
}

async function assertNotGhost(table: "folders" | "lists", ownerId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
  const rows = await (await openLocalDatabase()).select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM ${table} WHERE owner_id = $1 AND id IN (${placeholders}) AND system_kind IN ${GHOST_KINDS_SQL}`,
    [ownerId, ...ids],
  );
  if (Number(rows[0]?.n ?? 0) > 0) throw new GhostCollectionError();
}

export async function deleteLocalFolders(ownerId: string, folderIds: string[]): Promise<void> {
  const ids = Array.from(new Set(folderIds.filter(Boolean)));
  if (ids.length === 0) return;
  await assertNotGhost("folders", ownerId, ids);
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
  const args = [ownerId, ...ids];
  await withLocalTransaction(async (db) => {
    await db.execute(
      `WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE owner_id = $1 AND id IN (${placeholders}) UNION ALL SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id WHERE folders.owner_id = $1) UPDATE flashcards SET deleted_at = datetime('now') WHERE deleted_at IS NULL AND list_id IN (SELECT lists.id FROM lists JOIN descendants ON lists.folder_id = descendants.id)`,
      args,
    );
    await db.execute(
      `WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE owner_id = $1 AND id IN (${placeholders}) UNION ALL SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id WHERE folders.owner_id = $1) UPDATE lists SET deleted_at = datetime('now') WHERE deleted_at IS NULL AND folder_id IN (SELECT id FROM descendants)`,
      args,
    );
    await db.execute(
      `WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE owner_id = $1 AND id IN (${placeholders}) UNION ALL SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id WHERE folders.owner_id = $1) UPDATE folders SET deleted_at = datetime('now') WHERE deleted_at IS NULL AND id IN (SELECT id FROM descendants)`,
      args,
    );
  });
}

export async function updateLocalFolder(ownerId: string, folderId: string, changes: Partial<Pick<LocalFolder, "title" | "description" | "parent_id" | "labels_a" | "labels_b" | "lang_a" | "lang_b" | "study_type" | "tts_enabled" | "visibility" | "institution_id" | "emoji">>): Promise<void> {
  const entries = Object.entries(changes).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  if (entries.some(([key]) => key === "parent_id" || key === "institution_id")) await assertNotGhost("folders", ownerId, [folderId]);
  const assignments = entries.map(([key], index) => `${key} = $${index + 3}`).join(", ");
  await (await openLocalDatabase()).execute(
    `UPDATE folders SET ${assignments}, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [ownerId, folderId, ...entries.map(([, value]) => value ?? null)],
  );
}

/** A folder moves with everything under it, trash included, so a subfolder never ends up in another institution. */
export async function updateLocalFoldersInstitution(ownerId: string, folderIds: string[], institutionId: string): Promise<void> {
  const ids = Array.from(new Set(folderIds.filter(Boolean)));
  if (ids.length === 0) return;
  await assertNotGhost("folders", ownerId, ids);
  if (!institutionId) throw new Error(INSTITUTION_REQUIRED_MESSAGE);
  const placeholders = ids.map((_, index) => `$${index + 3}`).join(", ");
  const descendants = `WITH RECURSIVE descendants(id) AS (SELECT id FROM folders WHERE owner_id = $2 AND id IN (${placeholders}) AND deleted_at IS NULL UNION SELECT folders.id FROM folders JOIN descendants ON folders.parent_id = descendants.id WHERE folders.owner_id = $2)`;
  const args = [institutionId, ownerId, ...ids];
  await withLocalTransaction(async (tx) => {
    await tx.execute(`${descendants} UPDATE folders SET institution_id = $1, updated_at = datetime('now') WHERE id IN (SELECT id FROM descendants)`, args);
    await tx.execute(`${descendants} UPDATE lists SET institution_id = $1, updated_at = datetime('now') WHERE folder_id IN (SELECT id FROM descendants)`, args);
  });
}

export async function listLocalLists(ownerId: string, folderId: string | null = null): Promise<LocalList[]> {
  const db = await openLocalDatabase();
  return db.select<LocalList[]>(
    `SELECT lists.id, lists.owner_id, lists.folder_id, lists.title, lists.description, lists.lang_a, lists.lang_b, lists.study_type, lists.primary_side, lists.order_index, lists.labels_a, lists.labels_b, lists.tts_enabled, lists.visibility, lists.reference_id, lists.system_kind, lists.emoji, lists.study_image_ref, ${LOCAL_LIST_INSTITUTION_SQL} AS institution_id, (SELECT COUNT(*) FROM flashcards WHERE flashcards.list_id = lists.id AND flashcards.deleted_at IS NULL AND ${PLAYABLE_CARD_SQL}) AS card_count FROM lists WHERE lists.owner_id = $1 AND lists.deleted_at IS NULL AND lists.folder_id IS $2 ORDER BY lists.order_index, lists.title COLLATE NOCASE`,
    [ownerId, folderId],
  );
}

export async function getLocalList(ownerId: string, listId: string): Promise<LocalList | null> {
  const db = await openLocalDatabase();
  const rows = await db.select<LocalList[]>(
    `SELECT lists.id, lists.owner_id, lists.folder_id, lists.title, lists.description, lists.lang_a, lists.lang_b, lists.study_type, lists.primary_side, lists.order_index, lists.labels_a, lists.labels_b, lists.tts_enabled, lists.visibility, lists.reference_id, lists.system_kind, lists.emoji, lists.study_image_ref, ${LOCAL_LIST_INSTITUTION_SQL} AS institution_id FROM lists WHERE lists.owner_id = $1 AND lists.id = $2 AND lists.deleted_at IS NULL LIMIT 1`,
    [ownerId, listId],
  );
  return rows[0] ?? null;
}

export async function getLocalCollection(ownerId: string, collectionId: string): Promise<LocalCollection | null> {
  const rows = await (await openLocalDatabase()).select<LocalCollection[]>(
    "SELECT id, owner_id, name, description, visibility FROM collections WHERE owner_id = $1 AND id = $2 LIMIT 1",
    [ownerId, collectionId],
  );
  return rows[0] ?? null;
}

/** Cards from a local collection are resolved through its explicit list links. */
export async function listLocalCollectionFlashcards(ownerId: string, collectionId: string): Promise<LocalFlashcard[]> {
  const db = await openLocalDatabase();
  return db.select<LocalFlashcard[]>(
    `SELECT flashcards.id, flashcards.list_id, flashcards.owner_id, flashcards.term, flashcards.translation,
      flashcards.hint, flashcards.example_text, flashcards.example_translation, flashcards.short_explanation,
      flashcards.detailed_explanation, flashcards.usage_notes, flashcards.common_mistakes, flashcards.note_text,
      flashcards.word_hints_json, flashcards.accepted_answers_en_json, flashcards.accepted_answers_pt_json,
      flashcards.image_url_a, flashcards.image_url_b, flashcards.audio_path_a, flashcards.audio_path_b,
      flashcards.status_group_uid, flashcards.parent_card_id, flashcards.layer_index
     FROM flashcards
     JOIN collection_lists ON collection_lists.list_id = flashcards.list_id
     JOIN collections ON collections.id = collection_lists.collection_id
     WHERE collections.owner_id = $1 AND collections.id = $2
       AND flashcards.owner_id = $1 AND flashcards.deleted_at IS NULL
     ORDER BY collection_lists.order_index, flashcards.layer_index, flashcards.rowid`,
    [ownerId, collectionId],
  );
}

/** One page of a collection's cards, same order as listLocalCollectionFlashcards (see listLocalFlashcardsPage). */
export async function listLocalCollectionFlashcardsPage(ownerId: string, collectionId: string, offset: number, limit: number): Promise<LocalFlashcard[]> {
  return measureRuntimeAsync("sqlite:flashcards.collection-page", async () => {
    const db = await openLocalDatabase();
    return db.select<LocalFlashcard[]>(
      `SELECT flashcards.id, flashcards.list_id, flashcards.owner_id, flashcards.term, flashcards.translation,
        flashcards.hint, flashcards.example_text, flashcards.example_translation, flashcards.short_explanation,
        flashcards.detailed_explanation, flashcards.usage_notes, flashcards.common_mistakes, flashcards.note_text,
        flashcards.word_hints_json, flashcards.accepted_answers_en_json, flashcards.accepted_answers_pt_json,
        flashcards.image_url_a, flashcards.image_url_b, flashcards.audio_path_a, flashcards.audio_path_b,
        flashcards.status_group_uid, flashcards.parent_card_id, flashcards.layer_index
       FROM flashcards
       JOIN collection_lists ON collection_lists.list_id = flashcards.list_id
       JOIN collections ON collections.id = collection_lists.collection_id
       WHERE collections.owner_id = $1 AND collections.id = $2
         AND flashcards.owner_id = $1 AND flashcards.deleted_at IS NULL
       ORDER BY collection_lists.order_index, flashcards.layer_index, flashcards.rowid
       LIMIT $3 OFFSET $4`,
      [ownerId, collectionId, Math.max(1, Math.floor(limit)), Math.max(0, Math.floor(offset))],
    );
  }, { kind: "sqlite_query", count: (rows) => rows.length });
}

/** Number of live cards across a collection's lists, without reading them. */
export async function countLocalCollectionFlashcards(ownerId: string, collectionId: string): Promise<number> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM flashcards
     JOIN collection_lists ON collection_lists.list_id = flashcards.list_id
     JOIN collections ON collections.id = collection_lists.collection_id
     WHERE collections.owner_id = $1 AND collections.id = $2
       AND flashcards.owner_id = $1 AND flashcards.deleted_at IS NULL`,
    [ownerId, collectionId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function listLocalFavoriteIds(
  ownerId: string,
  resourceType: LocalFavoriteResourceType,
  scope?: LocalFavoriteScope,
): Promise<string[]> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ resource_id: string }>>(
    "SELECT resource_id FROM local_favorites WHERE owner_id = $1 AND resource_type = $2 ORDER BY resource_id",
    [ownerId, resourceType],
  );
  const ids = rows.map((row) => row.resource_id).filter(Boolean);
  if (resourceType !== "flashcard" || !scope || ids.length === 0) return ids;

  let scopedRows: Array<{ id: string }> = [];
  if (scope.listId) {
    scopedRows = await db.select<Array<{ id: string }>>(
      "SELECT id FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL",
      [ownerId, scope.listId],
    );
  } else if (scope.collectionId) {
    scopedRows = await db.select<Array<{ id: string }>>(
      `SELECT flashcards.id FROM flashcards
       JOIN collection_lists ON collection_lists.list_id = flashcards.list_id
       JOIN collections ON collections.id = collection_lists.collection_id
       WHERE collections.owner_id = $1 AND collections.id = $2
         AND flashcards.owner_id = $1 AND flashcards.deleted_at IS NULL`,
      [ownerId, scope.collectionId],
    );
  } else if (scope.folderId) {
    scopedRows = await db.select<Array<{ id: string }>>(
      `SELECT flashcards.id FROM flashcards
       JOIN lists ON lists.id = flashcards.list_id
       WHERE flashcards.owner_id = $1 AND lists.owner_id = $1
         AND lists.folder_id = $2 AND flashcards.deleted_at IS NULL`,
      [ownerId, scope.folderId],
    );
  } else if (scope.institutionId) {
    scopedRows = await db.select<Array<{ id: string }>>(
      `SELECT flashcards.id FROM flashcards
       JOIN lists ON lists.id = flashcards.list_id
       WHERE flashcards.owner_id = $1
         AND ${LOCAL_LIST_INSTITUTION_SQL} = $2
         AND flashcards.deleted_at IS NULL`,
      [ownerId, scope.institutionId],
    );
  } else {
    return ids;
  }
  const scoped = new Set(scopedRows.map((row) => row.id));
  return ids.filter((id) => scoped.has(id));
}

export async function setLocalFavorite(
  ownerId: string,
  resourceType: LocalFavoriteResourceType,
  resourceId: string,
  isFavorite: boolean,
): Promise<void> {
  const db = await openLocalDatabase();
  if (isFavorite) {
    await db.execute(
      "INSERT OR IGNORE INTO local_favorites (id, owner_id, resource_type, resource_id) VALUES ($1, $2, $3, $4)",
      [newId(), ownerId, resourceType, resourceId],
    );
  } else {
    await db.execute(
      "DELETE FROM local_favorites WHERE owner_id = $1 AND resource_type = $2 AND resource_id = $3",
      [ownerId, resourceType, resourceId],
    );
  }
}

export async function getLocalFolder(ownerId: string, folderId: string): Promise<LocalFolder | null> {
  const db = await openLocalDatabase();
  const rows = await db.select<LocalFolder[]>(
    "SELECT id, owner_id, parent_id, title, description, visibility, labels_a, labels_b, lang_a, lang_b, study_type, tts_enabled, institution_id, emoji FROM folders WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1",
    [ownerId, folderId],
  );
  return rows[0] ?? null;
}

export type CreateLocalListInput = Pick<LocalList, "owner_id" | "title"> & Partial<Pick<LocalList, "folder_id" | "description" | "lang_a" | "lang_b" | "study_type" | "primary_side" | "labels_a" | "labels_b" | "tts_enabled" | "visibility" | "order_index" | "institution_id">>;

/** What a new list starts from when the caller does not say: its folder, then its institution. */
async function inheritedListSettings(input: CreateLocalListInput) {
  const folder = input.folder_id ? await getLocalFolder(input.owner_id, input.folder_id) : null;
  const institutionId = folder?.institution_id ?? input.institution_id ?? null;
  if (!folder && !institutionId) throw new Error(INSTITUTION_REQUIRED_MESSAGE);
  const defaults = institutionId ? await institutionDefaults(input.owner_id, institutionId) : null;
  return {
    institution_id: institutionId,
    lang_a: input.lang_a ?? folder?.lang_a ?? defaults?.lang_a ?? null,
    lang_b: input.lang_b ?? folder?.lang_b ?? defaults?.lang_b ?? null,
    study_type: input.study_type ?? folder?.study_type ?? (defaults ? studyTypeOf(defaults.study_kind) : null) ?? "language",
    tts_enabled: input.tts_enabled ?? (folder ? Number(folder.tts_enabled ?? 1) : defaults?.tts_enabled) ?? 1,
  };
}

/** The input must already have what the list inherits (inheritedListSettings). */
function listInsert(input: CreateLocalListInput, id: string): PreparedInsert {
  return {
    id,
    query: "INSERT INTO lists (id, owner_id, folder_id, title, description, lang_a, lang_b, primary_side, study_type, labels_a, labels_b, tts_enabled, visibility, order_index, institution_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)",
    values: [id, input.owner_id, input.folder_id ?? null, input.title.trim(), input.description ?? null, input.lang_a ?? null, input.lang_b ?? null, input.primary_side ?? "a", input.study_type ?? "language", input.labels_a ?? null, input.labels_b ?? null, input.tts_enabled ?? 1, input.visibility ?? "private", input.order_index ?? 0, input.institution_id ?? null],
  };
}

export async function prepareLocalList(input: CreateLocalListInput, id: string): Promise<PreparedInsert> {
  return listInsert({ ...input, ...(await inheritedListSettings(input)) }, id);
}

export async function createLocalList(rawInput: CreateLocalListInput): Promise<LocalList> {
  const input = { ...rawInput, ...(await inheritedListSettings(rawInput)) };
  const { id, query, values } = listInsert(input, newId());
  await (await openLocalDatabase()).execute(query, values);
  return {
    id,
    owner_id: input.owner_id,
    folder_id: input.folder_id ?? null,
    title: input.title.trim(),
    description: input.description ?? null,
    lang_a: input.lang_a ?? null,
    lang_b: input.lang_b ?? null,
    study_type: input.study_type ?? "language",
    primary_side: input.primary_side ?? "a",
    order_index: input.order_index ?? 0,
    labels_a: input.labels_a ?? null,
    labels_b: input.labels_b ?? null,
    tts_enabled: input.tts_enabled ?? 1,
    visibility: input.visibility ?? "private",
    card_count: 0,
    institution_id: input.institution_id ?? null,
  };
}

export async function updateLocalList(ownerId: string, listId: string, changes: Partial<Pick<LocalList, "title" | "description" | "folder_id" | "lang_a" | "lang_b" | "study_type" | "primary_side" | "labels_a" | "labels_b" | "tts_enabled" | "visibility" | "order_index" | "institution_id" | "emoji">>): Promise<void> {
  const allowed: Record<string, unknown> = { ...changes };
  if (typeof allowed.title === "string") allowed.title = allowed.title.trim();
  const entries = Object.entries(allowed).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  if (entries.some(([key]) => key === "folder_id" || key === "institution_id")) await assertNotGhost("lists", ownerId, [listId]);
  const assignments = entries.map(([key], index) => `${key} = $${index + 3}`).join(", ");
  // A list belongs to the institution of its folder, wherever it moves.
  const folderPosition = entries.findIndex(([key]) => key === "folder_id");
  const followFolder = folderPosition >= 0 && !("institution_id" in allowed) ? `, institution_id = COALESCE((SELECT institution_id FROM folders WHERE id = $${folderPosition + 3}), institution_id)` : "";
  await (await openLocalDatabase()).execute(
    `UPDATE lists SET ${assignments}${followFolder}, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [ownerId, listId, ...entries.map(([, value]) => value ?? null)],
  );
}

/** One optional image belongs to a list, regardless of its cards or layers. The file itself stays in study-images. */
export async function getLocalListStudyImage(ownerId: string, listId: string): Promise<string | null> {
  const rows = await (await openLocalDatabase()).select<Array<{ study_image_ref: string | null }>>(
    "SELECT study_image_ref FROM lists WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL LIMIT 1",
    [ownerId, listId],
  );
  return rows[0]?.study_image_ref ?? null;
}

export async function setLocalListStudyImage(ownerId: string, listId: string, value: string | null): Promise<void> {
  const image = value?.trim() || null;
  if (image && !parseStudyImageReference(image)) {
    let url: URL;
    try { url = new URL(image); } catch { throw new Error("A imagem da lista precisa estar armazenada no Piteco ou usar HTTPS."); }
    if (url.protocol !== "https:" || url.username || url.password || url.href.length > 4096) {
      throw new Error("A imagem da lista precisa estar armazenada no Piteco ou usar uma URL HTTPS válida.");
    }
  }
  const result = await (await openLocalDatabase()).execute(
    "UPDATE lists SET study_image_ref=$1, updated_at=datetime('now') WHERE owner_id=$2 AND id=$3 AND deleted_at IS NULL",
    [image, ownerId, listId],
  );
  if (!result.rowsAffected) throw new Error("A lista não existe ou não pertence a esta biblioteca.");
}

export async function deleteLocalLists(ownerId: string, listIds: string[]): Promise<void> {
  const ids = Array.from(new Set(listIds.filter(Boolean)));
  if (ids.length === 0) return;
  await assertNotGhost("lists", ownerId, ids);
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
  const args = [ownerId, ...ids];
  await withLocalTransaction(async (db) => {
    await db.execute(`UPDATE flashcards SET deleted_at = datetime('now') WHERE owner_id = $1 AND deleted_at IS NULL AND list_id IN (${placeholders})`, args);
    await db.execute(`UPDATE lists SET deleted_at = datetime('now') WHERE owner_id = $1 AND deleted_at IS NULL AND id IN (${placeholders})`, args);
  });
}

export async function listLocalFlashcards(ownerId: string, listId: string): Promise<LocalFlashcard[]> {
  const db = await openLocalDatabase();
  return db.select<LocalFlashcard[]>(
    `SELECT id, list_id, owner_id, term, translation, hint, example_text, example_translation, short_explanation, detailed_explanation, usage_notes, common_mistakes, note_text, word_hints_json, accepted_answers_en_json, accepted_answers_pt_json, image_url_a, image_url_b, audio_path_a, audio_path_b, status_group_uid, parent_card_id, layer_index FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL AND ${IN_PRACTICE_SQL} ORDER BY layer_index, rowid`,
    [ownerId, listId],
  );
}

/**
 * One page of a list's cards, in the same order as listLocalFlashcards. The SQL does the
 * slicing: reading the whole list to keep `slice(from, to)` made opening a 5,000-card
 * activity cost one full read per page (O(N^2)) and never finish for larger lists.
 */
export async function listLocalFlashcardsPage(ownerId: string, listId: string, offset: number, limit: number): Promise<LocalFlashcard[]> {
  return measureRuntimeAsync("sqlite:flashcards.page", async () => {
    const db = await openLocalDatabase();
    return db.select<LocalFlashcard[]>(
      `SELECT id, list_id, owner_id, term, translation, hint, example_text, example_translation, short_explanation, detailed_explanation, usage_notes, common_mistakes, note_text, word_hints_json, accepted_answers_en_json, accepted_answers_pt_json, image_url_a, image_url_b, audio_path_a, audio_path_b, status_group_uid, parent_card_id, layer_index FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL AND ${IN_PRACTICE_SQL} ORDER BY layer_index, rowid LIMIT $3 OFFSET $4`,
      [ownerId, listId, Math.max(1, Math.floor(limit)), Math.max(0, Math.floor(offset))],
    );
  }, { kind: "sqlite_query", count: (rows) => rows.length });
}

/** Cards the student sees in a list (layer heads left out): the number shown on screens and in the MCP. */
export async function countLocalPlayableFlashcards(ownerId: string, listId: string): Promise<number> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL AND ${PLAYABLE_CARD_SQL}`,
    [ownerId, listId],
  );
  return Number(rows[0]?.n ?? 0);
}

/** Number of live card rows in a list, layer heads included (the study loader pages over rows), without reading them. */
export async function countLocalFlashcards(ownerId: string, listId: string): Promise<number> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL AND ${IN_PRACTICE_SQL}`,
    [ownerId, listId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function createLocalFlashcard(input: Omit<LocalCardRow, "id">): Promise<string> {
  return insertLocalCard(await openLocalDatabase(), { ...input, id: newId() });
}

export async function updateLocalFlashcard(ownerId: string, flashcardId: string, changes: Partial<Pick<LocalFlashcard, "term" | "translation" | "hint" | "image_url_a" | "image_url_b" | "audio_path_a" | "audio_path_b" | "example_text" | "example_translation" | "short_explanation" | "detailed_explanation" | "usage_notes" | "common_mistakes" | "note_text" | "word_hints_json" | "accepted_answers_en_json" | "accepted_answers_pt_json">>): Promise<void> {
  const entries = Object.entries(changes).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  const assignments = entries.map(([key], index) => `${key} = $${index + 3}`).join(", ");
  await (await openLocalDatabase()).execute(
    `UPDATE flashcards SET ${assignments}, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [ownerId, flashcardId, ...entries.map(([, value]) => value ?? null)],
  );
}

export async function deleteLocalFlashcards(ownerId: string, listId: string, flashcardIds: string[]): Promise<void> {
  const ids = Array.from(new Set(flashcardIds.filter(Boolean)));
  if (ids.length === 0) return;
  const db = await openLocalDatabase();
  const placeholders = ids.map((_, index) => `$${index + 3}`).join(", ");
  const args = [ownerId, listId, ...ids];
  await db.execute(
    `UPDATE flashcards SET deleted_at = datetime('now') WHERE owner_id = $1 AND list_id = $2 AND (id IN (${placeholders}) OR parent_card_id IN (${placeholders}))`,
    args,
  );
}

/** Moves cards with their layers. Their study history moves with them, so the card keeps its progress in the new list. */
export async function moveLocalFlashcards(ownerId: string, flashcardIds: string[], targetListId: string): Promise<void> {
  const ids = Array.from(new Set(flashcardIds.filter(Boolean)));
  if (ids.length === 0) return;
  const placeholders = ids.map((_, index) => `$${index + 3}`).join(", ");
  const args = [targetListId, ownerId, ...ids];
  await withLocalTransaction(async (tx) => {
    await tx.execute(
      `UPDATE study_progress_events SET list_id = $1 WHERE user_id = $2 AND flashcard_id IN (SELECT id FROM flashcards WHERE owner_id = $2 AND (id IN (${placeholders}) OR parent_card_id IN (${placeholders})))`,
      args,
    );
    await tx.execute(
      `UPDATE flashcards SET list_id = $1, updated_at = datetime('now') WHERE owner_id = $2 AND deleted_at IS NULL AND (id IN (${placeholders}) OR parent_card_id IN (${placeholders}))`,
      args,
    );
  });
}

async function swapSidesWhere(condition: string, args: unknown[]): Promise<number> {
  const db = await openLocalDatabase();
  const hinted = await db.select<Array<{ id: string; word_hints_json: string }>>(
    `SELECT id, word_hints_json FROM flashcards WHERE ${condition} AND deleted_at IS NULL AND word_hints_json IS NOT NULL AND word_hints_json NOT IN ('', '[]')`,
    args,
  );
  return withLocalTransaction(async (tx) => {
    const result = await tx.execute(`UPDATE flashcards SET term = translation, translation = term, image_url_a = image_url_b, image_url_b = image_url_a, updated_at = datetime('now') WHERE ${condition} AND deleted_at IS NULL`, args);
    for (const card of hinted) {
      await tx.execute("UPDATE flashcards SET word_hints_json = $1 WHERE id = $2", [flipWordHintSides(card.word_hints_json), card.id]);
    }
    return Number(result.rowsAffected ?? 0);
  });
}

export async function swapLocalFlashcardsSides(ownerId: string, listId: string): Promise<number> {
  return swapSidesWhere("owner_id = $1 AND list_id = $2", [ownerId, listId]);
}

/** Swaps the sides of some cards, with their layers. */
export async function swapLocalFlashcardSidesByIds(ownerId: string, flashcardIds: string[]): Promise<number> {
  const ids = Array.from(new Set(flashcardIds.filter(Boolean)));
  if (ids.length === 0) return 0;
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
  return swapSidesWhere(`owner_id = $1 AND (id IN (${placeholders}) OR parent_card_id IN (${placeholders}))`, [ownerId, ...ids]);
}

export type LocalFolderText = {
  id: string;
  folder_id: string;
  title: string;
  content: string;
  created_by: string | null;
  created_at?: string;
  updated_at?: string;
};

export async function getLocalFolderText(folderId: string): Promise<LocalFolderText | null> {
  const rows = await (await openLocalDatabase()).select<LocalFolderText[]>(
    "SELECT id, folder_id, title, content, created_by, created_at, updated_at FROM folder_texts WHERE folder_id = $1 ORDER BY updated_at DESC LIMIT 1",
    [folderId],
  );
  return rows[0] ?? null;
}

export async function saveLocalFolderText(folderId: string, createdBy: string, title: string, content: string): Promise<void> {
  const db = await openLocalDatabase();
  const current = await getLocalFolderText(folderId);
  if (current) {
    await db.execute(
      "UPDATE folder_texts SET title = $1, content = $2, updated_at = datetime('now') WHERE id = $3",
      [title, content, current.id],
    );
    return;
  }
  await db.execute(
    "INSERT INTO folder_texts (id, folder_id, title, content, created_by) VALUES ($1, $2, $3, $4, $5)",
    [newId(), folderId, title, content, createdBy],
  );
}

export async function deleteLocalFolderText(folderTextId: string): Promise<void> {
  await (await openLocalDatabase()).execute("DELETE FROM folder_texts WHERE id = $1", [folderTextId]);
}

