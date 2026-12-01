import { openLocalDatabase, withLocalTransaction } from "./database";
import { stableId, withReinforcementTransaction } from "./reinforcementRepository";

export type ReinforcementMasteryState = "active" | "signaled" | "confirmed";
export type ReinforcementMasteryKind = "word" | "sentence";
export type ReinforcementMasteryAction = "signal" | "cancel_signal" | "confirm" | "reactivate";
export type ReinforcementMasteryEventAction = ReinforcementMasteryAction | "undo";
export type ReinforcementMasteryActor = "manual" | "mcp";

export interface ReinforcementMasteryItem {
  id: string;
  item_kind: ReinforcementMasteryKind;
  text: string;
  translation: string | null;
  institution_id: string | null;
  institution_name: string | null;
  state: ReinforcementMasteryState;
  point_active: boolean;
  reinforcement_status: string | null;
  signaled_at: string | null;
  cancelled_at: string | null;
  confirmed_at: string | null;
  reactivated_at: string | null;
  created_at: string;
}

export interface ReinforcementMasteryHistoryItem {
  id: string;
  operation_id: string;
  item_id: string;
  item_kind: ReinforcementMasteryKind;
  institution_id: string | null;
  institution_name: string | null;
  action: ReinforcementMasteryEventAction;
  previous_state: ReinforcementMasteryState;
  next_state: ReinforcementMasteryState;
  content_text: string;
  translation_text: string | null;
  actor: ReinforcementMasteryActor;
  authorization_text: string | null;
  occurred_at: string;
}

export interface ReinforcementMasteryCounts {
  active: { words: number; sentences: number; total: number };
  signaled: { words: number; sentences: number; total: number };
  confirmed: { words: number; sentences: number; total: number };
}

export type ReinforcementMasteryFilters = {
  state?: ReinforcementMasteryState;
  kind?: ReinforcementMasteryKind;
  /** undefined = all institutions; null = unassigned; string = one institution. */
  institutionId?: string | null;
  search?: string;
  /** Inclusive cutoff for a frozen "confirm all signaled" plan. */
  signaledBefore?: string;
  limit?: number;
  offset?: number;
};
type ItemFilters = ReinforcementMasteryFilters;

type PointRow = {
  id: string;
  owner_id: string;
  kind: "reinforcement" | "word_reinforcement";
  institution_id: string | null;
  active: number;
  status: string | null;
  text: string;
  translation: string | null;
};

type CurrentRow = {
  id: string;
  state: ReinforcementMasteryState;
  signaled_at: string | null;
  cancelled_at: string | null;
  confirmed_at: string | null;
  reactivated_at: string | null;
  updated_at: string;
};

export interface ReinforcementMasteryOutcome {
  completed: Array<{ id: string; item_kind: ReinforcementMasteryKind; state: ReinforcementMasteryState; action: ReinforcementMasteryAction }>;
  ignored: Array<{ id: string; reason: string; state: ReinforcementMasteryState | null }>;
  failed: Array<{ id: string; reason: string }>;
}

const nowStamp = () => new Date().toISOString().replace("T", " ").replace("Z", "");
const itemKind = (kind: PointRow["kind"]): ReinforcementMasteryKind => kind === "word_reinforcement" ? "word" : "sentence";
const areaKind = (kind: ReinforcementMasteryKind) => kind === "word" ? "word_reinforcement" : "reinforcement";
const nextState = (state: ReinforcementMasteryState, action: ReinforcementMasteryAction): ReinforcementMasteryState | null => {
  if (action === "signal") return state === "active" ? "signaled" : null;
  if (action === "cancel_signal") return state === "signaled" ? "active" : null;
  if (action === "confirm") return state === "confirmed" ? null : "confirmed";
  return state === "confirmed" ? "active" : null;
};

const itemTextSql = `CASE WHEN a.kind = 'word_reinforcement' THEN COALESCE(p.word_text, '')
  ELSE COALESCE(source.term, material.term, '') END`;
const itemTranslationSql = `CASE WHEN a.kind = 'word_reinforcement' THEN p.translation_text
  ELSE COALESCE(source.translation, material.translation) END`;
