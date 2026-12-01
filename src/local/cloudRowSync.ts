/**
 * Live sync of the personal library between the owner's devices, through the owner's own Supabase project.
 *
 * The database already logs every change (change_log, filled by triggers, see migration 010). Sending is: read the
 * rows that changed since the last send and push each whole row to the cloud. Receiving is: ask the cloud for every
 * row written after the last one seen, and apply the ones from other devices. While a remote row is applied,
 * sync_state.applying_remote is '1', so the triggers neither log it nor restamp it: nothing echoes back.
 *
 * A device is never linked by accident. Linking is an explicit choice made on the "Conta e sincronização" screen:
 * either this device SENDS its library (the first device), or it RECEIVES the library already in the cloud (every
 * other device). An empty cloud can never be received, and receiving never deletes a local row that the cloud does
 * not mention. Until a device is linked, nothing is sent or received.
 *
 * Conflicts: whoever reaches the cloud first wins (the owner's rule, 14/11/2026). A round RECEIVES first, then sends:
 *  - a row that another device changed, arriving while this device still has an unsent change to the same row, replaces
 *    the local version, and the local change is dropped, never sent;
 *  - study answers are only ever added, so progress made on two devices adds up, EXCEPT for a card (or a rule) that the
 *    other device also studied in the meantime: then this device's unsent answers for that card do not count, and are
 *    dropped. Answers to cards nobody else touched always count.
 * Two devices online send within seconds, so this mostly settles what was done offline.
 */

import { sessionProgress } from "./studySessionProgress";

/**
 * The tables that travel. `profiles` stays on each device: both devices have the same profile id, and one device's
 * preferences must not overwrite the other's. Only the person's name and picture travel, apart (see IDENTITY_FIELDS).
 */
export const CLOUD_SYNC_TABLES = [
  "institutions", "folders", "lists", "list_documents", "flashcards", "study_sessions", "term_annotations", "account_glossary", "folder_glossary", "list_glossary", "folder_texts",
  "local_favorites", "card_doubts", "knowledge_items", "item_variations", "item_links",
  "exams", "exam_questions", "exam_answers",
  "math_documents",
  "reinforcement_folders", "reinforcement_lists", "reinforcement_cards",
  "local_reinforcement_areas", "local_reinforcement_points", "reinforcement_mastery", "reinforcement_mastery_events", "local_reinforcement_members", "local_reinforcement_notes",
  "reinforcement_sessions", "study_progress_events", "item_review_events", "reinforcement_progress",
] as const;

/** The cloud accepts every travelling table plus the separately managed public profile row. */
export const CLOUD_SYNC_REMOTE_ALLOWED_TABLES = [...CLOUD_SYNC_TABLES, "profiles"] as const;

/**
 * Study answers are only ever added, and their triggers stamp the device but do not write change_log. They are sent
 * by position instead: every row this device added after the last rowid sent.
 */
export const APPEND_ONLY_TABLES = ["study_progress_events", "item_review_events", "reinforcement_progress"] as const;

/** Parents before children, so a first upload and a first download never point at a row that is not there yet. */
const PARENT_ORDER: Record<string, number> = Object.fromEntries(CLOUD_SYNC_TABLES.map((name, index) => [name, index]));

const BATCH = 500;
const KEY = {
  pushed: "cloud_pushed_seq",
  pulled: "cloud_pulled_seq",
  lastSuccess: "cloud_last_success_at",
  sentTotal: "cloud_sent_total",
  receivedTotal: "cloud_received_total",
  lastError: "cloud_last_error",
  /** The account this device was linked to: a round with another account is refused (audit S4). */
  owner: "cloud_owner_id",
  /** Local changes and answers that lost to what another device sent first. */
  discardedTotal: "cloud_discarded_total",
  /** Where an unfinished first send stopped, so pressing "Enviar" again continues from there instead of from zero. */
  upload: "cloud_upload_resume",
} as const;

/** A first send in progress: the marks taken when it began, and the last row already confirmed by the cloud. */
interface UploadResume {
  top: number;
  marks: Record<string, string>;
  owner: string | null;
  table: string;
  rowid: number;
  sent: number;
}
const appendKey = (table: string) => `cloud_pushed_rowid:${table}`;
/**
 * A received row whose parent is not on this device yet waits here, keyed by table and id, instead of failing the whole
 * batch (audit S1). It is tried again after every round and applied as soon as the parent arrives.
 */
const QUARANTINE = "cloud_quarantine:";
const quarantineKey = (table: string, id: string) => `${QUARANTINE}${table}:${id}`;

export interface CloudRow {
  table_name: string;
  row_id: string;
  data: Record<string, unknown> | null;
  deleted: boolean;
  row_updated_at: string;
  device_id: string;
  server_seq?: number;
}

/** The local database, reduced to what sync needs. */
export interface SyncDatabase {
  select<T>(query: string, values?: unknown[]): Promise<T[]>;
  /** Runs the statements in one transaction: all or nothing. */
  transaction(statements: Array<{ query: string; values: unknown[] }>): Promise<void>;
}

/** The cloud, reduced to what sync needs. */
export interface SyncCloud {
  /** Stores rows; a row only replaces a newer one when it is at least as new. Returns how many were written. */
  push(rows: CloudRow[]): Promise<number>;
  /** Rows written after `afterSeq`, oldest first. */
  pull(afterSeq: number, limit: number): Promise<CloudRow[]>;
  /** How many rows the owner has in the cloud. */
  count(): Promise<number>;
  /** The id of the signed-in account, when the cloud knows it. */
  owner?(): Promise<string | null>;
  /** The stored rows of one table with these ids, wherever they are in the sequence. */
  fetchRows?(table: string, rowIds: string[]): Promise<CloudRow[]>;
  /** Every stored row of one table written after `afterSeq`, oldest first (a late table's backfill). */
  fetchTable?(table: string, afterSeq: number, limit: number): Promise<CloudRow[]>;
}

export type SyncPhase = "sending" | "receiving";
export interface SyncProgress { phase: SyncPhase; done: number; total: number | null }
export type ProgressListener = (progress: SyncProgress) => void;

export interface SyncReport {
  /** Rows the server confirmed it stored. */
  sent: number;
  /** Rows read from the server. */
  received: number;
  /** Rows of other devices actually changed here. */
  applied: number;
  /** Unsent changes and answers of this device dropped because another device reached the cloud first. */
  discarded?: number;
}

/** The card (or rule) a study answer belongs to: answers to the same one on two devices are a conflict. */
const ANSWER_SUBJECT: Record<(typeof APPEND_ONLY_TABLES)[number], string> = {
  reinforcement_progress: "flashcard_id",
  study_progress_events: "flashcard_id",
  item_review_events: "item_id",
};

export interface SyncStats {
  linked: boolean;
  lastSuccessAt: string | null;
  sentTotal: number;
  receivedTotal: number;
  pending: number;
  lastError: string | null;
  /** Received rows waiting for their folder, list or rule to arrive (study answers not counted). */
  waiting: number;
  /** A first send stopped halfway: sending again continues from where it stopped. */
  uploadInterrupted: boolean;
}

