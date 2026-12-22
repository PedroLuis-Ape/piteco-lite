/**
 * Which tours may start by themselves. Pure rules, tested without a screen.
 */
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { pendingSteps } from "./tourStore";
import type { TourDefinition, TourStep, TourStoreState } from "./types";

export interface RouteInfo {
  pathname: string;
  search: string;
  hash: string;
}

/** The steps of a tour that apply right now: left out when their `when` says no (or throws). */
export function applicableSteps(steps: readonly TourStep[]): TourStep[] {
  return steps.filter((step) => {
    if (!step.when) return true;
    try {
      return step.when();
    } catch {
      return false;
    }
  });
}

/** The steps an automatic start would show: the pending ones (see pendingSteps) that apply right now. */
export function autoSteps(state: TourStoreState, tour: TourDefinition): TourStep[] {
  return applicableSteps(pendingSteps(state, tour));
}

/** Whether the tour may start by itself on this screen. */
export function canAutoStart(tour: TourDefinition, route: RouteInfo, state: TourStoreState): boolean {
  if (state.disabled || tour.onRequest) return false;
  const practiceRoute = isActiveStudyPath(route.pathname);
  // A running practice only gets its own in-practice tour; every other tour waits for a calm screen.
  if (practiceRoute !== (tour.practice === true)) return false;
  if (!tour.match(route.pathname, route.search, route.hash)) return false;
  return autoSteps(state, tour).length > 0;
}

/** The tours that may start by themselves on this screen, in registry order. */
export function autoCandidates(tours: readonly TourDefinition[], route: RouteInfo, state: TourStoreState): TourDefinition[] {
  return tours.filter((tour) => canAutoStart(tour, route, state));
}