const joins = `
  FROM local_reinforcement_points p
  JOIN local_reinforcement_areas a ON a.list_id = p.list_id
  LEFT JOIN reinforcement_mastery m ON m.owner_id = a.owner_id AND m.item_id = p.id
    AND m.item_kind = CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END
  LEFT JOIN local_reinforcement_members member ON member.point_id = p.id AND member.position = 0
  LEFT JOIN flashcards source ON source.id = p.source_card_id
  LEFT JOIN flashcards material ON material.id = member.card_id
  LEFT JOIN institutions institution ON institution.id = a.institution_id
`;

function scopedSql(filters: ItemFilters, values: unknown[]) {
  const where = ["a.owner_id = $1", "a.kind IN ('reinforcement', 'word_reinforcement')", "(m.state IN ('signaled', 'confirmed') OR (p.active = 1 AND p.status = 'active'))"];
  const add = (value: unknown) => { values.push(value); return `$${values.length}`; };
  if (filters.state) where.push(`COALESCE(m.state, 'active') = ${add(filters.state)}`);
  if (filters.kind) where.push(`a.kind = ${add(areaKind(filters.kind))}`);
  if (filters.signaledBefore) where.push(`m.signaled_at <= ${add(filters.signaledBefore)}`);
  if (filters.institutionId !== undefined) {
    where.push(filters.institutionId === null ? "a.institution_id IS NULL" : `a.institution_id = ${add(filters.institutionId)}`);
  }
  const needle = filters.search?.trim();
  if (needle) {
    const param = add(needle.toLocaleLowerCase());
    where.push(`(instr(lower(${itemTextSql}), ${param}) > 0 OR instr(lower(COALESCE(${itemTranslationSql}, '')), ${param}) > 0)`);
  }
  return where.join(" AND ");
}

export async function readLocalReinforcementMasteryItems(ownerId: string, filters: ItemFilters = {}): Promise<ReinforcementMasteryItem[]> {
  const db = await openLocalDatabase();
  const values: unknown[] = [ownerId];
  const where = scopedSql(filters, values);
  const limit = Math.max(1, Math.min(500, Math.trunc(filters.limit ?? 200)));
  const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
  values.push(limit, offset);
  const rows = await db.select<Array<Record<string, unknown>>>(`
    SELECT p.id, CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END AS item_kind,
      ${itemTextSql} AS text, ${itemTranslationSql} AS translation,
      a.institution_id, institution.name AS institution_name, COALESCE(m.state, 'active') AS state,
      p.active AS point_active, p.status AS reinforcement_status,
      m.signaled_at, m.cancelled_at, m.confirmed_at, m.reactivated_at, p.created_at
    ${joins}
    WHERE ${where}
    ORDER BY CASE COALESCE(m.state, 'active') WHEN 'signaled' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END,
      COALESCE(m.signaled_at, m.confirmed_at, p.created_at) DESC, p.id
    LIMIT $${values.length - 1} OFFSET $${values.length}
  `, values);
  return rows.map((row) => ({
    id: String(row.id),
    item_kind: row.item_kind === "word" ? "word" : "sentence",
    text: String(row.text ?? ""),
    translation: typeof row.translation === "string" ? row.translation : null,
    institution_id: typeof row.institution_id === "string" ? row.institution_id : null,
    institution_name: typeof row.institution_name === "string" ? row.institution_name : null,
    state: row.state === "signaled" || row.state === "confirmed" ? row.state : "active",
    point_active: Number(row.point_active) === 1,
    reinforcement_status: typeof row.reinforcement_status === "string" ? row.reinforcement_status : null,
    signaled_at: typeof row.signaled_at === "string" ? row.signaled_at : null,
    cancelled_at: typeof row.cancelled_at === "string" ? row.cancelled_at : null,
    confirmed_at: typeof row.confirmed_at === "string" ? row.confirmed_at : null,
    reactivated_at: typeof row.reactivated_at === "string" ? row.reactivated_at : null,
    created_at: String(row.created_at ?? ""),
  }));
}

export async function countLocalReinforcementMasteryItems(ownerId: string, filters: ItemFilters = {}): Promise<number> {
  const db = await openLocalDatabase();
  const values: unknown[] = [ownerId];
  const where = scopedSql(filters, values);
  const [row] = await db.select<Array<{ count: number }>>(`SELECT COUNT(*) AS count ${joins} WHERE ${where}`, values);
  return Number(row?.count ?? 0);
}

