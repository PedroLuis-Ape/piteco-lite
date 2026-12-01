/**
 * "Does this word already exist anywhere in my library?"
 *
 * The question the person asks before making a flashcard, and the one an AI has to ask before creating thousands.
 * It looks at every institution at once, ignores case and accents, matches WHOLE words (so "art" does not find
 * "party"), looks inside sentences, and says where each hit lives. Words that show up everywhere ("the", "de") are
 * reported as common, with a count instead of a flood.
 *
 * The matching is pure and works on rows, so the app and the MCP share it and it can be tested without a database.
 */
import { openLocalDatabase } from "./database";

export interface WordIndexInput {
  institutions: Array<{ id: string; name: string }>;
  folders: Array<{ id: string; parent_id: string | null; title: string; institution_id: string | null }>;
  lists: Array<{ id: string; title: string; folder_id: string | null; institution_id: string | null }>;
  cards: Array<{ id: string; list_id: string; term: string | null; translation: string | null; example_text?: string | null; example_translation?: string | null }>;
  entries: Array<{ id: string; original_text: string | null; translated_text: string | null; institution_id: string | null }>;
}

export type WordMatchKind = "term" | "sentence" | "similar" | "dictionary";
export type WordStatus = "ja_existe" | "em_frases" | "so_no_dicionario" | "nova";

export interface WordMatch {
  kind: WordMatchKind;
  id: string;
  list_id?: string;
  institution: string | null;
  place: string;
  term: string;
  translation: string;
  /** For "similar": the form that was found, such as "running" for "run". */
  form?: string;
}

export interface WordVerdict {
  word: string;
  status: WordStatus;
  /** Appears in so many places that repeating it is expected: a preposition, a connector. */
  common: boolean;
  counts: Record<WordMatchKind, number>;
  institutions: Array<{ name: string; cards: number }>;
  /** Institutions whose dictionary has the word. */
  dictionaryIn: string[];
  matches: WordMatch[];
  truncated: boolean;
  summary: string;
}

export interface WordScope {
  institutionIds?: ReadonlySet<string>;
  listIds?: ReadonlySet<string>;
}

export interface WordLookupOptions {
  scope?: WordScope;
  includeSimilar?: boolean;
  /** Matches kept per word. The counts always cover all of them. */
  limit?: number;
}

/** Above this many cards, a word is a normal part of the language, not something to avoid repeating. */
export const COMMON_WORD_CARDS = 25;
const DEFAULT_LIMIT = 12;

/** Lower case, no accents, and everything that is not a letter or a digit becomes one space. */
export function foldWord(text: string | null | undefined): string {
  if (!text) return "";
  return text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Plurals, past forms, -ing and a few more: enough to see that "running" is the word "run" again. */
export function wordForms(word: string): Set<string> {
  const forms = new Set<string>();
  if (word.length < 3 || word.includes(" ")) return forms;
  for (const suffix of ["s", "es", "ed", "d", "ing", "ly", "er", "ers", "mente"]) forms.add(word + suffix);
  if (word.endsWith("e")) { forms.add(`${word.slice(0, -1)}ing`); forms.add(`${word.slice(0, -1)}ed`); forms.add(`${word}r`); forms.add(`${word}rs`); }
  if (word.endsWith("y")) { forms.add(`${word.slice(0, -1)}ies`); forms.add(`${word.slice(0, -1)}ied`); forms.add(`${word.slice(0, -1)}ily`); }
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(word)) { forms.add(`${word}${word.slice(-1)}ing`); forms.add(`${word}${word.slice(-1)}ed`); forms.add(`${word}${word.slice(-1)}er`); }
  if (word.endsWith("ies")) { forms.add(`${word.slice(0, -3)}y`); }
  if (word.endsWith("es")) forms.add(word.slice(0, -2));
  if (word.endsWith("s") && word.length > 3) forms.add(word.slice(0, -1));
  if (word.endsWith("ed")) { forms.add(word.slice(0, -2)); forms.add(word.slice(0, -1)); }
  if (word.endsWith("ing") && word.length > 5) {
    const stem = word.slice(0, -3);
    forms.add(stem); forms.add(`${stem}e`);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) forms.add(stem.slice(0, -1));
  }
  if (word.endsWith("ly") && word.length > 4) forms.add(word.slice(0, -2));
  if (word.endsWith("ao")) forms.add(`${word.slice(0, -2)}oes`);
  forms.delete(word);
  return new Set([...forms].filter((form) => form.length >= 3));
}

