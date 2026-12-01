/**
 * Contrato do slot de ferramentas do card.
 *
 * O menu de ferramentas era posicionado procurando `.max-w-2xl` com `closest()`.
 * Isso dependia de uma classe utilitária de layout: qualquer ajuste visual na
 * casca do modo quebrava o posicionamento silenciosamente. Agora a casca expõe
 * um atributo explícito e a busca usa esse contrato; a classe fica apenas como
 * compatibilidade para telas que ainda não foram migradas.
 */

export const STUDY_TOOLS_HOST_ATTRIBUTE = "data-study-tools-host";
export const STUDY_TOOLS_HOST_SELECTOR = `[${STUDY_TOOLS_HOST_ATTRIBUTE}='true']`;

const LEGACY_HOST_SELECTOR = ".max-w-2xl";

export function resolveStudyToolsHostElement(anchor: Element | null): HTMLElement | null {
  if (!anchor) return null;
  const stable = anchor.closest<HTMLElement>(STUDY_TOOLS_HOST_SELECTOR);
  if (stable) return stable;
  return anchor.closest<HTMLElement>(LEGACY_HOST_SELECTOR);
}

/**
 * Mesma política, mas descendo a árvore: usado por painéis que hospedam o slot
 * dentro de um layout já resolvido (ex.: painel de explicação no desktop).
 */
export function findStudyToolsHostIn(root: ParentNode | null | undefined): HTMLElement | null {
  if (!root || typeof root.querySelector !== "function") return null;
  return root.querySelector<HTMLElement>(STUDY_TOOLS_HOST_SELECTOR)
    ?? root.querySelector<HTMLElement>(LEGACY_HOST_SELECTOR);
}
