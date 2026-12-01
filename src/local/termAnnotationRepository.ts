import { normalizeTermAnnotation } from "@/features/study/lib/termAnnotation";
import { openLocalDatabase } from "./database";

/**
 * The personal explanation of a glossary term: the lamp in the glossary window (personal edition). One note per owner,
 * side (A = front, B = back) and term, whatever the card it was written on. The id is stable, so two devices that write
 * the same term meet in one row (migration 023).
 */
export interface LocalTermAnnotation {
  id: string;
  display_term: string;
  normalized_term: string;
  side: "A" | "B";
  content: string;
  reminder_enabled: number;
  created_from_flashcard_id: string | null;
  updated_at: string;
}

export const MAX_TERM_NOTE_CHARS = 500;
export const termAnnotationId = (ownerId: string, side: "A" | "B", normalizedTerm: string) => `${ownerId}:${side}:${normalizedTerm}`;

export async function listLocalTermAnnotations(ownerId: string): Promise<LocalTermAnnotation[]> {
  const db = await openLocalDatabase();
  return db.select<LocalTermAnnotation[]>(
    "SELECT id, display_term, normalized_term, side, content, reminder_enabled, created_from_flashcard_id, updated_at FROM term_annotations WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY normalized_term LIMIT 5000",
    [ownerId],
  );
}

/** Saves the explanation of a term; an empty note removes it (the row stays, marked deleted, so the removal syncs). */
export async function saveLocalTermAnnotation(
  ownerId: string,
  input: { text: string; side: "A" | "B"; note: string | null; reminderEnabled?: boolean; cardId?: string | null },
): Promise<{ saved: boolean; id: string }> {
  const normalized = normalizeTermAnnotation(input.text);
  if (!normalized) throw new Error("Escolha uma palavra ou expressão para explicar.");
  const id = termAnnotationId(ownerId, input.side, normalized);
  const content = (input.note ?? "").replace(/\r\n?/gu, "\n").trim().slice(0, MAX_TERM_NOTE_CHARS);
  const db = await openLocalDatabase();
  if (!content) {
    await db.execute("UPDATE term_annotations SET deleted_at = datetime('now') WHERE id = $1 AND deleted_at IS NULL", [id]);
    return { saved: false, id };
  }
  await db.execute(
    `INSERT INTO term_annotations (id, owner_id, normalized_term, display_term, side, content, reminder_enabled, created_from_flashcard_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT(id) DO UPDATE SET display_term = excluded.display_term, content = excluded.content, reminder_enabled = excluded.reminder_enabled,
       created_from_flashcard_id = COALESCE(term_annotations.created_from_flashcard_id, excluded.created_from_flashcard_id), deleted_at = NULL`,
    [id, ownerId, normalized, input.text.trim(), input.side, content, input.reminderEnabled ? 1 : 0, input.cardId ?? null],
  );
  return { saved: true, id };
}
