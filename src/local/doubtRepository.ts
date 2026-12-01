/**
 * Doubts the student marks on cards while studying. A doubt is a note about a card, kept in the local database (and so
 * in every backup): it never changes the card. The app lists them for the student; the AI reads and closes them through
 * the MCP, with the same rules.
 */
import { openLocalDatabase } from "./database";

const OWNER = "local-admin";

export const DOUBT_KINDS = ["term", "translation", "typo", "wrong", "context", "other"] as const;
export type DoubtKind = (typeof DOUBT_KINDS)[number];
export type DoubtStatus = "open" | "resolved" | "dismissed";

export const DOUBT_KIND_LABEL: Record<DoubtKind, string> = {
  term: "Dúvida no termo",
  translation: "Dúvida na tradução",
  typo: "Erro de digitação",
  wrong: "Tradução parece errada",
  context: "Contexto confuso",
  other: "Outra dúvida",
};

export const MAX_DOUBT_NOTE_LENGTH = 2000;

export interface CardDoubt {
  id: string;
  flashcardId: string;
  kind: DoubtKind;
  note: string | null;
  status: DoubtStatus;
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
  term: string;
  translation: string;
  listId: string;
  listTitle: string;
}

export function isDoubtKind(value: unknown): value is DoubtKind {
  return typeof value === "string" && (DOUBT_KINDS as readonly string[]).includes(value);
}

export function cleanDoubtNote(note: string | null | undefined): string | null {
  const clean = (note ?? "").trim();
  if (clean.length > MAX_DOUBT_NOTE_LENGTH) throw new Error(`A anotação pode ter até ${MAX_DOUBT_NOTE_LENGTH} letras.`);
  return clean || null;
}

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `doubt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Marks a doubt on a live card. The note is optional: sometimes a flag is all there is time for. */
export async function createCardDoubt(input: { flashcardId: string; kind: DoubtKind; note?: string | null }): Promise<string> {
  if (!isDoubtKind(input.kind)) throw new Error("Escolha o tipo da dúvida.");
  const note = cleanDoubtNote(input.note);
  const db = await openLocalDatabase();
  const card = await db.select<Array<{ id: string }>>("SELECT id FROM flashcards WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL LIMIT 1", [input.flashcardId, OWNER]);
  if (!card[0]) throw new Error("Esse card não existe mais.");
  const id = newId();
  await db.execute(
    "INSERT INTO card_doubts (id, owner_id, flashcard_id, kind, note) VALUES ($1, $2, $3, $4, $5)",
    [id, OWNER, input.flashcardId, input.kind, note],
  );
  return id;
}

type DoubtRow = {
  id: string; flashcard_id: string; kind: DoubtKind; note: string | null; status: DoubtStatus; resolution: string | null;
  created_at: string; resolved_at: string | null; term: string; translation: string; list_id: string; list_title: string;
};

export const DOUBT_SELECT = `SELECT d.id, d.flashcard_id, d.kind, d.note, d.status, d.resolution, d.created_at, d.resolved_at,
  c.term, c.translation, c.list_id, l.title AS list_title
  FROM card_doubts d
  JOIN flashcards c ON c.id = d.flashcard_id AND c.deleted_at IS NULL
  JOIN lists l ON l.id = c.list_id AND l.deleted_at IS NULL`;

export function doubtFromRow(row: DoubtRow): CardDoubt {
  return {
    id: row.id, flashcardId: row.flashcard_id, kind: row.kind, note: row.note, status: row.status, resolution: row.resolution,
    createdAt: row.created_at, resolvedAt: row.resolved_at, term: row.term, translation: row.translation, listId: row.list_id, listTitle: row.list_title,
  };
}

/** Doubts of cards that still exist, newest first. */
export async function listCardDoubts(filter: { status?: DoubtStatus | "all"; flashcardId?: string; limit?: number } = {}): Promise<CardDoubt[]> {
  const where = ["d.owner_id = $1"];
  const args: unknown[] = [OWNER];
  if (filter.status && filter.status !== "all") { args.push(filter.status); where.push(`d.status = $${args.length}`); }
  if (filter.flashcardId) { args.push(filter.flashcardId); where.push(`d.flashcard_id = $${args.length}`); }
  args.push(Math.max(1, Math.min(filter.limit ?? 500, 2000)));
  const rows = await (await openLocalDatabase()).select<DoubtRow[]>(
    `${DOUBT_SELECT} WHERE ${where.join(" AND ")} ORDER BY d.created_at DESC, d.rowid DESC LIMIT $${args.length}`,
    args,
  );
  return rows.map(doubtFromRow);
}

export async function countOpenDoubts(): Promise<number> {
  const rows = await (await openLocalDatabase()).select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM card_doubts d JOIN flashcards c ON c.id = d.flashcard_id AND c.deleted_at IS NULL WHERE d.owner_id = $1 AND d.status = 'open'`,
    [OWNER],
  );
  return Number(rows[0]?.n ?? 0);
}

/** Closes or reopens a doubt. The resolution is a short line saying what was done, for the student and for the AI. */
export async function setDoubtStatus(id: string, status: DoubtStatus, resolution?: string | null): Promise<void> {
  const clean = cleanDoubtNote(resolution);
  await (await openLocalDatabase()).execute(
    "UPDATE card_doubts SET status = $1, resolution = $2, resolved_at = CASE WHEN $1 = 'open' THEN NULL ELSE datetime('now') END WHERE id = $3 AND owner_id = $4",
    [status, status === "open" ? null : clean, id, OWNER],
  );
}
