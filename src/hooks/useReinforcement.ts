import { readLocalReinforcement, toggleLocalCardReinforcement } from "@/local/reinforcementRepository";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchLiveFlashcardIdSet } from "@/features/cards/lib/liveFlashcardIds";
import { toast } from "sonner";
import { isDesktopLocalRuntime } from "@/local";

export interface ReinforcementArea {
  id: string;
  institution_id: string | null;
  folder_id: string;
  list_id: string;
}

function isReinforcementArea(value: unknown): value is ReinforcementArea {
  if (!value || typeof value !== "object") return false;
  return "id" in value && typeof value.id === "string"
    && "folder_id" in value && typeof value.folder_id === "string"
    && "list_id" in value && typeof value.list_id === "string"
    && "institution_id" in value && (value.institution_id === null || typeof value.institution_id === "string");
}

export interface ReinforcementItem {
  id: string;
  source_card_id: string;
  source_group_uid: string;
  source_list_id: string | null;
  materialization_list_id: string | null;
  materialization_group_id: string | null;
  term: string;
  translation: string;
  layer_count: number;
  /** IDs recognized by Study while the source or materialized group is open. */
  active_ids: string[];
}

export interface ReinforcementSnapshot {
  area: ReinforcementArea | null;
  items: ReinforcementItem[];
}

export interface ReinforcementMutationInput {
  sourceCardId: string;
  enabled: boolean;
  institutionId?: string | null;
  sourceGroupId?: string | null;
}

export interface ReinforcementMutationResult {
  enabled: boolean;
  source_card_id: string;
  source_group_uid: string;
  effective_institution_id?: string | null;
  point_id: string | null;
  area_folder_id?: string | null;
  area_list_id?: string | null;
  materialization_group_id?: string | null;
  materialization_list_id?: string | null;
  materialization_layer_ids?: string[];
}

export function getReinforcementInvalidationScopes(
  requestedInstitutionId: string | null | undefined,
  result?: Pick<ReinforcementMutationResult, "effective_institution_id"> | null,
): Array<string | null> {
  const scopes: Array<string | null> = [];
  const hasEffectiveScope = Boolean(
    result && Object.prototype.hasOwnProperty.call(result, "effective_institution_id"),
  );

  if (hasEffectiveScope) scopes.push(result?.effective_institution_id ?? null);
  if (requestedInstitutionId !== undefined) {
    const requestedScope = requestedInstitutionId ?? null;
    if (!scopes.includes(requestedScope)) scopes.push(requestedScope);
  }
  return scopes;
}

export const reinforcementKeys = {
  all: ["reinforcement"] as const,
  snapshot: (userId: string, institutionId: string | null | undefined) =>
    ["reinforcement", "snapshot", userId, institutionId === undefined ? "pending" : institutionId ?? "general"] as const,
};

function applyInstitutionFilter(query: any, institutionId: string | null) {
  return institutionId
    ? query.eq("institution_id", institutionId)
    : query.is("institution_id", null);
}

