import { openLocalDatabase, withLocalTransaction, type LocalTransaction } from "./database";
import { createLocalFlashcard, getLocalList, type LocalList } from "./libraryRepository";
import { folderGlossaryIdentity } from "@/features/study/lib/folderGlossaryCompact";
import { cardWordOccurrences, locateCardPhrase, normalizeSelectedWord, renderedCardText, selectCardPhrase } from "@/features/study/lib/wordReinforcement";
import { cardIdentity } from "@/lib/cardIdentity";
import { reinforcementWordSideOnCard } from "@/features/study/lib/reinforcementSideLanguages";

export type ReinforcementKind = "reinforcement" | "word_reinforcement";
type Area = { id: string; institution_id: string | null; folder_id: string; list_id: string };
type Item = {
  id: string;
  source_card_id: string;
  source_group_uid: string;
  source_list_id: string | null;
  materialization_list_id: string;
  materialization_group_id: string;
  term: string;
  translation: string;
  example_text: string | null;
  example_translation: string | null;
  glossary_note: string | null;
  word_text: string | null;
  translation_text: string | null;
  layer_count: number;
  active_ids: string[];
};
type Source = {
  id: string;
  list_id: string;
  parent_card_id: string | null;
  status_group_uid: string | null;
  term: string;
  translation: string;
};

export interface LocalWordSelection {
  word: string;
  translation?: string;
  side: "A" | "B";
  offset?: number;
  offsets?: number[];
  note?: string;
  glossaryEntryId?: string;
}

export const LOCAL_REINFORCEMENT_TITLES = {
  reinforcement: "Reforço de Cards",
  word_reinforcement: "Reforço de Palavras",
} as const;

export function isReinforcementKind(value: unknown): value is ReinforcementKind {
  return value === "reinforcement" || value === "word_reinforcement";
}

export async function stableId(parts: (string | null)[]): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts))));
  digest[6] = (digest[6] & 0x0f) | 0x80;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest.slice(0, 16), (part) => part.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export async function withReinforcementTransaction<T>(work: (tx: LocalTransaction) => Promise<T>): Promise<T> {
  const db = await openLocalDatabase();
  const sync = (await db.select<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sync_state'")).length > 0;
  return withLocalTransaction(async (tx) => {
    await tx.execute("INSERT INTO local_reinforcement_write_gate (id, origin) VALUES (1, 'local')");
    if (sync) await tx.execute("UPDATE sync_state SET value = '1' WHERE key = 'applying_remote'");
    const result = await work(tx);
    if (sync) await tx.execute("UPDATE sync_state SET value = '0' WHERE key = 'applying_remote'");
    await tx.execute("DELETE FROM local_reinforcement_write_gate WHERE id = 1");
    return result;
  });
}

const writeReinforcement = withReinforcementTransaction;

async function sourceCard(ownerId: string, cardId: string): Promise<Source> {
  const db = await openLocalDatabase();
  const [source] = await db.select<Source[]>(`
    SELECT c.id, c.list_id, c.parent_card_id, c.status_group_uid, c.term, c.translation
    FROM flashcards visible
    LEFT JOIN local_reinforcement_members m ON m.card_id = visible.id
    JOIN flashcards c ON c.id = COALESCE(m.source_card_id, visible.id)
    WHERE visible.id = $1 AND visible.owner_id = $2 AND visible.deleted_at IS NULL
      AND c.owner_id = $2 AND c.deleted_at IS NULL
  `, [cardId, ownerId]);
  if (!source) throw new Error("Card original não encontrado.");
  return source;
}

async function ensureArea(tx: LocalTransaction, area: Area, owner: string, list: LocalList, kind: ReinforcementKind) {
  const meta = [
    owner, LOCAL_REINFORCEMENT_TITLES[kind], area.institution_id, kind,
    list.lang_a, list.lang_b, list.study_type, list.tts_enabled ? 1 : 0,
  ];
  await tx.execute(`
    INSERT INTO folders (id, owner_id, title, institution_id, system_kind, lang_a, lang_b, study_type, tts_enabled)
    VALUES ($9, $1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT(id) DO NOTHING
  `, [...meta, area.folder_id]);
  await tx.execute(`
    INSERT INTO lists (id, folder_id, owner_id, title, institution_id, system_kind, lang_a, lang_b, study_type, tts_enabled)
    VALUES ($10, $9, $1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT(id) DO NOTHING
  `, [...meta, area.folder_id, area.list_id]);
  await tx.execute(`
    INSERT INTO local_reinforcement_areas(id, list_id, folder_id, owner_id, institution_id, kind)
    VALUES ($1, $1, $2, $3, $4, $5) ON CONFLICT(id) DO NOTHING
  `, [area.list_id, area.folder_id, owner, area.institution_id, kind]);
}

export type WordEntryKind = "word" | "expression";
export type WordProcessingState = "awaiting_material" | "material_generated";

/**
 * The life of a word in the collection (migration 020). pending: its meaning waits for the owner's confirmation;
 * confirmed: the meaning is the owner's, its cards wait to be prepared; active: its cards are played; inactive: kept,
 * out of practice for now. Only "active" is ever played. Removing from the reinforcement is apart (point.active = 0).
 */
export type WordStatus = "pending" | "confirmed" | "active" | "inactive";
export const WORD_STATUSES: readonly WordStatus[] = ["pending", "confirmed", "active", "inactive"];

/** One card of a word's group, inside the collection's own list: the head of the layers (position 0) or a layer. */
export interface WordGroupCard {
  id: string;
  position: number;
  front: string;
  back: string;
  hint: string | null;
  example: string | null;
  example_translation: string | null;
  /** True for the head that holds the layers (it is never played by itself). */
  head: boolean;
}

/** One place a word was captured: the sentence it was in, the form found there, the activity and when. */
export interface WordContext {
  sentence: string;
  translation: string | null;
  side: "A" | "B";
  form: string;
  source_card_id: string | null;
  source_list_id: string | null;
  activity: string | null;
  captured_at: string;
}

/** A card the AI made for the word, in a normal list. Being linked means "material exists", not "learned". */
export interface WordMaterial {
  card_id: string;
  list_id: string | null;
  linked_at: string;
}

export interface LocalWordItem {
  id: string;
  text: string;
  entry_kind: WordEntryKind;
  side: "A" | "B";
  translation: string | null;
  state: WordProcessingState;
  processed_at: string | null;
  contexts: WordContext[];
  materials: WordMaterial[];
  /** The card older versions made at capture time, when there is one (kept, never created again). */
  legacy_card_id: string | null;
  institution_id: string | null;
  created_at: string;
  updated_at: string;
  status: WordStatus;
  status_changed_at: string | null;
  /** A meaning an AI proposed, waiting for the owner; never the confirmed one (that is `translation`). */
  proposed_meaning: string | null;
  proposed_note: string | null;
  proposed_at: string | null;
  /** The cards prepared for the word inside the collection, in order (head first when it has layers). */
  group: WordGroupCard[];
  /** The owner's note on the word. */
  note: string | null;
}

export interface WordCaptureInput {
  side: "A" | "B";
  /** Offsets of the selected words in that side of the card (see cardWordOccurrences). Any order, any gaps. */
  offsets: number[];
  /** "words": each selected word is its own entry. "expression": the selected words, in sentence order, are one entry. */
  as: "words" | "expression";
  /** The practice it came from (game mode), for the AI's context. */
  activity?: string | null;
}

/** The state of one point before a capture, so the capture can be undone exactly. */
export interface WordPointSnapshot {
  id: string;
  existed: boolean;
  active: number;
  /** Kept for snapshots made before undo removed only its own context; no longer written back. */
  contexts_json: string;
  /** The context this capture added (absent when the sentence was already there): undo removes exactly this one. */
  added?: { source_card_id: string | null; captured_at: string; sentence: string } | null;
  processing_state?: WordProcessingState;
  processed_at?: string | null;
}

export interface WordCaptureResult {
  saved: Array<{ point_id: string; text: string; created: boolean; context_added: boolean }>;
  undo: WordPointSnapshot[];
  area_list_id: string;
  effective_institution_id: string | null;
}

const nowStamp = () => new Date().toISOString().replace("T", " ").replace("Z", "");

function parseJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string") return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

/** Contexts as stored, made safe: a row from another device or an old build may hold anything in its JSON. */
function parseContexts(raw: unknown): WordContext[] {
  return parseJsonArray<unknown>(raw).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const value = entry as Record<string, unknown>;
    if (typeof value.sentence !== "string" || !value.sentence.trim()) return [];
    return [{
      sentence: value.sentence, translation: textOrNull(value.translation), side: value.side === "B" ? "B" as const : "A" as const,
      form: textOrNull(value.form) ?? "", source_card_id: textOrNull(value.source_card_id), source_list_id: textOrNull(value.source_list_id),
      activity: textOrNull(value.activity), captured_at: textOrNull(value.captured_at) ?? "",
    }];
  });
}

