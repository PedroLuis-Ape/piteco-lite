// The one background queue for the audio of flashcards and glossary terms. What is pending is always
// "the cards minus the audio cache", so importing never waits, a restart continues where it stopped,
// and a text used by a card and a term is one item. Only failures are stored, in app_preferences.
//
// Order: what is on screen is a click and goes straight to the engine (P0); then the next cards of the
// study session and the glossary terms linked to them; then terms the student is browsing; then the rest
// of the cards in import order. One audio at a time, in the engine's worker, never on the page thread.
//
// A real library has around 180,000 glossary rows and over 60,000 distinct audios, most of them terms
// never heard. So terms are not generated in advance: they are read from the database, a few at a time,
// when a card that contains them is coming up or their screen is open.
import { openLocalDatabase } from "@/local/database";
import { LOCAL_LIST_INSTITUTION_SQL } from "@/local/libraryRepository";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import { getSpeechRate } from "../components/SpeechRateControl";
import { generationSpeechRate } from "./speechRate";
import { isAbortLike, type AudioPriority } from "./audioWorkScheduler";
import { cleanTextForTTS } from "./speech";
import { canUseWorkerEngine } from "./supertonicWorkerEngine";
import { getNeuralPauseMap, getNeuralSteps, getNeuralVoiceMap } from "./neuralVoiceSettings";
import { resolveDeckOrientation } from "./resolveDeckOrientation";
import { downloadOfflineNeuralTts, isOfflineNeuralAudioCached, pageEngineIsBackgroundBlocked, preloadOfflineNeuralTts, resetNeuralEngine } from "./offlineNeuralTts";
import { cloudVoice } from "./cloudVoice";
import { isNeuralLanguageSupported, resolveTtsRequest, resolveTtsSegments } from "./resolveTtsRequest";
import { getLanguageBaseCode } from "@/lib/languageClassifier";

const SIGNATURE_CHECK_MS = 15_000;
const PAUSE_BETWEEN_ITEMS_MS = 150;
const SCAN_BATCH = 100;
/** Longest stretch of scanning between two chances for the page to draw. */
const SCAN_SLICE_MS = 8;
export const MAX_AUDIO_ATTEMPTS = 3;
const RETRY_DELAY_MS = 10 * 60_000;
/** Different items failing one after another say the engine is down, not that those texts are bad. */
const ENGINE_DOWN_AFTER_ITEMS = 3;
const ENGINE_RETRY_DELAYS_MS = [60_000, 2 * 60_000, 5 * 60_000];
/** How long an item the engine declined waits, when nothing went wrong with it. */
const DECLINED_ITEM_DELAY_MS = 60_000;
const PAUSED_KEY = "piteco.neural-tts.queue-paused";
const FAILURES_PREFERENCE = "neural_audio_queue_failures";
export const STUDY_LOOKAHEAD_CARDS = 20;

export interface NeuralAudioJob {
  text: string;
  language: string;
}

export interface NeuralAudioStatus {
  state: "idle" | "scanning" | "running" | "paused" | "paused-no-engine" | "engine-retrying";
  total: number;
  done: number;
  failed: number;
}

export interface LibraryEntry {
  /** Glossary row id, so browsing a term can bring its audio forward. */
  glossaryId?: string;
  listId?: string | null;
  folderId?: string | null;
  /** The term as it appears on a card; a glossary entry follows the cards that contain it. */
  matchText?: string;
  sides: Array<{ text: string | null; language: string | null }>;
}

export interface QueueFailure {
  attempts: number;
  nextAt: number;
}

/**
 * The audio a text needs, as a click would ask for it: one per language when the text mixes languages.
 * Text whose language is unknown or not in the model is left for the click, which reports it.
 */
export function audioJobsForText(text: string | null | undefined, language: string | null | undefined): NeuralAudioJob[] {
  const cleaned = cleanTextForTTS(text ?? "");
  if (!cleaned) return [];
  const resolution = resolveTtsRequest(cleaned, { sideLanguage: language });
  if (resolution.mixed) {
    const segments = resolveTtsSegments(cleaned, { sideLanguage: language });
    if (segments.length > 1) {
      return segments
        .filter((segment) => isNeuralLanguageSupported(segment.languageCode))
        .map((segment) => ({ text: segment.text, language: segment.languageCode }));
    }
  }
  if (!resolution.languageCode || !isNeuralLanguageSupported(resolution.languageCode)) return [];
  return [{ text: cleaned, language: resolution.languageCode }];
}

