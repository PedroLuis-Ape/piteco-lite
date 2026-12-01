export type HorizontalStudySwipeAction = "next" | "previous" | null;

export interface HorizontalStudySwipeMetrics {
  dx: number;
  dy: number;
  elapsedMs: number;
  canGoNext: boolean;
  canGoPrevious: boolean;
}

/**
 * Shared horizontal swipe resolver for Study surfaces.
 *
 * Keep this gesture classifier independent from card/layer semantics:
 * callers decide whether "next/previous" means another layer or should be
 * delegated to the current game mode.
 */
export function resolveHorizontalStudySwipe({
  dx,
  dy,
  elapsedMs,
  canGoNext,
  canGoPrevious,
}: HorizontalStudySwipeMetrics): HorizontalStudySwipeAction {
  const horizontalDistance = Math.abs(dx);
  const verticalDistance = Math.abs(dy);
  const velocity = horizontalDistance / Math.max(elapsedMs, 1);
  const committed =
    horizontalDistance >= 64 ||
    (horizontalDistance >= 38 && velocity >= 0.45);

  if (!committed || verticalDistance > Math.max(80, horizontalDistance * 0.85)) {
    return null;
  }

  if (dx < 0 && canGoNext) return "next";
  if (dx > 0 && canGoPrevious) return "previous";
  return null;
}

export function shouldConsumeSwipeForLayer(
  action: Exclude<HorizontalStudySwipeAction, null>,
  layerIndex: number,
  layerCount: number,
): boolean {
  if (layerCount <= 1) return false;
  if (action === "next") return layerIndex < layerCount - 1;
  return layerIndex > 0;
}
