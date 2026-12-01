import type { CSSProperties } from "react";
import { flushSync } from "react-dom";
import { currentMotionTier } from "./motionTier";

/**
 * Grids and lists that rearrange (order, grid/list view): in "Motion avançado" the change runs inside a View
 * Transition, so each card glides from its old place to its new one (styles: motion-tiers.css). Any other level, or a
 * WebView without the API, applies the change at once. The state update itself is identical either way: motion is only
 * presentation, never a condition for the change.
 */
export function withLayoutTransition(update: () => void): void {
  type Transition = { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> };
  const doc = typeof document !== "undefined" ? (document as Document & { startViewTransition?: (callback: () => void) => Transition }) : null;
  // A hidden window draws no frames, and a View Transition waits for one: there the change must simply happen.
  if (!doc || currentMotionTier() !== "rich" || typeof doc.startViewTransition !== "function" || doc.visibilityState !== "visible") {
    update();
    return;
  }
  // The change runs exactly once: inside the transition, or (if no frame comes within 300 ms, e.g. a window behind
  // another) directly, with the animation skipped. Motion never holds a change back.
  let applied = false;
  const apply = () => {
    if (applied) return;
    applied = true;
    flushSync(update);
  };
  try {
    const transition = doc.startViewTransition(apply) as Transition & { skipTransition?: () => void };
    // A second change before the first ends skips the first animation (its update still runs): not an error.
    const ignore = () => undefined;
    transition?.ready?.catch(ignore);
    transition?.finished?.catch(ignore);
    transition?.updateCallbackDone?.catch(ignore);
    window.setTimeout(() => {
      if (applied) return;
      transition?.skipTransition?.();
      apply();
    }, 300);
  } catch {
    apply();
  }
}

/** The name that lets one card be followed across the change (rich only; nothing otherwise). */
export function layoutName(prefix: string, id: string): CSSProperties | undefined {
  if (currentMotionTier() !== "rich") return undefined;
  return { viewTransitionName: `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "")}` } as CSSProperties;
}
