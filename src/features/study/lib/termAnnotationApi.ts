import { supabase } from "@/integrations/supabase/client";
import type { GlossaryNoteTarget } from "./glossaryNote";
import {
  buildTermAnnotationIdentity,
  matchesTermAnnotation,
  type TermAnnotationContext,
  type TermAnnotationRecord,
} from "./termAnnotation";
import type { RuntimeEditableCard } from "./studyCardNotesTarget";

export interface TermAnnotationScopeContext {
  scopeType: "personal" | "institution";
  institutionId: string | null;
  sourceLanguage: string | null;
  targetLanguage: string | null;
}

export interface TermAnnotationState {
  context: TermAnnotationScopeContext;
  annotations: TermAnnotationRecord[];
}

const TERM_ANNOTATION_SELECT = [
  "id", "user_id", "scope_type", "institution_id", "normalized_term",
  "display_term", "side", "source_language", "target_language", "content",
  "reminder_enabled", "created_from_flashcard_id",
].join(",");

function mapRow(row: any): TermAnnotationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    scopeType: row.scope_type,
    institutionId: row.institution_id ?? null,
    normalizedTerm: row.normalized_term,
    displayTerm: row.display_term,
    side: row.side,
    sourceLanguage: row.source_language || null,
    targetLanguage: row.target_language || null,
    content: row.content,
    reminderEnabled: Boolean(row.reminder_enabled),
    createdFromFlashcardId: row.created_from_flashcard_id ?? null,
  };
}

async function resolveScopeContext(sourceCard: RuntimeEditableCard): Promise<TermAnnotationScopeContext> {
  if (!sourceCard.list_id) {
    return { scopeType: "personal", institutionId: null, sourceLanguage: null, targetLanguage: null };
  }

  const { data, error } = await (supabase as any)
    .from("lists")
    .select("institution_id, lang_a, lang_b")
    .eq("id", sourceCard.list_id)
    .maybeSingle();
  if (error) throw error;

  const institutionId = data?.institution_id ?? null;
  return {
    scopeType: institutionId ? "institution" : "personal",
    institutionId,
    sourceLanguage: data?.lang_a ?? null,
    targetLanguage: data?.lang_b ?? null,
  };
}

function contextForTarget(scope: TermAnnotationScopeContext, target: GlossaryNoteTarget): TermAnnotationContext {
  return { ...scope, side: target.side };
}

export async function loadTermAnnotationsForCard(
  userId: string,
  sourceCard: RuntimeEditableCard,
): Promise<TermAnnotationState> {
  const context = await resolveScopeContext(sourceCard);
  let query = (supabase as any)
    .from("term_annotations")
    .select(TERM_ANNOTATION_SELECT)
    .eq("user_id", userId)
    .eq("scope_type", context.scopeType)
    .eq("source_language", context.sourceLanguage ?? "")
    .eq("target_language", context.targetLanguage ?? "")
    .is("deleted_at", null)
    .in("side", ["A", "B"])
    .limit(500);
  query = context.institutionId
    ? query.eq("institution_id", context.institutionId)
    : query.is("institution_id", null);

  const { data, error } = await query;
  if (error) throw error;
  return { context, annotations: ((data ?? []) as any[]).map(mapRow) };
}

export async function saveInGameTermAnnotation(input: {
  userId: string;
  sourceCard: RuntimeEditableCard;
  target: GlossaryNoteTarget;
  note: string;
  reminderEnabled?: boolean;
}): Promise<{ state: TermAnnotationState; annotation: TermAnnotationRecord | null }> {
  const context = await resolveScopeContext(input.sourceCard);
  const identity = buildTermAnnotationIdentity(input.target.text, contextForTarget(context, input.target));
  const content = input.note.replace(/\r\n?/gu, "\n").trim().slice(0, 500);

  if (!content) {
    let query = (supabase as any)
      .from("term_annotations")
      .update({ deleted_at: new Date().toISOString() })
      .eq("user_id", input.userId)
      .eq("scope_type", identity.scopeType)
      .eq("scope_key", identity.institutionId ?? "00000000-0000-0000-0000-000000000000")
      .eq("side", identity.side)
      .eq("normalized_term", identity.normalizedTerm)
      .is("deleted_at", null);
    query = query.eq("source_language", identity.sourceLanguage ?? "");
    query = query.eq("target_language", identity.targetLanguage ?? "");
    const { error } = await query;
    if (error) throw error;
  } else {
    const { error } = await (supabase as any)
      .from("term_annotations")
      .upsert({
        user_id: input.userId,
        scope_type: identity.scopeType,
        institution_id: identity.institutionId,
        normalized_term: identity.normalizedTerm,
        side: identity.side,
        source_language: identity.sourceLanguage ?? "",
        target_language: identity.targetLanguage ?? "",
        display_term: input.target.text.trim(),
        content,
        reminder_enabled: Boolean(input.reminderEnabled),
        created_from_flashcard_id: input.sourceCard.id,
        deleted_at: null,
      }, {
        onConflict: "user_id,scope_type,scope_key,side,source_language,target_language,normalized_term",
      });
    if (error) throw error;
  }

  const state = await loadTermAnnotationsForCard(input.userId, input.sourceCard);
  const annotation = state.annotations.find((entry) => matchesTermAnnotation(
    entry,
    input.target.text,
    contextForTarget(state.context, input.target),
  )) ?? null;
  return { state, annotation };
}