function parseMaterials(raw: unknown): WordMaterial[] {
  return parseJsonArray<unknown>(raw).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const value = entry as Record<string, unknown>;
    if (typeof value.card_id !== "string" || !value.card_id) return [];
    return [{ card_id: value.card_id, list_id: textOrNull(value.list_id) ?? "", linked_at: textOrNull(value.linked_at) ?? "" }];
  });
}

async function wordArea(owner: string, cardId: string) {
  const source = await sourceCard(owner, cardId);
  const list = await getLocalList(owner, source.list_id);
  if (!list || (list.system_kind && list.system_kind !== "user")) throw new Error("Lista original indisponível.");
  const institutionId = list.institution_id ?? null;
  const areaListId = await stableId(["local-reinforcement-list", owner, institutionId, "word_reinforcement"]);
  const area: Area = { id: areaListId, list_id: areaListId, institution_id: institutionId, folder_id: await stableId(["local-reinforcement-folder", areaListId]) };
  return { source, list, area, areaListId, institutionId };
}

/** Same identity as the words saved before contexts existed, so an old word and a new capture are one entry. */
async function wordPointId(areaListId: string, list: LocalList, side: "A" | "B", text: string) {
  const term = side === "A" ? text : "";
  const translation = side === "B" ? text : "";
  const identity = JSON.stringify([list.lang_a, list.lang_b, folderGlossaryIdentity(term), folderGlossaryIdentity(translation)]);
  return { identity, pointId: await stableId(["local-reinforcement-point", areaListId, identity]) };
}

async function upsertWordPoint(
  tx: LocalTransaction,
  args: { pointId: string; identity: string; areaListId: string; source: Source; text: string; side: "A" | "B"; kind: WordEntryKind; context: WordContext },
): Promise<{ created: boolean; contextAdded: boolean; snapshot: WordPointSnapshot }> {
  const db = await openLocalDatabase();
  const [current] = await db.select<Array<{ active: number; contexts_json: string; processing_state: WordProcessingState; processed_at: string | null }>>(
    "SELECT active, contexts_json, processing_state, processed_at FROM local_reinforcement_points WHERE id = $1",
    [args.pointId],
  );
  const added = { source_card_id: args.context.source_card_id, captured_at: args.context.captured_at, sentence: args.context.sentence };
  if (!current) {
    // INSERT OR IGNORE + the append below: two captures of a new word at the same time still keep both sentences.
    await tx.execute(`
      INSERT OR IGNORE INTO local_reinforcement_points (id, list_id, source_card_id, source_list_id, identity_key, word_side, word_text,
        translation_text, glossary_entry_id, entry_kind, contexts_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, NULL, $8, '[]')
    `, [args.pointId, args.areaListId, args.source.id, args.source.list_id, args.identity, args.side, args.text, args.kind]);
  }
  const contexts = parseContexts(current?.contexts_json);
  // A different sentence is kept: it is another use of the word, which is what the AI needs. The same sentence twice is not.
  const known = contexts.some((context) => context.source_card_id === args.context.source_card_id && context.sentence === args.context.sentence);
  // The append is decided inside the UPDATE, on the row as it is now, so a write in between is never overwritten.
  // A word that was removed and comes back waits for material again: the new sentence has none yet.
  await tx.execute(`
    UPDATE local_reinforcement_points SET
      contexts_json = CASE WHEN EXISTS (
          SELECT 1 FROM json_each(CASE WHEN json_valid(contexts_json) AND json_type(contexts_json) = 'array' THEN contexts_json ELSE '[]' END)
          WHERE json_extract(contexts_json, fullkey || '.source_card_id') IS $2 AND json_extract(contexts_json, fullkey || '.sentence') = $3)
        THEN contexts_json
        ELSE json_insert(CASE WHEN json_valid(contexts_json) AND json_type(contexts_json) = 'array' THEN contexts_json ELSE '[]' END, '$[#]', json($4)) END,
      processing_state = CASE WHEN active = 0 THEN 'awaiting_material' ELSE processing_state END,
      processed_at = CASE WHEN active = 0 THEN NULL ELSE processed_at END,
      status = CASE WHEN active = 0 THEN 'pending' ELSE status END,
      status_changed_at = CASE WHEN active = 0 THEN strftime('%Y-%m-%d %H:%M:%f', 'now') ELSE status_changed_at END,
      active = 1, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
    WHERE id = $1
  `, [args.pointId, args.context.source_card_id, args.context.sentence, JSON.stringify(args.context)]);
  if (!current) {
    return { created: true, contextAdded: true, snapshot: { id: args.pointId, existed: false, active: 0, contexts_json: "[]", added } };
  }
  return {
    created: current.active === 0,
    contextAdded: !known,
    snapshot: {
      id: args.pointId, existed: true, active: current.active, contexts_json: current.contexts_json, added: known ? null : added,
      processing_state: current.processing_state, processed_at: current.processed_at,
    },
  };
}

/**
 * Saves words or an expression chosen in a card to Reforço de Palavras. Nothing becomes a card here: the entry keeps the
 * text, the side, and where it was found; making practice material is a later step (an AI through the MCP).
 */
export async function captureLocalWords(owner: string, cardId: string, input: WordCaptureInput): Promise<WordCaptureResult> {
  const { source, list, area, areaListId, institutionId } = await wordArea(owner, cardId);
  const occurrences = cardWordOccurrences(source.term, source.translation);
  const offsets = [...new Set(input.offsets)].sort((a, b) => a - b);
  const parts = offsets.map((offset) => occurrences.find((item) => item.side === input.side && item.offset === offset));
  if (!parts.length || parts.some((part) => !part)) throw new Error("Escolha palavras do próprio card.");
  const words = parts.map((part) => part!.word);
  const groups = input.as === "expression" ? [words.join(" ")] : words;
  if (groups.some((text) => !text.trim() || text.length > 1000)) throw new Error("Escolha palavras do próprio card.");
  // The sentence as the student saw it (no markup), and the other side as its translation.
  const sentence = parts[0]!.context;
  const translation = renderedCardText(input.side === "A" ? source.translation : source.term).text.trim() || null;
  const capturedAt = nowStamp();
  const kind: WordEntryKind = input.as === "expression" && words.length > 1 ? "expression" : "word";

  const saved: WordCaptureResult["saved"] = [];
  const undo: WordPointSnapshot[] = [];
  await writeReinforcement(async (tx) => {
    await ensureArea(tx, area, owner, list, "word_reinforcement");
    const seen = new Set<string>();
    for (const text of groups) {
      const { identity, pointId } = await wordPointId(areaListId, list, input.side, text);
      if (seen.has(pointId)) continue;
      seen.add(pointId);
      const context: WordContext = {
        sentence, translation, side: input.side, form: text, source_card_id: source.id, source_list_id: source.list_id,
        activity: input.activity ?? null, captured_at: capturedAt,
      };
      const result = await upsertWordPoint(tx, { pointId, identity, areaListId, source, text, side: input.side, kind, context });
      saved.push({ point_id: pointId, text, created: result.created, context_added: result.contextAdded });
      undo.push(result.snapshot);
    }
  });
  return { saved, undo, area_list_id: areaListId, effective_institution_id: institutionId };
}