export const jobId = (job: NeuralAudioJob) => `${job.language}\u0000${job.text}`;

function normalizedForMatch(text: string): string {
  return ` ${text.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

/**
 * What SQLite's lower() returns for a term written with a capital accent. It only folds ASCII, so "Água" stays "Água"
 * and never equals "água": the search has to ask for those forms too.
 */
export function sqlLowerForms(sequence: string): string[] {
  const capitalized = (word: string) => (/^[^\x00-\x7f]/.test(word) ? `${word[0].toLocaleUpperCase()}${word.slice(1)}` : word);
  const [first = "", ...rest] = sequence.split(" ");
  return [...new Set([sequence, [capitalized(first), ...rest].join(" "), sequence.split(" ").map(capitalized).join(" ")])];
}

/** The word sequences of these texts, for finding glossary terms in the database. */
export function textWordSequences(texts: string[], maxWords = 5, limit = 400): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    const words = normalizedForMatch(text).trim().split(" ").filter(Boolean);
    for (let start = 0; start < words.length; start += 1) {
      for (let size = 1; size <= maxWords && start + size <= words.length; size += 1) {
        found.add(words.slice(start, start + size).join(" "));
        if (found.size >= limit) return [...found];
      }
    }
  }
  return [...found];
}

/** Of these glossary terms, the audio of those in scope that appear as whole words in these texts. */
export function linkedGlossaryJobs(
  entries: LibraryEntry[],
  texts: string[],
  listIds: Set<string>,
  folderIds: Set<string>,
): NeuralAudioJob[] {
  const haystack = texts.map(normalizedForMatch);
  const jobs: NeuralAudioJob[] = [];
  for (const entry of entries) {
    if (!entry.matchText) continue;
    const inScope = entry.listId ? listIds.has(entry.listId) : entry.folderId ? folderIds.has(entry.folderId) : true;
    if (!inScope) continue;
    const needle = normalizedForMatch(entry.matchText);
    if (needle.trim() && haystack.some((text) => text.includes(needle))) {
      for (const side of entry.sides) jobs.push(...audioJobsForText(side.text, side.language));
    }
  }
  return jobs;
}

type Row = Record<string, string | number | null>;
const str = (value: Row[string] | undefined) => (value === null || value === undefined ? null : String(value));

/**
 * Cards in import order, in the languages a study session would use: a deck whose sides contradict its
 * list settings is read through the same vote the study screen uses, so the audio matches a click.
 */
export function cardEntriesFromRows(cards: Row[]): { entries: LibraryEntry[]; invertedLists: Set<string> } {
  const byList = new Map<string, Row[]>();
  for (const row of cards) {
    const id = String(row.list_id);
    const rows = byList.get(id);
    if (rows) rows.push(row);
    else byList.set(id, [row]);
  }
  const invertedLists = new Set<string>();
  const languages = new Map<string, { a: string | null; b: string | null }>();
  for (const [listId, rows] of byList) {
    const langA = str(rows[0].lang_a);
    const langB = str(rows[0].lang_b);
    const orientation = langA && langB
      ? resolveDeckOrientation({ langA, langB, cards: rows.map((row) => ({ term: String(row.term ?? ""), translation: String(row.translation ?? "") })) })
      : null;
    if (orientation?.inverted) invertedLists.add(listId);
    languages.set(listId, { a: orientation?.langA ?? langA, b: orientation?.langB ?? langB });
  }
  const dated = cards.map((row, order) => {
    const language = languages.get(String(row.list_id));
    return {
      at: String(row.created_at ?? ""),
      order,
      entry: {
        listId: str(row.list_id),
        folderId: str(row.folder_id),
        sides: [{ text: str(row.term), language: language?.a ?? null }, { text: str(row.translation), language: language?.b ?? null }],
      } as LibraryEntry,
    };
  });
  dated.sort((left, right) => left.at.localeCompare(right.at) || left.order - right.order);
  return { entries: dated.map(({ entry }) => entry), invertedLists };
}

function textLanguageIs(text: Row[string], language: string | null): boolean {
  const code = getLanguageBaseCode(language);
  return Boolean(code) && getLanguageBaseCode(resolveTtsRequest(cleanTextForTTS(str(text) ?? "")).languageCode) === code;
}

/** A glossary side follows the term's own side (A or B), and the deck's orientation when the term belongs to a list. */
export function glossaryEntriesFromRows(rows: { listGlossary: Row[]; folderGlossary: Row[]; accountGlossary: Row[] }, invertedLists: ReadonlySet<string> = new Set()): LibraryEntry[] {
  const sides = (row: Row, translation: Row[string], inverted: boolean) => {
    const onB = (row.side === "B") !== inverted;
    const stored = str(onB ? row.lang_b : row.lang_a);
    const other = str(onB ? row.lang_a : row.lang_b);
    // Stored sides are unreliable in imported glossaries. When the text says it is the list's other language, believe it.
    const textIsOther = textLanguageIs(row.original_text, other) && !textLanguageIs(row.original_text, stored);
    return [
      { text: str(row.original_text), language: textIsOther ? other : stored },
      { text: str(translation), language: textIsOther ? stored : other },
    ];
  };
  return [
    ...rows.listGlossary.map((row) => ({
      glossaryId: str(row.id) ?? undefined,
      listId: str(row.list_id),
      matchText: str(row.original_text) ?? undefined,
      sides: sides(row, row.translated_text, invertedLists.has(String(row.list_id))),
    })),
    ...rows.folderGlossary.map((row) => ({
      glossaryId: str(row.id) ?? undefined,
      folderId: str(row.folder_id),
      matchText: str(row.original_text) ?? undefined,
      sides: [{ text: str(row.original_text), language: str(row.source_language) }, { text: str(row.primary_translation), language: str(row.target_language) }],
    })),
    ...rows.accountGlossary.map((row) => ({
      glossaryId: str(row.id) ?? undefined,
      matchText: str(row.original_text) ?? undefined,
      sides: sides(row, row.translated_text, false),
    })),
  ];
}

const WORD_TOKEN = /[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*/gu;
const MAX_TERM_WORDS = 5;

/** Every glossary term and translation of each institution, in the folded form a card's words are compared in. */
export function glossaryFormsByInstitution(rows: Row[]): Map<string, Set<string>> {
  const forms = new Map<string, Set<string>>();
  for (const row of rows) {
    const institution = str(row.institution_id) ?? "";
    let set = forms.get(institution);
    if (!set) { set = new Set(); forms.set(institution, set); }
    for (const text of [str(row.original_text), ...(str(row.translated_text) ?? "").split(/\s*[,;]\s*/u)]) {
      const folded = folderGlossaryIdentity(text);
      if (folded) set.add(folded);
    }
  }
  return forms;
}

/**
 * The glossary words a student can tap on the cards. A tap speaks the word exactly as the card shows it ("Cashier" at
 * the start of a sentence), in the language of that side, so that is the audio prepared: the phone then downloads it
 * instead of loading the voice model on the tap, which took seconds and could lose the tap's permission to play.
 */
export function glossaryWordEntries(cards: LibraryEntry[], formsByInstitution: Map<string, Set<string>>, institutionOfList: Map<string, string | null>): LibraryEntry[] {
  const entries: LibraryEntry[] = [];
  const seen = new Set<string>();
  for (const card of cards) {
    const forms = formsByInstitution.get(institutionOfList.get(card.listId ?? "") ?? "");
    if (!forms?.size) continue;
    for (const side of card.sides) {
      if (!side.text || !side.language) continue;
      const tokens = Array.from(side.text.matchAll(WORD_TOKEN), (match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
      for (let first = 0; first < tokens.length; first += 1) {
        for (let last = first; last < Math.min(tokens.length, first + MAX_TERM_WORDS); last += 1) {
          const surface = side.text.slice(tokens[first].start, tokens[last].end);
          if (!forms.has(folderGlossaryIdentity(surface))) continue;
          const id = `${side.language}\u0000${surface}`;
          if (seen.has(id)) continue;
          seen.add(id);
          entries.push({ listId: card.listId, folderId: card.folderId, sides: [{ text: surface, language: side.language }] });
        }
      }
    }
  }
  return entries;
}

/** One item per distinct text and language, so what a card and a term share is generated once. */
export function uniqueJobs(entries: LibraryEntry[]): NeuralAudioJob[] {
  const unique = new Map<string, NeuralAudioJob>();
  for (const entry of entries) {
    for (const side of entry.sides) {
      for (const job of audioJobsForText(side.text, side.language)) {
        if (!unique.has(jobId(job))) unique.set(jobId(job), job);
      }
    }
  }
  return [...unique.values()];
}

let invertedLists: ReadonlySet<string> = new Set();

async function readCardEntries(onlyLists?: string[]): Promise<LibraryEntry[]> {
  const db = await openLocalDatabase();
  const scope = onlyLists?.length ? ` AND lists.id IN (${placeholders(onlyLists)})` : "";
  const cards = await db.select<Row[]>(
    `SELECT flashcards.term, flashcards.translation, flashcards.created_at, lists.id AS list_id, lists.folder_id, lists.lang_a, lists.lang_b,
            ${LOCAL_LIST_INSTITUTION_SQL} AS institution_id
     FROM flashcards JOIN lists ON lists.id = flashcards.list_id
     WHERE flashcards.deleted_at IS NULL AND lists.deleted_at IS NULL AND COALESCE(lists.tts_enabled, 1) <> 0${scope}`,
    onlyLists?.length ? onlyLists : [],
  );
  const result = cardEntriesFromRows(cards);
  if (!onlyLists) invertedLists = result.invertedLists;
  // After the cards: the glossary words a student can tap on them, spoken as they appear there. Those of the lists
  // studied most recently come first.
  const institutions = [...new Set(cards.map((row) => str(row.institution_id) ?? ""))];
  const glossary = onlyLists?.length
    ? await db.select<Row[]>(`SELECT original_text, translated_text, institution_id FROM account_glossary WHERE COALESCE(is_active, 1) <> 0 AND COALESCE(institution_id, '') IN (${placeholders(institutions)})`, institutions)
    : await db.select<Row[]>("SELECT original_text, translated_text, institution_id FROM account_glossary WHERE COALESCE(is_active, 1) <> 0");
  const institutionOfList = new Map(cards.map((row) => [String(row.list_id), str(row.institution_id)]));
  const studied = await db.select<Row[]>("SELECT list_id, MAX(created_at) AS at FROM study_progress_events GROUP BY list_id").catch(() => [] as Row[]);
  const lastStudied = new Map(studied.map((row) => [String(row.list_id), String(row.at ?? "")]));
  const words = byRecentStudy(glossaryWordEntries(result.entries, glossaryFormsByInstitution(glossary), institutionOfList), lastStudied);
  return [...result.entries, ...words];
}

/** Entries of the lists studied most recently first; the others keep their order after them. */
export function byRecentStudy(entries: LibraryEntry[], lastStudied: Map<string, string>): LibraryEntry[] {
  return entries
    .map((entry, order) => ({ entry, order, at: lastStudied.get(entry.listId ?? "") ?? "" }))
    .sort((left, right) => right.at.localeCompare(left.at) || left.order - right.order)
    .map(({ entry }) => entry);
}

let listPrefetch: { lists: string; controller: AbortController } | null = null;
const LIST_PREFETCH_CONCURRENCY = 4;

/**
 * When a study opens, brings to this device, from the cloud, the audio of all its cards and of every glossary word on
 * them, not only the next few cards: a tap then plays from the disk. Only downloads, never generates. Four at a time.
 */
async function prefetchListsFromCloud(listIds: string[]): Promise<number> {
  const lists = [...listIds].sort().join(",");
  if (!lists || listPrefetch?.lists === lists) return 0;
  listPrefetch?.controller.abort();
  const controller = new AbortController();
  listPrefetch = { lists, controller };
  const voice = cloudVoice();
  if (!voice || !(await voice.active())) return 0;
  const rate = generationSpeechRate(getSpeechRate());
  const jobs = uniqueJobs(await readCardEntries(listIds));
  let next = 0;
  let downloaded = 0;
  const worker = async () => {
    while (!controller.signal.aborted && next < jobs.length) {
      const job = jobs[next++];
      if (await downloadOfflineNeuralTts(job.text, job.language, { rate, signal: controller.signal }).catch(() => false)) downloaded += 1;
    }
  };
  await Promise.all(Array.from({ length: LIST_PREFETCH_CONCURRENCY }, worker));
  return downloaded;
}

const ACCOUNT_GLOSSARY_SELECT = "SELECT id, original_text, translated_text, side, lang_a, lang_b FROM account_glossary";

const placeholders = (values: unknown[], start = 1) => values.map((_, index) => `$${index + start}`).join(", ");

async function readLinkedGlossary(texts: string[]): Promise<LibraryEntry[]> {
  const sequences = textWordSequences(texts).flatMap(sqlLowerForms);
  if (!sequences.length) return [];
  const db = await openLocalDatabase();
  const accountGlossary = await db.select<Row[]>(`${ACCOUNT_GLOSSARY_SELECT} WHERE COALESCE(is_active, 1) <> 0 AND lower(original_text) IN (${placeholders(sequences)})`, sequences);
  return glossaryEntriesFromRows({ listGlossary: [], folderGlossary: [], accountGlossary }, invertedLists);
}

async function readBrowsedGlossary(ids: string[]): Promise<LibraryEntry[]> {
  if (!ids.length) return [];
  const db = await openLocalDatabase();
  const accountGlossary = await db.select<Row[]>(`${ACCOUNT_GLOSSARY_SELECT} WHERE id IN (${placeholders(ids)})`, ids);
  return glossaryEntriesFromRows({ listGlossary: [], folderGlossary: [], accountGlossary }, invertedLists);
}

/** Changes whenever a card, a term or a voice setting changes. Cheap enough to check often. */
async function readSignature(): Promise<string> {
  const db = await openLocalDatabase();
  const part = (table: string) => `SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), '') FROM ${table}`;
  const rows = await db.select<Array<{ signature: string }>>(
    `SELECT (${part("flashcards")}) || '|' || (${part("lists")}) || '|' || (${part("account_glossary")}) AS signature`,
  );
  return `${rows[0]?.signature ?? ""}|${settingsKey()}`;
}

function settingsKey(): string {
  return `${getNeuralSteps()}|${generationSpeechRate(getSpeechRate())}|${JSON.stringify(getNeuralVoiceMap())}|${JSON.stringify(getNeuralPauseMap())}`;
}

async function readFailures(): Promise<Record<string, QueueFailure>> {
  try {
    const db = await openLocalDatabase();
    const rows = await db.select<Array<{ value_json: string }>>("SELECT value_json FROM app_preferences WHERE key = $1", [FAILURES_PREFERENCE]);
    return rows[0] ? JSON.parse(rows[0].value_json) : {};
  } catch {
    return {};
  }
}

async function writeFailures(failures: Record<string, QueueFailure>): Promise<void> {
  try {
    const db = await openLocalDatabase();
    await db.execute(
      "INSERT INTO app_preferences (key, value_json, updated_at) VALUES ($1, $2, datetime('now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
      [FAILURES_PREFERENCE, JSON.stringify(failures)],
    );
  } catch { /* the count in memory still protects this run */ }
}

export interface NeuralAudioQueueDeps {
  loadLibrary: () => Promise<LibraryEntry[]>;
  loadLinkedGlossary: (texts: string[], listIds: string[], folderIds: string[]) => Promise<LibraryEntry[]>;
  loadBrowsedGlossary: (ids: string[]) => Promise<LibraryEntry[]>;
  readSignature: () => Promise<string>;
  isCached: (job: NeuralAudioJob) => Promise<boolean>;
  prepare: (job: NeuralAudioJob, priority: AudioPriority, signal: AbortSignal) => Promise<boolean>;
  engineBlocked: () => boolean;
  resetEngine: () => void;
  engineRetryDelaysMs: number[];
  loadFailures: () => Promise<Record<string, QueueFailure>>;
  saveFailures: (failures: Record<string, QueueFailure>) => Promise<void>;
  failureScope: () => string;
  now: () => number;
  pauseBetweenItemsMs: number;
  signatureCheckMs: number;
}

const productionDeps: NeuralAudioQueueDeps = {
  loadLibrary: readCardEntries,
  loadLinkedGlossary: readLinkedGlossary,
  loadBrowsedGlossary: readBrowsedGlossary,
  readSignature,
  isCached: (job) => isOfflineNeuralAudioCached(job.text, job.language, { rate: generationSpeechRate(getSpeechRate()) }),
  prepare: (job, priority, signal) => preloadOfflineNeuralTts(job.text, job.language, { signal, priority, rate: generationSpeechRate(getSpeechRate()) }),
  engineBlocked: pageEngineIsBackgroundBlocked,
  resetEngine: resetNeuralEngine,
  engineRetryDelaysMs: ENGINE_RETRY_DELAYS_MS,
  loadFailures: readFailures,
  saveFailures: writeFailures,
  failureScope: settingsKey,
  now: () => Date.now(),
  pauseBetweenItemsMs: PAUSE_BETWEEN_ITEMS_MS,
  signatureCheckMs: SIGNATURE_CHECK_MS,
};

let status: NeuralAudioStatus = { state: "idle", total: 0, done: 0, failed: 0 };
const listeners = new Set<() => void>();
let wake: (() => void) | null = null;
let folderByList = new Map<string, string>();
let studyRequest: { jobs: NeuralAudioJob[]; texts: string[]; listIds: Set<string> } | null = null;
let studyQueue: NeuralAudioJob[] = [];
let studyDirty = false;
let browsedQueue: NeuralAudioJob[] = [];
let browsedIds: string[] | null = null;
let settled = new Set<string>();

function publish(next: Partial<NeuralAudioStatus>): void {
  const merged = { ...status, ...next };
  if (merged.state === status.state && merged.total === status.total && merged.done === status.done && merged.failed === status.failed) return;
  status = merged;
  listeners.forEach((listener) => listener());
}

function poke(): void {
  wake?.();
}

export function getNeuralAudioStatus(): NeuralAudioStatus {
  return status;
}

export function subscribeNeuralAudioStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isNeuralAudioQueuePaused(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(PAUSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setNeuralAudioQueuePaused(paused: boolean): void {
  try {
    if (paused) localStorage.setItem(PAUSED_KEY, "1");
    else localStorage.removeItem(PAUSED_KEY);
  } catch { /* the running queue reads it again on the next item */ }
  listeners.forEach((listener) => listener());
  poke();
}

/** The next cards of the study session, soonest first. Replaces what the previous card asked for. */
export function setStudyLookahead(request: { jobs: NeuralAudioJob[]; texts: string[]; listIds: string[] } | null): void {
  studyRequest = request && { jobs: request.jobs, texts: request.texts, listIds: new Set(request.listIds) };
  studyDirty = true;
  poke();
  if (request?.listIds.length) void prefetchListsFromCloud(request.listIds).catch(() => 0);
}

/** Terms on the screen of a glossary, by row id. */
export function promoteGlossaryEntries(ids: string[]): void {
  browsedIds = ids;
  poke();
}

const jobsOfEntries = (rows: LibraryEntry[]) => rows.flatMap((entry) => entry.sides.flatMap((side) => audioJobsForText(side.text, side.language)));

async function refreshPriorityQueues(deps: NeuralAudioQueueDeps): Promise<void> {
  if (studyDirty) {
    studyDirty = false;
    const request = studyRequest;
    if (!request) {
      studyQueue = [];
    } else {
      const folderIds = new Set<string>();
      for (const listId of request.listIds) {
        const folderId = folderByList.get(listId);
        if (folderId) folderIds.add(folderId);
      }
      let linked: NeuralAudioJob[] = [];
      try {
        const candidates = await deps.loadLinkedGlossary(request.texts, [...request.listIds], [...folderIds]);
        linked = linkedGlossaryJobs(candidates, request.texts, request.listIds, folderIds);
      } catch { /* the cards themselves still go first */ }
      // The student may have moved on while the terms were being read.
      if (studyRequest === request) studyQueue = [...request.jobs, ...linked];
    }
  }
  if (browsedIds) {
    const ids = browsedIds;
    browsedIds = null;
    try {
      browsedQueue = jobsOfEntries(await deps.loadBrowsedGlossary(ids));
    } catch { /* a click still generates the term */ }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      if (wake === done) wake = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    wake = done;
    signal.addEventListener("abort", done);
  });
}

/** Runs until the signal aborts. Refuses to start without a worker: the page thread is not for background work. */
export async function runNeuralAudioQueue(signal: AbortSignal, overrides: Partial<NeuralAudioQueueDeps> & { allowWithoutWorker?: boolean } = {}): Promise<void> {
  if (!overrides.allowWithoutWorker && !canUseWorkerEngine()) return;
  const deps = { ...productionDeps, ...overrides };
  let signature: string | null = null;
  let scope = deps.failureScope();
  let failures: Record<string, QueueFailure> = await deps.loadFailures();
  let pending: NeuralAudioJob[] = [];
  let totalIds = new Set<string>();
  settled = new Set();
  browsedQueue = [];
  browsedIds = null;
  studyDirty = true;
  let lastSignatureCheck = 0;
  // Items that failed or were declined in a row, and the failure records from before the first of them.
  const failingStreak = new Set<string>();
  let failuresBeforeStreak = failures;
  let engineRetries = 0;
  const declinedUntil = new Map<string, number>();

  const failureId = (job: NeuralAudioJob) => `${scope}\u0000${jobId(job)}`;

  const scan = async (nextSignature: string) => {
    signature = nextSignature;
    publish({ state: "scanning" });
    const previousScope = scope;
    scope = deps.failureScope();
    const loaded = await deps.loadLibrary();
    folderByList = new Map();
    for (const entry of loaded) if (entry.listId && entry.folderId) folderByList.set(entry.listId, entry.folderId);
    studyDirty = true;
    const jobs = uniqueJobs(loaded);
    totalIds = new Set(jobs.map(jobId));
    const uncached: NeuralAudioJob[] = [];
    // A card edited or received by sync changes the signature, but the thousands of texts already settled with the
    // same voice settings stay settled: only new texts are checked again. Checking each one costs a hash and a cache
    // lookup on the page's thread, which made the app stutter after every change.
    const known = scope === previousScope ? settled : new Set<string>();
    settled = new Set();
    let sliceStarted = performance.now();
    for (let index = 0; index < jobs.length && !signal.aborted; index += 1) {
      const id = jobId(jobs[index]);
      if (known.has(id) || await deps.isCached(jobs[index])) settled.add(id);
      else uncached.push(jobs[index]);
      // Gives the page a frame at least every few milliseconds, not only every hundred texts.
      if (index % SCAN_BATCH === SCAN_BATCH - 1 || performance.now() - sliceStarted > SCAN_SLICE_MS) {
        publish({ total: jobs.length, done: settled.size });
        await new Promise((resolve) => setTimeout(resolve, 0));
        sliceStarted = performance.now();
      }
    }
    pending = uncached;
    const failed = uncached.filter((job) => (failures[failureId(job)]?.attempts ?? 0) >= MAX_AUDIO_ATTEMPTS).length;
    publish({ total: jobs.length, done: settled.size, failed });
  };

  const canTry = (job: NeuralAudioJob) => {
    if ((declinedUntil.get(jobId(job)) ?? 0) > deps.now()) return false;
    const failure = failures[failureId(job)];
    return !failure || (failure.attempts < MAX_AUDIO_ATTEMPTS && failure.nextAt <= deps.now());
  };

  /** The next job and its priority; queues are consumed in order and what is settled drops out. */
  const nextJob = async (): Promise<{ job: NeuralAudioJob; priority: AudioPriority } | null> => {
    await refreshPriorityQueues(deps);
    const tiers: Array<[NeuralAudioJob[], AudioPriority]> = [[studyQueue, 2], [browsedQueue, 3]];
    for (const [queue, priority] of tiers) {
      while (queue.length) {
        const job = queue[0];
        if (settled.has(jobId(job)) || !canTry(job)) { queue.shift(); continue; }
        if (await deps.isCached(job)) { settled.add(jobId(job)); queue.shift(); continue; }
        return { job, priority };
      }
    }
    const index = pending.findIndex((job) => !settled.has(jobId(job)) && canTry(job));
    return index >= 0 ? { job: pending[index], priority: 6 } : null;
  };

  while (!signal.aborted) {
    try {
      if (deps.now() - lastSignatureCheck >= deps.signatureCheckMs || signature === null) {
        lastSignatureCheck = deps.now();
        const current = await deps.readSignature();
        if (current !== signature) await scan(current);
      }
    } catch {
      // A busy database can be read at the next check.
    }
    if (signal.aborted) break;

    if (isNeuralAudioQueuePaused()) {
      publish({ state: "paused" });
      await sleep(deps.signatureCheckMs, signal);
      continue;
    }
    if (deps.engineBlocked()) {
      // The worker engine failed in this run of the app: a restart is what tries it again.
      publish({ state: "paused-no-engine" });
      await sleep(deps.signatureCheckMs, signal);
      continue;
    }

    const next = await nextJob();
    if (!next) {
      publish({ state: "idle" });
      await sleep(deps.signatureCheckMs, signal);
      continue;
    }

    publish({ state: "running" });
    const id = jobId(next.job);
    if (!failingStreak.size) failuresBeforeStreak = failures;
    try {
      const prepared = await deps.prepare(next.job, next.priority, signal);
      if (prepared) {
        settled.add(id);
        pending = pending.filter((job) => jobId(job) !== id);
        failingStreak.clear();
        engineRetries = 0;
        if (failures[failureId(next.job)]) {
          const { [failureId(next.job)]: _resolved, ...rest } = failures;
          failures = rest;
          await deps.saveFailures(failures);
        }
      } else if (!signal.aborted) {
        // Declined without an error (the voice files are missing, say). Never retried in a tight loop.
        declinedUntil.set(id, deps.now() + DECLINED_ITEM_DELAY_MS);
        failingStreak.add(id);
      }
    } catch (error) {
      if (!isAbortLike(error)) {
        const key = failureId(next.job);
        const attempts = (failures[key]?.attempts ?? 0) + 1;
        failures = { ...failures, [key]: { attempts, nextAt: deps.now() + RETRY_DELAY_MS * attempts } };
        failingStreak.add(id);
        if (failingStreak.size < ENGINE_DOWN_AFTER_ITEMS) await deps.saveFailures(failures);
      }
    }
    if (failingStreak.size >= ENGINE_DOWN_AFTER_ITEMS) {
      // The engine is down: none of these items is to blame, so their attempts do not count.
      failures = failuresBeforeStreak;
      await deps.saveFailures(failures);
      failingStreak.clear();
      declinedUntil.clear();
      deps.resetEngine();
      publish({ state: "engine-retrying" });
      await sleep(deps.engineRetryDelaysMs[Math.min(engineRetries, deps.engineRetryDelaysMs.length - 1)], signal);
      engineRetries += 1;
      continue;
    }
    const done = [...totalIds].filter((total) => settled.has(total)).length;
    const failed = pending.filter((job) => (failures[failureId(job)]?.attempts ?? 0) >= MAX_AUDIO_ATTEMPTS).length;
    publish({ done, failed });
    await sleep(deps.pauseBetweenItemsMs, signal);
  }
}

/** For tests: the module keeps one queue per app run. */
export function resetNeuralAudioQueueForTests(): void {
  status = { state: "idle", total: 0, done: 0, failed: 0 };
  folderByList = new Map();
  invertedLists = new Set();
  browsedIds = null;
  studyRequest = null;
  studyQueue = [];
  studyDirty = false;
  browsedQueue = [];
  settled = new Set();
  wake = null;
}
