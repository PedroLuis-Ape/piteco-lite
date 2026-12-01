/**
 * Writes to the dictionary of each institution, for the screens and the MCP alike. Whatever scope the caller names, a
 * term lands in the dictionary of that place's institution. The table has no trash column, so removing a term
 * deactivates it: every reader already skips inactive terms, and reactivating brings it back as it was.
 */
import { normalizeCardText } from "@/lib/cardIdentity";
import { foldText } from "@/lib/textFold";
import { openLocalDatabase, withLocalTransaction } from "./database";
import { foreignLanguageOf, termLanguageOf } from "./glossaryDictionary";
import { institutionOfLocalFolder, institutionOfLocalList } from "./glossaryRepository";
import { INSTITUTION_REQUIRED_MESSAGE } from "./libraryRepository";

const OWNER = "local-admin";

export type LocalGlossaryScope =
  | { scope: "account"; institution_id?: string | null }
  | { scope: "folder"; folder_id: string }
  | { scope: "list"; list_id: string };

export interface LocalGlossaryDraft {
  original_text: string;
  translated_text?: string | null;
  note?: string | null;
  side?: "A" | "B";
  is_active?: boolean;
  /** The term's language when the caller knows it (the smart glossary does); otherwise it is guessed. */
  language?: string | null;
}

export type LocalGlossaryTable = "account_glossary";
type ScopeName = LocalGlossaryScope["scope"];

/** Either the connection or an open transaction, so a batch can be one transaction. */
export interface GlossaryWriter {
  execute(query: string, values?: unknown[]): Promise<unknown>;
}

export function glossaryTable(_scope?: ScopeName): LocalGlossaryTable {
  return "account_glossary";
}

async function institutionOfTarget(target: LocalGlossaryScope): Promise<string> {
  const institutionId = target.scope === "folder"
    ? await institutionOfLocalFolder(OWNER, target.folder_id)
    : target.scope === "list"
      ? await institutionOfLocalList(OWNER, target.list_id)
      : target.institution_id ?? null;
  if (!institutionId) throw new Error(INSTITUTION_REQUIRED_MESSAGE);
  return institutionId;
}

type DictionarySettings = { kind: "translation" | "concept"; foreign: string; content: string | null };

async function settingsOf(institutionId: string): Promise<DictionarySettings> {
  const db = await openLocalDatabase();
  const [institution] = await db.select<Array<{ id: string; study_kind: string; lang_a: string | null }>>("SELECT id, study_kind, lang_a FROM institutions WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1", [OWNER, institutionId]);
  if (!institution) throw new Error("Esta instituição não existe mais.");
  const lists = await db.select<Array<{ id: string; institution_id: string | null; lang_a: string | null; lang_b: string | null }>>(
    "SELECT lists.id, folders.institution_id, lists.lang_a, lists.lang_b FROM lists JOIN folders ON folders.id = lists.folder_id WHERE lists.owner_id = $1 AND folders.institution_id = $2 AND lists.deleted_at IS NULL",
    [OWNER, institutionId],
  );
  return { kind: institution.study_kind === "knowledge" ? "concept" : "translation", foreign: foreignLanguageOf(institution, lists), content: institution.lang_a };
}

/** A term's language, and which of a word's two lives it is: "do" as fazer and "do" as "of the" are two terms. */
function languagesOf(settings: DictionarySettings, term: string, meaning: string | null | undefined, known?: string | null) {
  if (settings.kind === "concept") return { term: settings.content, meaning: settings.content };
  const language = known || termLanguageOf(term, meaning ?? null, settings.foreign);
  return { term: language, meaning: language === settings.foreign ? "pt" : settings.foreign };
}

// Grammar lives on accents: in a knowledge area "por que" and "porquê" are two different terms.
const sameTermKey = (settings: DictionarySettings, text: string) => (settings.kind === "concept" ? normalizeCardText(text) : foldText(text.trim()));

