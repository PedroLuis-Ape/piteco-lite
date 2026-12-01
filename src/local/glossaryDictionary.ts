/**
 * Builds the dictionary of each institution from the three old glossaries, once. A term keeps every meaning it had:
 * the one with the most sources comes first and the others follow as alternatives. A set copied to many lists counts
 * as one source. French words that slipped into an English meaning are left out.
 */
import { classifyLanguageText, getLanguageBaseCode } from "../lib/languageClassifier";
import { normalizeCardText } from "../lib/cardIdentity";

export interface DictionaryInstitution {
  id: string;
  study_kind: string;
  lang_a: string | null;
}

export interface DictionaryList {
  id: string;
  institution_id: string | null;
  lang_a: string | null;
  lang_b: string | null;
}

export interface DictionaryRow {
  institution_id: string | null;
  list_id?: string | null;
  lang_a?: string | null;
  lang_b?: string | null;
  term: string | null;
  meaning: string | null;
  note?: string | null;
  active: boolean;
}

export interface DictionaryCard {
  institution_id: string | null;
  term: string | null;
  translation: string | null;
}

export interface DictionaryTerm {
  institution_id: string;
  kind: "translation" | "concept";
  term: string;
  meaning: string;
  note: string | null;
  term_language: string | null;
  meaning_language: string | null;
  sources: number;
}

export interface DictionaryReport {
  rows_read: number;
  rows_inactive: number;
  rows_without_home: number;
  terms: number;
  terms_with_alternatives: number;
  french_removed: number;
  by_institution: Record<string, { terms: number; rows: number; term_languages: Record<string, number> }>;
}

const NATIVE_LANGUAGE = "pt";
const FRENCH_WORDS = new Set(["comment", "où", "quand", "qui", "quoi", "quel", "quelle", "quels", "quelles", "pourquoi", "à qui", "combien", "avec", "devant", "derrière", "être", "avoir", "je", "nous", "vous", "ils", "elles", "suis", "sommes", "êtes", "sont", "c'est", "ça", "chez", "parce que", "pour"]);
const ENGLISH_WORDS = /\b(the|of|by|from|if|whether|least|to|for|at|in|on|with|and|or|one|you|it)\b/i;
const PORTUGUESE_MARK = /[ãõçáéíóúâêôà]|\b(de|que|não|para|por|uma|um|com|ele|ela|você|eu|nós|são|está|o|a|os|as|no|na|em|e|ou)\b/i;

