import { groupLatestSql, sessionProgressSql } from "./studySessionProgress";
import { openLocalDatabase } from "./database";

export type LocalStudySessionRow = {
  id: string;
  user_id: string;
  list_id: string;
  mode: string;
  session_scope_key: string | null;
  cards_order: unknown[];
  current_index: number;
  completed: boolean;
  session_snapshot: unknown;
  settings_snapshot: unknown;
  client_revision: number;
  updated_at: string;
};

type StoredSettings = {
  sessionScopeKey?: unknown;
  settingsSnapshot?: unknown;
};

function newId(): string {
  return typeof crypto?.randomUUID === "function"
    ? crypto.randomUUID()
    : `local-session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function parseJson(value: unknown, fallback: unknown): unknown {
  if (typeof value !== "string" || value.length === 0) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function normalizeRow(row: {
  id: string;
  user_id: string;
  list_id: string;
  mode: string;
  cards_order_json: string | null;
  current_index: number | null;
  completed: number | boolean;
  settings_json: string | null;
  snapshot_json: string | null;
  client_revision: number | null;
  updated_at: string;
}): LocalStudySessionRow {
  const storedSettings = asRecord(parseJson(row.settings_json, {})) as StoredSettings;
  const cardsOrder = parseJson(row.cards_order_json, []);
  return {
    id: row.id,
    user_id: row.user_id,
    list_id: row.list_id,
    mode: row.mode,
    session_scope_key: typeof storedSettings.sessionScopeKey === "string" ? storedSettings.sessionScopeKey : null,
    cards_order: Array.isArray(cardsOrder) ? cardsOrder : [],
    current_index: Math.max(0, Math.floor(Number(row.current_index ?? 0))),
    completed: Boolean(row.completed),
    session_snapshot: parseJson(row.snapshot_json, {}),
    settings_snapshot: storedSettings.settingsSnapshot ?? {},
    client_revision: Math.max(0, Math.floor(Number(row.client_revision ?? 0))),
    updated_at: row.updated_at,
  };
}

export async function getLatestLocalOpenListSession(userId: string, listId: string): Promise<LocalStudySessionRow | null> {
  const db = await openLocalDatabase();
  const [row] = await db.select<Parameters<typeof normalizeRow>[0][]>(`SELECT s.* FROM study_sessions s WHERE s.user_id = $1 AND s.list_id = $2 AND s.completed = 0 ORDER BY ${groupLatestSql("s")} DESC, ${sessionProgressSql("s")} DESC, julianday(s.updated_at) DESC, s.id LIMIT 1`, [userId, listId]);
  return row ? normalizeRow(row) : null;
}

export async function getLocalStudySession(
  userId: string,
  sessionId: string,
  listId: string,
  mode: string,
  includeCompleted = true,
): Promise<LocalStudySessionRow | null> {
  const db = await openLocalDatabase();
  const completedClause = includeCompleted ? "" : " AND completed = 0";
  const rows = await db.select<Array<Parameters<typeof normalizeRow>[0]>>(
    `SELECT id, user_id, list_id, mode, cards_order_json, current_index, completed, settings_json, snapshot_json, client_revision, updated_at FROM study_sessions WHERE id = $1 AND user_id = $2 AND list_id = $3 AND mode = $4${completedClause} LIMIT 1`,
    [sessionId, userId, listId, mode],
  );
  return rows[0] ? normalizeRow(rows[0]) : null;
}

export async function listLocalStudySessions(
  userId: string,
  listId: string,
  mode: string,
  limit = 10,
  preferredScopeKey?: string,
): Promise<LocalStudySessionRow[]> {
  const db = await openLocalDatabase();
  // The preferred scope sorts first, so the row the claim protects always sits inside the window.
  // Without it, newer open rows of other scopes can push that row out, and the restore misses it.
  const sql = preferredScopeKey === undefined
    ? `SELECT id, user_id, list_id, mode, cards_order_json, current_index, completed, settings_json, snapshot_json, client_revision, updated_at FROM study_sessions s WHERE user_id = $1 AND list_id = $2 AND mode = $3 AND completed = 0 ORDER BY ${sessionProgressSql("s")} DESC, updated_at DESC LIMIT $4`
    : `SELECT id, user_id, list_id, mode, cards_order_json, current_index, completed, settings_json, snapshot_json, client_revision, updated_at FROM study_sessions s WHERE user_id = $1 AND list_id = $2 AND mode = $3 AND completed = 0 ORDER BY (CASE WHEN json_valid(settings_json) THEN json_extract(settings_json, '$.sessionScopeKey') = $5 ELSE 0 END) DESC, ${sessionProgressSql("s")} DESC, updated_at DESC LIMIT $4`;
  const params = preferredScopeKey === undefined
    ? [userId, listId, mode, Math.max(1, Math.floor(limit))]
    : [userId, listId, mode, Math.max(1, Math.floor(limit)), preferredScopeKey];
  const rows = await db.select<Array<Parameters<typeof normalizeRow>[0]>>(sql, params);
  return rows.map(normalizeRow);
}

/** A session row with its list, shaped like the remote `study_sessions` row read with `lists(...)`. */
export type LocalResumeCandidateRow = LocalStudySessionRow & {
  last_activity_at: string | null;
  lists: { id: string; title: string; institution_id: string | null; deleted_at: null };
};

const RESUME_CANDIDATE_SQL = `SELECT s.id, s.user_id, s.list_id, s.mode, s.cards_order_json, s.current_index, s.completed, s.settings_json, s.snapshot_json, s.client_revision, s.updated_at, s.last_activity_at,
  l.title AS list_title, COALESCE(l.institution_id, f.institution_id) AS list_institution_id
FROM study_sessions s
JOIN lists l ON l.id = s.list_id AND l.deleted_at IS NULL
LEFT JOIN folders f ON f.id = l.folder_id
WHERE s.user_id = $1
  AND COALESCE(l.institution_id, f.institution_id) IS $2
  AND EXISTS (SELECT 1 FROM flashcards c WHERE c.list_id = s.list_id AND c.deleted_at IS NULL)`;

/**
 * The sessions the Home card "Voltar para onde parou" chooses from, in one institution (null: lists outside any):
 * `open` are the unfinished ones, newest first; `recent` are the last ones played, finished included, so that a
 * session finished last keeps an older one from coming back. Only lists that still exist and still have a live card.
 */
export async function listLocalResumeCandidates(
  userId: string,
  institutionId: string | null,
  limit = 10,
): Promise<{ open: LocalResumeCandidateRow[]; recent: LocalResumeCandidateRow[] }> {
  const db = await openLocalDatabase();
  type Row = Parameters<typeof normalizeRow>[0] & { last_activity_at: string | null; list_title: string | null; list_institution_id: string | null };
  const size = Math.max(1, Math.floor(limit));
  const [open, recent] = await Promise.all([
    db.select<Row[]>(`${RESUME_CANDIDATE_SQL} AND s.completed = 0 ORDER BY ${groupLatestSql("s")} DESC, ${sessionProgressSql("s")} DESC, s.updated_at DESC LIMIT $3`, [userId, institutionId, size]),
    db.select<Row[]>(`${RESUME_CANDIDATE_SQL} AND s.last_activity_at IS NOT NULL ORDER BY s.last_activity_at DESC LIMIT $3`, [userId, institutionId, size]),
  ]);
  const shape = (row: Row): LocalResumeCandidateRow => ({
    ...normalizeRow(row),
    last_activity_at: row.last_activity_at ?? null,
    lists: { id: row.list_id, title: row.list_title ?? "", institution_id: row.list_institution_id ?? null, deleted_at: null },
  });
  return { open: open.map(shape), recent: recent.map(shape) };
}

export async function claimLocalStudySession(input: {
  userId: string;
  listId: string;
  mode: string;
  sessionScopeKey: string;
  currentIndex: number;
  cardsOrder: unknown[];
  settingsSnapshot: unknown;
  sessionSnapshot: unknown;
  schemaVersion?: number;
}): Promise<{ id: string; created: boolean }> {
  // One conditional INSERT is atomic in SQLite, so no explicit transaction is
  // needed (and BEGIN/COMMIT through the plugin's pool is unsafe; see
  // withLocalTransaction). It inserts only when no open session has this scope.
  const db = await openLocalDatabase();
  {
    const id = newId();
    const settingsJson = JSON.stringify({
      sessionScopeKey: input.sessionScopeKey,
      settingsSnapshot: input.settingsSnapshot,
      schemaVersion: input.schemaVersion ?? 1,
    });
    const result = await db.execute(
      "INSERT INTO study_sessions (id, user_id, list_id, mode, cards_order_json, current_index, completed, settings_json, snapshot_json, schema_version, client_revision, last_activity_at) SELECT $1, $2, $3, $4, $5, $6, 0, $7, $8, $9, 0, datetime('now') WHERE NOT EXISTS (SELECT 1 FROM study_sessions WHERE user_id = $2 AND list_id = $3 AND mode = $4 AND completed = 0 AND json_extract(settings_json, '$.sessionScopeKey') = $10)",
      [id, input.userId, input.listId, input.mode, JSON.stringify(input.cardsOrder), Math.max(0, Math.floor(input.currentIndex)), settingsJson, JSON.stringify(input.sessionSnapshot), input.schemaVersion ?? 1, input.sessionScopeKey],
    );
    if (Number((result as { rowsAffected?: number }).rowsAffected ?? 0) > 0) return { id, created: true };
    const openRows = await listLocalStudySessions(input.userId, input.listId, input.mode, 50, input.sessionScopeKey);
    const existing = openRows.find((row) => row.session_scope_key === input.sessionScopeKey);
    if (!existing) throw new Error("study session claim did not create or find a session");
    return { id: existing.id, created: false };
  }
}

const asList = (value: unknown) => (Array.isArray(value) ? value : []);
const countKeys = (value: unknown) => Object.keys(asRecord(value)).length;

/** A mastery snapshot of a session nobody has played: first round, first card, nothing answered. */
function isUnplayedMasterySnapshot(snapshot: unknown): boolean {
  const state = asRecord(snapshot);
  return state.version === 2
    && Number(state.roundNumber) === 1
    && Number(state.currentRoundIndex) === 0
    && asList(state.masteredIds).length === 0
    && countKeys(state.attemptsByCard) === 0
    && countKeys(state.currentRoundResults) === 0;
}

export async function persistLocalStudySession(input: {
  sessionId: string;
  userId: string;
  listId: string;
  mode: string;
  revision: number;
  payload: Record<string, unknown>;
}): Promise<{ accepted: boolean; revision: number }> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ client_revision: number; settings_json: string | null; current_index: number | null; snapshot_json: string | null }>>(
    "SELECT client_revision, settings_json, current_index, snapshot_json FROM study_sessions WHERE id = $1 AND user_id = $2 AND list_id = $3 AND mode = $4 LIMIT 1",
    [input.sessionId, input.userId, input.listId, input.mode],
  );
  const current = rows[0];
  if (!current) throw new Error("study-session-local-not-found");
  const currentRevision = Math.max(0, Math.floor(Number(current.client_revision ?? 0)));
  if (currentRevision > input.revision) return { accepted: false, revision: currentRevision };
  // A fresh start that claimed an open row must not wipe the progress it failed to restore. Restarting on
  // purpose closes the old row and creates another, so it never lands here. Going back to the very first
  // card also looks like this: the row keeps its position until the next answer, which loses nothing.
  if (isUnplayedMasterySnapshot(input.payload.session_snapshot)) {
    const stored = parseJson(current.snapshot_json, {});
    const storedHasProgress = Number(current.current_index ?? 0) > 0 || !isUnplayedMasterySnapshot(stored) && asRecord(stored).version === 2;
    if (storedHasProgress) return { accepted: false, revision: currentRevision };
  }

  const storedSettings = asRecord(parseJson(current.settings_json, {}));
  const nextSettings = JSON.stringify({
    ...storedSettings,
    settingsSnapshot: input.payload.settings_snapshot ?? storedSettings.settingsSnapshot ?? {},
  });
  const cardsOrder = Array.isArray(input.payload.cards_order) ? input.payload.cards_order : [];
  // A save without a snapshot keeps the stored one. A debounced progress save of a mastery session carries none,
  // and writing {} over it left a row that could not restore by itself.
  const snapshotJson = input.payload.session_snapshot == null ? null : JSON.stringify(input.payload.session_snapshot);
  const currentIndex = Math.max(0, Math.floor(Number(input.payload.current_index ?? 0)));
  // Snapshot saves never reopen a completed session: a late debounced save or a
  // pagehide save carries no `completed` flag and used to write 0 over it.
  const completed = input.payload.completed === true ? 1 : 0;
  const result = await db.execute(
    "UPDATE study_sessions SET cards_order_json = $1, current_index = $2, completed = MAX(completed, $3), settings_json = $4, snapshot_json = COALESCE($5, snapshot_json), client_revision = $6, last_activity_at = datetime('now'), updated_at = strftime('%Y-%m-%d %H:%M:%f','now') WHERE id = $7 AND user_id = $8 AND list_id = $9 AND mode = $10 AND client_revision <= $11",
    [JSON.stringify(cardsOrder), currentIndex, completed, nextSettings, snapshotJson, input.revision, input.sessionId, input.userId, input.listId, input.mode, input.revision],
  );
  if (result.rowsAffected > 0) return { accepted: true, revision: input.revision };
  const refreshed = await db.select<Array<{ client_revision: number }>>(
    "SELECT client_revision FROM study_sessions WHERE id = $1 AND user_id = $2 AND list_id = $3 AND mode = $4 LIMIT 1",
    [input.sessionId, input.userId, input.listId, input.mode],
  );
  return { accepted: false, revision: Math.max(currentRevision, Math.floor(Number(refreshed[0]?.client_revision ?? currentRevision))) };
}

export async function completeLocalStudySession(input: {
  sessionId: string;
  userId: string;
  listId: string;
  mode: string;
}): Promise<boolean> {
  const db = await openLocalDatabase();
  const result = await db.execute(
    "UPDATE study_sessions SET completed = 1, updated_at = strftime('%Y-%m-%d %H:%M:%f','now'), last_activity_at = datetime('now') WHERE id = $1 AND user_id = $2 AND list_id = $3 AND mode = $4 AND completed = 0",
    [input.sessionId, input.userId, input.listId, input.mode],
  );
  return Number((result as { rowsAffected?: number }).rowsAffected ?? 0) > 0;
}
