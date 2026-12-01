/**
 * Types of the Piteco Lite guided tours.
 *
 * A tour is data: an id, a version, the screen where it belongs and a list of steps. The engine (TourProvider,
 * TourOverlay) is generic; adding a tour never touches the engine. See tours.ts.
 */

export type TourSide = "top" | "bottom" | "left" | "right";

/** Where a step points: CSS selectors tried in order (first visible match wins), or a function that finds the element. */
export type TourTarget = string | readonly string[] | (() => Element | null);

export interface TourStep {
  /** Stable inside the tour. Used for keys and tests. */
  id: string;
  /** What to highlight. Omit it for a centered bubble with no highlight (a welcome or a closing note). */
  target?: TourTarget;
  /** Short title (plain language, no technical words). */
  title: string;
  /** One or two short sentences. The registry test caps it at 220 characters. */
  body: string;
  /** Preferred side of the bubble. The engine flips it when there is no room. */
  placement?: TourSide;
  /** Page of the public docs for this step, relative to `docs/` (for example "biblioteca.md"). */
  docs?: string;
  /**
   * The tour version in which this step appeared (default 1). A student who finished version N sees again only
   * the steps with `since > N` when the tour's `version` goes above N.
   */
  since?: number;
  /** Extra condition (for example "only when the list is empty"). A step whose `when` is false is left out. */
  when?: () => boolean;
}

export interface TourDefinition {
  /** Unique and permanent. Renaming it makes every student see the tour again; bump `version` instead. */
  id: string;
  /** Name shown in Ajustes > Tutoriais. */
  title: string;
  /** One line shown under the name in Ajustes > Tutoriais. */
  description: string;
  /** Current version. Must be at least the highest `since` of its steps. Starts at 1. */
  version: number;
  /** Whether the tour belongs to the given screen. */
  match: (pathname: string, search: string, hash: string) => boolean;
  steps: readonly TourStep[];
  /**
   * Screen to open when the student asks to see it again from Ajustes. A string, or a function (may be async) that
   * finds a screen that has what the tour needs (a list, for example). `null` means "nothing to open yet".
   */
  startPath?: string | (() => string | null | Promise<string | null>);
  /** Short text shown in Ajustes when `startPath` finds nothing ("Crie uma lista primeiro"). */
  needs?: string;
  /** In-practice tour: the only kind allowed on a running study screen. Never starts before the card is ready. */
  practice?: boolean;
  /** Keep watching the screen after it opens, for a tour whose target appears later (a dialog). Default false. */
  watch?: boolean;
  /** Page of the public docs for the whole tour, relative to `docs/`. */
  docs?: string;
  /** Pause before the first try, so the screen can draw (ms). Default 350. */
  delayMs?: number;
  /** Extra gate polled while waiting for the first target (an in-practice tour waits for a quiet moment). */
  ready?: () => boolean;
}

export type TourStatus = "completed" | "skipped";

export interface TourRecord {
  status: TourStatus;
  /** The tour version the student saw or skipped. */
  version: number;
  at: number;
}

export interface TourStoreState {
  schema: 1;
  /** "Não mostrar novamente": turns every automatic tour off. A tour started on purpose still works. */
  disabled: boolean;
  tours: Record<string, TourRecord>;
}

/** What Ajustes shows for each tour. */
export type TourListStatus = "new" | "completed" | "skipped" | "updated";
