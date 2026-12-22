/**
 * Local memory of the tours: which were completed or skipped (with the version the student saw) and whether the
 * automatic tours are off. One localStorage key, read and written inside try/catch: blocked storage (a private
 * window, a full disk) only means the tours may show again, never an error.
 */
import type { TourListStatus, TourRecord, TourStatus, TourStoreState } from "./types";

export const TOUR_STORAGE_KEY = "piteco-lite:tours:v1";

export interface TourStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Tours are offered, not imposed: the automatic ones start off, and what a student already chose is kept. */
export function emptyTourState(): TourStoreState {
  return { schema: 1, disabled: true, tours: {} };
}

function defaultStorage(): TourStorageLike | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function parseTourState(raw: string | null): TourStoreState {
  if (!raw) return emptyTourState();
  try {
    const parsed = JSON.parse(raw) as Partial<TourStoreState> | null;
    if (!parsed || typeof parsed !== "object") return emptyTourState();
    const tours: Record<string, TourRecord> = {};
    if (parsed.tours && typeof parsed.tours === "object") {
      for (const [id, value] of Object.entries(parsed.tours)) {
        const record = value as Partial<TourRecord> | null;
        if (!record || (record.status !== "completed" && record.status !== "skipped")) continue;
        const version = Number(record.version);
        tours[id] = {
          status: record.status,
          version: Number.isFinite(version) && version >= 1 ? Math.floor(version) : 1,
          at: Number(record.at) || 0,
        };
      }
    }
    return { schema: 1, disabled: parsed.disabled !== false, tours };
  } catch {
    return emptyTourState();
  }
}

export interface TourStore {
  getState(): TourStoreState;
  subscribe(listener: () => void): () => void;
  /** Records the end of a tour. `completed` only when the student reached the last step. */
  finish(id: string, version: number, status: TourStatus): void;
  setDisabled(disabled: boolean): void;
  reset(id: string): void;
  resetAll(): void;
}

export function createTourStore(storage: TourStorageLike | null = defaultStorage(), now: () => number = Date.now): TourStore {
  let read: string | null = null;
  try {
    read = storage?.getItem(TOUR_STORAGE_KEY) ?? null;
  } catch {
    read = null;
  }
  let state = parseTourState(read);
  const listeners = new Set<() => void>();

  const commit = (next: TourStoreState) => {
    state = next;
    try {
      storage?.setItem(TOUR_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Blocked storage: the memory of this run still works.
    }
    listeners.forEach((listener) => listener());
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    finish(id, version, status) {
      commit({ ...state, tours: { ...state.tours, [id]: { status, version, at: now() } } });
    },
    setDisabled(disabled) {
      if (state.disabled !== disabled) commit({ ...state, disabled });
    },
    reset(id) {
      if (!(id in state.tours)) return;
      const tours = { ...state.tours };
      delete tours[id];
      commit({ ...state, tours });
    },
    resetAll() {
      commit({ ...state, tours: {} });
    },
  };
}

interface Versioned<T> {
  id: string;
  version: number;
  steps: readonly T[];
}

/**
 * The steps of a tour that still have to be shown, in order.
 *
 * - Never seen: all of them.
 * - Completed an older version: only the steps with `since` above that version (the new content).
 * - Completed the current version: none.
 * - Skipped (any version): none. A skip is a choice and an update does not undo it; "Ver de novo" in Ajustes starts
 *   the tour on purpose.
 */
export function pendingSteps<T extends { since?: number }>(state: TourStoreState, tour: Versioned<T>): T[] {
  const record = state.tours[tour.id];
  if (!record) return [...tour.steps];
  if (record.status === "skipped") return [];
  return tour.steps.filter((step) => (step.since ?? 1) > record.version && (step.since ?? 1) <= tour.version);
}

export function tourListStatus<T extends { since?: number }>(state: TourStoreState, tour: Versioned<T>): TourListStatus {
  const record = state.tours[tour.id];
  if (!record) return "new";
  if (record.status === "skipped") return "skipped";
  return pendingSteps(state, tour).length > 0 ? "updated" : "completed";
}