export class NotLinkedError extends Error {
  constructor() { super("Este aparelho ainda não foi vinculado à nuvem."); }
}
export class EmptyCloudError extends Error {
  constructor() { super("A nuvem desta conta está vazia. Envie a biblioteca a partir do aparelho que já tem os seus dados."); }
}
export class WrongAccountError extends Error {
  constructor() { super("Este aparelho está vinculado a outra conta. Saia da conta e entre com a conta certa; nada foi enviado nem recebido."); }
}

/**
 * One time format for every row, so versions compare as text: "YYYY-MM-DD HH:MM:SS.mmm". SQLite rows carry both
 * "2026-11-10 10:00:00" and ISO "2026-11-10T10:00:00.000Z"; compared raw, the "T" would always win.
 */
export function normalizeStamp(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "1970-01-01 00:00:00.000";
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?/.exec(value.trim());
  if (!match) return "1970-01-01 00:00:00.000";
  return `${match[1]} ${match[2]}.${(match[3] ?? "").padEnd(3, "0").slice(0, 3)}`;
}

/** The stamp 1 ms after this one, in the same format. A tombstone or a kept row is stamped after what it answers. */
export function stampAfter(stamp: string): string {
  const time = Date.parse(`${normalizeStamp(stamp).replace(" ", "T")}Z`);
  return normalizeStamp(new Date((Number.isFinite(time) ? time : 0) + 1).toISOString());
}
const laterStamp = (a: string, b: string) => (a > b ? a : b);

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const REINFORCEMENT_MIRRORS: Record<string, string> = {
  reinforcement_folders: "folders", reinforcement_lists: "lists", reinforcement_cards: "flashcards",
  reinforcement_sessions: "study_sessions", reinforcement_progress: "study_progress_events",
};
const MIRRORS_BY_PHYSICAL = Object.fromEntries(Object.entries(REINFORCEMENT_MIRRORS).map(([wire, local]) => [local, wire]));
const physical = (table: string) => REINFORCEMENT_MIRRORS[table] ?? table;
const relation = (table: string) => quote(physical(table));

function replicationScope(table: string): string {
  const base = physical(table);
  const kinds = "('reinforcement', 'word_reinforcement')";
  const localOnly = base === "folders" || base === "lists"
    ? `COALESCE(system_kind, 'user') IN ${kinds}`
    : base === "flashcards" || base === "study_progress_events" || base === "study_sessions"
      ? `EXISTS (SELECT 1 FROM lists WHERE lists.id = ${relation(table)}.list_id AND lists.system_kind IN ${kinds})`
      : null;
  return localOnly ? (REINFORCEMENT_MIRRORS[table] ? localOnly : `NOT (${localOnly})`) : "1 = 1";
}
const placeholders = (count: number, start = 1) => Array.from({ length: count }, (_, index) => `$${index + start}`).join(", ");
const isSyncTable = (name: string) => (CLOUD_SYNC_TABLES as readonly string[]).includes(name);
const stampOf = (row: Record<string, unknown>) => normalizeStamp(row.updated_at ?? row.created_at);

function masteryTransitionStamp(row: Record<string, unknown>): string {
  const state = row.state;
  const stamp = state === "confirmed" ? row.confirmed_at
    : state === "signaled" ? row.signaled_at
      : [row.cancelled_at, row.reactivated_at].filter((value): value is string => typeof value === "string").sort().at(-1);
  return normalizeStamp(typeof stamp === "string" ? stamp : row.updated_at);
}

/** Domain confirmation is a deliberate milestone: a stale signal/cancel from an offline device cannot undo it. */
export function incomingMasteryWins(
  local: Record<string, unknown>,
  incoming: Record<string, unknown>,
  localRowStamp: string,
  incomingRowStamp: string,
): boolean {
  const isAfter = (action: unknown, reference: unknown) => typeof action === "string" && typeof reference === "string"
    && normalizeStamp(action) > normalizeStamp(reference);
  if (local.state === "confirmed" && incoming.state !== "confirmed") {
    return incoming.state === "active" && isAfter(incoming.reactivated_at, local.confirmed_at);
  }
  if (incoming.state === "confirmed" && local.state !== "confirmed") {
    return !(local.state === "active" && isAfter(local.reactivated_at, incoming.confirmed_at));
  }
  const localTransition = masteryTransitionStamp(local);
  const incomingTransition = masteryTransitionStamp(incoming);
  if (localTransition !== incomingTransition) return incomingTransition > localTransition;
  const priority = (state: unknown) => state === "confirmed" ? 3 : state === "active" ? 2 : 1;
  if (priority(local.state) !== priority(incoming.state)) return priority(incoming.state) > priority(local.state);
  return incomingRowStamp > localRowStamp;
}
const syncTableList = CLOUD_SYNC_TABLES.map((name) => `'${name}'`).join(", ");
const isAppendOnly = (name: string) => (APPEND_ONLY_TABLES as readonly string[]).includes(name);
const rowKey = (table: string, id: string) => `${table}/${id}`;

interface ForeignKey { child: string; column: string; parent: string; cascade: boolean }

/** The foreign keys between the tables that travel, read from the database itself. */
async function foreignKeys(db: SyncDatabase): Promise<ForeignKey[]> {
  const keys: ForeignKey[] = [];
  for (const child of CLOUD_SYNC_TABLES) {
    const rows = await db.select<{ table: string; from: string; to: string | null; on_delete: string }>(`PRAGMA foreign_key_list(${relation(child)})`);
    for (const row of rows) {
      if ((!isSyncTable(row.table) && !MIRRORS_BY_PHYSICAL[row.table]) || (row.to !== null && row.to !== "id")) continue;
      keys.push({ child, column: row.from, parent: row.table, cascade: row.on_delete.toUpperCase() === "CASCADE" });
    }
  }
  return keys;
}

async function stateValue(db: SyncDatabase, key: string): Promise<string | null> {
  const rows = await db.select<{ value: string | null }>("SELECT value FROM sync_state WHERE key = $1", [key]);
  return rows[0]?.value ?? null;
}

const setState = (key: string, value: string) => ({ query: "INSERT INTO sync_state (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value", values: [key, value] });
const addToState = (key: string, amount: number) => ({
  query: "INSERT INTO sync_state (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = CAST(COALESCE(CAST(sync_state.value AS INTEGER), 0) + $2 AS TEXT)",
  values: [key, String(amount)],
});

export async function localDeviceId(db: SyncDatabase): Promise<string> {
  const rows = await db.select<{ id: string }>("SELECT id FROM local_device LIMIT 1");
  if (!rows[0]?.id) throw new Error("Este banco não tem id de dispositivo; a sincronização não pode começar.");
  return rows[0].id;
}

export async function isLinked(db: SyncDatabase): Promise<boolean> {
  return (await stateValue(db, KEY.pushed)) !== null;
}

async function maxLogSeq(db: SyncDatabase): Promise<number> {
  return (await db.select<{ seq: number | null }>("SELECT MAX(seq) AS seq FROM change_log"))[0]?.seq ?? 0;
}

async function appendMarkValues(db: SyncDatabase): Promise<Record<string, string>> {
  const marks: Record<string, string> = {};
  for (const table of APPEND_ONLY_TABLES) {
    const rowid = (await db.select<{ rowid: number | null }>(`SELECT MAX(rowid) AS rowid FROM ${relation(table)}`))[0]?.rowid ?? 0;
    marks[table] = String(rowid);
  }
  return marks;
}

