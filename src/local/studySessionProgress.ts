/**
 * "The most advanced wins": when the same list has an open session on more than one device (each device starts its own,
 * and they now sync), the one to continue is the furthest along, not the one touched last. A phone opened for a minute
 * must not pull you back to card 2 when the computer was at card 61.
 *
 * Progress is the number of cards mastered in a mastery-rounds session (snapshot.masteredIds) and, for a plain
 * sequential session, the position (current_index). Ties go to the newest.
 */
export function sessionProgress(row: { snapshot_json?: unknown; current_index?: unknown }): number {
  let mastered: number | null = null;
  try {
    const snapshot = typeof row.snapshot_json === "string" ? JSON.parse(row.snapshot_json) : row.snapshot_json;
    if (snapshot && typeof snapshot === "object" && Array.isArray((snapshot as { masteredIds?: unknown }).masteredIds)) mastered = (snapshot as { masteredIds: unknown[] }).masteredIds.length;
  } catch {
    // An unreadable snapshot counts by position.
  }
  const index = Math.max(0, Math.floor(Number(row.current_index ?? 0)) || 0);
  return mastered ?? index;
}

/** The same measure in SQL, for ordering. `alias` is the study_sessions alias in the query. */
export const sessionProgressSql = (alias: string) =>
  `(CASE WHEN json_valid(${alias}.snapshot_json) AND json_type(${alias}.snapshot_json, '$.masteredIds') = 'array' THEN json_array_length(${alias}.snapshot_json, '$.masteredIds') ELSE ${alias}.current_index END)`;

/** When the session of this list and mode was last touched, among the open ones: it ranks modes and lists by recency. */
export const groupLatestSql = (alias: string) =>
  `(SELECT MAX(julianday(x.updated_at)) FROM study_sessions x WHERE x.user_id = ${alias}.user_id AND x.list_id = ${alias}.list_id AND x.mode = ${alias}.mode AND x.completed = 0)`;
