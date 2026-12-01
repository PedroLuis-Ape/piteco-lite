/**
 * The institutions of the local database: the top level of the library, one per study area. The screens and the MCP
 * both change them here, so an AI can do exactly what the person can.
 */
import { optionalLanguageTag } from "@/lib/mcp/domain/validation";
import { openLocalDatabase, withLocalTransaction } from "./database";
import { LOCAL_LIST_INSTITUTION_SQL, PLAYABLE_CARD_SQL } from "./libraryRepository";

export type InstitutionStudyKind = "language" | "knowledge";

export interface LocalInstitution {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  study_kind: InstitutionStudyKind;
  lang_a: string | null;
  lang_b: string | null;
  tts_enabled: number;
  created_at: string;
  updated_at: string;
}

/** What an institution holds, to tell the person what deleting it takes along. */
export interface InstitutionContent {
  folders: number;
  lists: number;
  cards: number;
  terms: number;
}

export interface TrashedInstitution {
  id: string;
  name: string;
  deleted_at: string;
  folders: number;
  lists: number;
}

export interface LocalInstitutionSettings {
  name?: string;
  description?: string | null;
  color?: string;
  study_kind?: InstitutionStudyKind;
  lang_a?: string | null;
  lang_b?: string | null;
  tts_enabled?: boolean;
}

const COLUMNS = "id, owner_id, name, description, color, icon, study_kind, lang_a, lang_b, tts_enabled, created_at, updated_at";
const DEFAULT_COLOR = "#6366f1";
const DEFAULT_KNOWLEDGE_LANGUAGE = "pt-BR";

export async function listLocalInstitutions(ownerId: string): Promise<LocalInstitution[]> {
  return (await openLocalDatabase()).select<LocalInstitution[]>(
    `SELECT ${COLUMNS} FROM institutions WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC, name COLLATE NOCASE`,
    [ownerId],
  );
}

async function getLocalInstitution(ownerId: string, institutionId: string): Promise<LocalInstitution> {
  const rows = await (await openLocalDatabase()).select<LocalInstitution[]>(`SELECT ${COLUMNS} FROM institutions WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1`, [ownerId, institutionId]);
  if (!rows[0]) throw new Error("Esta instituição não existe mais.");
  return rows[0];
}

async function assertNameIsFree(ownerId: string, name: string, exceptId?: string): Promise<void> {
  const taken = (await listLocalInstitutions(ownerId)).some((item) => item.id !== exceptId && item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
  if (taken) throw new Error(`Já existe uma instituição chamada "${name}".`);
}

function cleanName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new Error("Digite o nome da instituição.");
  return clean;
}

/** Knowledge has one content language, so both sides always carry it and nothing has to ask for two. */
function languagesFor(kind: InstitutionStudyKind, langA: string | null | undefined, langB: string | null | undefined) {
  const a = optionalLanguageTag(langA, "lang_a", null) ?? null;
  if (kind === "knowledge") {
    const content = a ?? DEFAULT_KNOWLEDGE_LANGUAGE;
    return { lang_a: content, lang_b: content };
  }
  return { lang_a: a, lang_b: optionalLanguageTag(langB, "lang_b", null) ?? null };
}

export async function createLocalInstitution(ownerId: string, input: LocalInstitutionSettings & { name: string; id?: string }): Promise<string> {
  const name = cleanName(input.name);
  await assertNameIsFree(ownerId, name);
  const kind = input.study_kind ?? "language";
  const languages = languagesFor(kind, input.lang_a, input.lang_b);
  const id = input.id ?? crypto.randomUUID();
  await (await openLocalDatabase()).execute(
    "INSERT INTO institutions (id, owner_id, name, description, color, study_kind, lang_a, lang_b, tts_enabled) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    [id, ownerId, name, input.description?.trim() || null, input.color ?? DEFAULT_COLOR, kind, languages.lang_a, languages.lang_b, (input.tts_enabled ?? kind === "language") ? 1 : 0],
  );
  return id;
}

