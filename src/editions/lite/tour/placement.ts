/**
 * Where the tour bubble goes. Pure geometry, no DOM: the overlay measures the target and the bubble and asks here.
 *
 * Rules: the bubble never leaves the viewport (12 px margin on every side), prefers the side the step asks for,
 * flips to the opposite side (then the others) when it does not fit, shifts along the edge to stay inside, and on
 * narrow screens (phones) falls back to a sheet pinned to the bottom (or the top, when the target is low) when no
 * side has room.
 */
import type { TourSide } from "./types";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type PlacementSide = TourSide | "center" | "sheet-top" | "sheet-bottom";

export interface Placement {
  left: number;
  top: number;
  width: number;
  side: PlacementSide;
  /** Offset of the little arrow along the bubble edge facing the target; null when there is no arrow. */
  arrow: number | null;
}

export const TOUR_MARGIN = 12;
export const TOUR_GAP = 12;
export const TOUR_MAX_WIDTH = 352; // 22rem
export const TOUR_HIGHLIGHT_PAD = 6;
export const PHONE_MAX_WIDTH = 640;
const ARROW_INSET = 20;

/** Bubble width: min(22rem, 100vw - 24px). */
export function bubbleWidth(viewportWidth: number): number {
  return Math.max(0, Math.min(TOUR_MAX_WIDTH, viewportWidth - TOUR_MARGIN * 2));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function padBox(box: Box, pad: number): Box {
  return { left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
}

const OPPOSITE: Record<TourSide, TourSide> = { top: "bottom", bottom: "top", left: "right", right: "left" };

function sideOrder(preferred: TourSide, phone: boolean): TourSide[] {
  const order: TourSide[] = [preferred, OPPOSITE[preferred]];
  const perpendicular: TourSide[] = preferred === "top" || preferred === "bottom" ? ["right", "left"] : ["bottom", "top"];
  for (const side of perpendicular) order.push(side);
  // On a phone the sides leave a sliver: only above or below the target are worth trying.
  return phone ? order.filter((side) => side === "top" || side === "bottom") : order;
}

export interface PlacementInput {
  /** The highlighted element (viewport coordinates). Null for a centered bubble. */
  target: Box | null;
  /** Bubble size measured at the width given by `bubbleWidth`. */
  bubble: Size;
  viewport: Size;
  preferred?: TourSide;
}

export function computePlacement({ target, bubble, viewport, preferred = "bottom" }: PlacementInput): Placement {
  const width = Math.min(bubble.width, bubbleWidth(viewport.width));
  const height = Math.min(bubble.height, Math.max(0, viewport.height - TOUR_MARGIN * 2));
  const maxLeft = viewport.width - TOUR_MARGIN - width;
  const maxTop = viewport.height - TOUR_MARGIN - height;
  const phone = viewport.width <= PHONE_MAX_WIDTH;

  if (!target) {
    return { left: clamp((viewport.width - width) / 2, TOUR_MARGIN, maxLeft), top: clamp((viewport.height - height) / 2, TOUR_MARGIN, maxTop), width, side: "center", arrow: null };
  }

  const hole = padBox(target, TOUR_HIGHLIGHT_PAD);
  const space: Record<TourSide, number> = {
    top: hole.top - TOUR_MARGIN,
    bottom: viewport.height - TOUR_MARGIN - (hole.top + hole.height),
    left: hole.left - TOUR_MARGIN,
    right: viewport.width - TOUR_MARGIN - (hole.left + hole.width),
  };
  const centerX = hole.left + hole.width / 2;
  const centerY = hole.top + hole.height / 2;

  for (const side of sideOrder(preferred, phone)) {
    const vertical = side === "top" || side === "bottom";
    const needed = (vertical ? height : width) + TOUR_GAP;
    if (space[side] < needed) continue;
    if (vertical) {
      const left = clamp(centerX - width / 2, TOUR_MARGIN, maxLeft);
      const top = side === "bottom" ? hole.top + hole.height + TOUR_GAP : hole.top - TOUR_GAP - height;
      return { left, top, width, side, arrow: clamp(centerX - left, ARROW_INSET, width - ARROW_INSET) };
    }
    const top = clamp(centerY - height / 2, TOUR_MARGIN, maxTop);
    const left = side === "right" ? hole.left + hole.width + TOUR_GAP : hole.left - TOUR_GAP - width;
    return { left, top, width, side, arrow: clamp(centerY - top, ARROW_INSET, height - ARROW_INSET) };
  }

  // No side has room (a tall target, a tiny screen): a sheet on the side with more room, overlapping as little as possible.
  const targetLow = space.top <= space.bottom;
  const left = clamp((viewport.width - width) / 2, TOUR_MARGIN, maxLeft);
  return targetLow
    ? { left, top: maxTop, width, side: "sheet-bottom", arrow: null }
    : { left, top: TOUR_MARGIN, width, side: "sheet-top", arrow: null };
}

/** The bubble box of a placement, for tests and overlap checks. */
export function placementBox(placement: Placement, height: number): Box {
  return { left: placement.left, top: placement.top, width: placement.width, height };
}