const marksStatements = (marks: Record<string, string>) => Object.entries(marks).map(([table, rowid]) => setState(appendKey(table), rowid));

async function appendMarksNow(db: SyncDatabase) {
  return marksStatements(await appendMarkValues(db));
}

async function readUploadResume(db: SyncDatabase): Promise<UploadResume | null> {
  const stored = await stateValue(db, KEY.upload);
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as UploadResume;
    return isSyncTable(value.table) && Number.isFinite(value.rowid) && Number.isFinite(value.top) ? value : null;
  } catch {
    return null;
  }
}

async function rowsById(db: SyncDatabase, table: string, ids: string[]): Promise<Map<string, Record<string, unknown>>> {
  const found = new Map<string, Record<string, unknown>>();
  for (let start = 0; start < ids.length; start += BATCH) {
    const part = ids.slice(start, start + BATCH);
    for (const row of await db.select<Record<string, unknown>>(`SELECT * FROM ${relation(table)} WHERE id IN (${placeholders(part.length)})`, part)) {
      found.set(String(row.id), row);
    }
  }
  return found;
}

/** How many rows this device has in the tables that travel: what "send this library" would upload. */
export async function countLocalLibrary(db: SyncDatabase): Promise<number> {
  let total = 0;
  for (const table of CLOUD_SYNC_TABLES) total += (await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${relation(table)} WHERE ${replicationScope(table)}`))[0]?.n ?? 0;
  return total;
}

/** Changes made here that the cloud has not confirmed yet. */
export async function pendingCount(db: SyncDatabase): Promise<number> {
  const pushed = await stateValue(db, KEY.pushed);
  if (pushed === null) return 0;
  const changed = (await db.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM (SELECT DISTINCT table_name, row_id FROM change_log WHERE seq > $1 AND table_name IN (${syncTableList}))`,
    [Number(pushed)],
  ))[0]?.n ?? 0;
  const device = await localDeviceId(db);
  let answers = 0;
  for (const table of APPEND_ONLY_TABLES) {
    const after = Number((await stateValue(db, appendKey(table))) ?? 0);
    answers += (await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${relation(table)} WHERE rowid > $1 AND (device_id = $2 OR device_id IS NULL) AND ${replicationScope(table)}`, [after, device]))[0]?.n ?? 0;
  }
  return changed + answers + (await unsentIdentity(db)).length;
}

export async function hasUnsentChanges(db: SyncDatabase): Promise<boolean> {
  return (await pendingCount(db)) > 0;
}

export async function syncStats(db: SyncDatabase): Promise<SyncStats> {
  const number = async (key: string) => Number((await stateValue(db, key)) ?? 0);
  return {
    linked: await isLinked(db),
    lastSuccessAt: await stateValue(db, KEY.lastSuccess),
    sentTotal: await number(KEY.sentTotal),
    receivedTotal: await number(KEY.receivedTotal),
    pending: await pendingCount(db),
    lastError: await stateValue(db, KEY.lastError),
    uploadInterrupted: !(await isLinked(db)) && (await readUploadResume(db)) !== null,
    waiting: (await db.select<{ n: number }>(
      `SELECT COUNT(*) AS n FROM sync_state WHERE substr(key, 1, ${QUARANTINE.length}) = $1 AND ${APPEND_ONLY_TABLES.map((table) => `substr(key, ${QUARANTINE.length + 1}, ${table.length + 1}) <> '${table}:'`).join(" AND ")}`,
      [QUARANTINE],
    ))[0]?.n ?? 0,
  };
}

/** The account the cloud is signed in with, or null when it cannot tell. */
async function cloudOwner(cloud: SyncCloud): Promise<string | null> {
  return cloud.owner ? await cloud.owner() : null;
}

/**
 * Refuses a round with an account other than the one this device was linked to (audit S4). A device linked before the
 * account was recorded adopts the account it is signed in with.
 */
async function checkOwner(db: SyncDatabase, cloud: SyncCloud): Promise<void> {
  const actual = await cloudOwner(cloud);
  if (!actual) return;
  const expected = await stateValue(db, KEY.owner);
  if (expected && expected !== actual) throw new WrongAccountError();
  if (!expected) await db.transaction([setState(KEY.owner, actual)]);
}

/**
 * Forgets this device's link to the cloud: where sending and receiving stood, the counters and the last error. The
 * library itself is not touched. Used when the person signs out, so the next account starts with a fresh choice to
 * send or receive, and never mixes with the previous account.
 */
export async function unlinkDevice(db: SyncDatabase): Promise<void> {
  await db.transaction([{ query: "DELETE FROM sync_state WHERE substr(key, 1, 6) = 'cloud_'", values: [] }]);
}

/** Writes down an error to show on screen. Never contains tokens: only the error text. */
export async function recordSyncError(db: SyncDatabase, message: string): Promise<void> {
  await db.transaction([setState(KEY.lastError, message.slice(0, 500))]);
}

/** Sends every row this device has, parents first, in batches. Each batch counts only what the server confirmed. */
/**
 * Sends the whole library, table by table in rowid order, and notes after every batch the last row the cloud
 * confirmed. Each batch starts right after the previous one (no OFFSET, which re-read every earlier row and made a
 * big glossary slower and slower), and an interrupted send continues from the noted row.
 */
async function uploadEverything(db: SyncDatabase, cloud: SyncCloud, device: string, resume: UploadResume, onProgress?: ProgressListener): Promise<number> {
  const total = await countLocalLibrary(db);
  const first = CLOUD_SYNC_TABLES.indexOf(resume.table as (typeof CLOUD_SYNC_TABLES)[number]);
  let done = 0;
  for (const table of CLOUD_SYNC_TABLES.slice(0, first)) done += (await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${relation(table)} WHERE ${replicationScope(table)}`))[0]?.n ?? 0;
  done += (await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${relation(resume.table)} WHERE rowid <= $1 AND ${replicationScope(resume.table)}`, [resume.rowid]))[0]?.n ?? 0;
  let sent = resume.sent;
  onProgress?.({ phase: "sending", done, total });
  for (const table of CLOUD_SYNC_TABLES.slice(first)) {
    let after = table === resume.table ? resume.rowid : 0;
    for (;;) {
      const rows = await db.select<Record<string, unknown> & { __rowid: number }>(
        `SELECT rowid AS __rowid, * FROM ${relation(table)} WHERE rowid > $1 AND ${replicationScope(table)} ORDER BY rowid LIMIT ${BATCH}`,
        [after],
      );
      if (rows.length === 0) break;
      sent += await cloud.push(rows.map(({ __rowid: _rowid, ...row }) => ({ table_name: table, row_id: String(row.id), data: row, deleted: false, row_updated_at: stampOf(row), device_id: device })));
      after = Math.max(...rows.map((row) => Number(row.__rowid)));
      await db.transaction([setState(KEY.upload, JSON.stringify({ ...resume, table, rowid: after, sent }))]);
      done += rows.length;
      onProgress?.({ phase: "sending", done, total });
      if (rows.length < BATCH) break;
    }
  }
  return sent;
}

/**
 * First device: sends this whole library to the cloud. Where the log and the answers stand is noted BEFORE the
 * upload, so anything changed meanwhile is sent by the next sync. If a send stopped halfway (app closed, no
 * internet), pressing it again continues from the last row the cloud confirmed, with the marks of the first try.
 */
export async function linkBySending(db: SyncDatabase, cloud: SyncCloud, onProgress?: ProgressListener): Promise<SyncReport> {
  const device = await localDeviceId(db);
  const owner = await cloudOwner(cloud);
  let resume = await readUploadResume(db);
  // A half send made with another account does not continue: it starts over.
  if (resume && owner && resume.owner && resume.owner !== owner) resume = null;
  if (!resume) {
    resume = { top: await maxLogSeq(db), marks: await appendMarkValues(db), owner, table: CLOUD_SYNC_TABLES[0], rowid: 0, sent: 0 };
    await db.transaction([setState(KEY.upload, JSON.stringify(resume))]);
  }
  const sent = (await uploadEverything(db, cloud, device, resume, onProgress)) + (await pushIdentity(db, cloud, device, true));
  await db.transaction([
    setState(KEY.pushed, String(resume.top)), ...marksStatements(resume.marks), addToState(KEY.sentTotal, sent),
    ...(owner ? [setState(KEY.owner, owner)] : []),
    { query: "DELETE FROM sync_state WHERE key = $1", values: [KEY.upload] },
  ]);
  const received = await pullRemoteChanges(db, cloud, onProgress);
  await markSuccess(db);
  return { sent, received: received.received, applied: received.applied };
}

/**
 * Every other device: receives the library already in the cloud. Refused when the cloud is empty, so an empty account
 * never stands in for a real library. What this device already had is not sent: only what changes from now on.
 */
export async function linkByReceiving(db: SyncDatabase, cloud: SyncCloud, onProgress?: ProgressListener): Promise<SyncReport> {
  if ((await cloud.count()) === 0) throw new EmptyCloudError();
  const owner = await cloudOwner(cloud);
  const top = await maxLogSeq(db);
  const marks = await appendMarksNow(db);
  const received = await pullRemoteChanges(db, cloud, onProgress);
  await db.transaction([setState(KEY.pushed, String(top)), ...marks, ...(owner ? [setState(KEY.owner, owner)] : [])]);
  await markSuccess(db);
  return { sent: 0, received: received.received, applied: received.applied };
}

async function markSuccess(db: SyncDatabase) {
  await db.transaction([
    setState(KEY.lastSuccess, new Date().toISOString()),
    { query: "DELETE FROM sync_state WHERE key = $1", values: [KEY.lastError] },
  ]);
}

/** Sends what changed on this device since the last send. */
export async function pushLocalChanges(db: SyncDatabase, cloud: SyncCloud, onProgress?: ProgressListener): Promise<number> {
  const pushedSeq = await stateValue(db, KEY.pushed);
  if (pushedSeq === null) throw new NotLinkedError();
  const device = await localDeviceId(db);
  const total = await pendingCount(db);
  let done = 0;
  let sent = await pushNewAnswers(db, cloud, device, (count) => { done += count; onProgress?.({ phase: "sending", done, total }); });
  sent += await pushIdentity(db, cloud, device);

  let after = Number(pushedSeq);
  for (;;) {
    const changed = await db.select<{ table_name: string; row_id: string; seq: number }>(
      `SELECT table_name, row_id, MAX(seq) AS seq FROM change_log WHERE seq > $1 AND table_name IN (${syncTableList}) GROUP BY table_name, row_id ORDER BY seq LIMIT ${BATCH}`,
      [after],
    );
    if (changed.length === 0) break;
    const byTable = new Map<string, string[]>();
    for (const entry of changed) byTable.set(entry.table_name, [...(byTable.get(entry.table_name) ?? []), entry.row_id]);
    const upserts: CloudRow[] = [];
    const tombstones: CloudRow[] = [];
    const now = normalizeStamp(new Date().toISOString());
    for (const [table, ids] of byTable) {
      const present = await rowsById(db, table, ids);
      const missing = ids.filter((id) => !present.has(id));
      const deletedStamps = await lastDeletedStamps(db, table, missing);
      for (const id of ids) {
        const row = present.get(id);
        if (row) upserts.push({ table_name: table, row_id: id, data: row, deleted: false, row_updated_at: stampOf(row), device_id: device });
        else {
          // Stamped after the version it deleted, so a deletion is never refused for this device's clock (audit S3).
          const deleted = deletedStamps.get(id);
          tombstones.push({ table_name: table, row_id: id, data: null, deleted: true, row_updated_at: deleted ? laterStamp(now, stampAfter(deleted)) : now, device_id: device });
        }
      }
    }
    // New and changed rows parents first; deletions children first and last, so another device that receives the
    // deletion of a list has already received the deletion of the cards this device knew in it (audit S1).
    upserts.sort((a, b) => PARENT_ORDER[a.table_name] - PARENT_ORDER[b.table_name]);
    tombstones.sort((a, b) => PARENT_ORDER[b.table_name] - PARENT_ORDER[a.table_name]);
    const rows = [...upserts, ...tombstones];
    const confirmed = await cloud.push(rows);
    sent += confirmed;
    after = Math.max(...changed.map((entry) => entry.seq));
    await db.transaction([setState(KEY.pushed, String(after)), addToState(KEY.sentTotal, confirmed)]);
    done += changed.length;
    onProgress?.({ phase: "sending", done, total });
    if (changed.length < BATCH) break;
  }
  return sent;
}

/** The stamp each deleted row had, as the delete trigger logged it (migration 014 on). */
async function lastDeletedStamps(db: SyncDatabase, table: string, ids: string[]): Promise<Map<string, string>> {
  const stamps = new Map<string, string>();
  for (let start = 0; start < ids.length; start += BATCH) {
    const part = ids.slice(start, start + BATCH);
    const rows = await db.select<{ row_id: string; changed: string | null }>(
      `SELECT row_id, changed FROM change_log WHERE table_name = $1 AND op = 'delete' AND row_id IN (${placeholders(part.length, 2)}) ORDER BY seq`,
      [table, ...part],
    );
    for (const row of rows) {
      try {
        const stamp = (JSON.parse(row.changed ?? "null") as { updated_at?: unknown } | null)?.updated_at;
        if (typeof stamp === "string" && stamp) stamps.set(row.row_id, normalizeStamp(stamp));
      } catch { /* an old delete entry has no stamp: "now" is used */ }
    }
  }
  return stamps;
}

/** Answers added on this device since the last rowid sent. Answers received from another device are not sent back. */
async function pushNewAnswers(db: SyncDatabase, cloud: SyncCloud, device: string, onBatch: (count: number) => void): Promise<number> {
  let sent = 0;
  for (const table of APPEND_ONLY_TABLES) {
    let after = Number((await stateValue(db, appendKey(table))) ?? 0);
    for (;;) {
      const rows = await db.select<Record<string, unknown> & { rowid: number }>(
        `SELECT rowid AS rowid, * FROM ${relation(table)} WHERE rowid > $1 AND (device_id = $2 OR device_id IS NULL) AND ${replicationScope(table)} ORDER BY rowid LIMIT ${BATCH}`,
        [after, device],
      );
      if (rows.length === 0) break;
      const confirmed = await cloud.push(rows.map(({ rowid: _rowid, ...row }) => ({ table_name: table, row_id: String(row.id), data: row, deleted: false, row_updated_at: stampOf(row), device_id: device })));
      sent += confirmed;
      after = Math.max(...rows.map((row) => row.rowid));
      await db.transaction([setState(appendKey(table), String(after)), addToState(KEY.sentTotal, confirmed)]);
      onBatch(rows.length);
      if (rows.length < BATCH) break;
    }
  }
  return sent;
}

type Statement = { query: string; values: unknown[] };

/** One statement that writes several remote rows of the same table (insert or update), with the given columns. */
function upsertMany(table: string, columns: string[], rows: CloudRow[]): Statement {
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const data = row.data ?? {};
    const marks = columns.map((column) => {
      const value = data[column];
      values.push(value !== null && typeof value === "object" ? JSON.stringify(value) : value);
      return `$${values.length}`;
    });
    return `(${marks.join(", ")})`;
  });
  const updates = columns.filter((column) => column !== "id").map((column) => `${quote(column)} = excluded.${quote(column)}`);
  return {
    query: `INSERT INTO ${relation(table)} (${columns.map(quote).join(", ")}) VALUES ${tuples.join(", ")}${updates.length ? ` ON CONFLICT(id) DO UPDATE SET ${updates.join(", ")}` : " ON CONFLICT(id) DO NOTHING"}`,
    values,
  };
}

interface PullContext {
  db: SyncDatabase;
  device: string;
  /** Keys (table/id) of rows that have a change here not sent yet: a foreign version of them wins and replaces it. */
  pending: Set<string>;
  /** Keys of local rows that stay as they are because they are further along than the incoming one (see keepMoreAdvancedSessions). */
  keep: Set<string>;
  keys: ForeignKey[];
  columnsOf: (table: string) => Promise<string[]>;
  /** Quarantine keys present on this device, so a row that finally lands also leaves the quarantine. */
  quarantined: Set<string>;
}

async function idsPresent(db: SyncDatabase, table: string, ids: string[]): Promise<Set<string>> {
  return new Set((await rowsById(db, table, [...new Set(ids)])).keys());
}

/**
 * What one group of remote rows does on this device (audit S1 and S2):
 *  - a deletion applies only when the local row is not newer than it;
 *  - a deletion of a row whose cascade would also erase live rows the deleting device did not know (a card added here to
 *    a list deleted there) keeps the row instead, and sends it again stamped after the deletion, so nothing is lost and
 *    every device ends with the row and its new children;
 *  - a new or changed row whose folder, list or rule is not here yet waits in the quarantine instead of failing the
 *    whole batch, which used to stop this device's sync for good.
 */
async function planRows(ctx: PullContext, rows: CloudRow[]): Promise<{ statements: Statement[]; applied: number; waiting: number }> {
  const { db, keys } = ctx;
  const live = new Map<string, CloudRow>();
  const dead = new Map<string, CloudRow>();
  for (const row of rows) (row.deleted ? dead : live).set(rowKey(row.table_name, row.row_id), row);
  const all = [...live.values(), ...dead.values()];

  const locals = new Map<string, Record<string, unknown>>();
  const byTable = new Map<string, string[]>();
  for (const row of all) byTable.set(row.table_name, [...(byTable.get(row.table_name) ?? []), row.row_id]);
  for (const [table, ids] of byTable) for (const [id, local] of await rowsById(db, table, ids)) locals.set(rowKey(table, id), local);

  const statements: Statement[] = [];
  let applied = 0;
  let waiting = 0;
  const kept = new Set<string>();
  const removed = new Set<string>();
  const leaveQuarantine = (key: string) => {
    const at = key.indexOf("/");
    const name = quarantineKey(key.slice(0, at), key.slice(at + 1));
    if (ctx.quarantined.delete(name)) statements.push({ query: "DELETE FROM sync_state WHERE key = $1", values: [name] });
  };

  // Live rows that cascade from this row and would be erased with it, unless they leave with this batch.
  const blocking = async (table: string, id: string, depth: number): Promise<boolean> => {
    if (depth > 5) return false;
    for (const key of keys.filter((entry) => entry.parent === table && entry.cascade && !isAppendOnly(entry.child))) {
      for (const incoming of live.values()) {
        if (incoming.table_name === key.child && incoming.data?.[key.column] === id) return true;
      }
      const children = await db.select<{ id: string; deleted_at: string | null }>(
        `SELECT id, ${(await ctx.columnsOf(key.child)).includes("deleted_at") ? "deleted_at" : "NULL AS deleted_at"} FROM ${relation(key.child)} WHERE ${quote(key.column)} = $1`,
        [id],
      );
      for (const child of children) {
        const childKey = rowKey(key.child, String(child.id));
        if (kept.has(childKey)) return true;
        if (removed.has(childKey)) continue;
        const going = dead.get(childKey);
        if (going && stampOf(locals.get(childKey) ?? {}) <= going.row_updated_at) continue;
        if (child.deleted_at === null) return true;
        if (await blocking(key.child, String(child.id), depth + 1)) return true;
      }
    }
    return false;
  };

  // Deletions, children first.
  for (const row of [...dead.values()].sort((a, b) => PARENT_ORDER[b.table_name] - PARENT_ORDER[a.table_name])) {
    const key = rowKey(row.table_name, row.row_id);
    leaveQuarantine(key);
    const local = locals.get(key);
    if (!local) continue;
    // Edited here after that deletion and already sent: this edit reached the cloud first and wins. An edit not sent
    // yet loses to the deletion that got there first.
    if (stampOf(local) > row.row_updated_at && !ctx.pending.has(key)) continue;
    if (await blocking(row.table_name, row.row_id, 0)) {
      kept.add(key);
      statements.push(
        { query: `UPDATE ${relation(row.table_name)} SET updated_at = $1 WHERE id = $2`, values: [stampAfter(row.row_updated_at), row.row_id] },
        { query: "INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ($1, $2, 'update', NULL, $3, $4)", values: [row.table_name, row.row_id, normalizeStamp(new Date().toISOString()), ctx.device] },
      );
      continue;
    }
    removed.add(key);
    statements.push({ query: `DELETE FROM ${relation(row.table_name)} WHERE id = $1`, values: [row.row_id] });
    applied += 1;
  }

  // New and changed rows, parents first. A parent counts when it is here and stays, or when it arrives in this group
  // AND is written: a parent that itself has to wait (its own parent has not arrived yet) makes its children wait too.
  // A card can point at another card (parent_card_id) that comes later in the cloud, so this is settled in rounds.
  const parentsHere = new Map<string, Set<string>>();
  for (const row of live.values()) {
    for (const key of keys) {
      if (key.child !== row.table_name) continue;
      const value = row.data?.[key.column];
      if (value === null || value === undefined) continue;
      let ids = parentsHere.get(key.parent);
      if (!ids) { ids = new Set(); parentsHere.set(key.parent, ids); }
      ids.add(String(value));
    }
  }
  const present = new Map<string, Set<string>>();
  for (const [table, ids] of parentsHere) present.set(table, await idsPresent(db, table, [...ids]));

  const writing = new Map<string, CloudRow>();
  for (const row of [...live.values()].sort((a, b) => PARENT_ORDER[a.table_name] - PARENT_ORDER[b.table_name])) {
    const key = rowKey(row.table_name, row.row_id);
    const local = locals.get(key);
    if (row.table_name === "reinforcement_mastery" && local && row.data
      && !incomingMasteryWins(local, row.data, stampOf(local), row.row_updated_at)) {
      leaveQuarantine(key);
      // Preserve a semantic winner even when its old clock is behind a stale
      // device's stamp, and enqueue it so the cloud converges to this state.
      const updatedAt = stampAfter(laterStamp(stampOf(local), row.row_updated_at));
      statements.push(
        { query: "UPDATE reinforcement_mastery SET updated_at = $1, device_id = $2 WHERE id = $3", values: [updatedAt, ctx.device, row.row_id] },
        { query: "INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('reinforcement_mastery', $1, 'update', $2, $3, $4)", values: [row.row_id, JSON.stringify({ updated_at: updatedAt, device_id: ctx.device }), normalizeStamp(new Date().toISOString()), ctx.device] },
      );
      continue;
    }
    // A newer local version that already reached the cloud wins; one not sent yet loses to this version, which got there first.
    if (local && ctx.keep.has(key)) { leaveQuarantine(key); continue; }
    if (local && stampOf(local) > row.row_updated_at && !ctx.pending.has(key)) { leaveQuarantine(key); continue; }
    writing.set(key, row);
  }
  const parentExists = (table: string, id: string) => {
    const key = rowKey(table, id);
    const mirror = MIRRORS_BY_PHYSICAL[table];
    if (kept.has(key) || writing.has(key) || (mirror && writing.has(rowKey(mirror, id)))) return true;
    return Boolean(present.get(table)?.has(id)) && !removed.has(key);
  };
  const orphan = (row: CloudRow) => keys.some((entry) => {
    if (entry.child !== row.table_name) return false;
    const value = row.data?.[entry.column];
    return value !== null && value !== undefined && !parentExists(entry.parent, String(value));
  });
  for (let changed = true; changed;) {
    changed = false;
    for (const [key, row] of writing) {
      if (!orphan(row)) continue;
      writing.delete(key);
      const name = quarantineKey(row.table_name, row.row_id);
      ctx.quarantined.add(name);
      statements.push(setState(name, JSON.stringify(row)));
      waiting += 1;
      changed = true;
    }
  }

  // Written in groups, one statement per table (and set of columns) and up to ~900 values: a phone makes a few calls
  // to the database per batch instead of one per row, which made a first receive take more than half an hour.
  const groups = new Map<string, { table: string; columns: string[]; rows: CloudRow[] }>();
  for (const [key, row] of writing) {
    const data = row.data ?? {};
    const columns = (await ctx.columnsOf(row.table_name)).filter((column) => column in data);
    if (!columns.includes("id")) continue;
    leaveQuarantine(key);
    const name = `${row.table_name}|${columns.join(",")}`;
    let group = groups.get(name);
    if (!group) { group = { table: row.table_name, columns, rows: [] }; groups.set(name, group); }
    group.rows.push(row);
    applied += 1;
  }
  for (const { table, columns, rows: grouped } of groups.values()) {
    const perStatement = Math.max(1, Math.floor(900 / columns.length));
    for (let at = 0; at < grouped.length; at += perStatement) statements.push(upsertMany(table, columns, grouped.slice(at, at + perStatement)));
  }
  return { statements, applied, waiting };
}

/** Keys of the given rows that have a change on this device not sent yet. */
async function unsentKeys(db: SyncDatabase, pushedSeq: number, rows: CloudRow[]): Promise<Set<string>> {
  const keys = new Set<string>();
  const byTable = new Map<string, string[]>();
  for (const row of rows) if (!isAppendOnly(row.table_name)) byTable.set(row.table_name, [...(byTable.get(row.table_name) ?? []), row.row_id]);
  for (const [table, ids] of byTable) {
    const unique = [...new Set(ids)];
    for (let start = 0; start < unique.length; start += BATCH) {
      const part = unique.slice(start, start + BATCH);
      const found = await db.select<{ row_id: string }>(
        `SELECT DISTINCT row_id FROM change_log WHERE seq > $1 AND table_name = $2 AND row_id IN (${placeholders(part.length, 3)})`,
        [pushedSeq, table, ...part],
      );
      for (const entry of found) keys.add(rowKey(table, String(entry.row_id)));
    }
  }
  return keys;
}

/**
 * What another device sent first takes the place of this device's unsent work on the same things: the unsent changes
 * to those rows leave the send queue, and the unsent answers to those cards (or rules) are dropped. Returns the
 * statements, which run before the received rows are written, and how many local changes and answers lost.
 */
/**
 * A study session is the one place where "first to the cloud wins" is not the rule: the session that is furthest along
 * wins (owner, 28/11/2026), so a phone opened for a minute cannot undo what the computer did. A local session that has
 * an unsent change and is further along than the incoming one is KEPT: it is stamped after the incoming one, so the
 * cloud accepts it on the next send, and it is taken out of the set that loses.
 */
async function keepMoreAdvancedSessions(ctx: PullContext, foreign: CloudRow[]): Promise<Statement[]> {
  const statements: Statement[] = [];
  for (const row of foreign) {
    if (row.table_name !== "study_sessions" || row.deleted) continue;
    const key = rowKey(row.table_name, row.row_id);
    if (!ctx.pending.has(key)) continue;
    const [local] = await ctx.db.select<{ updated_at: string | null; snapshot_json: string | null; current_index: number | null; completed: number | null }>(
      "SELECT updated_at, snapshot_json, current_index, completed FROM study_sessions WHERE id = $1", [row.row_id],
    );
    if (!local) continue;
    const remote = row.data ?? {};
    const localDone = Number(local.completed) === 1;
    const remoteDone = Number(remote.completed) === 1;
    const further = localDone !== remoteDone ? localDone : sessionProgress(local) > sessionProgress(remote);
    if (!further) continue;
    ctx.pending.delete(key);
    ctx.keep.add(key);
    if (stampOf(local) <= row.row_updated_at) statements.push({ query: "UPDATE study_sessions SET updated_at = $1 WHERE id = $2", values: [stampAfter(row.row_updated_at), row.row_id] });
  }
  return statements;
}

async function firstToCloudWins(ctx: PullContext, pushedSeq: number, foreign: CloudRow[]): Promise<{ statements: Statement[]; discarded: number }> {
  const statements: Statement[] = await keepMoreAdvancedSessions(ctx, foreign);
  let discarded = 0;
  for (const key of ctx.pending) {
    const at = key.indexOf("/");
    statements.push({ query: "DELETE FROM change_log WHERE seq > $1 AND table_name = $2 AND row_id = $3", values: [pushedSeq, key.slice(0, at), key.slice(at + 1)] });
    discarded += 1;
  }
  for (const table of APPEND_ONLY_TABLES) {
    const column = ANSWER_SUBJECT[table];
    const subjects = [...new Set(foreign.filter((row) => row.table_name === table).map((row) => row.data?.[column]).filter((value) => value !== null && value !== undefined).map(String))];
    if (subjects.length === 0) continue;
    const sentUpTo = Number((await stateValue(ctx.db, appendKey(table))) ?? 0);
    for (let start = 0; start < subjects.length; start += BATCH) {
      const part = subjects.slice(start, start + BATCH);
      const where = `rowid > $1 AND (device_id = $2 OR device_id IS NULL) AND ${quote(column)} IN (${placeholders(part.length, 3)})`;
      const values = [sentUpTo, ctx.device, ...part];
      const losing = Number((await ctx.db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${relation(table)} WHERE ${where} AND ${replicationScope(table)}`, values))[0]?.n ?? 0);
      if (losing === 0) continue;
      statements.push({ query: `DELETE FROM ${relation(table)} WHERE ${where} AND ${replicationScope(table)}`, values });
      discarded += losing;
    }
  }
  return { statements, discarded };
}