/** Changes the defaults of new folders and lists. What already exists keeps its own settings. */
export async function updateLocalInstitution(ownerId: string, institutionId: string, changes: LocalInstitutionSettings): Promise<void> {
  const current = await getLocalInstitution(ownerId, institutionId);
  const name = changes.name === undefined ? current.name : cleanName(changes.name);
  if (name !== current.name) await assertNameIsFree(ownerId, name, institutionId);
  const kind = changes.study_kind ?? current.study_kind;
  const languages = languagesFor(kind, changes.lang_a === undefined ? current.lang_a : changes.lang_a, changes.lang_b === undefined ? current.lang_b : changes.lang_b);
  const voice = changes.tts_enabled === undefined ? current.tts_enabled : changes.tts_enabled ? 1 : 0;
  await withLocalTransaction(async (tx) => {
    await tx.execute(
    "UPDATE institutions SET name = $3, description = $4, color = $5, study_kind = $6, lang_a = $7, lang_b = $8, tts_enabled = $9, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2",
    [
      ownerId,
      institutionId,
      name,
      changes.description === undefined ? current.description : changes.description?.trim() || null,
      changes.color ?? current.color,
      kind,
      languages.lang_a,
      languages.lang_b,
      voice,
    ],
    );
    // The switch means the voice of everything in the institution, so turning it on makes the play buttons appear.
    if (voice !== current.tts_enabled) {
      await tx.execute("UPDATE folders SET tts_enabled = $3 WHERE owner_id = $1 AND institution_id = $2 AND deleted_at IS NULL", [ownerId, institutionId, voice]);
      await tx.execute(`UPDATE lists SET tts_enabled = $3 WHERE owner_id = $1 AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2 AND deleted_at IS NULL`, [ownerId, institutionId, voice]);
    }
  });
}

/** An institution only goes away empty, so removing one can never leave folders, lists or terms without a home. */
export async function deleteEmptyLocalInstitution(ownerId: string, institutionId: string): Promise<void> {
  const db = await openLocalDatabase();
  await getLocalInstitution(ownerId, institutionId);
  const count = async (sql: string) => Number((await db.select<Array<{ n: number }>>(sql, [ownerId, institutionId]))[0]?.n ?? 0);
  const folders = await count("SELECT COUNT(*) AS n FROM folders WHERE owner_id = $1 AND institution_id = $2 AND deleted_at IS NULL");
  const lists = await count(`SELECT COUNT(*) AS n FROM lists WHERE owner_id = $1 AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2 AND deleted_at IS NULL`);
  const terms = await count("SELECT COUNT(*) AS n FROM account_glossary WHERE owner_id = $1 AND institution_id = $2");
  if (folders || lists || terms) {
    throw new Error(`Esta instituição ainda tem ${folders} pasta(s), ${lists} lista(s) e ${terms} termo(s) de glossário. Mova tudo antes de removê-la.`);
  }
  await db.execute("DELETE FROM institutions WHERE owner_id = $1 AND id = $2", [ownerId, institutionId]);
}

