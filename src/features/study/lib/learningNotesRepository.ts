import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export interface LearningNote {
  id: string;
  user_id: string;
  flashcard_id: string | null;
  list_id: string | null;
  session_id: string | null;
  content: string;
  context_type: string;
  metadata: Json;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

type LearningNoteInsert = Omit<LearningNote, "id" | "created_at" | "updated_at" | "deleted_at"> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export interface LearningNotesClient {
  from(table: "learning_notes"): LearningNotesTable;
}

interface LearningNotesTable extends LearningNotesQuery {
  insert(values: LearningNoteInsert): LearningNotesQuery;
  update(values: Partial<LearningNoteInsert>): LearningNotesQuery;
}

interface LearningNotesQuery extends PromiseLike<{
  data: LearningNote[] | LearningNote | null;
  error: { message: string } | null;
}> {
  select(columns?: string): LearningNotesQuery;
  eq(column: string, value: unknown): LearningNotesQuery;
  is(column: string, value: unknown): LearningNotesQuery;
  order(column: string, options?: { ascending?: boolean }): LearningNotesQuery;
  maybeSingle(): Promise<{ data: LearningNote | null; error: { message: string } | null }>;
}

export interface CreateLearningNoteInput {
  userId: string;
  flashcardId?: string | null;
  listId?: string | null;
  sessionId?: string | null;
  content: string;
  contextType?: string;
  layerSnapshot?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export async function createLearningNote(
  input: CreateLearningNoteInput,
  client: LearningNotesClient = supabase as unknown as LearningNotesClient,
): Promise<LearningNote> {
  const content = input.content.trim();
  if (!input.userId || !content) throw new Error("A anotação não pode ficar vazia.");

  const metadata = {
    ...(input.metadata ?? {}),
    ...(input.layerSnapshot ?? {}),
  } as Json;
  const response = await client.from("learning_notes").insert({
    user_id: input.userId,
    flashcard_id: input.flashcardId ?? null,
    list_id: input.listId ?? null,
    session_id: input.sessionId ?? null,
    content,
    context_type: input.contextType ?? "study",
    metadata,
  }).select("*").maybeSingle();

  if (response.error) throw new Error(response.error.message);
  if (!response.data) throw new Error("O banco não confirmou a anotação.");
  return response.data;
}

export async function listLearningNotesForCard(
  userId: string,
  flashcardId: string,
  client: LearningNotesClient = supabase as unknown as LearningNotesClient,
): Promise<LearningNote[]> {
  const response = await client.from("learning_notes")
    .select("*")
    .eq("user_id", userId)
    .eq("flashcard_id", flashcardId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (response.error) throw new Error(response.error.message);
  return Array.isArray(response.data) ? response.data as LearningNote[] : [];
}

export async function updateLearningNote(
  input: { userId: string; noteId: string; content: string },
  client: LearningNotesClient = supabase as unknown as LearningNotesClient,
): Promise<LearningNote> {
  const content = input.content.trim();
  if (!content) throw new Error("A anotação não pode ficar vazia.");
  const response = await client.from("learning_notes")
    .update({ content, updated_at: new Date().toISOString() })
    .eq("id", input.noteId)
    .eq("user_id", input.userId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();
  if (response.error) throw new Error(response.error.message);
  if (!response.data) throw new Error("A anotação não foi encontrada.");
  return response.data;
}

export async function softDeleteLearningNote(
  input: { userId: string; noteId: string },
  client: LearningNotesClient = supabase as unknown as LearningNotesClient,
): Promise<LearningNote> {
  const response = await client.from("learning_notes")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.noteId)
    .eq("user_id", input.userId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();
  if (response.error) throw new Error(response.error.message);
  if (!response.data) throw new Error("A anotação não foi encontrada.");
  return response.data;
}