async function applyPlanned(db: SyncDatabase, statements: Statement[], extra: Statement[]): Promise<void> {
  await db.transaction([
    { query: "UPDATE sync_state SET value = '1' WHERE key = 'applying_remote'", values: [] },
    { query: "PRAGMA defer_foreign_keys = ON", values: [] },
    { query: "INSERT INTO local_reinforcement_write_gate (id, origin) VALUES (1, 'remote')", values: [] },
    ...statements,
    { query: "DELETE FROM local_reinforcement_write_gate WHERE id = 1", values: [] },
    { query: "UPDATE sync_state SET value = '0' WHERE key = 'applying_remote'", values: [] },
    ...extra,
  ]);
}

/** Tries the waiting rows again; each pass can free the next level (a list, then its cards). */
async function retryQuarantine(ctx: PullContext): Promise<number> {
  let total = 0;
  for (let pass = 0; pass < 5; pass += 1) {
    const stored = await ctx.db.select<{ key: string; value: string | null }>(
      `SELECT key, value FROM sync_state WHERE substr(key, 1, ${QUARANTINE.length}) = $1`,
      [QUARANTINE],
    );
    if (stored.length === 0) break;
    const rows: CloudRow[] = [];
    for (const entry of stored) {
      try { rows.push(JSON.parse(entry.value ?? "null") as CloudRow); } catch { /* unreadable: left for the person to see */ }
    }
    const plan = await planRows(ctx, rows.filter(Boolean));
    if (plan.applied === 0) break;
    // Rows still waiting were written again with the same value: harmless.
    await applyPlanned(ctx.db, plan.statements, [addToState(KEY.receivedTotal, plan.applied)]);
    total += plan.applied;
  }
  return total;
}