interface IndexedCard {
  id: string;
  listId: string;
  term: string;
  translation: string;
  folded: [string, string, string, string];
}
interface IndexedEntry { id: string; institutionId: string | null; original: string; translated: string; folded: [string, string] }

export interface WordIndex {
  cards: IndexedCard[];
  entries: IndexedEntry[];
  cardsByToken: Map<string, number[]>;
  cardsByWhole: Map<string, number[]>;
  entriesByToken: Map<string, number[]>;
  entriesByWhole: Map<string, number[]>;
  placeOfList: Map<string, { institutionId: string | null; institution: string | null; place: string }>;
  institutionName: Map<string, string>;
  builtAt: number;
}

function push<K>(map: Map<K, number[]>, key: K, value: number): void {
  const list = map.get(key);
  if (!list) map.set(key, [value]);
  else if (list[list.length - 1] !== value) list.push(value);
}

export function buildWordIndex(input: WordIndexInput): WordIndex {
  const institutionName = new Map(input.institutions.map((item) => [item.id, item.name] as const));
  const folderById = new Map(input.folders.map((folder) => [folder.id, folder] as const));
  const placeOfList = new Map<string, { institutionId: string | null; institution: string | null; place: string }>();
  for (const list of input.lists) {
    const names: string[] = [];
    let institutionId = list.institution_id;
    let folder = list.folder_id ? folderById.get(list.folder_id) : undefined;
    for (let guard = 0; folder && guard < 32; guard += 1) {
      names.unshift(folder.title);
      institutionId = folder.institution_id ?? institutionId;
      folder = folder.parent_id ? folderById.get(folder.parent_id) : undefined;
    }
    const institution = institutionId ? institutionName.get(institutionId) ?? null : null;
    placeOfList.set(list.id, { institutionId, institution, place: [institution, ...names, list.title].filter(Boolean).join(" › ") });
  }

  const index: WordIndex = {
    cards: [], entries: [], cardsByToken: new Map(), cardsByWhole: new Map(), entriesByToken: new Map(), entriesByWhole: new Map(),
    placeOfList, institutionName, builtAt: Date.now(),
  };
  for (const card of input.cards) {
    if (!placeOfList.has(card.list_id)) continue;
    const folded: IndexedCard["folded"] = [foldWord(card.term), foldWord(card.translation), foldWord(card.example_text), foldWord(card.example_translation)];
    if (!folded.some(Boolean)) continue;
    const at = index.cards.push({ id: card.id, listId: card.list_id, term: card.term ?? "", translation: card.translation ?? "", folded }) - 1;
    if (folded[0]) push(index.cardsByWhole, folded[0], at);
    if (folded[1]) push(index.cardsByWhole, folded[1], at);
    for (const field of folded) for (const token of field.split(" ")) if (token) push(index.cardsByToken, token, at);
  }
  for (const entry of input.entries) {
    const folded: IndexedEntry["folded"] = [foldWord(entry.original_text), foldWord(entry.translated_text)];
    if (!folded[0] && !folded[1]) continue;
    const at = index.entries.push({ id: entry.id, institutionId: entry.institution_id, original: entry.original_text ?? "", translated: entry.translated_text ?? "", folded }) - 1;
    if (folded[0]) push(index.entriesByWhole, folded[0], at);
    if (folded[1]) push(index.entriesByWhole, folded[1], at);
    for (const field of folded) for (const token of field.split(" ")) if (token) push(index.entriesByToken, token, at);
  }
  return index;
}

const containsWords = (folded: string, query: string) => folded === query || ` ${folded} `.includes(` ${query} `);

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
}

