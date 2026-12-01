/**
 * How a layered card moves on a phone (the owner, 14/11/2026): while the finger drags sideways the card follows it,
 * and when the swipe changes layer the card leaves on that side and the next layer comes in from the other side.
 * Only where a layer waits in that direction: at the first and last layer the card does not move, and the same swipe
 * goes on to the game, which changes card as before.
 */

/** Sideways travel before the drag is taken as horizontal. */
export const LAYER_AXIS_LOCK_PX = 8;
export const LAYER_OUT_MS = 150;
export const LAYER_IN_MS = 230;

/**
 * Where the card is while the finger drags: `null` while the gesture is not (yet) sideways, 0 where no layer waits
 * in that direction, and the finger's own travel where one does.
 */
export function layerDragOffset(input: { dx: number; dy: number; canNext: boolean; canPrevious: boolean }): number | null {
  const { dx, dy } = input;
  if (Math.abs(dx) < LAYER_AXIS_LOCK_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return null;
  if (dx < 0 && !input.canNext) return 0;
  if (dx > 0 && !input.canPrevious) return 0;
  return dx;
}

/** The card at `offset` px: it follows the finger and fades a little as it goes. */
export function layerDragStyle(offset: number, width: number): { transform: string; opacity: string } {
  const share = Math.min(1, Math.abs(offset) / Math.max(1, width));
  return { transform: `translate3d(${offset}px, 0, 0) rotate(${(offset / Math.max(1, width)) * 3}deg)`, opacity: String(1 - 0.35 * share) };
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function clear(node: HTMLElement) {
  node.style.transition = "";
  node.style.transform = "";
  node.style.opacity = "";
}

/** The card goes back to its place (a drag that did not change layer). */
export function settleLayerCard(node: HTMLElement | null): void {
  if (!node) return;
  if (prefersReducedMotion() || !node.style.transform) { clear(node); return; }
  node.style.transition = `transform ${LAYER_IN_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${LAYER_IN_MS}ms ease-out`;
  node.style.transform = "translate3d(0, 0, 0)";
  node.style.opacity = "1";
  window.setTimeout(() => clear(node), LAYER_IN_MS + 30);
}

/**
 * The layer changes: the card leaves on the side of the swipe, `change` swaps the layer, and the new one comes in
 * from the other side. With reduced motion it simply changes.
 */
export function animateLayerChange(node: HTMLElement | null, direction: "next" | "previous", change: () => void): void {
  if (!node || prefersReducedMotion()) {
    change();
    if (node) clear(node);
    return;
  }
  const width = node.getBoundingClientRect().width || 320;
  const away = direction === "next" ? -1 : 1;
  node.style.transition = `transform ${LAYER_OUT_MS}ms cubic-bezier(0.4, 0, 1, 1), opacity ${LAYER_OUT_MS}ms ease-in`;
  node.style.transform = `translate3d(${away * width}px, 0, 0) rotate(${away * 3}deg)`;
  node.style.opacity = "0";
  window.setTimeout(() => {
    change();
    node.style.transition = "none";
    node.style.transform = `translate3d(${-away * width * 0.6}px, 0, 0) rotate(${-away * 2}deg)`;
    node.style.opacity = "0";
    void node.getBoundingClientRect();
    window.requestAnimationFrame(() => {
      node.style.transition = `transform ${LAYER_IN_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${LAYER_IN_MS}ms ease-out`;
      node.style.transform = "translate3d(0, 0, 0)";
      node.style.opacity = "1";
      window.setTimeout(() => clear(node), LAYER_IN_MS + 30);
    });
  }, LAYER_OUT_MS);
}