/** Receives what other devices wrote since the last time, and applies it. */
export async function pullRemoteChanges(db: SyncDatabase, cloud: SyncCloud, onProgress?: ProgressListener): Promise<{ received: number; applied: number; discarded: number }> {
  const device = await localDeviceId(db);
  let after = Number((await stateValue(db, KEY.pulled)) ?? 0);
  let received = 0;
  let applied = 0;
  const columnsCache = new Map<string, string[]>();
  const columnsOf = async (table: string) => {
    if (!columnsCache.has(table)) columnsCache.set(table, (await db.select<{ name: string }>(`PRAGMA table_info(${relation(table)})`)).map((column) => column.name));
    return columnsCache.get(table)!;
  };
  const quarantined = new Set((await db.select<{ key: string }>(`SELECT key FROM sync_state WHERE substr(key, 1, ${QUARANTINE.length}) = $1`, [QUARANTINE])).map((row) => row.key));
  const ctx: PullContext = { db, device, pending: new Set(), keep: new Set(), keys: await foreignKeys(db), columnsOf, quarantined };
  // Only a linked device competes with the others. While a device is being linked by receiving, what it already had is
  // its own history, not a conflict: nothing of it is dropped.
  const pushedMark = await stateValue(db, KEY.pushed);
  const pushedSeq = Number(pushedMark ?? Number.MAX_SAFE_INTEGER);
  let discarded = 0;
  onProgress?.({ phase: "receiving", done: 0, total: null });

  // A device that received the name and picture rows with a version that did not know them passed over them for good:
  // its reading position is already after them. Once per link, they are asked for directly.
  if (cloud.fetchRows && (await stateValue(db, IDENTITY_CHECKED)) === null) {
    const stored = await cloud.fetchRows(IDENTITY_TABLE, IDENTITY_FIELDS.map(identityRowId));
    const identity = await planIdentity(db, stored.filter((row) => row.device_id !== device && row.table_name === IDENTITY_TABLE), pushedMark !== null);
    await applyPlanned(db, identity.statements, [
      setState(IDENTITY_CHECKED, "1"), addToState(KEY.receivedTotal, identity.applied), addToState(KEY.discardedTotal, identity.discarded),
    ]);
    applied += identity.applied;
    discarded += identity.discarded;
  }

  // A table this version knows and an older one did not: the older version read past its rows and will never see them
  // again in the sequence. Once per link, the whole table is asked for directly. A device receiving from the start
  // (position 0) reads them in the normal pass, so it only takes note.
  for (const table of LATE_TABLES) {
    const mark = LATE_TABLE_MARK + table;
    if ((await stateValue(db, mark)) !== null) continue;
    if (after > 0 && cloud.fetchTable) {
      let from = 0;
      for (;;) {
        const rows = await cloud.fetchTable(table, from, BATCH);
        if (rows.length === 0) break;
        received += rows.length;
        const foreign = rows.filter((row) => row.device_id !== device && row.table_name === table);
        ctx.keep = new Set();
    ctx.pending = pushedMark === null ? new Set() : await unsentKeys(db, pushedSeq, foreign);
        const lost = pushedMark === null ? { statements: [], discarded: 0 } : await firstToCloudWins(ctx, pushedSeq, foreign);
        const plan = await planRows(ctx, foreign);
        await applyPlanned(db, [...lost.statements, ...plan.statements], [
          addToState(KEY.receivedTotal, plan.applied), addToState(KEY.discardedTotal, lost.discarded),
        ]);
        applied += plan.applied;
        discarded += lost.discarded;
        from = Math.max(from, ...rows.map((row) => row.server_seq ?? 0));
        if (rows.length < BATCH) break;
      }
    } else if (after > 0) {
      continue;
    }
    await applyPlanned(db, [], [setState(mark, "1")]);
  }

  for (;;) {
    const rows = await cloud.pull(after, BATCH);
    if (rows.length === 0) break;
    received += rows.length;
    const foreign = rows.filter((row) => row.device_id !== device && isSyncTable(row.table_name));
    ctx.keep = new Set();
    ctx.pending = pushedMark === null ? new Set() : await unsentKeys(db, pushedSeq, foreign);
    const lost = pushedMark === null ? { statements: [], discarded: 0 } : await firstToCloudWins(ctx, pushedSeq, foreign);
    const plan = await planRows(ctx, foreign);
    const identity = await planIdentity(db, rows.filter((row) => row.device_id !== device && row.table_name === IDENTITY_TABLE), pushedMark !== null);
    after = Math.max(after, ...rows.map((row) => row.server_seq ?? 0));
    await applyPlanned(db, [...lost.statements, ...plan.statements, ...identity.statements], [
      setState(KEY.pulled, String(after)), addToState(KEY.receivedTotal, plan.applied + identity.applied), addToState(KEY.discardedTotal, lost.discarded + identity.discarded),
    ]);
    applied += plan.applied + identity.applied;
    discarded += lost.discarded + identity.discarded;
    onProgress?.({ phase: "receiving", done: received, total: null });
    if (rows.length < BATCH) break;
  }
  ctx.pending = new Set();
  ctx.keep = new Set();
  applied += await retryQuarantine(ctx);
  return { received, applied, discarded };
}