/**
 * "Desfazer" for a capture: removes only the sentence this capture added, never what happened to the entry afterwards
 * (another capture of the same word, a material linked). The entry goes back off only when it was off (or did not exist)
 * before and nothing newer than this capture keeps it in use.
 */
export async function undoLocalWordCapture(owner: string, snapshots: WordPointSnapshot[]): Promise<void> {
  if (!snapshots.length) return;
  await writeReinforcement(async (tx) => {
    for (const snapshot of snapshots) {
      const added = snapshot.added ?? null;
      const wasActive = snapshot.existed && snapshot.active === 1;
      await tx.execute(`
        UPDATE local_reinforcement_points SET
          contexts_json = CASE WHEN $2 IS NULL OR NOT json_valid(contexts_json) THEN contexts_json ELSE COALESCE((
            SELECT json_group_array(CASE WHEN type IN ('object', 'array') THEN json(value) ELSE json_quote(value) END) FROM json_each(contexts_json)
            WHERE NOT (json_extract(contexts_json, fullkey || '.source_card_id') IS $3 AND json_extract(contexts_json, fullkey || '.captured_at') IS $2 AND json_extract(contexts_json, fullkey || '.sentence') IS $4)
          ), '[]') END,
          active = CASE WHEN $5 = 1 THEN active
            WHEN EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(contexts_json) THEN contexts_json ELSE '[]' END)
              WHERE json_extract(contexts_json, fullkey || '.captured_at') > COALESCE($2, '')) THEN active
            ELSE 0 END,
          processing_state = CASE WHEN $5 = 0 AND $6 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(contexts_json) THEN contexts_json ELSE '[]' END)
              WHERE json_extract(contexts_json, fullkey || '.captured_at') > COALESCE($2, '')) THEN $6 ELSE processing_state END,
          processed_at = CASE WHEN $5 = 0 AND $6 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(contexts_json) THEN contexts_json ELSE '[]' END)
              WHERE json_extract(contexts_json, fullkey || '.captured_at') > COALESCE($2, '')) THEN $7 ELSE processed_at END,
          updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = $1 AND list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $8 AND kind = 'word_reinforcement')
      `, [snapshot.id, added?.captured_at ?? null, added?.source_card_id ?? null, added?.sentence ?? null, wasActive ? 1 : 0,
        snapshot.processing_state ?? null, snapshot.processed_at ?? null, owner]);
    }
  });
}

/** Reforço de Palavras: every active entry with its contexts, state and materials. institutionId undefined = all. */
export async function readLocalWords(owner: string, institutionId?: string | null): Promise<LocalWordItem[]> {
  const db = await openLocalDatabase();
  const masteryAvailable = (await db.select<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reinforcement_mastery'",
  )).length > 0;
  const masteryExclusion = masteryAvailable ? `AND NOT EXISTS (
    SELECT 1 FROM reinforcement_mastery mastery
    WHERE mastery.owner_id = a.owner_id AND mastery.item_id = p.id
      AND mastery.item_kind = 'word' AND mastery.state = 'confirmed'
  )` : "";
  const rows = await db.select<Array<Record<string, unknown>>>(`
    SELECT p.id, p.word_text, p.entry_kind, p.word_side, p.translation_text, p.processing_state, p.processed_at,
      p.contexts_json, p.materials_json, p.created_at, p.updated_at, a.institution_id,
      p.status, p.status_changed_at, p.proposed_meaning, p.proposed_note, p.proposed_at,
      (SELECT n.body FROM local_reinforcement_notes n WHERE n.point_id = p.id AND n.owner_id = a.owner_id) AS note,
      (SELECT c.id FROM local_reinforcement_members m JOIN flashcards c ON c.id = m.card_id AND c.deleted_at IS NULL
        WHERE m.point_id = p.id ORDER BY m.position LIMIT 1) AS legacy_card_id
    FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    WHERE a.owner_id = $1 AND a.kind = 'word_reinforcement' AND p.active = 1 AND p.word_text IS NOT NULL
      ${masteryExclusion}
      AND ($2 = 1 OR a.institution_id IS $3)
    ORDER BY p.created_at DESC, p.id
  `, [owner, institutionId === undefined ? 1 : 0, institutionId ?? null]);
  const groups = await readWordGroups(rows.map((row) => String(row.id)));
  return rows.map((row) => ({
    id: String(row.id),
    text: String(row.word_text),
    entry_kind: row.entry_kind === "expression" ? "expression" : "word",
    side: row.word_side === "B" ? "B" : "A",
    translation: (row.translation_text as string | null) ?? null,
    state: row.processing_state === "material_generated" ? "material_generated" : "awaiting_material",
    processed_at: (row.processed_at as string | null) ?? null,
    contexts: parseContexts(row.contexts_json),
    materials: parseMaterials(row.materials_json),
    legacy_card_id: (row.legacy_card_id as string | null) ?? null,
    institution_id: (row.institution_id as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    status: (WORD_STATUSES as readonly unknown[]).includes(row.status) ? (row.status as WordStatus) : "pending",
    status_changed_at: (row.status_changed_at as string | null) ?? null,
    proposed_meaning: (row.proposed_meaning as string | null) ?? null,
    proposed_note: (row.proposed_note as string | null) ?? null,
    proposed_at: (row.proposed_at as string | null) ?? null,
    group: groups.get(String(row.id)) ?? [],
    note: typeof row.note === "string" && row.note.trim() ? row.note : null,
  }));
}

/** The live cards of each word's group, in order (head first, then its layers). */
async function readWordGroups(pointIds: string[]): Promise<Map<string, WordGroupCard[]>> {
  const groups = new Map<string, WordGroupCard[]>();
  if (!pointIds.length) return groups;
  const db = await openLocalDatabase();
  for (let at = 0; at < pointIds.length; at += 400) {
    const part = pointIds.slice(at, at + 400);
    const marks = part.map((_, index) => `$${index + 1}`).join(", ");
    const rows = await db.select<Array<{ point_id: string; id: string; position: number; term: string; translation: string; hint: string | null; example_text: string | null; example_translation: string | null; head: number }>>(`
      SELECT m.point_id, c.id, m.position, c.term, c.translation, c.hint, c.example_text, c.example_translation,
        EXISTS (SELECT 1 FROM flashcards layer WHERE layer.parent_card_id = c.id AND layer.deleted_at IS NULL) AS head
      FROM local_reinforcement_members m JOIN flashcards c ON c.id = m.card_id AND c.deleted_at IS NULL
      WHERE m.point_id IN (${marks}) ORDER BY m.point_id, m.position
    `, part);
    for (const row of rows) {
      const list = groups.get(row.point_id) ?? [];
      list.push({ id: row.id, position: Number(row.position), front: row.term, back: row.translation, hint: row.hint, example: row.example_text, example_translation: row.example_translation, head: Boolean(row.head) });
      groups.set(row.point_id, list);
    }
  }
  return groups;
}

/** Sets whether material was made for an entry (not whether it was learned). Back to "awaiting" clears processed_at. */
export async function setLocalWordProcessing(owner: string, pointId: string, state: WordProcessingState): Promise<boolean> {
  return writeReinforcement(async (tx) => {
    const result = await tx.execute(`
      UPDATE local_reinforcement_points
      SET processing_state = $2, processed_at = CASE WHEN $2 = 'material_generated' THEN strftime('%Y-%m-%d %H:%M:%f', 'now') END,
        updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
      WHERE id = $1 AND active = 1 AND list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $3 AND kind = 'word_reinforcement')
    `, [pointId, state, owner]);
    return result.rowsAffected > 0;
  });
}