export async function createLocalGlossaryEntry(target: LocalGlossaryScope, draft: LocalGlossaryDraft, writer?: GlossaryWriter): Promise<string> {
  const institutionId = await institutionOfTarget(target);
  const settings = await settingsOf(institutionId);
  const db = writer ?? await openLocalDatabase();
  const id = crypto.randomUUID();
  const original = draft.original_text.trim();
  const languages = languagesOf(settings, original, draft.translated_text, draft.language);
  await db.execute(
    "INSERT INTO account_glossary (id, owner_id, original_text, translated_text, note, side, is_active, institution_id, lang_a, lang_b, kind, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, datetime('now'), datetime('now'))",
    [id, OWNER, original, draft.translated_text ?? null, draft.note ?? null, "A", draft.is_active === false ? 0 : 1, institutionId, languages.term, languages.meaning, settings.kind],
  );
  return id;
}

export async function updateLocalGlossaryEntry(_scope: ScopeName, id: string, changes: Partial<LocalGlossaryDraft>, writer?: GlossaryWriter): Promise<void> {
  const columns: Record<string, unknown> = {};
  if (changes.original_text !== undefined) columns.original_text = changes.original_text.trim();
  if (changes.note !== undefined) columns.note = changes.note;
  if (changes.is_active !== undefined) columns.is_active = changes.is_active ? 1 : 0;
  if (changes.translated_text !== undefined) columns.translated_text = changes.translated_text;
  const entries = Object.entries(columns);
  const language = changes.language?.trim().toLowerCase() || null;
  if (entries.length === 0 && !language) return;
  const assignments = entries.map(([key], index) => `${key} = $${index + 3}`);
  // A term marked in the wrong language takes the language given, and its meaning the other one the pair had: an
  // English term means something in Portuguese, a Portuguese term means something in the institution's language.
  if (language) {
    const slot = `$${entries.length + 3}`;
    assignments.push(`lang_b = CASE WHEN ${slot} = 'pt' THEN (CASE WHEN COALESCE(lang_a, 'pt') <> 'pt' THEN lang_a ELSE lang_b END) ELSE 'pt' END`);
    assignments.push(`lang_a = ${slot}`);
  }
  await (writer ?? await openLocalDatabase()).execute(
    `UPDATE account_glossary SET ${assignments.join(", ")}, updated_at = datetime('now') WHERE owner_id = $1 AND id = $2`,
    [OWNER, id, ...entries.map(([, value]) => value ?? null), ...(language ? [language] : [])],
  );
}

export async function setLocalGlossaryEntriesActive(_scope: ScopeName, ids: string[], active: boolean): Promise<void> {
  const db = await openLocalDatabase();
  for (const id of ids) {
    await db.execute("UPDATE account_glossary SET is_active = $1, updated_at = datetime('now') WHERE owner_id = $2 AND id = $3", [active ? 1 : 0, OWNER, id]);
  }
}

type DictionaryRow = { id: string; original_text: string; translated_text: string | null; note?: string | null; lang_a: string | null };

/**
 * The one rule for "this term already exists": same institution, same language, same term. A language dictionary
 * ignores accents and case; a knowledge one only ignores case. Without a meaning, the language is not known and any
 * language counts.
 */
export async function findLocalGlossaryDuplicate(target: LocalGlossaryScope, original: string, _side: "A" | "B", excludeId?: string, meaning?: string | null): Promise<string | null> {
  const institutionId = await institutionOfTarget(target);
  const settings = await settingsOf(institutionId);
  const trimmed = original.trim();
  const rows = await (await openLocalDatabase()).select<DictionaryRow[]>(
    "SELECT id, original_text, translated_text, lang_a FROM account_glossary WHERE owner_id = $1 AND institution_id = $2 AND COALESCE(is_active, 1) <> 0 AND length(trim(original_text)) BETWEEN $3 AND $4",
    [OWNER, institutionId, Math.max(0, trimmed.length - 3), trimmed.length + 3],
  );
  const wanted = sameTermKey(settings, trimmed);
  const language = meaning === undefined ? null : languagesOf(settings, trimmed, meaning).term;
  return rows.find((row) => row.id !== excludeId && sameTermKey(settings, row.original_text) === wanted && (!language || !row.lang_a || row.lang_a === language))?.id ?? null;
}