export async function fetchReinforcementSnapshot(
  userId: string,
  institutionId: string | null,
): Promise<ReinforcementSnapshot> {
  if (isDesktopLocalRuntime()) return readLocalReinforcement(userId, institutionId, "reinforcement");
  let areaQuery = supabase
    .from("user_reinforcement_areas" as any)
    .select("id, institution_id, folder_id, list_id")
    .eq("user_id", userId);
  areaQuery = applyInstitutionFilter(areaQuery, institutionId);
  const { data: areaData, error: areaError } = await areaQuery.maybeSingle();
  if (areaError) throw areaError;

  if (areaData && !isReinforcementArea(areaData)) {
    throw new Error("Resposta inválida ao carregar a área de reforço.");
  }
  const area = isReinforcementArea(areaData) ? areaData : null;
  if (!area) return { area: null, items: [] };

  let pointsQuery = supabase
    .from("user_reinforcement_points" as any)
    .select("id, source_card_id, source_group_uid, source_list_id, materialization_list_id, materialization_group_id")
    .eq("user_id", userId)
    .eq("is_active", true);
  pointsQuery = applyInstitutionFilter(pointsQuery, institutionId);
  const { data: pointData, error: pointError } = await pointsQuery;
  if (pointError) throw pointError;

  const points = (pointData as any[]) ?? [];
  if (!points.length) return { area, items: [] };

  // Reforco e materializacao de um card de origem: se o original nao existe
  // mais, o ponto ativo e uma referencia orfa e nao pode produzir item.
  const liveSourceIds = await fetchLiveFlashcardIdSet(
    points.map((point) => point.source_card_id).filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  const livePoints = points.filter((point) => liveSourceIds.has(point.source_card_id));
  if (!livePoints.length) return { area, items: [] };

  const { data: cards, error: cardsError } = await supabase
    .from("flashcards")
    .select("id, list_id, term, translation, parent_card_id, status_group_uid, deleted_at")
    .eq("list_id", area.list_id)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (cardsError) throw cardsError;

  const cloneCards = (cards as any[]) ?? [];
  const items: ReinforcementItem[] = livePoints
    .map((point) => {
      const groupCards = cloneCards.filter((card) =>
        card.id === point.materialization_group_id
        || card.parent_card_id === point.materialization_group_id,
      );
      const root = groupCards.find((card) => card.id === point.materialization_group_id);
      if (!root) return null;
      const activeIds = new Set<string>([
        point.source_card_id,
        point.source_group_uid,
        point.materialization_group_id,
        ...groupCards.flatMap((card) => [card.id, card.status_group_uid]).filter(Boolean),
      ]);
      return {
        id: point.id,
        source_card_id: point.source_card_id,
        source_group_uid: point.source_group_uid,
        source_list_id: point.source_list_id ?? null,
        materialization_list_id: point.materialization_list_id ?? null,
        materialization_group_id: point.materialization_group_id ?? null,
        term: root.term ?? "Sem título",
        translation: root.translation ?? "",
        layer_count: groupCards.length,
        active_ids: Array.from(activeIds),
      };
    })
    .filter((item): item is ReinforcementItem => Boolean(item));

  return { area, items };
}

export async function setReinforcementPoint(
  input: ReinforcementMutationInput,
  localUserId?: string,
): Promise<ReinforcementMutationResult> {
  if (isDesktopLocalRuntime()) {
    if (!localUserId) throw new Error("Não autenticado");
    return toggleLocalCardReinforcement(localUserId, input.sourceCardId, input.enabled);
  }
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw new Error("Não autenticado");
  // The RPC resolves the source list and its institution. The sidebar scope
  // remains only a query/cache concern and is intentionally not sent here.
  const { data, error } = await (supabase as any).rpc("set_user_reinforcement_point", {
    _flashcard_id: input.sourceCardId,
    _enabled: input.enabled,
  });
  if (error) throw error;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Resposta inválida do serviço de Reforço.");
  }
  return data as ReinforcementMutationResult;
}

export function invalidateReinforcementQueries(
  queryClient: QueryClient,
  userId: string,
  institutionId?: string | null,
  result?: Partial<ReinforcementMutationResult> | null,
) {
  const scopes = getReinforcementInvalidationScopes(institutionId, result);
  if (scopes.length) {
    for (const scope of scopes) {
      void queryClient.invalidateQueries({ queryKey: reinforcementKeys.snapshot(userId, scope) });
    }
  } else {
    void queryClient.invalidateQueries({ queryKey: reinforcementKeys.all });
  }
  void queryClient.invalidateQueries({ queryKey: ["library", "snapshot", userId] });
  void queryClient.invalidateQueries({ queryKey: ["home-data", userId] });
  for (const listId of [result?.area_list_id, result?.materialization_list_id]) {
    if (!listId) continue;
    void queryClient.invalidateQueries({ queryKey: ["flashcards", listId] });
    void queryClient.invalidateQueries({ queryKey: ["list", listId] });
  }
}

export function useReinforcement(userId: string | undefined, institutionId: string | null | undefined) {
  return useQuery({
    queryKey: userId
      ? reinforcementKeys.snapshot(userId, institutionId)
      : ["reinforcement", "snapshot", "anonymous", institutionId === undefined ? "pending" : institutionId ?? "general"],
    queryFn: () => fetchReinforcementSnapshot(userId!, institutionId ?? null),
    enabled: Boolean(userId && institutionId !== undefined),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });
}

export function useReinforcementMutation(
  userId: string | undefined,
  institutionId: string | null | undefined,
) {
  const queryClient = useQueryClient();
  return useMutation<ReinforcementMutationResult, Error, ReinforcementMutationInput, Record<string, never>>({
    mutationFn: (input) => setReinforcementPoint(input, userId),
    onMutate: async () => {
      if (!userId) throw new Error("Não autenticado");
      // The source institution is unknown until the RPC resolves the card.
      // Cancel all snapshots instead of writing optimistically into the
      // sidebar-selected scope.
      await queryClient.cancelQueries({ queryKey: reinforcementKeys.all });
      return {};
    },
    onError: (error) => {
      toast.error(error.message || "Erro ao atualizar o Reforço.");
    },
    onSuccess: (result) => {
      // The whole card goes to Reforço de Frases; the same button on the card takes it out again.
      toast.success(result.enabled ? "Frase no Reforço de Frases" : "Frase retirada do Reforço de Frases");
    },
    onSettled: (result) => {
      if (userId) invalidateReinforcementQueries(queryClient, userId, institutionId, result);
    },
  });
}