/** The older selection shape (a phrase, or offsets) goes through the same capture: it never makes a card. */
async function markLocalWordSelection(owner: string, cardId: string, word: LocalWordSelection) {
  const source = await sourceCard(owner, cardId);
  const occurrences = cardWordOccurrences(source.term, source.translation);
  let offsets = word.offsets?.length ? word.offsets : null;
  if (!offsets) {
    const normalized = normalizeSelectedWord(word.word);
    const count = normalized ? normalized.split(" ").length : 0;
    for (const [index, first] of occurrences.entries()) {
      if (!count || first.side !== word.side || (word.offset !== undefined && first.offset !== word.offset)) continue;
      const last = occurrences[index + count - 1];
      const phrase = last && selectCardPhrase(first, last);
      if (phrase && folderGlossaryIdentity(phrase.word) === folderGlossaryIdentity(normalized ?? "")) {
        offsets = occurrences.slice(index, index + count).map((item) => item.offset);
        break;
      }
    }
  }
  if (!offsets?.length) throw new Error("Escolha uma palavra real do card ou uma expressão com palavras seguidas.");
  const result = await captureLocalWords(owner, cardId, { side: word.side, offsets, as: offsets.length > 1 ? "expression" : "words" });
  const first = result.saved[0];
  return {
    created: first?.created ?? false, enabled: true, point_id: first?.point_id ?? null,
    effective_institution_id: result.effective_institution_id, area_list_id: result.area_list_id,
    area_folder_id: null, materialization_list_id: result.area_list_id, materialization_group_id: null,
    source_card_id: source.id, source_group_uid: first?.point_id ?? null, materialization_card_id: null,
  };
}

export async function markLocalReinforcement(owner: string, cardId: string, word?: LocalWordSelection) {
  if (word) return markLocalWordSelection(owner, cardId, word);
  const source = await sourceCard(owner, cardId);
  const list = await getLocalList(owner, source.list_id);
  if (!list || (list.system_kind && list.system_kind !== "user")) throw new Error("Lista original indisponível.");

  const kind = word ? "word_reinforcement" : "reinforcement";
  const institutionId = list.institution_id ?? null;
  const areaListId = await stableId(["local-reinforcement-list", owner, institutionId, kind]);
  const area: Area = { id: areaListId, list_id: areaListId, institution_id: institutionId, folder_id: await stableId(["local-reinforcement-folder", areaListId]) };
  const group = source.parent_card_id ?? source.id;
  const db = await openLocalDatabase();
  const occurrences = cardWordOccurrences(source.term, source.translation);
  const selectedParts = word?.offsets
    ? [...new Set(word.offsets)].sort((a, b) => a - b).map((offset) => occurrences.find((item) => item.side === word.side && item.offset === offset))
    : null;
  const selectedWord = word
    ? selectedParts
      ? selectedParts.every(Boolean) ? selectedParts.map((item) => item!.word).join(" ") : ""
      : locateCardPhrase(occurrences, word.word, word.side, word.offset)?.word ?? ""
    : "";
  const meaning = "";
  const term = word ? (word.side === "A" ? selectedWord : meaning) : undefined;
  const translation = word ? (word.side === "B" ? selectedWord : meaning) : undefined;
  if (word && (!selectedWord || selectedWord.length > 1000 || meaning.length > 1000)) {
    throw new Error("Escolha uma palavra real do card ou uma expressão com palavras seguidas.");
  }
  const glossaryEntryId = null;
  const identity = word
    ? JSON.stringify([list.lang_a, list.lang_b, folderGlossaryIdentity(term), folderGlossaryIdentity(translation)])
    : (source.status_group_uid ?? group);
  const pointId = await stableId(["local-reinforcement-point", areaListId, identity]);
  const rootId = await stableId(["local-reinforcement-card", pointId, "0"]);
  const sources = word ? [source] : await db.select<Source[]>(`
    SELECT id FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL
      AND (id = $3 OR parent_card_id = $3)
    ORDER BY (id = $3) DESC, layer_index, id
  `, [owner, list.id, group]);
  if (!sources.length) throw new Error("Card original indisponível.");

  let created = false;
  await writeReinforcement(async (tx) => {
    await ensureArea(tx, area, owner, list, kind);
    const inserted = await tx.execute(`
      INSERT INTO local_reinforcement_points (id, list_id, source_card_id, source_list_id, identity_key, word_side, word_text, translation_text, glossary_entry_id, status, status_changed_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, strftime('%Y-%m-%d %H:%M:%f', 'now'))
      ON CONFLICT(id) DO NOTHING
    `, [pointId, areaListId, source.id, source.list_id, identity, word?.side ?? null, selectedWord || null, meaning || null, glossaryEntryId, word ? "pending" : "active"]);
    if (inserted.rowsAffected === 0) {
      const reactivated = await tx.execute("UPDATE local_reinforcement_points SET active = 1, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = $1 AND active = 0", [pointId]);
      if (reactivated.rowsAffected) {
        await tx.execute("UPDATE flashcards SET deleted_at = NULL, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id IN (SELECT card_id FROM local_reinforcement_members WHERE point_id = $1)", [pointId]);
        created = true;
      }
      return;
    }
    for (let position = 0; position < sources.length; position += 1) {
      const id = position === 0 ? rootId : await stableId(["local-reinforcement-card", pointId, String(position)]);
      const original = sources[position];
      if (word) {
        const hints = null;
        await tx.execute(`
          INSERT INTO flashcards (id, owner_id, list_id, term, translation, example_text, example_translation,
            short_explanation, detailed_explanation, usage_notes, common_mistakes, word_hints_json, status_group_uid, layer_index)
          SELECT $1, owner_id, $2, $3, $4, NULL, NULL, NULL, NULL,
            NULL, NULL, $5, $1, 0 FROM flashcards WHERE id = $6 AND deleted_at IS NULL
        `, [id, areaListId, term, translation, hints, original.id]);
      } else {
        await tx.execute(`
          INSERT INTO flashcards (id, owner_id, list_id, term, translation, display_text, eval_text, hint,
            example_text, example_translation, detailed_explanation, short_explanation, note_text, usage_notes, common_mistakes,
            word_hints_json, accepted_answers_en_json, accepted_answers_pt_json, image_url_a, image_url_b, audio_url,
            audio_path_a, audio_path_b, status_group_uid, parent_card_id, layer_index)
          SELECT $1, owner_id, $2, term, translation, display_text, eval_text, hint,
            example_text, example_translation, detailed_explanation, short_explanation, note_text, usage_notes, common_mistakes,
            word_hints_json, accepted_answers_en_json, accepted_answers_pt_json, image_url_a, image_url_b, audio_url,
            audio_path_a, audio_path_b, $3, $4, layer_index
          FROM flashcards WHERE id = $5 AND deleted_at IS NULL
        `, [id, areaListId, rootId, position === 0 ? null : rootId, original.id]);
      }
      await tx.execute("INSERT INTO local_reinforcement_members (id, card_id, point_id, source_card_id, position) VALUES ($1, $1, $2, $3, $4)", [id, pointId, original.id, position]);
    }
    created = true;
  });
  return {
    created, enabled: true, point_id: pointId, effective_institution_id: institutionId, area_list_id: areaListId,
    area_folder_id: area.folder_id, materialization_list_id: areaListId, materialization_group_id: rootId,
    source_card_id: source.id, source_group_uid: identity, materialization_card_id: rootId,
  };
}

export async function removeLocalReinforcement(owner: string, pointId: string, kind: ReinforcementKind): Promise<boolean> {
  return writeReinforcement(async (tx) => {
    const result = await tx.execute(`
      UPDATE local_reinforcement_points SET active = 0, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = $1 AND active = 1
      AND list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $2 AND kind = $3)
    `, [pointId, owner, kind]);
    if (!result.rowsAffected) return false;
    await tx.execute("UPDATE flashcards SET deleted_at = datetime('now'), updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id IN (SELECT card_id FROM local_reinforcement_members WHERE point_id = $1)", [pointId]);
    return true;
  });
}