/**
 * One round on a linked device: receive first, then send, so what another device already put in the cloud is seen
 * before this device sends anything (whoever reaches the cloud first wins). The success time is written only after
 * both worked.
 */
export async function syncLibrary(db: SyncDatabase, cloud: SyncCloud, onProgress?: ProgressListener): Promise<SyncReport> {
  if (!(await isLinked(db))) throw new NotLinkedError();
  await checkOwner(db, cloud);
  const received = await pullRemoteChanges(db, cloud, onProgress);
  const sent = await pushLocalChanges(db, cloud, onProgress);
  await markSuccess(db);
  return { sent, received: received.received, applied: received.applied, discarded: received.discarded };
}

// ---------------------------------------------------------------------------------------------------------------------
// The person's name and picture.

/**
 * `profiles` does not travel, but the person's name and picture do (the owner asked for it, 14/11/2026). Each is one
 * cloud row of its own, table "profiles", id "identity:first_name" or "identity:avatar_url", so a name changed on one
 * device and a picture changed on the other both count. The same rules as the library: a round receives before it
 * sends, whoever reaches the cloud first wins, and an unsent change that loses is dropped.
 *
 * What this device last agreed with the cloud for each field is kept in sync_state ("cloud_profile_identity:<field>",
 * forgotten with the link when the person signs out). A field whose value differs from it was changed here and goes
 * with the next round. Before a first agreement only a real value goes: the default name or no picture never replaces
 * what another device already sent. A device linked by receiving takes the cloud's name and picture.
 */
