import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { markLocalReinforcement, readLocalReinforcement, readLocalWordCollection, removeLocalReinforcement, type LocalWordSelection, type ReinforcementKind } from "@/local/reinforcementRepository";

/** The institution's word collection in numbers: what waits for the owner, for the AI, and what is played. */
export function useWordCollectionSummary(owner: string | undefined, institutionId: string | null | undefined) {
  return useQuery({
    queryKey: ["word-collection", owner, institutionId ?? "general"],
    queryFn: () => readLocalWordCollection(owner!, institutionId ?? null),
    enabled: isDesktopLocalRuntime() && !!owner && institutionId !== undefined,
  });
}

export function useWordReinforcement(owner: string | undefined, institutionId: string | null | undefined) {
  return useQuery({
    queryKey: ["word-reinforcement", owner, institutionId],
    queryFn: () => readLocalReinforcement(owner!, institutionId ?? null, "word_reinforcement"),
    enabled: isDesktopLocalRuntime() && !!owner && institutionId !== undefined,
  });
}

export function useWordReinforcementMutation(owner: string | undefined) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ sourceCardId, ...selection }: LocalWordSelection & { sourceCardId: string }) => {
      if (!owner || !isDesktopLocalRuntime()) throw new Error("Reforço de Palavras indisponível.");
      return markLocalReinforcement(owner, sourceCardId, selection);
    },
    onSuccess: ({ created }) => {
      void cache.invalidateQueries({ queryKey: ["word-reinforcement", owner] });
      void cache.invalidateQueries({ queryKey: ["word-collection", owner] });
      toast.success(created ? "Palavra adicionada ao Reforço de Palavras" : "Palavra já está no reforço");
    },
    onError: (error) => toast.error(error.message),
  });
}

export function useRemoveLocalReinforcementMutation(owner: string | undefined, kind: ReinforcementKind) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (pointId: string) => {
      if (!owner || !isDesktopLocalRuntime()) throw new Error("Reforço de Palavras indisponível.");
      return removeLocalReinforcement(owner, pointId, kind);
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["word-reinforcement", owner] });
      void cache.invalidateQueries({ queryKey: ["word-collection", owner] });
      void cache.invalidateQueries({ queryKey: ["reinforcement"] });
      void cache.invalidateQueries({ queryKey: ["study-resume"] });
      void cache.invalidateQueries({ queryKey: ["flashcards"] });
    },
    onError: (error) => toast.error(error.message),
  });
}