/** A word typed by hand or read from an imported list: the same entry a capture in practice makes. */
export interface ManualWordInput {
  text: string;
  /** "A": a word of the studied language (front of the cards); "B": of the translation side. Default A. */
  side?: "A" | "B";
  /** A sentence that uses it, when there is one. */
  sentence?: string | null;
  translation?: string | null;
}

/** An error the three ways in (screen, importer, MCP) report the same way. */
export class ReinforcementError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** Splits a pasted list: one entry per line, "word | sentence | translation" (only the word is required). */
export function parseWordList(raw: string): { entries: ManualWordInput[]; rejected: string[] } {
  const entries: ManualWordInput[] = [];
  const rejected: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [text = "", sentence = "", translation = ""] = line.split("|").map((part) => part.trim());
    if (!text || text.length > 1000 || sentence.length > 4000 || translation.length > 4000) { rejected.push(line.trim()); continue; }
    entries.push({ text, sentence: sentence || null, translation: translation || null });
  }
  return { entries, rejected };
}

/**
 * Adds words without a practice card behind them (typed or imported). Each goes into the institution's Reforço de
 * Palavras with the same identity a capture would give it, so typing a word that was already captured adds its sentence
 * as one more context instead of a duplicate.
 */
export async function addLocalWords(owner: string, institutionId: string | null, inputs: ManualWordInput[]): Promise<WordCaptureResult> {
  const clean = inputs
    .map((input) => ({ ...input, text: input.text.replace(/\s+/g, " ").trim(), side: input.side === "B" ? "B" as const : "A" as const }))
    .filter((input) => input.text.length > 0 && input.text.length <= 1000);
  if (!clean.length) throw new ReinforcementError("Escreva pelo menos uma palavra.", "empty_words");
  const db = await openLocalDatabase();
  const areaListId = await stableId(["local-reinforcement-list", owner, institutionId, "word_reinforcement"]);
  const area: Area = { id: areaListId, list_id: areaListId, institution_id: institutionId, folder_id: await stableId(["local-reinforcement-folder", areaListId]) };
  // The languages of the area decide the identity of a word: those of the area when it exists, else the institution's.
  const [existing] = await db.select<Array<{ lang_a: string | null; lang_b: string | null; study_type: string | null; tts_enabled: number | null }>>(
    "SELECT lang_a, lang_b, study_type, tts_enabled FROM lists WHERE id = $1", [areaListId]);
  const [institution] = institutionId
    ? await db.select<Array<{ lang_a: string | null; lang_b: string | null }>>("SELECT lang_a, lang_b FROM institutions WHERE id = $1", [institutionId])
    : [];
  const list = {
    id: areaListId, institution_id: institutionId,
    lang_a: existing?.lang_a ?? institution?.lang_a ?? "en", lang_b: existing?.lang_b ?? institution?.lang_b ?? "pt-BR",
    study_type: existing?.study_type ?? null, tts_enabled: existing ? Boolean(existing.tts_enabled) : true,
  } as unknown as LocalList;
  const capturedAt = nowStamp();
  const saved: WordCaptureResult["saved"] = [];
  const undo: WordPointSnapshot[] = [];
  await writeReinforcement(async (tx) => {
    await ensureArea(tx, area, owner, list, "word_reinforcement");
    const seen = new Set<string>();
    for (const input of clean) {
      const { identity, pointId } = await wordPointId(areaListId, list, input.side, input.text);
      // The same word twice in one list adds its other sentence to the same entry; only the first one counts as saved.
      const again = seen.has(pointId);
      seen.add(pointId);
      const context: WordContext = {
        sentence: input.sentence?.trim() || input.text, translation: input.translation?.trim() || null, side: input.side, form: input.text,
        source_card_id: null, source_list_id: null, activity: "manual", captured_at: capturedAt,
      };
      const source = { id: null, list_id: null } as unknown as Source;
      const kind: WordEntryKind = input.text.includes(" ") ? "expression" : "word";
      const result = await upsertWordPoint(tx, { pointId, identity, areaListId, source, text: input.text, side: input.side, kind, context });
      if (!again) saved.push({ point_id: pointId, text: input.text, created: result.created, context_added: result.contextAdded });
      undo.push(again ? { ...result.snapshot, existed: true, active: 1 } : result.snapshot);
    }
  });
  return { saved, undo, area_list_id: areaListId, effective_institution_id: institutionId };
}

/**
 * Links practice cards to a word and marks it material_generated (material exists; nothing about learning). The one place
 * where this is checked, for the screen and for the MCP: the word must be an active entry of this owner, each card must be
 * a live card in a normal list (never a reinforcement copy), and a card already linked is not linked twice.
 * Runs on the caller's connection and transaction.
 */
export async function linkLocalWordMaterials(owner: string, pointId: string, cardIds: string[]): Promise<{ linked: string[]; already_linked: string[]; materials: number }> {
  const db = await openLocalDatabase();
  const [point] = await db.select<Array<{ id: string; materials_json: string; institution_id: string | null }>>(`
    SELECT p.id, p.materials_json, a.institution_id FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    WHERE p.id = $1 AND p.active = 1 AND a.owner_id = $2 AND a.kind = 'word_reinforcement'
  `, [pointId, owner]);
  if (!point) throw new ReinforcementError(`Palavra ativa do Reforço não encontrada: ${pointId}.`, "reinforcement_not_found");
  const materials = parseMaterials(point.materials_json);
  const linked: string[] = [];
  const alreadyLinked: string[] = [];
  for (const cardId of [...new Set(cardIds)]) {
    const [card] = await db.select<Array<{ id: string; list_id: string; institution_id: string | null }>>(`
      SELECT c.id, c.list_id, COALESCE(l.institution_id, f.institution_id) AS institution_id
      FROM flashcards c JOIN lists l ON l.id = c.list_id LEFT JOIN folders f ON f.id = l.folder_id
      WHERE c.id = $1 AND c.owner_id = $2 AND c.deleted_at IS NULL AND l.deleted_at IS NULL
        AND COALESCE(l.system_kind, 'user') NOT IN ('reinforcement', 'word_reinforcement')
    `, [cardId, owner]);
    if (!card) throw new ReinforcementError(`O card ${cardId} não existe, está na lixeira ou é da coleção de reforço.`, "material_card_invalid");
    // A word of one institution (English) never gets material from another (Português).
    if ((card.institution_id ?? null) !== (point.institution_id ?? null)) {
      throw new ReinforcementError(`O card ${cardId} é de outra instituição; a palavra é de outra.`, "material_card_other_institution");
    }
    if (materials.some((material) => material.card_id === cardId)) { alreadyLinked.push(cardId); continue; }
    materials.push({ card_id: cardId, list_id: card.list_id, linked_at: new Date().toISOString() });
    linked.push(cardId);
  }
  // Nothing new: the state stays as the user left it.
  if (!linked.length) return { linked, already_linked: alreadyLinked, materials: materials.length };
  // Each new card is appended on the row as it is now, so a link made at the same time elsewhere is kept too.
  for (const material of materials.filter((entry) => linked.includes(entry.card_id))) {
    await db.execute(`
      UPDATE local_reinforcement_points SET materials_json = json_insert(
          CASE WHEN json_valid(materials_json) AND json_type(materials_json) = 'array' THEN materials_json ELSE '[]' END, '$[#]', json($2))
      WHERE id = $1 AND NOT EXISTS (
        SELECT 1 FROM json_each(CASE WHEN json_valid(materials_json) AND json_type(materials_json) = 'array' THEN materials_json ELSE '[]' END)
        WHERE json_extract(materials_json, fullkey || '.card_id') = $3)
    `, [point.id, JSON.stringify(material), material.card_id]);
  }
  await db.execute(`
    UPDATE local_reinforcement_points SET processing_state = 'material_generated',
      processed_at = strftime('%Y-%m-%d %H:%M:%f', 'now'), updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
    WHERE id = $1
  `, [point.id]);
  return { linked, already_linked: alreadyLinked, materials: materials.length };
}