export async function describeLocalInstitution(ownerId: string, institutionId: string): Promise<InstitutionContent> {
  await getLocalInstitution(ownerId, institutionId);
  const db = await openLocalDatabase();
  const count = async (sql: string) => Number((await db.select<Array<{ n: number }>>(sql, [ownerId, institutionId]))[0]?.n ?? 0);
  const [folders, lists, cards, terms] = await Promise.all([
    count("SELECT COUNT(*) AS n FROM folders WHERE owner_id = $1 AND institution_id = $2 AND deleted_at IS NULL"),
    count(`SELECT COUNT(*) AS n FROM lists WHERE owner_id = $1 AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2 AND deleted_at IS NULL`),
    count(`SELECT COUNT(*) AS n FROM flashcards WHERE owner_id = $1 AND deleted_at IS NULL AND ${PLAYABLE_CARD_SQL} AND list_id IN (SELECT lists.id FROM lists WHERE (${LOCAL_LIST_INSTITUTION_SQL}) = $2)`),
    count("SELECT COUNT(*) AS n FROM account_glossary WHERE owner_id = $1 AND institution_id = $2"),
  ]);
  return { folders, lists, cards, terms };
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Deletes an institution that still has things in it: they all go to the trash with it, in one moment, and come back
 * with it. The person has to type the name, so a stray click cannot take a whole study area. The dictionary stays put.
 */
export async function trashLocalInstitution(ownerId: string, institutionId: string, confirmName: string): Promise<void> {
  const institution = await getLocalInstitution(ownerId, institutionId);
  if (!sameName(confirmName ?? "", institution.name)) {
    throw new Error(`Digite o nome da instituição, "${institution.name}", para apagar.`);
  }
  const db = await openLocalDatabase();
  const [{ t }] = await db.select<Array<{ t: string }>>("SELECT datetime('now') AS t");
  const args = [ownerId, institutionId, t];
  await withLocalTransaction(async (tx) => {
    await tx.execute(
      `UPDATE flashcards SET deleted_at = $3, updated_at = $3 WHERE owner_id = $1 AND deleted_at IS NULL AND list_id IN (SELECT lists.id FROM lists WHERE lists.owner_id = $1 AND lists.deleted_at IS NULL AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2)`,
      args,
    );
    await tx.execute(`UPDATE lists SET deleted_at = $3, updated_at = $3 WHERE owner_id = $1 AND deleted_at IS NULL AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2`, args);
    await tx.execute("UPDATE folders SET deleted_at = $3, updated_at = $3 WHERE owner_id = $1 AND deleted_at IS NULL AND institution_id = $2", args);
    await tx.execute("UPDATE institutions SET deleted_at = $3, updated_at = $3 WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL", args);
  });
}

export async function listTrashedLocalInstitutions(ownerId: string): Promise<TrashedInstitution[]> {
  return (await openLocalDatabase()).select<TrashedInstitution[]>(
    `SELECT institutions.id, institutions.name, institutions.deleted_at,
            (SELECT COUNT(*) FROM folders WHERE folders.institution_id = institutions.id AND folders.deleted_at >= institutions.deleted_at) AS folders,
            (SELECT COUNT(*) FROM lists WHERE (${LOCAL_LIST_INSTITUTION_SQL}) = institutions.id AND lists.deleted_at >= institutions.deleted_at) AS lists
       FROM institutions WHERE institutions.owner_id = $1 AND institutions.deleted_at IS NOT NULL ORDER BY institutions.deleted_at DESC`,
    [ownerId],
  );
}

/**
 * Brings back the institution and what went to the trash with it. Things deleted on their own before stay in the
 * trash. If another institution took the name meanwhile, this one comes back with "(restaurada)" after it.
 */
export async function restoreLocalInstitution(ownerId: string, institutionId: string): Promise<{ name: string; renamed: boolean }> {
  const db = await openLocalDatabase();
  const [row] = await db.select<Array<{ name: string; deleted_at: string | null }>>(
    "SELECT name, deleted_at FROM institutions WHERE owner_id = $1 AND id = $2 LIMIT 1",
    [ownerId, institutionId],
  );
  if (!row?.deleted_at) throw new Error("Esta instituição não está na lixeira.");
  const taken = (await listLocalInstitutions(ownerId)).map((item) => item.name);
  let name = row.name;
  for (let n = 1; taken.some((other) => sameName(other, name)); n += 1) {
    name = `${row.name} (restaurada${n > 1 ? ` ${n}` : ""})`;
  }
  const args = [ownerId, institutionId, row.deleted_at];
  await withLocalTransaction(async (tx) => {
    await tx.execute("UPDATE institutions SET deleted_at = NULL, name = $3, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2", [ownerId, institutionId, name]);
    await tx.execute("UPDATE folders SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND institution_id = $2 AND deleted_at >= $3", args);
    await tx.execute(`UPDATE lists SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2 AND deleted_at >= $3`, args);
    await tx.execute(
      `UPDATE flashcards SET deleted_at = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND list_id IN (SELECT lists.id FROM lists WHERE lists.owner_id = $1 AND lists.deleted_at IS NULL AND (${LOCAL_LIST_INSTITUTION_SQL}) = $2) AND deleted_at >= $3`,
      args,
    );
  });
  return { name, renamed: name !== row.name };
}

/**
 * Gives another institution its own copy of a dictionary, skipping what it already has. Dictionaries stay separate
 * afterwards: this is for splitting an institution in two without its lists losing their hints.
 */
export async function copyLocalDictionary(ownerId: string, fromId: string, toId: string): Promise<number> {
  await getLocalInstitution(ownerId, fromId);
  await getLocalInstitution(ownerId, toId);
  const result = await (await openLocalDatabase()).execute(
    `INSERT INTO account_glossary (id, owner_id, original_text, translated_text, note, side, is_active, institution_id, lang_a, lang_b, kind, created_at, updated_at)
     SELECT lower(hex(randomblob(16))), owner_id, original_text, translated_text, note, side, is_active, $3, lang_a, lang_b, kind, datetime('now'), datetime('now')
     FROM account_glossary AS source
     WHERE source.owner_id = $1 AND source.institution_id = $2 AND COALESCE(source.is_active, 1) <> 0
       AND NOT EXISTS (SELECT 1 FROM account_glossary AS own WHERE own.owner_id = $1 AND own.institution_id = $3 AND lower(own.original_text) = lower(source.original_text) AND COALESCE(own.lang_a, '') = COALESCE(source.lang_a, ''))`,
    [ownerId, fromId, toId],
  );
  return Number(result.rowsAffected ?? 0);
}

/** Folders and lists left outside every institution, as can happen after restoring an old backup. */
export async function countLooseLocalLibrary(ownerId: string): Promise<number> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ n: number }>>(
    `SELECT (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND institution_id IS NULL AND deleted_at IS NULL)
          + (SELECT COUNT(*) FROM lists WHERE owner_id = $1 AND (${LOCAL_LIST_INSTITUTION_SQL}) IS NULL AND deleted_at IS NULL) AS n`,
    [ownerId],
  );
  return Number(rows[0]?.n ?? 0);
}
