import { getLanguageBaseCode } from "@/lib/languageClassifier";
import { openLocalDatabase } from "./database";
import { LOCAL_LIST_INSTITUTION_SQL } from "./libraryRepository";

/** The subset of the cloud glossary contract consumed by Study. */
export type LocalGlossaryEntry = {
  id: string;
  owner_id: string;
  original_text: string;
  translated_text: string;
  note: string | null;
  side: "A" | "B";
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type LocalListGlossaryRow = Omit<LocalGlossaryEntry, "translated_text" | "is_active"> & {
  translated_text: string | null;
  is_active: boolean | number | null;
};

function active(value: boolean | number | null): boolean {
  return value === null || value === true || value === 1;
}

function mapListRow(row: LocalListGlossaryRow): LocalGlossaryEntry {
  return {
    ...row,
    translated_text: row.translated_text ?? "",
    is_active: active(row.is_active),
  };
}

/** Each institution has one dictionary, read by all its folders and lists. */
export async function institutionOfLocalFolder(ownerId: string, folderId: string): Promise<string | null> {
  const rows = await (await openLocalDatabase()).select<Array<{ institution_id: string | null }>>("SELECT institution_id FROM folders WHERE owner_id = $1 AND id = $2 LIMIT 1", [ownerId, folderId]);
  return rows[0]?.institution_id ?? null;
}

export async function institutionOfLocalList(ownerId: string, listId: string): Promise<string | null> {
  const rows = await (await openLocalDatabase()).select<Array<{ institution_id: string | null }>>(`SELECT (${LOCAL_LIST_INSTITUTION_SQL}) AS institution_id FROM lists WHERE lists.owner_id = $1 AND lists.id = $2 LIMIT 1`, [ownerId, listId]);
  return rows[0]?.institution_id ?? null;
}

async function dictionaryRows(ownerId: string, institutionId: string | null, activeOnly: boolean): Promise<LocalGlossaryEntry[]> {
  const rows = await (await openLocalDatabase()).select<LocalListGlossaryRow[]>(
    `SELECT id, owner_id, original_text, translated_text, note, side, is_active, created_at, updated_at FROM account_glossary WHERE owner_id = $1 AND institution_id IS $2 ${activeOnly ? "AND COALESCE(is_active, 1) <> 0" : ""} ORDER BY created_at, id`,
    [ownerId, institutionId],
  );
  return rows.map(mapListRow);
}

/** A list has no glossary of its own any more: the dictionary of its institution already holds its terms. */
export async function listLocalListGlossary(_ownerId: string, _listId: string): Promise<LocalGlossaryEntry[]> {
  return [];
}

/** The dictionary of a folder's institution, inactive terms included, for the screen that manages it. Study never reads this. */
export async function listLocalFolderGlossaryForManagement(ownerId: string, folderId: string): Promise<LocalGlossaryEntry[]> {
  return dictionaryRows(ownerId, await institutionOfLocalFolder(ownerId, folderId), false);
}

export async function listLocalFolderGlossary(ownerId: string, folderId: string): Promise<LocalGlossaryEntry[]> {
  return dictionaryRows(ownerId, await institutionOfLocalFolder(ownerId, folderId), true);
}

const ACCOUNT_GLOSSARY_COLUMNS = "id, owner_id, original_text, translated_text, note, side, is_active, institution_id, lang_a, lang_b, created_at, updated_at";

export type LocalAccountGlossaryEntry = LocalGlossaryEntry & { institution_id: string | null; lang_a: string | null; lang_b: string | null };

// One read is shared by every screen that needs the whole set (study hints, coverage) instead
// of each opening of an activity pulling every entry over IPC again. Another process, like the
// local MCP, can change the table, so the cheap version check decides whether the read still holds.
// Study reads only its institution's part: a few institutions hold tens of thousands of terms, and moving all of them
// through the app's bridge to keep one dictionary was what kept a phone waiting for the glossary.
type GlossaryScope = { institutionId: string | null } | null;
interface GlossaryRead { ownerId: string; version: string; promise: Promise<LocalAccountGlossaryEntry[]> }
const accountGlossaryCache = new Map<string, GlossaryRead>();
const ALL_INSTITUTIONS = "*";
const scopeKey = (scope: GlossaryScope) => (scope ? `i:${scope.institutionId ?? ""}` : ALL_INSTITUTIONS);

export function clearLocalAccountGlossaryCache(): void {
  accountGlossaryCache.clear();
}

async function accountGlossaryVersion(ownerId: string): Promise<string> {
  const rows = await (await openLocalDatabase()).select<Array<{ version: string }>>(
    "SELECT COUNT(*) || ':' || SUM(COALESCE(is_active, 1) <> 0) || ':' || COALESCE(MAX(updated_at), '') AS version FROM account_glossary WHERE owner_id = $1",
    [ownerId],
  );
  return rows[0]?.version ?? "";
}

async function readAccountGlossary(ownerId: string, scope: GlossaryScope): Promise<LocalAccountGlossaryEntry[]> {
  const version = await accountGlossaryVersion(ownerId);
  const key = scopeKey(scope);
  const cached = accountGlossaryCache.get(key);
  if (cached?.ownerId === ownerId && cached.version === version) return cached.promise;
  // The whole set is already in memory and current: its part for one institution costs nothing to cut out.
  const whole = scope ? accountGlossaryCache.get(ALL_INSTITUTIONS) : undefined;
  const promise = whole?.ownerId === ownerId && whole.version === version
    ? whole.promise.then((entries) => entries.filter((entry) => (entry.institution_id ?? null) === scope!.institutionId))
    : (async () => {
      const db = await openLocalDatabase();
      const rows = await db.select<Array<LocalListGlossaryRow & { institution_id: string | null; lang_a: string | null; lang_b: string | null }>>(
        scope
          ? `SELECT ${ACCOUNT_GLOSSARY_COLUMNS} FROM account_glossary WHERE owner_id = $1 AND institution_id IS $2 AND COALESCE(is_active, 1) <> 0 ORDER BY created_at, id`
          : `SELECT ${ACCOUNT_GLOSSARY_COLUMNS} FROM account_glossary WHERE owner_id = $1 AND COALESCE(is_active, 1) <> 0 ORDER BY created_at, id`,
        scope ? [ownerId, scope.institutionId] : [ownerId],
      );
      return rows.map((row) => ({ ...mapListRow(row), institution_id: row.institution_id, lang_a: row.lang_a, lang_b: row.lang_b }));
    })();
  // Study moves between a handful of institutions; older reads are let go so memory stays bounded.
  if (accountGlossaryCache.size >= 4 && !accountGlossaryCache.has(key)) {
    const oldest = Array.from(accountGlossaryCache.keys()).find((name) => name !== ALL_INSTITUTIONS);
    if (oldest) accountGlossaryCache.delete(oldest);
  }
  const read = { ownerId, version, promise };
  accountGlossaryCache.set(key, read);
  // A failed read must not stay cached.
  promise.catch(() => { if (accountGlossaryCache.get(key) === read) accountGlossaryCache.delete(key); });
  return promise;
}

export function listLocalAccountGlossary(ownerId: string): Promise<LocalAccountGlossaryEntry[]> {
  return readAccountGlossary(ownerId, null);
}

/**
 * Whether a term belongs in a list: its dictionary is the list's institution, and the term is in a language the list
 * studies. Nothing crosses institutions, so French terms never show up while studying English.
 */
export function accountEntryAppliesToList(
  entry: Pick<LocalAccountGlossaryEntry, "institution_id" | "lang_a" | "lang_b">,
  list: { institutionId: string | null; langA: string | null; langB: string | null },
): boolean {
  if ((entry.institution_id ?? null) !== (list.institutionId ?? null)) return false;
  const languages = [getLanguageBaseCode(list.langA), getLanguageBaseCode(list.langB)].filter(Boolean);
  const termLanguage = getLanguageBaseCode(entry.lang_a);
  return languages.length === 0 || !termLanguage || languages.includes(termLanguage);
}

/** The dictionary keeps a term's language, and which side that is depends on how each list is set up. */
function sideInList(entry: LocalAccountGlossaryEntry, list: { langA: string | null; langB: string | null }): "A" | "B" {
  const termLanguage = getLanguageBaseCode(entry.lang_a);
  if (!termLanguage) return entry.side;
  return getLanguageBaseCode(list.langA) !== termLanguage && getLanguageBaseCode(list.langB) === termLanguage ? "B" : "A";
}

/** The part of the dictionary a list can use. */
export async function listLocalAccountGlossaryForList(ownerId: string, listId: string): Promise<LocalAccountGlossaryEntry[]> {
  const [list] = await (await openLocalDatabase()).select<Array<{ institution_id: string | null; lang_a: string | null; lang_b: string | null }>>(
    `SELECT (${LOCAL_LIST_INSTITUTION_SQL}) AS institution_id, lists.lang_a, lists.lang_b FROM lists WHERE lists.owner_id = $1 AND lists.id = $2 LIMIT 1`,
    [ownerId, listId],
  );
  if (!list) return listLocalAccountGlossary(ownerId);
  const entries = await readAccountGlossary(ownerId, { institutionId: list.institution_id ?? null });
  const scope = { institutionId: list.institution_id, langA: list.lang_a, langB: list.lang_b };
  return entries.filter((entry) => accountEntryAppliesToList(entry, scope)).map((entry) => ({ ...entry, side: sideInList(entry, scope) }));
}

/** Every entry, inactive ones included, for the screen that manages the glossary. Study never reads this. */
export async function listLocalAccountGlossaryForManagement(ownerId: string): Promise<LocalGlossaryEntry[]> {
  const rows = await (await openLocalDatabase()).select<LocalListGlossaryRow[]>(
    `SELECT ${ACCOUNT_GLOSSARY_COLUMNS} FROM account_glossary WHERE owner_id = $1 ORDER BY created_at, id`,
    [ownerId],
  );
  return rows.map(mapListRow);
}

export interface LocalAccountGlossaryPageQuery {
  ownerId: string;
  offset: number;
  limit: number;
  status?: "all" | "active" | "inactive";
  side?: "all" | "A" | "B";
  search?: string;
  /** Leave undefined for every institution. */
  institutionId?: string | null;
}

/** SQLite's LIKE and lower() only fold ASCII, so only an ASCII query can be answered in SQL. */
export function canSearchInSql(search: string): boolean {
  return /^[\x20-\x7e]*$/.test(search);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * One page of the account glossary plus the filtered total, computed by SQLite. Same
 * rules as the in-memory filter it replaces: the status and side filters are exact, and the
 * search is a case-insensitive substring of the term, translation or note. Returns null when
 * the search needs Unicode folding (the caller falls back).
 */
export async function pageLocalAccountGlossaryRows(query: LocalAccountGlossaryPageQuery): Promise<{ rows: LocalGlossaryEntry[]; total: number } | null> {
  const search = (query.search ?? "").trim().toLowerCase();
  if (!canSearchInSql(search)) return null;
  const where = ["owner_id = $1"];
  const args: unknown[] = [query.ownerId];
  if (query.status === "active") where.push("COALESCE(is_active, 1) <> 0");
  if (query.status === "inactive") where.push("COALESCE(is_active, 1) = 0");
  if (query.side === "A" || query.side === "B") { args.push(query.side); where.push(`side = $${args.length}`); }
  if (query.institutionId !== undefined) { args.push(query.institutionId); where.push(`institution_id IS $${args.length}`); }
  if (search) {
    args.push(`%${escapeLike(search)}%`);
    const p = `$${args.length}`;
    where.push(`(lower(original_text) LIKE ${p} ESCAPE '\\' OR lower(COALESCE(translated_text, '')) LIKE ${p} ESCAPE '\\' OR lower(COALESCE(note, '')) LIKE ${p} ESCAPE '\\')`);
  }
  const clause = where.join(" AND ");
  const db = await openLocalDatabase();
  const [totals, rows] = await Promise.all([
    db.select<Array<{ n: number }>>(`SELECT COUNT(*) AS n FROM account_glossary WHERE ${clause}`, args),
    db.select<LocalListGlossaryRow[]>(
      `SELECT ${ACCOUNT_GLOSSARY_COLUMNS} FROM account_glossary WHERE ${clause} ORDER BY created_at, id LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, Math.max(1, Math.floor(query.limit)), Math.max(0, Math.floor(query.offset))],
    ),
  ]);
  return { rows: rows.map(mapListRow), total: Number(totals[0]?.n ?? 0) };
}

export interface LocalFolderGlossaryPageQuery {
  ownerId: string;
  folderId: string;
  offset: number;
  limit: number;
  side?: "A" | "B" | null;
}

/**
 * One page of a folder's glossary plus its total, computed by SQLite, same rules and order as
 * listLocalFolderGlossary. Only for a page WITHOUT a text search: the folder search matches with
 * its own accent/case normalisation (folderGlossaryIdentity), which SQLite cannot reproduce, so a
 * search keeps reading the folder and filtering in memory.
 */
export async function pageLocalFolderGlossaryRows(query: LocalFolderGlossaryPageQuery): Promise<{ rows: LocalGlossaryEntry[]; total: number }> {
  const args: unknown[] = [query.ownerId, await institutionOfLocalFolder(query.ownerId, query.folderId)];
  let clause = "owner_id = $1 AND institution_id IS $2";
  if (query.side === "A" || query.side === "B") { args.push(query.side); clause += ` AND side = $${args.length}`; }
  const db = await openLocalDatabase();
  const [totals, rows] = await Promise.all([
    db.select<Array<{ n: number }>>(`SELECT COUNT(*) AS n FROM account_glossary WHERE ${clause}`, args),
    db.select<LocalListGlossaryRow[]>(
      `SELECT id, owner_id, original_text, translated_text, note, side, is_active, created_at, updated_at FROM account_glossary WHERE ${clause} ORDER BY created_at, id LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, Math.max(1, Math.floor(query.limit)), Math.max(0, Math.floor(query.offset))],
    ),
  ]);
  return { rows: rows.map(mapListRow), total: Number(totals[0]?.n ?? 0) };
}

/** Total and active counts of a folder's glossary, without reading its entries. */
export async function statsLocalFolderGlossary(ownerId: string, folderId: string): Promise<{ total: number; active: number }> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ total: number; active: number | null }>>(
    "SELECT COUNT(*) AS total, SUM(COALESCE(is_active, 1) <> 0) AS active FROM account_glossary WHERE owner_id = $1 AND institution_id IS $2",
    [ownerId, await institutionOfLocalFolder(ownerId, folderId)],
  );
  return { total: Number(rows[0]?.total ?? 0), active: Number(rows[0]?.active ?? 0) };
}

/** Totals for the glossary header in one aggregate query. */
export async function statsLocalAccountGlossary(ownerId: string, institutionId?: string | null): Promise<{ total: number; active: number; sideA: number; sideB: number }> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ total: number; active: number | null; sideA: number | null; sideB: number | null }>>(
    `SELECT COUNT(*) AS total,
            SUM(COALESCE(is_active, 1) <> 0) AS active,
            SUM(CASE WHEN side = 'A' THEN 1 ELSE 0 END) AS sideA,
            SUM(CASE WHEN side = 'B' THEN 1 ELSE 0 END) AS sideB
       FROM account_glossary WHERE owner_id = $1 ${institutionId === undefined ? "" : "AND institution_id IS $2"}`,
    institutionId === undefined ? [ownerId] : [ownerId, institutionId],
  );
  return { total: Number(rows[0]?.total ?? 0), active: Number(rows[0]?.active ?? 0), sideA: Number(rows[0]?.sideA ?? 0), sideB: Number(rows[0]?.sideB ?? 0) };
}