/** Normal lists of an institution, where practice cards for a word can be made by hand. */
export async function listWordPracticeTargets(owner: string, institutionId: string | null): Promise<Array<{ id: string; title: string; folder_title: string | null }>> {
  const db = await openLocalDatabase();
  return db.select(`
    SELECT l.id, l.title, f.title AS folder_title
    FROM lists l LEFT JOIN folders f ON f.id = l.folder_id
    WHERE l.owner_id = $1 AND l.deleted_at IS NULL AND COALESCE(l.system_kind, 'user') = 'user'
      AND COALESCE(l.institution_id, f.institution_id) IS $2
    ORDER BY f.title COLLATE NOCASE, l.title COLLATE NOCASE
  `, [owner, institutionId]);
}

/**
 * Makes a practice card for a word by hand and links it, the manual twin of card.create + piteco_reinforcement_link.
 * The word and the list are checked first, so a refused link never leaves a stray card behind.
 */
export async function createWordPracticeCard(owner: string, pointId: string, listId: string, front: string, back: string) {
  const term = front.trim();
  const translation = back.trim();
  if (!term || !translation || term.length > 20000 || translation.length > 20000) throw new ReinforcementError("Escreva a frente e o verso do card.", "card_text_required");
  const db = await openLocalDatabase();
  const [point] = await db.select<Array<{ id: string }>>(`
    SELECT p.id FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    WHERE p.id = $1 AND p.active = 1 AND a.owner_id = $2 AND a.kind = 'word_reinforcement'
  `, [pointId, owner]);
  if (!point) throw new ReinforcementError("Palavra ativa do Reforço não encontrada.", "reinforcement_not_found");
  const list = await getLocalList(owner, listId);
  if (!list || (list.system_kind && list.system_kind !== "user")) throw new ReinforcementError("Escolha uma lista normal para o card.", "material_list_invalid");
  const cardId = await createLocalFlashcard({ owner_id: owner, list_id: listId, term, translation } as Parameters<typeof createLocalFlashcard>[0]);
  return { card_id: cardId, ...(await linkLocalWordMaterials(owner, pointId, [cardId])) };
}

/** Undoes removeLocalReinforcement: the entry is active again and its cards leave the trash. */
export async function restoreLocalReinforcement(owner: string, pointId: string, kind: ReinforcementKind): Promise<boolean> {
  return writeReinforcement(async (tx) => {
    const result = await tx.execute(`
      UPDATE local_reinforcement_points SET active = 1, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = $1 AND active = 0
      AND list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $2 AND kind = $3)
    `, [pointId, owner, kind]);
    if (!result.rowsAffected) return false;
    await tx.execute("UPDATE flashcards SET deleted_at = NULL, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id IN (SELECT card_id FROM local_reinforcement_members WHERE point_id = $1)", [pointId]);
    return true;
  });
}

export async function editLocalReinforcementWord(owner: string, institutionId: string | null, pointId: string, text: string, meaning: string) {
  const word = text.trim();
  const translation = meaning.trim();
  if (!word || word.length > 1000 || translation.length > 1000) throw new Error("Informe um texto de até 1.000 caracteres.");
  // The word stays on the side where the collection card already shows it. `word_side` records the side it
  // had in the *origin* card, so it must not decide here: a word taken from the back of a Portuguese→English
  // list would land on the back and be read in Portuguese. A card that shows neither text takes the front.
  const targets = await (await openLocalDatabase()).select<Array<{ id: string; term: string | null; translation: string | null; word_text: string | null; translation_text: string | null }>>(`
    SELECT flashcards.id, flashcards.term, flashcards.translation, p.word_text, p.translation_text
    FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    JOIN flashcards ON flashcards.owner_id = a.owner_id AND flashcards.list_id = p.list_id AND flashcards.deleted_at IS NULL
    WHERE p.id = $1 AND a.owner_id = $2 AND a.institution_id IS $3
      AND a.kind = 'word_reinforcement' AND p.active = 1 AND flashcards.id = (
        SELECT m.card_id FROM local_reinforcement_members m
        WHERE m.point_id = p.id AND m.position IN (0, 1) AND m.card_id <> COALESCE(m.source_card_id, '')
        ORDER BY m.position DESC LIMIT 1
      )
  `, [pointId, owner, institutionId]);
  const target = targets[0];
  const wordOnBack = target ? reinforcementWordSideOnCard(target, target) === "B" : false;
  await writeReinforcement(async (tx) => {
    const changed = target
      ? await tx.execute(`
          UPDATE flashcards SET
            term = $4,
            translation = $5,
            audio_path_a = CASE WHEN term = $4 THEN audio_path_a END,
            audio_path_b = CASE WHEN translation = $5 THEN audio_path_b END,
            updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
          WHERE id = $1 AND term IS $2 AND translation IS $3 AND deleted_at IS NULL
        `, [target.id, target.term, target.translation, wordOnBack ? translation : word, wordOnBack ? word : translation])
      : { rowsAffected: 0 };
    if (target && changed.rowsAffected !== 1) throw new Error("O card mudou enquanto era salvo. Tente de novo.");
    // Words saved since contexts exist have no copy card: the entry itself is what is edited. An older word keeps its copy
    // in step. Either way the entry must be active and belong to this owner and institution.
    const point = await tx.execute(`
      UPDATE local_reinforcement_points SET word_text = $2, translation_text = NULLIF($3, ''), updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
      WHERE id = $1 AND active = 1 AND list_id IN (
        SELECT list_id FROM local_reinforcement_areas WHERE owner_id = $4 AND institution_id IS $5 AND kind = 'word_reinforcement'
      )
    `, [pointId, word, translation, owner, institutionId]);
    if (point.rowsAffected !== 1 || changed.rowsAffected > 1) throw new Error("Item ativo de reforço não encontrado nesta instituição.");
  });
}

export async function readLocalReinforcement(owner: string, institutionId: string | null, kind: ReinforcementKind): Promise<{area: Area | null; items: Item[]}> {
  const db = await openLocalDatabase();
  const masteryAvailable = (await db.select<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reinforcement_mastery'",
  )).length > 0;
  const masteryExclusion = masteryAvailable ? `AND NOT EXISTS (
    SELECT 1 FROM reinforcement_mastery mastery
    WHERE mastery.owner_id = $2 AND mastery.item_id = p.id
      AND mastery.item_kind = CASE WHEN $3 = 'word_reinforcement' THEN 'word' ELSE 'sentence' END
      AND mastery.state = 'confirmed'
  )` : "";
  const [area] = await db.select<Area[]>(
    "SELECT list_id AS id, list_id, folder_id, institution_id FROM local_reinforcement_areas WHERE owner_id = $1 AND institution_id IS $2 AND kind = $3",
    [owner, institutionId, kind],
  );
  if (!area) return {area: null, items: []};
  const points = await db.select<(Omit<Item, "active_ids"> & { ids: string })[]>(`
    SELECT p.id, p.source_card_id, p.identity_key AS source_group_uid, p.source_list_id,
      p.list_id AS materialization_list_id, c.id AS materialization_group_id, c.term, c.translation,
      c.example_text, c.example_translation, p.word_text, p.translation_text,
      CASE WHEN p.word_text IS NOT NULL AND json_valid(c.word_hints_json)
        THEN json_extract(c.word_hints_json, '$[0].note') END AS glossary_note,
      COUNT(m.card_id) AS layer_count, json_group_array(m.card_id) AS ids
    FROM local_reinforcement_points p JOIN local_reinforcement_members first ON first.point_id = p.id AND first.position = 0
    JOIN flashcards c ON c.id = first.card_id AND c.deleted_at IS NULL
    JOIN local_reinforcement_members m ON m.point_id = p.id
    WHERE p.list_id = $1 AND p.active = 1 ${masteryExclusion}
    GROUP BY p.id ORDER BY p.created_at DESC, p.id
  `, masteryAvailable ? [area.list_id, owner, kind] : [area.list_id]);
  return {area, items: points.map(({ ids, ...point }) => ({...point, active_ids: [point.source_card_id, point.source_group_uid, ...JSON.parse(ids)]}))};
}