export async function findLocalGlossaryEntryScope(id: string): Promise<ScopeName | null> {
  const rows = await (await openLocalDatabase()).select<Array<{ id: string }>>("SELECT id FROM account_glossary WHERE owner_id = $1 AND id = $2 LIMIT 1", [OWNER, id]);
  return rows.length ? "account" : null;
}

/** Edits a term, refusing to turn it into a copy of another. */
export async function editLocalGlossaryEntryAnywhere(id: string, changes: Partial<LocalGlossaryDraft>): Promise<void> {
  const db = await openLocalDatabase();
  const [row] = await db.select<Array<{ original_text: string; translated_text: string | null; institution_id: string | null }>>("SELECT original_text, translated_text, institution_id FROM account_glossary WHERE owner_id = $1 AND id = $2", [OWNER, id]);
  if (!row) throw new Error("Este termo não existe mais.");
  if (changes.original_text !== undefined && row.institution_id) {
    const existing = await findLocalGlossaryDuplicate({ scope: "account", institution_id: row.institution_id }, changes.original_text, "A", id, changes.translated_text ?? row.translated_text);
    if (existing) throw new Error(`O termo "${changes.original_text.trim()}" já existe neste glossário.`);
  }
  await updateLocalGlossaryEntry("account", id, changes);
}

/** Removing never deletes: the term is deactivated and can be brought back. */
export async function deactivateLocalGlossaryEntriesAnywhere(ids: string[]): Promise<void> {
  await withLocalTransaction(async (tx) => {
    for (const id of ids) await updateLocalGlossaryEntry("account", id, { is_active: false }, tx);
  });
}

export interface LocalGlossaryImportResult {
  inserted: number;
  updated: number;
  skipped: number;
}

const meaningPieces = (text: string | null | undefined) => String(text ?? "").split(",").map((part) => part.trim()).filter(Boolean);

/**
 * Merges a batch in one transaction: a new term is added, a new meaning joins the term as an alternative, and what is
 * already there is skipped. A meaning never replaces another.
 */
export async function importLocalGlossaryEntries(target: LocalGlossaryScope, entries: LocalGlossaryDraft[], dryRun = false): Promise<LocalGlossaryImportResult> {
  const institutionId = await institutionOfTarget(target);
  const settings = await settingsOf(institutionId);
  const rows = await (await openLocalDatabase()).select<DictionaryRow[]>(
    "SELECT id, original_text, translated_text, note, lang_a FROM account_glossary WHERE owner_id = $1 AND institution_id = $2 AND COALESCE(is_active, 1) <> 0",
    [OWNER, institutionId],
  );
  const keyOf = (text: string, language: string | null) => `${language ?? ""}\u0000${sameTermKey(settings, text)}`;
  const known = new Map(rows.map((row) => [keyOf(row.original_text, row.lang_a), row]));
  const result: LocalGlossaryImportResult = { inserted: 0, updated: 0, skipped: 0 };
  const work = async (writer?: GlossaryWriter) => {
    for (const entry of entries) {
      const key = keyOf(entry.original_text, languagesOf(settings, entry.original_text.trim(), entry.translated_text, entry.language).term);
      const current = known.get(key);
      if (!current) {
        result.inserted += 1;
        known.set(key, { id: "", original_text: entry.original_text, translated_text: entry.translated_text ?? null, note: entry.note ?? null, lang_a: null });
        if (writer) await createLocalGlossaryEntry({ scope: "account", institution_id: institutionId }, entry, writer);
        continue;
      }
      const have = meaningPieces(current.translated_text);
      const haveKeys = new Set(have.map((piece) => foldText(piece)));
      const fresh = meaningPieces(entry.translated_text).filter((piece) => !haveKeys.has(foldText(piece)));
      if (!fresh.length) {
        result.skipped += 1;
        continue;
      }
      result.updated += 1;
      const merged = [...have, ...fresh].join(", ");
      current.translated_text = merged;
      // A note already written stays: a new meaning only brings its note when the term had none.
      const note = current.note ? undefined : entry.note ?? undefined;
      if (writer && current.id) await updateLocalGlossaryEntry("account", current.id, { translated_text: merged, note }, writer);
    }
  };
  if (dryRun) await work();
  else await withLocalTransaction(work);
  return result;
}