export async function readLocalReinforcementMasteryCounts(ownerId: string, institutionId?: string | null): Promise<ReinforcementMasteryCounts> {
  const db = await openLocalDatabase();
  const values: unknown[] = [ownerId];
  const institutionFilter = institutionId === undefined ? "" : institutionId === null ? "AND a.institution_id IS NULL" : `AND a.institution_id = $${values.push(institutionId)}`;
  const rows = await db.select<Array<{ state: string; item_kind: string; count: number }>>(`
    SELECT COALESCE(m.state, 'active') AS state,
      CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END AS item_kind,
      COUNT(*) AS count
    FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    LEFT JOIN reinforcement_mastery m ON m.owner_id = a.owner_id AND m.item_id = p.id
      AND m.item_kind = CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END
    WHERE a.owner_id = $1 AND a.kind IN ('reinforcement', 'word_reinforcement')
      AND (m.state IN ('signaled', 'confirmed') OR (p.active = 1 AND p.status = 'active')) ${institutionFilter}
    -- By position: 'item_kind' is also a column of reinforcement_mastery, and SQLite would group by that (NULL for
    -- items never signalled) instead of the computed kind.
    GROUP BY 1, 2
  `, values);
  const counts: ReinforcementMasteryCounts = {
    active: { words: 0, sentences: 0, total: 0 },
    signaled: { words: 0, sentences: 0, total: 0 },
    confirmed: { words: 0, sentences: 0, total: 0 },
  };
  for (const row of rows) {
    if (!(row.state in counts)) continue;
    const bucket = counts[row.state as ReinforcementMasteryState];
    const key = row.item_kind === "word" ? "words" : "sentences";
    bucket[key] = Number(row.count);
    bucket.total += Number(row.count);
  }
  return counts;
}

export async function readLocalReinforcementMasteryHistory(ownerId: string, filters: Omit<ItemFilters, "state"> = {}): Promise<ReinforcementMasteryHistoryItem[]> {
  const db = await openLocalDatabase();
  const values: unknown[] = [ownerId];
  const where = ["e.owner_id = $1"];
  const add = (value: unknown) => { values.push(value); return `$${values.length}`; };
  if (filters.kind) where.push(`e.item_kind = ${add(filters.kind)}`);
  if (filters.institutionId !== undefined) {
    where.push(filters.institutionId === null ? "e.institution_id IS NULL" : `e.institution_id = ${add(filters.institutionId)}`);
  }
  const needle = filters.search?.trim();
  if (needle) {
    const param = add(needle.toLocaleLowerCase());
    where.push(`(instr(lower(e.content_text), ${param}) > 0 OR instr(lower(COALESCE(e.translation_text, '')), ${param}) > 0)`);
  }
  const limit = Math.max(1, Math.min(500, Math.trunc(filters.limit ?? 200)));
  const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
  values.push(limit, offset);
  const rows = await db.select<Array<Record<string, unknown>>>(`
    SELECT e.id, e.operation_id, e.item_id, e.item_kind, e.institution_id, institution.name AS institution_name,
      e.action, e.previous_state, e.next_state, e.content_text, e.translation_text,
      e.actor, e.authorization_text, e.occurred_at
    FROM reinforcement_mastery_events e LEFT JOIN institutions institution ON institution.id = e.institution_id
    WHERE ${where.join(" AND ")}
    ORDER BY e.occurred_at DESC, e.id DESC LIMIT $${values.length - 1} OFFSET $${values.length}
  `, values);
  return rows.map((row) => ({
    id: String(row.id), operation_id: String(row.operation_id), item_id: String(row.item_id),
    item_kind: row.item_kind === "word" ? "word" : "sentence",
    institution_id: typeof row.institution_id === "string" ? row.institution_id : null,
    institution_name: typeof row.institution_name === "string" ? row.institution_name : null,
    action: row.action as ReinforcementMasteryEventAction,
    previous_state: row.previous_state as ReinforcementMasteryState,
    next_state: row.next_state as ReinforcementMasteryState,
    content_text: String(row.content_text),
    translation_text: typeof row.translation_text === "string" ? row.translation_text : null,
    actor: row.actor === "mcp" ? "mcp" : "manual",
    authorization_text: typeof row.authorization_text === "string" ? row.authorization_text : null,
    occurred_at: String(row.occurred_at),
  }));
}

