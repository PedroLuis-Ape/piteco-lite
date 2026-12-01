import { useCallback } from "react";
import { useNavigate, type NavigateFunction } from "react-router-dom";

/**
 * Retorno seguro compartilhado.
 *
 * `navigate(-1)` sozinho assume que sempre existe histórico interno. Em acesso
 * direto por URL, link externo, PWA recém-aberto ou nova aba o índice do
 * histórico é 0 e o botão "Voltar" empurra o usuário para fora do app.
 *
 * A política é: usar o histórico apenas quando ele existe dentro da aplicação;
 * caso contrário ir para um destino conhecido do contexto da tela.
 */
export type SafeBackDecision =
  | { kind: "history" }
  | { kind: "route"; to: string };

export const SAFE_BACK_DEFAULT_FALLBACK = "/dashboard";

/** Índice do histórico do React Router. `0` significa "primeira entrada". */
export function inAppHistoryIndex(): number {
  if (typeof window === "undefined") return 0;
  const raw = (window.history.state as { idx?: unknown } | null)?.idx;
  const idx = Number(raw ?? 0);
  return Number.isFinite(idx) && idx > 0 ? idx : 0;
}

export function hasInAppHistory(): boolean {
  return inAppHistoryIndex() > 0;
}

export function decideSafeBack(
  fallback: string,
  hasHistory: boolean = hasInAppHistory(),
): SafeBackDecision {
  if (hasHistory) return { kind: "history" };
  return { kind: "route", to: fallback || SAFE_BACK_DEFAULT_FALLBACK };
}

/**
 * Executa a decisão em um `navigate` qualquer. Extraído para permitir testar a
 * política sem montar componente.
 */
export function runSafeBack(
  navigate: NavigateFunction,
  fallback: string,
  hasHistory: boolean = hasInAppHistory(),
): void {
  const decision = decideSafeBack(fallback, hasHistory);
  if (decision.kind === "history") {
    navigate(-1);
    return;
  }
  navigate(decision.to, { replace: true });
}

/** Hook de conveniência para telas que conhecem o destino de fallback. */
export function useSafeBack(fallback: string): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    runSafeBack(navigate, fallback);
  }, [fallback, navigate]);
}