export const IDENTITY_FIELDS = ["first_name", "avatar_url"] as const;
type IdentityField = (typeof IDENTITY_FIELDS)[number];
const IDENTITY_TABLE = "profiles";
const PROFILE_ID = "local-admin";
/** The same limits as profileRepository: the name the screen accepts, and a picture made by the picture screen. */
const DEFAULT_PROFILE_NAME = "Usuário local";
const MAX_PROFILE_NAME_LENGTH = 60;
const MAX_AVATAR_CHARS = 400_000;
const identityRowId = (field: IdentityField) => `identity:${field}`;
const identityKey = (field: IdentityField) => `cloud_profile_identity:${field}`;
/** Set once the name and picture were asked for directly (see pullRemoteChanges); forgotten with the link. */
const IDENTITY_CHECKED = "cloud_profile_identity_checked";
/** Tables added to CLOUD_SYNC_TABLES after devices were already syncing; see pullRemoteChanges. */
const LATE_TABLES = ["math_documents", "study_sessions", "term_annotations"] as const;
const LATE_TABLE_MARK = "cloud_late_table_backfilled:";

function validIdentity(field: IdentityField, value: unknown): value is string | null {
  if (field === "avatar_url") return value === null || (typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(value) && value.length <= MAX_AVATAR_CHARS);
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= MAX_PROFILE_NAME_LENGTH;
}

