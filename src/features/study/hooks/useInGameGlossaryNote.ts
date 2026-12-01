import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthUser } from "@/hooks/useAuthUser";
import { isDesktopLocalRuntime } from "@/local";
import { listLocalTermAnnotations, saveLocalTermAnnotation } from "@/local/termAnnotationRepository";
import { normalizeTermAnnotation } from "@/features/study/lib/termAnnotation";
import { type GlossaryNoteTarget } from "@/features/study/lib/glossaryNote";
import { parseWordHints } from "@/features/study/lib/wordHints";
import { readGlossaryNote } from "@/features/study/lib/glossaryNote";
import { loadTermAnnotationsForCard, saveInGameTermAnnotation } from "@/features/study/lib/termAnnotationApi";
import { matchesTermAnnotation } from "@/features/study/lib/termAnnotation";
import {
  resolveCurrentSourceCard,
  type ResolvedCurrentCard,
} from "@/features/study/lib/studyCardNotesTarget";

export function inGameGlossaryNoteKey(userId: string | undefined, pathname: string) {
  return ["in-game-glossary-note", userId ?? "anon", pathname] as const;
}

type InGameGlossaryNoteData = ResolvedCurrentCard & {
  termAnnotations: Awaited<ReturnType<typeof loadTermAnnotationsForCard>>;
};

/**
 * Uma única consulta por página de estudo resolve o card de origem atual
 * (inclusive quando o visível é uma materialização de Reforço) e diz se o
 * usuário pode anotar. O glossário aberto por qualquer palavra reaproveita a
 * mesma entrada de cache.
 */
export function useInGameGlossaryNote() {
  const { user } = useAuthUser();
  const userId = user?.id;
  const pathname = useLocation().pathname;
  const queryClient = useQueryClient();
  const queryKey = inGameGlossaryNoteKey(userId, pathname);
  // Desktop offline: anotações de termo vivem no Supabase (term_annotations).
  // Sem leitura remota a consulta nunca resolve o card, então `canAnnotate`
  // fica falso e a edição some; as dicas continuam vindo do card local.
  const remoteNotesEnabled = !isDesktopLocalRuntime();

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<InGameGlossaryNoteData> => {
      const resolved = await resolveCurrentSourceCard(userId as string, pathname);
      const termAnnotations = await loadTermAnnotationsForCard(userId as string, resolved.sourceCard);
      return { ...resolved, termAnnotations };
    },
    enabled: remoteNotesEnabled && Boolean(userId && pathname),
    staleTime: 30_000,
    retry: false,
  });

  // A note belongs to the authenticated learner, not to the card owner.
  // Shared/institutional cards remain read-only as content, while the learner
  // can keep a private term annotation in their own scoped glossary.
  const canAnnotate = Boolean(userId && query.data?.sourceCard);

  const mutation = useMutation({
    mutationFn: (input: { target: GlossaryNoteTarget; note: string; reminderEnabled?: boolean }) =>
      saveInGameTermAnnotation({
        userId: userId as string,
        sourceCard: query.data!.sourceCard,
        target: input.target,
        note: input.note,
        reminderEnabled: input.reminderEnabled,
      }),
    onSuccess: (result) => {
      queryClient.setQueryData<InGameGlossaryNoteData>(queryKey, (previous) => (
        previous
          ? { ...previous, termAnnotations: result.state }
          : previous
      ));
      void queryClient.invalidateQueries({ queryKey: ["in-game-glossary-note", userId ?? "anon"] });
    },
  });

  // Personal edition: the explanation of a term is a row of the library (synced, and the MCP reads it too), one per side
  // and term whatever the card; it needs no remote lookup of the current card, so the lamp is always available.
  const owner = userId ?? "local-admin";
  const localMode = isDesktopLocalRuntime();
  const localKey = ["local-term-annotations", owner] as const;
  const localQuery = useQuery({
    queryKey: localKey,
    queryFn: () => listLocalTermAnnotations(owner),
    enabled: localMode,
    staleTime: 15_000,
  });
  const localSave = useMutation({
    mutationFn: (input: { target: GlossaryNoteTarget; note: string; reminderEnabled?: boolean }) =>
      saveLocalTermAnnotation(owner, { text: input.target.text, side: input.target.side, note: input.note, reminderEnabled: input.reminderEnabled }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: localKey }); },
  });
  const localFind = useCallback(
    (target: GlossaryNoteTarget) => {
      const normalized = normalizeTermAnnotation(target.text);
      return localQuery.data?.find((entry) => entry.side === target.side && entry.normalized_term === normalized);
    },
    [localQuery.data],
  );

  const readNote = useCallback(
    (target: GlossaryNoteTarget) => {
      if (localMode) return localFind(target)?.content ?? "";
      const state = query.data?.termAnnotations;
      if (!state) return "";
      const context = { ...state.context, side: target.side } as const;
      const canonical = state.annotations.find((entry) => matchesTermAnnotation(entry, target.text, context))?.content;
      if (canonical) return canonical;
      // Compatibility only: notes written by the former card-local flow remain
      // visible on their original card until the user edits them. New writes
      // always go to term_annotations and therefore propagate by term.
      return readGlossaryNote(parseWordHints(query.data?.sourceCard.word_hints), target);
    },
    [localFind, localMode, query.data?.sourceCard.word_hints, query.data?.termAnnotations],
  );

  const isReminder = useCallback(
    (target: GlossaryNoteTarget) => {
      if (localMode) return Boolean(localFind(target)?.reminder_enabled);
      const state = query.data?.termAnnotations;
      if (!state) return false;
      const context = { ...state.context, side: target.side } as const;
      return Boolean(state.annotations.find((entry) => matchesTermAnnotation(entry, target.text, context))?.reminderEnabled);
    },
    [localFind, localMode, query.data?.termAnnotations],
  );

  const saveNote = useCallback(
    async (target: GlossaryNoteTarget, note: string, reminderEnabled = false) => {
      if (localMode) { await localSave.mutateAsync({ target, note, reminderEnabled }); return; }
      await mutation.mutateAsync({ target, note, reminderEnabled });
    },
    [localMode, localSave, mutation],
  );

  return {
    canAnnotate: localMode ? true : canAnnotate,
    isResolving: localMode ? localQuery.isLoading : query.isLoading,
    isSaving: localMode ? localSave.isPending : mutation.isPending,
    // Personal edition: the library is the authority, there is no card to resolve; any non-empty value says so.
    sourceCardId: localMode ? "local-library" : (query.data?.sourceCard.id ?? null),
    readNote,
    isReminder,
    saveNote,
  };
}
