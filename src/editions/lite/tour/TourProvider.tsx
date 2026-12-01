/**
 * The engine of the Piteco Lite guided tours: one provider, one hook (`useTour`), one overlay.
 *
 * Mount it inside the router (LiteShellInner does). It
 *  - starts the first pending tour of the screen by itself, a moment after the screen opens (waiting up to ~4 s for
 *    the first target, skipping steps whose target is missing or hidden, and never marking a tour done if none of
 *    its steps could be shown);
 *  - starts a tour on request (`start(id)`, used by Ajustes > Tutoriais), opening its screen first when needed;
 *  - remembers what finished or was skipped (tourStore.ts) and never repeats a finished tour by itself;
 *  - closes the tour when the route changes, and never blocks navigation: a tap outside or Escape closes it.
 *
 * It also keeps the Personal app's old centered onboarding from opening on top of the Lite tours.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useOptionalHelp } from "@/features/help/HelpProvider";
import { applicableSteps, autoCandidates, autoSteps, canAutoStart, type RouteInfo } from "./eligibility";
import { resolveTarget } from "./dom";
import { TourOverlay } from "./TourOverlay";
import { TOURS, getTour } from "./tours";
import { createTourStore, tourListStatus, type TourStore } from "./tourStore";
import type { TourDefinition, TourListStatus, TourStep, TourStoreState } from "./types";

const FIRST_TARGET_WAIT_MS = 4000;
const POLL_MS = 150;
const DEFAULT_DELAY_MS = 350;

interface ActiveTour {
  tour: TourDefinition;
  /** The steps that can be shown (their target was on the screen when the tour started). */
  steps: TourStep[];
  index: number;
  /** Started by the student (Ver de novo): the result is not recorded unless the tour reaches its last step. */
  manual: boolean;
}

export interface TourApi {
  tours: readonly TourDefinition[];
  state: TourStoreState;
  activeTourId: string | null;
  /** The automatic tours switch (the opposite of "Não mostrar novamente"). */
  autoEnabled: boolean;
  /** Starts a tour now; opens its screen first if needed. Resolves false when there is nothing to show it on. */
  start: (id: string) => Promise<boolean>;
  /** Closes the tour that is open, without recording anything. */
  stop: () => void;
  /** Makes one tour new again. */
  reset: (id: string) => void;
  /** Makes every tour new again. */
  resetAll: () => void;
  setAutoEnabled: (enabled: boolean) => void;
  statusOf: (id: string) => TourListStatus;
}

const TourContext = createContext<TourApi | null>(null);

export function useTour(): TourApi {
  const api = useContext(TourContext);
  if (!api) throw new Error("useTour must be used inside TourProvider");
  return api;
}

/** For screens that may also render outside the Lite shell (tests, the Personal build): null instead of throwing. */
export function useOptionalTour(): TourApi | null {
  return useContext(TourContext);
}

