/**
 * Guard de dismiss do Glossario mobile.
 *
 * PROBLEMA: no toque, o Radix (Dialog modal) adia o "click fora" para o evento
 * `click` (`deferPointerDownOutside`). Quando o dismiss finalmente acontece, o
 * React JA entregou aquele mesmo `click` ao card atras — porque o overlay vive
 * em um portal e o React propaga eventos pela arvore React. Resultado: fechar o
 * glossario virava o card / iniciava interacao com o jogo.
 *
 * SOLUCAO: o dismiss e fechado no proprio `pointerdown` (ver InteractiveText) e
 * este guard, armado nesse instante, consome o restante da MESMA interacao:
 * pointerup, touchend, mouseup, touchmove, contextmenu e, principalmente, o
 * `click`. Ele se libera no fim da sequencia.
 */

export const GLOSSARY_DISMISS_GUARD_ATTR = "glossaryDismissGuard";

type GuardEvent = {
  preventDefault?: () => void;
  stopPropagation?: () => void;
};

type GuardListener = (event: GuardEvent) => void;
type GuardListenerOptions = boolean | { capture?: boolean; passive?: boolean };

export interface GlossaryGuardDocument {
  addEventListener(type: string, listener: GuardListener, options?: GuardListenerOptions): void;
  removeEventListener(type: string, listener: GuardListener, options?: GuardListenerOptions): void;
  documentElement: { dataset: Record<string, string | undefined> };
}

/**
 * No Chrome, `touchmove` no document e passivo por padrao: sem `passive: false`
 * o scroll iniciado no backdrop vaza para a pagina atras.
 */
const TOUCH_MOVE_OPTIONS = { capture: true, passive: false } as const;

let activeRelease: (() => void) | null = null;

export function isGlossaryDismissGuardActive(doc: GlossaryGuardDocument | null | undefined): boolean {
  return doc?.documentElement?.dataset?.[GLOSSARY_DISMISS_GUARD_ATTR] === "1";
}

/**
 * Arma o guard para a interacao de dismiss que acabou de comecar.
 * Idempotente: armar de novo substitui o guard anterior em vez de empilhar.
 */
export function armGlossaryDismissGuard(doc: GlossaryGuardDocument | null | undefined): void {
  if (!doc?.documentElement?.dataset) return;
  activeRelease?.();

  const swallow = (event: GuardEvent) => {
    event.preventDefault?.();
    event.stopPropagation?.();
  };

  const release = () => {
    if (activeRelease !== release) return;
    doc.removeEventListener("pointerup", swallow, true);
    doc.removeEventListener("pointercancel", swallow, true);
    doc.removeEventListener("mouseup", swallow, true);
    doc.removeEventListener("touchend", swallow, true);
    doc.removeEventListener("touchmove", swallow, TOUCH_MOVE_OPTIONS);
    doc.removeEventListener("contextmenu", swallow, true);
    doc.removeEventListener("click", swallowClick, true);
    doc.removeEventListener("pointerdown", releaseOnNewInteraction, true);
    doc.removeEventListener("keydown", releaseOnNewInteraction, true);
    delete doc.documentElement.dataset[GLOSSARY_DISMISS_GUARD_ATTR];
    activeRelease = null;
  };

  // O `click` e o evento que o React converte em `onClick` no card atras:
  // consumimos e liberamos no mesmo instante (fim da interacao de dismiss).
  const swallowClick = (event: GuardEvent) => {
    swallow(event);
    release();
  };

  // Nova interacao comeca: o guard da anterior nao pertence mais a esta
  // sequencia. Liberamos sem consumir o toque, para nao "comer" o primeiro tap
  // do usuario depois de fechar o glossario.
  const releaseOnNewInteraction = () => {
    release();
  };

  doc.documentElement.dataset[GLOSSARY_DISMISS_GUARD_ATTR] = "1";
  doc.addEventListener("pointerup", swallow, true);
  doc.addEventListener("pointercancel", swallow, true);
  doc.addEventListener("mouseup", swallow, true);
  doc.addEventListener("touchend", swallow, true);
  doc.addEventListener("touchmove", swallow, TOUCH_MOVE_OPTIONS);
  doc.addEventListener("contextmenu", swallow, true);
  doc.addEventListener("click", swallowClick, true);
  doc.addEventListener("pointerdown", releaseOnNewInteraction, true);
  // Um toque cancelado não gera `click`: sem isto, o Enter seguinte num botão era engolido.
  doc.addEventListener("keydown", releaseOnNewInteraction, true);
  activeRelease = release;
}

/** Somente para testes: limpa o estado do modulo entre cenarios. */
export function resetGlossaryDismissGuardForTests(): void {
  activeRelease?.();
  activeRelease = null;
}