async function localIdentity(db: SyncDatabase): Promise<Record<IdentityField, string | null>> {
  const rows = await db.select<{ first_name: string | null; avatar_url: string | null }>("SELECT first_name, avatar_url FROM profiles WHERE id = $1 LIMIT 1", [PROFILE_ID]);
  return { first_name: rows[0]?.first_name?.trim() || null, avatar_url: rows[0]?.avatar_url || null };
}

async function agreedIdentity(db: SyncDatabase): Promise<Partial<Record<IdentityField, { value: string | null; stamp: string }>>> {
  const agreed: Partial<Record<IdentityField, { value: string | null; stamp: string }>> = {};
  for (const field of IDENTITY_FIELDS) {
    const stored = await stateValue(db, identityKey(field));
    if (!stored) continue;
    try { agreed[field] = JSON.parse(stored); } catch { /* unreadable: as if never agreed */ }
  }
  return agreed;
}

/** The fields changed on this device that the cloud has not confirmed. Only for a linked device, or one linking now. */
async function unsentIdentity(db: SyncDatabase, linking = false): Promise<Array<{ field: IdentityField; value: string | null }>> {
  if (!linking && !(await isLinked(db))) return [];
  const local = await localIdentity(db);
  const agreed = await agreedIdentity(db);
  const unsent: Array<{ field: IdentityField; value: string | null }> = [];
  for (const field of IDENTITY_FIELDS) {
    const value = local[field];
    const known = agreed[field];
    const changed = known ? value !== known.value : value !== null && !(field === "first_name" && value === DEFAULT_PROFILE_NAME);
    if (changed && validIdentity(field, value)) unsent.push({ field, value });
  }
  return unsent;
}

async function pushIdentity(db: SyncDatabase, cloud: SyncCloud, device: string, linking = false): Promise<number> {
  const unsent = await unsentIdentity(db, linking);
  if (unsent.length === 0) return 0;
  const stamp = normalizeStamp(new Date().toISOString());
  const confirmed = await cloud.push(unsent.map(({ field, value }) => ({ table_name: IDENTITY_TABLE, row_id: identityRowId(field), data: { field, value }, deleted: false, row_updated_at: stamp, device_id: device })));
  // When the cloud kept a newer value for a field it does not confirm them all: nothing is marked, and the next round
  // receives that value, which wins.
  await db.transaction([
    ...(confirmed >= unsent.length ? unsent.map(({ field, value }) => setState(identityKey(field), JSON.stringify({ value, stamp }))) : []),
    ...(linking ? [] : [addToState(KEY.sentTotal, confirmed)]),
  ]);
  return confirmed;
}

/** The name and picture other devices sent: newer than what this device agreed, they replace the local ones. */
async function planIdentity(db: SyncDatabase, rows: CloudRow[], linked: boolean): Promise<{ statements: Statement[]; applied: number; discarded: number }> {
  const statements: Statement[] = [];
  let applied = 0;
  let discarded = 0;
  const latest = new Map<IdentityField, CloudRow>();
  for (const row of rows) {
    const field = row.data?.field as IdentityField;
    if (row.deleted || !IDENTITY_FIELDS.includes(field) || row.row_id !== identityRowId(field) || !validIdentity(field, row.data?.value ?? null)) continue;
    const previous = latest.get(field);
    if (!previous || row.row_updated_at > previous.row_updated_at) latest.set(field, row);
  }
  if (latest.size === 0) return { statements, applied, discarded };
  const local = await localIdentity(db);
  const agreed = await agreedIdentity(db);
  const unsent = new Set(linked ? (await unsentIdentity(db)).map((entry) => entry.field) : []);
  for (const [field, row] of latest) {
    const known = agreed[field];
    if (known && row.row_updated_at <= known.stamp) continue;
    const value = (row.data?.value ?? null) as string | null;
    const stored = field === "first_name" && value !== null ? value.trim() : value;
    if (local[field] !== stored) {
      statements.push({
        query: `INSERT INTO profiles (id, ${field}) VALUES ($1, $2) ON CONFLICT(id) DO UPDATE SET ${field} = excluded.${field}`,
        values: [PROFILE_ID, stored],
      });
      applied += 1;
      if (unsent.has(field)) discarded += 1;
    }
    statements.push(setState(identityKey(field), JSON.stringify({ value: stored, stamp: row.row_updated_at })));
  }
  return { statements, applied, discarded };
}
