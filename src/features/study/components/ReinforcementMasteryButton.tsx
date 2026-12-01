import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Check, CheckCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { applyLocalReinforcementMastery, readLocalReinforcementMasteryForCard } from "@/local/reinforcementMasteryRepository";
import { invalidateReinforcementCaches } from "@/features/reinforcement/reinforcementCaches";

export function ReinforcementMasteryButton({ ownerId, cardId }: { ownerId: string; cardId: string }) {
  const queryClient = useQueryClient();
  const key = ["local-reinforcement-mastery-card", ownerId, cardId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => readLocalReinforcementMasteryForCard(ownerId, cardId),
    enabled: Boolean(ownerId && cardId),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const mutation = useMutation({
    mutationFn: async () => {
      if (!query.data) throw new Error("Este card não está associado a um item do Reforço.");
      const action = query.data.state === "signaled" ? "cancel_signal" : "signal";
      const result = await applyLocalReinforcementMastery({
        ownerId,
        itemIds: [query.data.point_id],
        action,
        operationId: crypto.randomUUID(),
        actor: "manual",
      });
      if (result.failed.length) throw new Error(result.failed[0].reason);
      if (!result.completed.length) throw new Error("O estado mudou. Atualize o card e tente novamente.");
      return action;
    },
    onSuccess: async (action) => {
      await invalidateReinforcementCaches(queryClient);
      toast.success(action === "signal" ? "Conteúdo sinalizado para confirmação." : "Sinalização desfeita.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível salvar o estado de domínio."),
  });

  const signaled = query.data?.state === "signaled";
  const confirmed = query.data?.state === "confirmed";
  const label = confirmed ? "Domínio confirmado" : signaled ? "Desfazer sinalização de domínio" : "Sinalizar como dominado";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={signaled ? "h-11 w-11 shrink-0 text-emerald-600 dark:text-emerald-400" : "h-11 w-11 shrink-0 text-muted-foreground"}
      aria-label={label}
      aria-pressed={signaled}
      title={query.isError ? "Tentar carregar o estado de domínio" : label}
      disabled={confirmed || mutation.isPending || query.isLoading || (!query.data && !query.isError)}
      data-reinforcement-mastery-signal="true"
      data-doom-scroll-drag-through="true"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        if (query.isError) void query.refetch();
        else mutation.mutate();
      }}
    >
      {query.isLoading || mutation.isPending
        ? <Loader2 className="h-4 w-4 animate-spin" />
        : confirmed ? <CheckCheck className="h-4 w-4" /> : signaled ? <Check className="h-4 w-4" /> : <Award className="h-4 w-4" />}
    </Button>
  );
}