export async function readLocalReinforcementMasteryForCard(ownerId: string, cardId: string): Promise<{
  point_id: string;
  item_kind: ReinforcementMasteryKind;
  state: ReinforcementMasteryState;
} | null> {
  const db = await openLocalDatabase();
  const [row] = await db.select<Array<{ point_id: string; item_kind: string; state: string }>>(`
    SELECT p.id AS point_id, CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END AS item_kind,
      COALESCE(m.state, 'active') AS state
    FROM local_reinforcement_members member JOIN local_reinforcement_points p ON p.id = member.point_id
    JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    LEFT JOIN reinforcement_mastery m ON m.owner_id = a.owner_id AND m.item_id = p.id
      AND m.item_kind = CASE WHEN a.kind = 'word_reinforcement' THEN 'word' ELSE 'sentence' END
    WHERE member.card_id = $1 AND a.owner_id = $2
    LIMIT 1
  `, [cardId, ownerId]);
  if (!row) return null;
  return {
    point_id: row.point_id,
    item_kind: row.item_kind === "word" ? "word" : "sentence",
    state: row.state === "signaled" || row.state === "confirmed" ? row.state : "active",
  };
}

export async function applyLocalReinforcementMastery(input: {
  ownerId: string;
  itemIds: string[];
  action: ReinforcementMasteryAction;
  operationId: string;
  actor: ReinforcementMasteryActor;
  authorizationText?: string | null;
}): Promise<ReinforcementMasteryOutcome> {
  const ownerId = input.ownerId.trim();
  const operationId = input.operationId.trim();
  if (!ownerId || operationId.length < 8 || operationId.length > 100) throw new Error("Informe um operation_id único com 8 a 100 caracteres.");
  if (input.action === "confirm" && input.actor === "mcp" && !input.authorizationText?.trim()) {
    throw new Error("A confirmação via MCP exige o texto literal da instrução explícita do usuário.");
  }
  const itemIds = [...new Set(input.itemIds.map((id) => id.trim()).filter(Boolean))];
  if (!itemIds.length || itemIds.length > 500) throw new Error("Informe de 1 a 500 conteúdos distintos.");

  const db = await openLocalDatabase();
  const points: PointRow[] = [];
  for (let start = 0; start < itemIds.length; start += 400) {
    const batch = itemIds.slice(start, start + 400);
    const marks = batch.map((_, index) => `$${index + 2}`).join(", ");
    points.push(...await db.select<PointRow[]>(`
      SELECT p.id, a.owner_id, a.kind, a.institution_id, p.active, p.status,
        ${itemTextSql} AS text, ${itemTranslationSql} AS translation
      ${joins}
      WHERE a.owner_id = $1 AND p.id IN (${marks})
    `, [ownerId, ...batch]));
  }
  const pointById = new Map(points.map((point) => [point.id, point]));
  const states = await db.select<Array<CurrentRow & { item_id: string; item_kind: ReinforcementMasteryKind }>>(`
    SELECT item_id, item_kind, id, state, signaled_at, cancelled_at, confirmed_at, reactivated_at, updated_at
    FROM reinforcement_mastery WHERE owner_id = $1 AND item_id IN (${itemIds.map((_, index) => `$${index + 2}`).join(", ")})
  `, [ownerId, ...itemIds]);
  const stateByItem = new Map(states.map((state) => [`${state.item_kind}|${state.item_id}`, state]));
  const eventIds = await Promise.all(itemIds.map(async (id) => [id, await stableId([ownerId, operationId, input.action, id])] as const));
  const knownEvents = new Set<string>();
  for (let start = 0; start < eventIds.length; start += 400) {
    const ids = eventIds.slice(start, start + 400).map((entry) => entry[1]);
    const existing = await db.select<Array<{ id: string }>>(`SELECT id FROM reinforcement_mastery_events WHERE id IN (${ids.map((_, index) => `$${index + 1}`).join(", ")})`, ids);
    for (const row of existing) knownEvents.add(row.id);
  }

  const outcome: ReinforcementMasteryOutcome = { completed: [], ignored: [], failed: [] };
  const occurredAt = nowStamp();
  await withReinforcementTransaction(async (tx) => {
    for (const itemId of itemIds) {
      const point = pointById.get(itemId);
      if (!point) {
        outcome.failed.push({ id: itemId, reason: "Conteúdo não pertence à biblioteca local deste usuário." });
        continue;
      }
      const kind = itemKind(point.kind);
      const key = `${kind}|${itemId}`;
      const current = stateByItem.get(key);
      const state: ReinforcementMasteryState = current?.state ?? "active";
      const eventId = eventIds.find(([id]) => id === itemId)![1];
      if (knownEvents.has(eventId)) {
        outcome.ignored.push({ id: itemId, reason: "operation_id já aplicado", state });
        continue;
      }
      if (!point.active && input.action !== "reactivate" && !(state === "signaled" && input.action === "confirm")) {
        outcome.ignored.push({ id: itemId, reason: "conteúdo fora do Reforço ativo", state });
        continue;
      }
      const next = nextState(state, input.action);
      if (!next) {
        outcome.ignored.push({ id: itemId, reason: state === "confirmed" ? "já confirmado" : "estado atual não permite esta operação", state });
        continue;
      }
      const stateId = current?.id ?? await stableId(["reinforcement-mastery", ownerId, kind, itemId]);
      const signaledAt = input.action === "signal" ? occurredAt : current?.signaled_at ?? null;
      const cancelledAt = input.action === "cancel_signal" ? occurredAt : current?.cancelled_at ?? null;
      const confirmedAt = input.action === "confirm" ? occurredAt : current?.confirmed_at ?? null;
      const reactivatedAt = input.action === "reactivate" ? occurredAt : current?.reactivated_at ?? null;
      const saved = await tx.execute(`
        INSERT INTO reinforcement_mastery(id, owner_id, item_id, item_kind, institution_id, state,
          signaled_at, cancelled_at, confirmed_at, reactivated_at, updated_at, device_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, (SELECT id FROM local_device LIMIT 1))
        ON CONFLICT(owner_id, item_kind, item_id) DO UPDATE SET
          state = excluded.state, signaled_at = excluded.signaled_at, cancelled_at = excluded.cancelled_at,
          confirmed_at = excluded.confirmed_at,
          reactivated_at = excluded.reactivated_at,
          updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(reinforcement_mastery.updated_at), 0) + 1.0 / 86400000)),
          device_id = (SELECT id FROM local_device LIMIT 1)
        WHERE reinforcement_mastery.state = $12
      `, [stateId, ownerId, itemId, kind, point.institution_id, next, signaledAt, cancelledAt, confirmedAt, reactivatedAt, occurredAt, state]);
      if (!saved.rowsAffected) {
        outcome.ignored.push({ id: itemId, reason: "estado alterado em outro dispositivo; a sincronização manterá a versão mais recente", state: null });
        continue;
      }

      if (input.action === "reactivate" && (!point.active || point.status === "inactive")) {
        await tx.execute(`
          UPDATE local_reinforcement_points SET active = 1,
            status = CASE WHEN status = 'inactive' THEN 'active' ELSE status END,
            updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(updated_at), 0) + 1.0 / 86400000))
          WHERE id = $1 AND list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $2)
        `, [itemId, ownerId]);
        await tx.execute(`
          UPDATE flashcards SET deleted_at = NULL,
            updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(updated_at), 0) + 1.0 / 86400000))
          WHERE id IN (SELECT card_id FROM local_reinforcement_members WHERE point_id = $1)
        `, [itemId]);
      }

      const logged = await tx.execute(`
        INSERT OR IGNORE INTO reinforcement_mastery_events(id, operation_id, owner_id, item_id, item_kind,
          institution_id, action, previous_state, next_state, content_text, translation_text, actor,
          authorization_text, occurred_at, updated_at, device_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, (SELECT id FROM local_device LIMIT 1))
      `, [eventId, operationId, ownerId, itemId, kind, point.institution_id, input.action, state, next,
        point.text || "(conteúdo indisponível)", point.translation, input.actor,
        input.action === "confirm" && input.actor === "mcp" ? input.authorizationText!.trim().slice(0, 500) : null, occurredAt]);
      if (!logged.rowsAffected) throw new Error("O evento de domínio já existe, mas o estado mudou. Nenhuma gravação parcial foi mantida.");
      outcome.completed.push({ id: itemId, item_kind: kind, state: next, action: input.action });
    }
  });
  return outcome;
}