function summarize(word: string, status: WordStatus, counts: WordVerdict["counts"], common: boolean, matches: WordMatch[], institutions: WordVerdict["institutions"], dictionaryIn: string[]): string {
  const quoted = `“${word}”`;
  const places = [...new Set(matches.filter((match) => match.kind === "term").map((match) => match.place))];
  const names = institutions.filter((item) => item.cards > 0).map((item) => item.name).join(", ");
  const dictionaryNames = dictionaryIn.join(", ");
  let text: string;
  if (status === "nova") text = `${quoted} ainda não existe em nenhuma instituição.`;
  else if (status === "ja_existe") {
    const shown = places.slice(0, 2).join(" · ");
    text = `${quoted} já existe como card (${plural(counts.term, "card", "cards")}): ${shown}${places.length > 2 ? ` e mais ${places.length - 2}` : ""}.`;
    if (counts.sentence) text += ` Também aparece em ${plural(counts.sentence, "frase", "frases")}.`;
  } else if (status === "em_frases") {
    text = `${quoted} não é um card por si só, mas aparece em ${plural(counts.sentence, "frase", "frases")}${names ? ` de ${names}` : ""}.`;
    if (!counts.sentence && counts.similar) text = `${quoted} não existe, mas há ${plural(counts.similar, "card parecido", "cards parecidos")} (outra forma da palavra).`;
  } else text = `${quoted} só está no dicionário${dictionaryNames ? ` de ${dictionaryNames}` : ""}.`;
  if (status !== "so_no_dicionario" && dictionaryNames) text += ` Está também no dicionário de ${dictionaryNames}.`;
  if (common) text += " É uma palavra comum, é normal ela se repetir.";
  return text;
}

/** Whether `word` is already somewhere in the library, and where. */
export function lookupWord(index: WordIndex, word: string, options: WordLookupOptions = {}): WordVerdict {
  const query = foldWord(word);
  const limit = options.limit ?? DEFAULT_LIMIT;
  const counts: WordVerdict["counts"] = { term: 0, sentence: 0, similar: 0, dictionary: 0 };
  const matches: WordMatch[] = [];
  const perInstitution = new Map<string, number>();
  const scope = options.scope;
  const empty = (): WordVerdict => ({ word: word.trim(), status: "nova", common: false, counts, institutions: [], dictionaryIn: [], matches: [], truncated: false, summary: `“${word.trim()}” ainda não existe em nenhuma instituição.` });
  if (!query) return empty();

  const inScope = (listId: string) => {
    const place = index.placeOfList.get(listId);
    if (!place) return false;
    if (scope?.listIds && !scope.listIds.has(listId)) return false;
    if (scope?.institutionIds && !(place.institutionId && scope.institutionIds.has(place.institutionId))) return false;
    return true;
  };
  const seen = new Set<number>();
  const add = (at: number, kind: Exclude<WordMatchKind, "dictionary">, form?: string) => {
    const card = index.cards[at];
    if (seen.has(at) || !inScope(card.listId)) return;
    seen.add(at);
    counts[kind] += 1;
    const place = index.placeOfList.get(card.listId)!;
    if (place.institution) perInstitution.set(place.institution, (perInstitution.get(place.institution) ?? 0) + 1);
    matches.push({ kind, id: card.id, list_id: card.listId, institution: place.institution, place: place.place, term: card.term, translation: card.translation, form });
  };

  for (const at of index.cardsByWhole.get(query) ?? []) add(at, "term");

  const tokens = query.split(" ");
  const rarest = tokens.reduce((best, token) => ((index.cardsByToken.get(token)?.length ?? 0) < (index.cardsByToken.get(best)?.length ?? 0) ? token : best), tokens[0]);
  for (const at of index.cardsByToken.get(rarest) ?? []) {
    if (seen.has(at)) continue;
    if (index.cards[at].folded.some((field) => containsWords(field, query))) add(at, "sentence");
  }

  if (options.includeSimilar !== false && tokens.length === 1) {
    for (const form of wordForms(query)) {
      for (const at of index.cardsByToken.get(form) ?? []) add(at, "similar", form);
    }
  }

  const dictionaryInstitutions = new Set<string>();
  const entrySeen = new Set<number>();
  const addEntry = (at: number) => {
    const entry = index.entries[at];
    if (entrySeen.has(at)) return;
    if (scope?.institutionIds && !(entry.institutionId && scope.institutionIds.has(entry.institutionId))) return;
    if (scope?.listIds && !scope.institutionIds) {
      const allowed = new Set([...scope.listIds].map((id) => index.placeOfList.get(id)?.institutionId).filter(Boolean));
      if (!(entry.institutionId && allowed.has(entry.institutionId))) return;
    }
    entrySeen.add(at);
    counts.dictionary += 1;
    const institution = entry.institutionId ? index.institutionName.get(entry.institutionId) ?? null : null;
    if (institution) dictionaryInstitutions.add(institution);
    matches.push({ kind: "dictionary", id: entry.id, institution, place: institution ? `${institution} › Dicionário` : "Dicionário", term: entry.original, translation: entry.translated });
  };
  for (const at of index.entriesByWhole.get(query) ?? []) addEntry(at);
  const entryRarest = tokens.reduce((best, token) => ((index.entriesByToken.get(token)?.length ?? 0) < (index.entriesByToken.get(best)?.length ?? 0) ? token : best), tokens[0]);
  for (const at of index.entriesByToken.get(entryRarest) ?? []) {
    if (!entrySeen.has(at) && index.entries[at].folded.some((field) => containsWords(field, query))) addEntry(at);
  }

  const status: WordStatus = counts.term > 0 ? "ja_existe"
    : counts.sentence + counts.similar > 0 ? "em_frases"
      : counts.dictionary > 0 ? "so_no_dicionario" : "nova";
  const common = counts.term + counts.sentence >= COMMON_WORD_CARDS;
  const order: Record<WordMatchKind, number> = { term: 0, sentence: 1, similar: 2, dictionary: 3 };
  matches.sort((a, b) => order[a.kind] - order[b.kind] || a.place.localeCompare(b.place, "pt-BR"));
  const institutions = [...perInstitution].map(([name, cards]) => ({ name, cards })).sort((a, b) => b.cards - a.cards);
  for (const name of dictionaryInstitutions) if (!perInstitution.has(name)) institutions.push({ name, cards: 0 });
  const dictionaryIn = [...dictionaryInstitutions].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const kept = matches.slice(0, limit);
  return { word: word.trim(), status, common, counts, institutions, dictionaryIn, matches: kept, truncated: matches.length > kept.length, summary: summarize(word.trim(), status, counts, common, kept, institutions, dictionaryIn) };
}