const tokens = (text: string | null | undefined) => normalizeCardText(text).split(/[^\p{L}'-]+/u).filter(Boolean);
const meaningKey = (text: string | null | undefined) => normalizeCardText(text).replace(/[.!?()"“”]/g, "").trim();
const pieces = (text: string) => text.split(/[,;/]| ou /).map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);

function confidentLanguage(text: string | null | undefined): string | null {
  const score = classifyLanguageText(text);
  return score && score.confidence !== "low" ? score.lang : null;
}

/** Each language's words as this institution's own cards use them, which says more than a stored side. */
class Vocabulary {
  private readonly counts = new Map<string, { foreign: number; native: number }>();

  add(foreignText: string | null, nativeText: string | null) {
    for (const word of tokens(foreignText)) this.bump(word, "foreign");
    for (const word of tokens(nativeText)) this.bump(word, "native");
  }

  private bump(word: string, side: "foreign" | "native") {
    const entry = this.counts.get(word) ?? { foreign: 0, native: 0 };
    entry[side] += 1;
    this.counts.set(word, entry);
  }

  /** Above zero leans foreign, below leans native. */
  lean(text: string | null | undefined): number {
    return tokens(text).reduce((total, word) => {
      const entry = this.counts.get(word);
      if (!entry || entry.foreign === entry.native) return total;
      return total + (entry.foreign > entry.native ? 1 : -1);
    }, 0);
  }
}

function buildVocabulary(cards: DictionaryCard[], foreign: string): Vocabulary {
  const vocabulary = new Vocabulary();
  for (const card of cards) {
    const front = confidentLanguage(card.term);
    const back = confidentLanguage(card.translation);
    if (front === foreign && back !== foreign) vocabulary.add(card.term, card.translation);
    else if (back === foreign && front !== foreign) vocabulary.add(card.translation, card.term);
  }
  return vocabulary;
}

/** The language of a term, from the words around it. Stored sides disagree between lists that study the same pair. */
export function termLanguageOf(term: string | null, meaning: string | null, foreign: string, vocabulary?: Vocabulary): string {
  // The meaning decides first: a word spelled the same in both languages, like "do", only differs there.
  const text = String(meaning ?? "");
  if (foreign === "en" && ENGLISH_WORDS.test(text) && !PORTUGUESE_MARK.test(text)) return NATIVE_LANGUAGE;
  const meaningLean = vocabulary?.lean(meaning) ?? 0;
  if (meaningLean !== 0) return meaningLean > 0 ? NATIVE_LANGUAGE : foreign;
  const termLean = vocabulary?.lean(term) ?? 0;
  if (termLean !== 0) return termLean > 0 ? foreign : NATIVE_LANGUAGE;
  if (confidentLanguage(meaning) === foreign) return NATIVE_LANGUAGE;
  return foreign;
}

/** The language an institution studies: what it declares, or what most of its lists use besides Portuguese. */
export function foreignLanguageOf(institution: DictionaryInstitution, lists: DictionaryList[]): string {
  const declared = getLanguageBaseCode(institution.lang_a);
  if (declared && declared !== NATIVE_LANGUAGE) return declared;
  const counts = new Map<string, number>();
  for (const list of lists) {
    if (list.institution_id !== institution.id) continue;
    for (const code of [getLanguageBaseCode(list.lang_a), getLanguageBaseCode(list.lang_b)]) {
      if (code && code !== NATIVE_LANGUAGE) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? NATIVE_LANGUAGE;
}

type Meaning = { text: string; plain: number; copies: Set<number>; rows: number };
type Building = { institution_id: string; language: string; spellings: Map<string, number>; meanings: Map<string, Meaning>; notes: string[]; rows: number };

/** Lists that hold exactly the same glossary are one set copied, not many sources that agree. */
function copyGroups(rows: DictionaryRow[]): Map<string, number> {
  const signatures = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.list_id || !row.active) continue;
    signatures.set(row.list_id, [...(signatures.get(row.list_id) ?? []), `${row.term}\u0000${row.meaning}`]);
  }
  const bySignature = new Map<string, string[]>();
  for (const [listId, entries] of signatures) {
    const signature = entries.sort().join("\u0001");
    bySignature.set(signature, [...(bySignature.get(signature) ?? []), listId]);
  }
  const groups = new Map<string, number>();
  let next = 0;
  for (const lists of bySignature.values()) {
    if (lists.length < 2) continue;
    for (const listId of lists) groups.set(listId, next);
    next += 1;
  }
  return groups;
}

export function buildGlossaryDictionary(input: { institutions: DictionaryInstitution[]; lists: DictionaryList[]; rows: DictionaryRow[]; cards: DictionaryCard[] }): { terms: DictionaryTerm[]; report: DictionaryReport } {
  const foreign = new Map(input.institutions.map((item) => [item.id, foreignLanguageOf(item, input.lists)]));
  const knowledge = new Set(input.institutions.filter((item) => item.study_kind === "knowledge").map((item) => item.id));
  const vocabularies = new Map(input.institutions.map((item) => [item.id, buildVocabulary(input.cards.filter((card) => card.institution_id === item.id), foreign.get(item.id) ?? NATIVE_LANGUAGE)]));
  const homeOfLanguage = (language: string) => input.institutions.find((item) => !knowledge.has(item.id) && foreign.get(item.id) === language)?.id ?? null;
  const groups = copyGroups(input.rows);
  const report: DictionaryReport = { rows_read: input.rows.length, rows_inactive: 0, rows_without_home: 0, terms: 0, terms_with_alternatives: 0, french_removed: 0, by_institution: {} };
  const building = new Map<string, Building>();

  for (const row of input.rows) {
    if (!row.active) { report.rows_inactive += 1; continue; }
    const declared = [getLanguageBaseCode(row.lang_a), getLanguageBaseCode(row.lang_b)];
    const home = row.institution_id ?? (declared.includes("fr") ? homeOfLanguage("fr") : declared.includes("en") ? homeOfLanguage("en") : null);
    const text = String(row.term ?? "").replace(/\s+/g, " ").trim();
    if (!home || !text) { report.rows_without_home += 1; continue; }
    const language = knowledge.has(home) ? (foreign.get(home) ?? NATIVE_LANGUAGE) : termLanguageOf(text, row.meaning, foreign.get(home) ?? NATIVE_LANGUAGE, vocabularies.get(home));
    const key = `${home}\u0000${language}\u0000${normalizeCardText(text)}`;
    const entry = building.get(key) ?? { institution_id: home, language, spellings: new Map(), meanings: new Map(), notes: [], rows: 0 };
    entry.rows += 1;
    entry.spellings.set(text, (entry.spellings.get(text) ?? 0) + 1);
    if (row.note?.trim()) entry.notes.push(row.note.trim());
    const wanted = meaningKey(row.meaning);
    if (wanted) {
      const meaning = entry.meanings.get(wanted) ?? { text: String(row.meaning).trim(), plain: 0, copies: new Set<number>(), rows: 0 };
      meaning.rows += 1;
      const group = row.list_id ? groups.get(row.list_id) : undefined;
      if (group === undefined) meaning.plain += 1; else meaning.copies.add(group);
      entry.meanings.set(wanted, meaning);
    }
    building.set(key, entry);
  }

  const terms: DictionaryTerm[] = [];
  const sourcesOf = (meaning: Meaning) => meaning.plain + meaning.copies.size;
  for (const entry of building.values()) {
    const ordered = [...entry.meanings.values()].sort((left, right) => sourcesOf(right) - sourcesOf(left) || right.rows - left.rows);
    const seen = new Set<string>();
    const kept: string[] = [];
    let frenchRemoved = false;
    const studiesEnglish = foreign.get(entry.institution_id) === "en";
    for (const meaning of ordered) {
      for (const piece of pieces(meaning.text)) {
        const key = normalizeCardText(piece);
        if (seen.has(key)) continue;
        seen.add(key);
        if (studiesEnglish && FRENCH_WORDS.has(key)) { frenchRemoved = true; continue; }
        kept.push(piece);
      }
    }
    if (frenchRemoved) report.french_removed += 1;
    // A term whose only meaning looked French keeps it: dropping would lose the term.
    const meaning = kept.length ? kept.join(", ") : ordered.map((item) => item.text).join(", ");
    const term = [...entry.spellings.entries()].sort((left, right) => right[1] - left[1])[0][0];
    const isConcept = knowledge.has(entry.institution_id);
    const other = entry.language === NATIVE_LANGUAGE ? (foreign.get(entry.institution_id) ?? NATIVE_LANGUAGE) : NATIVE_LANGUAGE;
    terms.push({
      institution_id: entry.institution_id,
      kind: isConcept ? "concept" : "translation",
      term,
      meaning,
      note: entry.notes[0] ?? null,
      term_language: entry.language,
      meaning_language: isConcept ? entry.language : other,
      sources: ordered.reduce((total, item) => total + sourcesOf(item), 0),
    });
    if (ordered.length > 1) report.terms_with_alternatives += 1;
    const summary = (report.by_institution[entry.institution_id] ??= { terms: 0, rows: 0, term_languages: {} });
    summary.terms += 1;
    summary.rows += entry.rows;
    summary.term_languages[entry.language] = (summary.term_languages[entry.language] ?? 0) + 1;
  }
  report.terms = terms.length;
  return { terms, report };
}

interface Reader {
  select<T>(query: string, values?: unknown[]): Promise<T>;
}

interface Writer {
  execute(query: string, values?: unknown[]): Promise<unknown>;
}

const INSERT_BATCH = 150;

/** Runs once after the migration, in one transaction: a failure leaves everything as it was, to try again next time. */
export async function buildPendingLocalDictionary(db: Reader, transaction: (work: (tx: Writer) => Promise<void>) => Promise<void>): Promise<DictionaryReport | null> {
  const pending = await db.select<Array<{ value: string }>>("SELECT value FROM local_schema_meta WHERE key = 'glossary_dictionary_pending' LIMIT 1");
  if (!pending[0]) return null;
  const [institutions, lists, account, folder, list, cards] = await Promise.all([
    db.select<DictionaryInstitution[]>("SELECT id, study_kind, lang_a FROM institutions"),
    db.select<DictionaryList[]>("SELECT lists.id, folders.institution_id, lists.lang_a, lists.lang_b FROM lists LEFT JOIN folders ON folders.id = lists.folder_id WHERE lists.deleted_at IS NULL"),
    db.select<Array<Record<string, string | number | null>>>("SELECT owner_id, institution_id, lang_a, lang_b, original_text, translated_text, note, is_active FROM account_glossary"),
    db.select<Array<Record<string, string | number | null>>>("SELECT folders.institution_id, folder_glossary.original_text, folder_glossary.primary_translation, folder_glossary.alternative_translations, folder_glossary.note, folder_glossary.is_active FROM folder_glossary LEFT JOIN folders ON folders.id = folder_glossary.folder_id"),
    db.select<Array<Record<string, string | number | null>>>("SELECT folders.institution_id, list_glossary.list_id, list_glossary.original_text, list_glossary.translated_text, list_glossary.note, list_glossary.is_active FROM list_glossary LEFT JOIN lists ON lists.id = list_glossary.list_id LEFT JOIN folders ON folders.id = lists.folder_id"),
    db.select<DictionaryCard[]>("SELECT folders.institution_id, flashcards.term, flashcards.translation FROM flashcards JOIN lists ON lists.id = flashcards.list_id JOIN folders ON folders.id = lists.folder_id WHERE flashcards.deleted_at IS NULL AND lists.deleted_at IS NULL"),
  ]);
  const isActive = (value: unknown) => value === null || value === undefined || Number(value) !== 0;
  const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
  const alternatives = (value: unknown) => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(String(value));
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return String(value).split(",");
    }
  };
  const rows: DictionaryRow[] = [
    ...account.map((row) => ({ institution_id: text(row.institution_id), lang_a: text(row.lang_a), lang_b: text(row.lang_b), term: text(row.original_text), meaning: text(row.translated_text), note: text(row.note), active: isActive(row.is_active) })),
    ...folder.map((row) => ({ institution_id: text(row.institution_id), term: text(row.original_text), meaning: [row.primary_translation, ...alternatives(row.alternative_translations)].filter(Boolean).join(", "), note: text(row.note), active: isActive(row.is_active) })),
    ...list.map((row) => ({ institution_id: text(row.institution_id), list_id: text(row.list_id), term: text(row.original_text), meaning: text(row.translated_text), note: text(row.note), active: isActive(row.is_active) })),
  ];
  const { terms, report } = buildGlossaryDictionary({ institutions, lists, rows, cards });
  const owner = text(account[0]?.owner_id) ?? "local-admin";
  await transaction(async (tx) => {
    await tx.execute("DELETE FROM account_glossary");
    for (let start = 0; start < terms.length; start += INSERT_BATCH) {
      const part = terms.slice(start, start + INSERT_BATCH);
      const values: unknown[] = [];
      const groups = part.map((term) => {
        const first = values.length;
        values.push(crypto.randomUUID(), owner, term.term, term.meaning, term.note, "A", 1, term.institution_id, term.term_language, term.meaning_language, term.kind);
        return `(${Array.from({ length: 11 }, (_, index) => `$${first + index + 1}`).join(", ")}, datetime('now'), datetime('now'))`;
      });
      await tx.execute(`INSERT INTO account_glossary (id, owner_id, original_text, translated_text, note, side, is_active, institution_id, lang_a, lang_b, kind, created_at, updated_at) VALUES ${groups.join(", ")}`, values);
    }
    await tx.execute("DELETE FROM local_schema_meta WHERE key = 'glossary_dictionary_pending'");
    await tx.execute("INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('glossary_dictionary_report', $1, datetime('now'))", [JSON.stringify(report)]);
  });
  return report;
}