export async function readLocalReinforcementOrigin(owner: string, cardId: string) {
  const db = await openLocalDatabase();
  const [origin] = await db.select<{ point_id: string; source_card_id: string | null; source_list_id: string | null; glossary_entry_id: string | null }[]>(`
    SELECT p.id AS point_id, m.source_card_id, p.source_list_id, p.glossary_entry_id
    FROM local_reinforcement_members m JOIN local_reinforcement_points p ON p.id = m.point_id
    JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    WHERE m.card_id = $1 AND a.owner_id = $2 AND p.active = 1
  `, [cardId, owner]);
  return origin ?? null;
}

export async function toggleLocalCardReinforcement(owner: string, cardId: string, enabled: boolean) {
  if (enabled) return markLocalReinforcement(owner, cardId);
  const linked = await readLocalReinforcementOrigin(owner, cardId);
  const source = await sourceCard(owner, cardId);
  const list = await getLocalList(owner, source.list_id);
  const institutionId = list?.institution_id ?? null;
  const identity = source.status_group_uid ?? source.parent_card_id ?? source.id;
  const snapshot = await readLocalReinforcement(owner, institutionId, "reinforcement");
  const point = snapshot.items.find((item) => item.id === linked?.point_id || item.source_group_uid === identity);
  if (point) await removeLocalReinforcement(owner, point.id, "reinforcement");
  return {
    enabled: false, source_card_id: source.id, source_group_uid: identity, point_id: point?.id ?? null,
    effective_institution_id: institutionId, materialization_list_id: snapshot.area?.list_id ?? null,
  };
}

export async function readLocalReinforcementNote(owner: string, pointId: string) {
  const db = await openLocalDatabase();
  const [note] = await db.select<{ body: string }[]>("SELECT body FROM local_reinforcement_notes WHERE point_id = $1 AND owner_id = $2", [pointId, owner]);
  return note?.body ?? "";
}

export async function saveLocalReinforcementNote(owner: string, pointId: string, body: string) {
  const db = await openLocalDatabase();
  await db.execute(
    "INSERT INTO local_reinforcement_notes (id, point_id, owner_id, body) SELECT p.id, p.id, a.owner_id, $3 " +
      "FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id " +
      "WHERE p.id = $1 AND a.owner_id = $2 AND p.active = 1 " +
      "ON CONFLICT(point_id, owner_id) DO UPDATE SET body = excluded.body, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')",
    [pointId, owner, body.trim().slice(0, 4000)],
  );
}

/* ------------------------------------------------------------------------------------------------------------------
 * The word collection of an institution (migration 020): one per institution, the destination of its practice cards.
 * The screen, the study session and the MCP all go through these functions.
 * ------------------------------------------------------------------------------------------------------------------ */

export interface WordCollectionSummary {
  institution_id: string | null;
  /** The collection's own list, which is played; null until the institution has its first word. */
  list_id: string | null;
  folder_id: string | null;
  counts: Record<WordStatus, number>;
  /** Cards that a session of the collection plays now (the layers of active words). */
  playable_cards: number;
}

const NOW = "strftime('%Y-%m-%d %H:%M:%f', 'now')";

export async function readLocalWordCollection(owner: string, institutionId: string | null): Promise<WordCollectionSummary> {
  const db = await openLocalDatabase();
  const [area] = await db.select<Array<{ list_id: string; folder_id: string }>>(
    "SELECT list_id, folder_id FROM local_reinforcement_areas WHERE owner_id = $1 AND institution_id IS $2 AND kind = 'word_reinforcement'",
    [owner, institutionId],
  );
  const counts: Record<WordStatus, number> = { pending: 0, confirmed: 0, active: 0, inactive: 0 };
  let playable = 0;
  if (area) {
    const masteryAvailable = (await db.select<Array<{ name: string }>>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reinforcement_mastery'",
    )).length > 0;
    const masteryJoin = masteryAvailable
      ? "LEFT JOIN reinforcement_mastery mastery ON mastery.owner_id = $2 AND mastery.item_id = p.id AND mastery.item_kind = 'word'"
      : "";
    const masteryExclusion = masteryAvailable ? "AND COALESCE(mastery.state, 'active') <> 'confirmed'" : "";
    // Same rule as readLocalWords and the playable count: a confirmed domain has left the Reforço.
    const rows = await db.select<Array<{ status: WordStatus; n: number }>>(`
      SELECT p.status, COUNT(*) AS n FROM local_reinforcement_points p ${masteryJoin}
      WHERE p.list_id = $1 AND p.active = 1 AND p.word_text IS NOT NULL ${masteryExclusion}
      GROUP BY p.status`,
      masteryAvailable ? [area.list_id, owner] : [area.list_id],
    );
    for (const row of rows) if (row.status in counts) counts[row.status] = Number(row.n);
    const [cards] = await db.select<Array<{ n: number }>>(`
      SELECT COUNT(*) AS n FROM flashcards c
      JOIN local_reinforcement_members m ON m.card_id = c.id
      JOIN local_reinforcement_points p ON p.id = m.point_id AND p.active = 1 AND p.status = 'active'
      ${masteryJoin}
      WHERE c.list_id = $1 AND c.deleted_at IS NULL
        ${masteryExclusion}
        AND NOT EXISTS (SELECT 1 FROM flashcards layer WHERE layer.parent_card_id = c.id AND layer.deleted_at IS NULL)
    `, masteryAvailable ? [area.list_id, owner] : [area.list_id]);
    playable = Number(cards?.n ?? 0);
  }
  return { institution_id: institutionId, list_id: area?.list_id ?? null, folder_id: area?.folder_id ?? null, counts, playable_cards: playable };
}

/** A word of the collection, checked: this owner's, still in the reinforcement. */
async function collectionWord(owner: string, pointId: string) {
  const db = await openLocalDatabase();
  const [point] = await db.select<Array<{ id: string; list_id: string; status: WordStatus; word_text: string | null; translation_text: string | null; institution_id: string | null }>>(`
    SELECT p.id, p.list_id, p.status, p.word_text, p.translation_text, a.institution_id
    FROM local_reinforcement_points p JOIN local_reinforcement_areas a ON a.list_id = p.list_id
    WHERE p.id = $1 AND a.owner_id = $2 AND a.kind = 'word_reinforcement' AND p.active = 1
  `, [pointId, owner]);
  if (!point) throw new ReinforcementError(`Palavra do Reforço não encontrada: ${pointId}.`, "reinforcement_not_found");
  return point;
}

const meaningText = (meaning: string) => {
  const clean = meaning.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 1000) throw new ReinforcementError("Escreva o sentido (até 1.000 letras).", "meaning_required");
  return clean;
};

/** An AI's proposal of the meaning to learn, from the word's contexts. It waits for the owner; it confirms nothing. */
export async function proposeLocalWordMeaning(owner: string, pointId: string, meaning: string, note?: string | null) {
  const point = await collectionWord(owner, pointId);
  const proposed = meaningText(meaning);
  const why = note?.replace(/\s+/g, " ").trim().slice(0, 2000) || null;
  await writeReinforcement((tx) => tx.execute(
    `UPDATE local_reinforcement_points SET proposed_meaning = $2, proposed_note = $3, proposed_at = ${NOW}, updated_at = ${NOW} WHERE id = $1`,
    [point.id, proposed, why],
  ));
  return { point_id: point.id, status: point.status, proposed_meaning: proposed };
}

/** The owner's confirmation of the meaning to learn: a pending word becomes ready for its cards. */
export async function confirmLocalWordMeaning(owner: string, pointId: string, meaning: string) {
  const point = await collectionWord(owner, pointId);
  const confirmed = meaningText(meaning);
  await writeReinforcement((tx) => tx.execute(`
    UPDATE local_reinforcement_points SET translation_text = $2,
      status = CASE WHEN status = 'pending' THEN 'confirmed' ELSE status END,
      status_changed_at = CASE WHEN status = 'pending' THEN ${NOW} ELSE status_changed_at END,
      updated_at = ${NOW}
    WHERE id = $1
  `, [point.id, confirmed]));
  return { point_id: point.id, status: point.status === "pending" ? "confirmed" as WordStatus : point.status, meaning: confirmed };
}