export function lookupWords(index: WordIndex, words: string[], options: WordLookupOptions = {}): WordVerdict[] {
  const first = new Map<string, string>();
  for (const word of words) {
    const key = foldWord(word) || word.trim();
    if (key && !first.has(key)) first.set(key, word);
  }
  const unique = [...first.values()];
  return unique.map((word) => lookupWord(index, word, options));
}

/** Everything the lookup needs, in a handful of queries. Only live things count. */
export async function loadWordIndex(): Promise<WordIndex> {
  const db = await openLocalDatabase();
  const [institutions, folders, lists, cards, entries] = await Promise.all([
    db.select<WordIndexInput["institutions"]>("SELECT id, name FROM institutions WHERE deleted_at IS NULL"),
    db.select<WordIndexInput["folders"]>("SELECT id, parent_id, title, institution_id FROM folders WHERE deleted_at IS NULL"),
    db.select<WordIndexInput["lists"]>("SELECT id, title, folder_id, institution_id FROM lists WHERE deleted_at IS NULL"),
    db.select<WordIndexInput["cards"]>("SELECT flashcards.id, flashcards.list_id, flashcards.term, flashcards.translation, flashcards.example_text, flashcards.example_translation FROM flashcards JOIN lists ON lists.id = flashcards.list_id WHERE flashcards.deleted_at IS NULL AND lists.deleted_at IS NULL"),
    db.select<WordIndexInput["entries"]>("SELECT id, original_text, translated_text, institution_id FROM account_glossary WHERE COALESCE(is_active, 1) <> 0"),
  ]);
  const live = new Set(institutions.map((item) => item.id));
  return buildWordIndex({ institutions, folders, lists, cards, entries: entries.filter((entry) => entry.institution_id && live.has(entry.institution_id)) });
}

let cached: Promise<WordIndex> | null = null;
// Long on purpose: building it reads the whole library. Anything that changes the library clears it (forgetWordIndex).
const CACHE_MS = 10 * 60_000;

/** For the screens: one read serves every keystroke until something in the library changes. */
export function wordIndexForScreen(): Promise<WordIndex> {
  if (!cached) {
    cached = loadWordIndex().catch((error) => { cached = null; throw error; });
    setTimeout(() => { cached = null; }, CACHE_MS);
  }
  return cached;
}

export function forgetWordIndex(): void {
  cached = null;
}
