/**
 * Readiness do glossário efetivo da sessão.
 *
 * Regra central: ausência de entradas só pode ser afirmada depois que a
 * resolução terminou. Enquanto a query estiver pendente, "nenhuma tradução" é
 * uma mentira — o card pode estar mostrando apenas os word_hints locais.
 */
export type GlossaryReadinessStatus =
  | "idle"
  | "loading"
  | "ready"
  | "empty"
  | "degraded"
  | "error";

export interface GlossaryReadinessInput {
  /** Falso quando a página não está estudando uma lista (coleção, visitante sem lista). */
  hasList: boolean;
  /** `isPending` do React Query: ainda não existe resultado resolvido. */
  isPending: boolean;
  isError: boolean;
  /** Entradas ativas do glossário efetivo depois da composição das camadas. */
  activeCount: number;
  /** Alguma camada opcional falhou ou caiu em fallback. */
  degraded: boolean;
}

export interface GlossaryReadiness {
  status: GlossaryReadinessStatus;
  /** Resolução inicial terminou: `status` já é confiável. */
  effectiveReady: boolean;
  /** O estudo deve comunicar que as anotações ainda estão sendo resolvidas. */
  preparing: boolean;
}

export function resolveGlossaryReadiness(input: GlossaryReadinessInput): GlossaryReadiness {
  const { hasList, isPending, isError, activeCount, degraded } = input;

  if (!hasList) {
    return { status: "idle", effectiveReady: false, preparing: false };
  }

  // `isPending` sozinho, sem exigir `isFetching`: uma query pendente e
  // momentaneamente sem fetch (pausada, aguardando reconexão) continua sendo
  // "ainda não resolvido", e não pode virar "vazio".
  if (isPending) {
    return { status: "loading", effectiveReady: false, preparing: true };
  }

  const effectiveReady = true;
  if (isError) return { status: "error", effectiveReady, preparing: false };
  if (degraded) return { status: "degraded", effectiveReady, preparing: false };
  if (activeCount > 0) return { status: "ready", effectiveReady, preparing: false };
  return { status: "empty", effectiveReady, preparing: false };
}