function modalDialogOpen(): Element | null {
  return Array.from(document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'))[0] ?? null;
}

/** With a dialog open only its own content can be shown; without one, nothing inside a (closing) dialog. */
function targetAllowed(element: Element): boolean {
  const dialog = modalDialogOpen();
  return dialog ? dialog.contains(element) : !element.closest('[role="dialog"], [role="alertdialog"]');
}

/** The steps that can be shown right now. A step with no target (a centered note) always can. */
function playableSteps(steps: readonly TourStep[]): TourStep[] {
  return steps.filter((step) => {
    if (step.target === undefined) return true;
    const element = resolveTarget(step.target);
    return element !== null && targetAllowed(element);
  });
}

export function TourProvider({ children, store: injectedStore }: { children: ReactNode; store?: TourStore }) {
  const location = useLocation();
  const navigate = useNavigate();
  const help = useOptionalHelp();
  const store = useMemo(() => injectedStore ?? createTourStore(), [injectedStore]);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [active, setActive] = useState<ActiveTour | null>(null);
  const activeRef = useRef<ActiveTour | null>(null);
  activeRef.current = active;
  const forcedRef = useRef<string | null>(null);
  const routeKey = `${location.pathname}${location.search}${location.hash}`;
  const routeRef = useRef<RouteInfo>({ pathname: location.pathname, search: location.search, hash: location.hash });
  routeRef.current = { pathname: location.pathname, search: location.search, hash: location.hash };

  // In the Lite the contextual tours replace the Personal app's centered onboarding: mark it done before it opens
  // (children's effects run before HelpProvider's own, and the key changes with the user id).
  const completeOnboarding = help?.completeOnboarding;
  useEffect(() => {
    completeOnboarding?.();
  }, [completeOnboarding]);

  const close = useCallback(() => setActive(null), []);

  const begin = useCallback((tour: TourDefinition, steps: TourStep[], manual: boolean): boolean => {
    const playable = playableSteps(steps);
    if (playable.length === 0) return false;
    setActive({ tour, steps: playable, index: 0, manual });
    return true;
  }, []);

  // A tour belongs to the screen it opened on: leaving the screen closes it without recording anything.
  const lastRoute = useRef(routeKey);
  useEffect(() => {
    if (lastRoute.current === routeKey) return;
    lastRoute.current = routeKey;
    setActive(null);
  }, [routeKey]);

  // The first pending tour of a screen starts by itself, once per visit. A tour asked for by the student goes first.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const route = routeRef.current;
    const forcedId = forcedRef.current;
    forcedRef.current = null;
    const forced = forcedId ? getTour(forcedId) : undefined;

    const candidates = forced
      ? [forced]
      : autoCandidates(TOURS.filter((tour) => !tour.watch), route, store.getState());
    if (candidates.length === 0) return undefined;

    const stepsFor = (tour: TourDefinition): TourStep[] => (forced ? applicableSteps(tour.steps) : autoSteps(store.getState(), tour));

    const attempt = (index: number, deadline: number) => {
      if (cancelled) return;
      const tour = candidates[index];
      const steps = stepsFor(tour);
      const ready = tour.ready ? tour.ready() : true;
      const first = steps[0];
      const firstThere = first && (first.target === undefined || (() => { const el = resolveTarget(first.target); return !!el && targetAllowed(el); })());
      if (ready && firstThere && !activeRef.current) {
        if (begin(tour, steps, forced !== undefined)) return;
      }
      if (performance.now() < deadline) {
        timer = window.setTimeout(() => attempt(index, deadline), POLL_MS);
        return;
      }
      // The first target never came: show whichever steps are there, else try the next tour of the screen.
      if (ready && !activeRef.current && begin(tour, steps, forced !== undefined)) return;
      if (index + 1 < candidates.length) attempt(index + 1, 0);
    };

    const delay = candidates[0].delayMs ?? DEFAULT_DELAY_MS;
    timer = window.setTimeout(() => attempt(0, performance.now() + FIRST_TARGET_WAIT_MS), delay);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  // Once per navigation; `state` is read from the store at the time, so a finished tour is not re-evaluated here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, store, begin]);

  // A tour whose target shows up later (a dialog) is watched while its screen is open and nothing else is showing.
  useEffect(() => {
    const watched = TOURS.filter((tour) => tour.watch);
    if (watched.length === 0 || active) return undefined;
    let scheduled: number | undefined;
    const check = () => {
      scheduled = undefined;
      if (activeRef.current) return;
      const current = store.getState();
      const route = routeRef.current;
      for (const tour of watched) {
        if (!canAutoStart(tour, route, current)) continue;
        const steps = autoSteps(current, tour);
        const first = steps[0];
        const element = first?.target === undefined ? null : resolveTarget(first.target);
        if (element && targetAllowed(element) && (tour.ready?.() ?? true) && begin(tour, steps, false)) return;
      }
    };
    const schedule = () => {
      if (scheduled === undefined) scheduled = window.setTimeout(check, 400);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    schedule();
    return () => {
      observer.disconnect();
      if (scheduled !== undefined) window.clearTimeout(scheduled);
    };
  }, [active, routeKey, state.disabled, state.tours, store, begin]);

  const finish = useCallback((status: "completed" | "skipped") => {
    const current = activeRef.current;
    if (!current) return;
    // A tour started on purpose records only a finished run; skipping it leaves what the student had before.
    if (status === "completed" || !current.manual) store.finish(current.tour.id, current.tour.version, status);
    setActive(null);
  }, [store]);

  const next = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    if (current.index >= current.steps.length - 1) finish("completed");
    else setActive({ ...current, index: current.index + 1 });
  }, [finish]);

  const prev = useCallback(() => {
    const current = activeRef.current;
    if (!current || current.index === 0) return;
    setActive({ ...current, index: current.index - 1 });
  }, []);

  const never = useCallback(() => {
    store.setDisabled(true);
    finish("skipped");
  }, [finish, store]);

  // The target stayed away (the dialog closed, the list emptied): move on to the next step that is there, else end
  // the tour without recording it, so it can come back.
  const targetLost = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    const remaining = current.steps.slice(current.index + 1);
    const nextIndex = remaining.findIndex((step) => step.target === undefined || resolveTarget(step.target) !== null);
    if (nextIndex === -1) setActive(null);
    else setActive({ ...current, index: current.index + 1 + nextIndex });
  }, []);

  const start = useCallback(async (id: string): Promise<boolean> => {
    const tour = getTour(id);
    if (!tour) return false;
    const route = routeRef.current;
    if (tour.match(route.pathname, route.search, route.hash)) {
      setActive(null);
      if (begin(tour, applicableSteps(tour.steps), true)) return true;
    }
    let path: string | null = null;
    try {
      path = typeof tour.startPath === "function" ? await tour.startPath() : tour.startPath ?? null;
    } catch {
      path = null;
    }
    // Nothing to show it on, or already there and the target is not there (a dialog that is closed): the caller says why.
    if (!path || path === `${route.pathname}${route.search}${route.hash}`) return false;
    forcedRef.current = id;
    setActive(null);
    navigate(path);
    return true;
  }, [begin, navigate]);

  const api = useMemo<TourApi>(() => ({
    tours: TOURS,
    state,
    activeTourId: active?.tour.id ?? null,
    autoEnabled: !state.disabled,
    start,
    stop: close,
    reset: (id) => store.reset(id),
    resetAll: () => store.resetAll(),
    setAutoEnabled: (enabled) => store.setDisabled(!enabled),
    statusOf: (id) => {
      const tour = getTour(id);
      return tour ? tourListStatus(state, tour) : "new";
    },
  }), [active?.tour.id, close, start, state, store]);

  const step = active?.steps[active.index];
  return (
    <TourContext.Provider value={api}>
      {children}
      {active && step && (
        <TourOverlay
          key={active.tour.id}
          step={step}
          tourTitle={active.tour.title}
          docs={active.tour.docs}
          stepIndex={active.index}
          stepCount={active.steps.length}
          onPrev={prev}
          onNext={next}
          onSkip={() => finish("skipped")}
          onNever={never}
          onTargetLost={targetLost}
        />
      )}
    </TourContext.Provider>
  );
}