/**
 * Puts a prepared word into practice (active), takes it out for now (inactive) or back (active again). A word is played
 * only with its meaning confirmed and at least one card in its group; nothing is ever removed here.
 */
export async function setLocalWordStatus(owner: string, pointId: string, next: "active" | "inactive") {
  const point = await collectionWord(owner, pointId);
  if (point.status === next) return { point_id: point.id, status: next, changed: false };
  if (point.status === "pending") {
    throw new ReinforcementError("O significado desta palavra ainda não foi confirmado.", "meaning_not_confirmed");
  }
  if (next === "active") {
    const group = (await readWordGroups([point.id])).get(point.id) ?? [];
    if (!group.some((card) => !card.head)) throw new ReinforcementError("A palavra ainda não tem cards preparados na coleção.", "group_not_prepared");
  }
  if (next === "inactive" && point.status === "confirmed") {
    throw new ReinforcementError("Só sai da prática uma palavra que já está nela (ativa).", "not_active");
  }
  await writeReinforcement((tx) => tx.execute(
    `UPDATE local_reinforcement_points SET status = $2, status_changed_at = ${NOW}, updated_at = ${NOW} WHERE id = $1`,
    [point.id, next],
  ));
  return { point_id: point.id, status: next, changed: true };
}

export interface WordLayerInput {
  front: string;
  back: string;
  hint?: string | null;
  example?: string | null;
  example_translation?: string | null;
}

export interface WordGroupResult {
  point_id: string;
  /** The head that holds the layers, when the group has more than one card. */
  head_id: string | null;
  card_ids: string[];
  created: number;
  updated: number;
  unchanged: number;
  moved_to_trash: number;
}

const cleanOptional = (value: string | null | undefined, max: number) => {
  const clean = (value ?? "").trim();
  return clean ? clean.slice(0, max) : null;
};

/**
 * Prepares (or prepares again) the flashcard group of a confirmed word inside the collection: one card, or a head with
 * layers in the given order (presume, presumed, presumption…). Idempotent: a layer already there, with the same front
 * and back, keeps its card (and with it its progress); a new one is added; one left out goes to the trash. The same
 * request run twice changes nothing. Never touches the card the word came from, nor the glossary.
 */
export async function prepareLocalWordGroup(owner: string, pointId: string, input: { layers: WordLayerInput[]; title?: string | null }): Promise<WordGroupResult> {
  const point = await collectionWord(owner, pointId);
  if (point.status === "pending") {
    throw new ReinforcementError("O significado desta palavra ainda não foi confirmado pelo dono; os cards só vêm depois da confirmação.", "meaning_not_confirmed");
  }
  const seen = new Set<string>();
  const layers = input.layers
    .map((layer) => ({
      front: (layer.front ?? "").trim(), back: (layer.back ?? "").trim(),
      hint: cleanOptional(layer.hint, 2000), example: cleanOptional(layer.example, 2000), example_translation: cleanOptional(layer.example_translation, 2000),
    }))
    .filter((layer) => {
      if (!layer.front || !layer.back || layer.front.length > 2000 || layer.back.length > 2000) return false;
      const key = cardIdentity(layer.front, layer.back);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  if (!layers.length) throw new ReinforcementError("Mande pelo menos uma camada com frente e verso.", "layers_required");
  if (layers.length > 50) throw new ReinforcementError("Um grupo tem no máximo 50 camadas.", "too_many_layers");

  const db = await openLocalDatabase();
  const stored = await db.select<Array<{ id: string; term: string; translation: string; hint: string | null; example_text: string | null; example_translation: string | null; parent_card_id: string | null; layer_index: number | null; deleted_at: string | null; head: number }>>(`
    SELECT c.id, c.term, c.translation, c.hint, c.example_text, c.example_translation, c.parent_card_id, c.layer_index, c.deleted_at,
      EXISTS (SELECT 1 FROM flashcards layer WHERE layer.parent_card_id = c.id AND layer.deleted_at IS NULL) AS head
    FROM local_reinforcement_members m JOIN flashcards c ON c.id = m.card_id
    WHERE m.point_id = $1
  `, [point.id]);
  const headId = await stableId(["word-group-head", point.id]);
  // A card already in the group keeps its id (and so its progress) when its front and back come again.
  const byIdentity = new Map(stored.filter((card) => card.id !== headId).map((card) => [cardIdentity(card.term, card.translation), card]));
  const layered = layers.length > 1;
  const planned = await Promise.all(layers.map(async (layer, index) => {
    const known = byIdentity.get(cardIdentity(layer.front, layer.back));
    return { ...layer, index, id: known?.id ?? await stableId(["word-group-card", point.id, cardIdentity(layer.front, layer.back)]), known };
  }));
  const keep = new Set([...planned.map((card) => card.id), ...(layered ? [headId] : [])]);
  const trash = stored.filter((card) => !card.deleted_at && !keep.has(card.id)).map((card) => card.id);
  const title = cleanOptional(input.title, 300) ?? point.word_text ?? layers[0].front;

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  for (const card of planned) {
    const parent = layered ? headId : null;
    const layerIndex = layered ? card.index : null;
    const known = card.known;
    if (!known) created += 1;
    else if (!known.deleted_at && known.hint === card.hint && known.example_text === card.example && known.example_translation === card.example_translation
      && known.parent_card_id === parent && known.layer_index === layerIndex) unchanged += 1;
    else updated += 1;
  }

  await writeReinforcement(async (tx) => {
    // Positions are unique in a group: move every member out of the way first, then give each kept card its place.
    await tx.execute("UPDATE local_reinforcement_members SET position = position - 100000 WHERE point_id = $1", [point.id]);
    const upsertCard = (values: unknown[]) => tx.execute(`
      INSERT INTO flashcards (id, owner_id, list_id, term, translation, hint, example_text, example_translation, status_group_uid, parent_card_id, layer_index)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT(id) DO UPDATE SET list_id = excluded.list_id, term = excluded.term, translation = excluded.translation,
        hint = excluded.hint, example_text = excluded.example_text, example_translation = excluded.example_translation,
        status_group_uid = excluded.status_group_uid, parent_card_id = excluded.parent_card_id, layer_index = excluded.layer_index,
        deleted_at = NULL, updated_at = ${NOW}
    `, values);
    const member = (cardId: string, position: number) => tx.execute(`
      INSERT INTO local_reinforcement_members (id, card_id, point_id, source_card_id, position) VALUES ($1, $1, $2, NULL, $3)
      ON CONFLICT(id) DO UPDATE SET point_id = excluded.point_id, position = excluded.position
    `, [cardId, point.id, position]);
    if (layered) {
      await upsertCard([headId, owner, point.list_id, title, layers[0].back, null, null, null, headId, null, null]);
      await member(headId, 0);
    }
    for (const card of planned) {
      await upsertCard([card.id, owner, point.list_id, card.front, card.back, card.hint, card.example, card.example_translation, layered ? headId : card.id, layered ? headId : null, layered ? card.index : null]);
      await member(card.id, layered ? card.index + 1 : 0);
    }
    for (const cardId of trash) {
      await tx.execute(`UPDATE flashcards SET deleted_at = ${NOW}, updated_at = ${NOW} WHERE id = $1 AND deleted_at IS NULL`, [cardId]);
    }
    await tx.execute(`UPDATE local_reinforcement_points SET processing_state = 'material_generated', processed_at = ${NOW}, updated_at = ${NOW} WHERE id = $1`, [point.id]);
  });
  return { point_id: point.id, head_id: layered ? headId : null, card_ids: planned.map((card) => card.id), created, updated, unchanged, moved_to_trash: trash.filter((id) => id !== headId).length };
}
