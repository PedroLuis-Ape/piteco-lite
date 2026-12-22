import { describe, expect, it } from "vitest";
import { TOUR_STORAGE_KEY, createTourStore, parseTourState, pendingSteps, tourListStatus, type TourStorageLike } from "./tourStore";

function memoryStorage(initial?: string): TourStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(TOUR_STORAGE_KEY, initial);
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

const tour = (version: number, sinces: number[] = [1, 1, 1]) => ({ id: "t", version, steps: sinces.map((since, index) => ({ id: `s${index}`, since })) });

describe("tour store", () => {
  it("starts empty, with the automatic tours off, and persists completed and skipped tours with their version", () => {
    const storage = memoryStorage();
    const store = createTourStore(storage, () => 123);
    expect(store.getState()).toEqual({ schema: 1, disabled: true, tours: {} });
    store.finish("home", 2, "completed");
    store.finish("library", 1, "skipped");
    const reloaded = createTourStore(storage);
    expect(reloaded.getState().tours).toEqual({
      home: { status: "completed", version: 2, at: 123 },
      library: { status: "skipped", version: 1, at: 123 },
    });
  });

  it("persists the automatic switch and notifies listeners", () => {
    const storage = memoryStorage();
    const store = createTourStore(storage);
    let calls = 0;
    const off = store.subscribe(() => { calls += 1; });
    store.setDisabled(false);
    store.setDisabled(false);
    expect(calls).toBe(1);
    expect(createTourStore(storage).getState().disabled).toBe(false);
    off();
    store.setDisabled(true);
    expect(calls).toBe(1);
    expect(createTourStore(storage).getState().disabled).toBe(true);
  });

  it("keeps the choice stored by an earlier version", () => {
    expect(parseTourState(JSON.stringify({ schema: 1, disabled: false, tours: {} })).disabled).toBe(false);
    expect(parseTourState(JSON.stringify({ schema: 1, disabled: true, tours: {} })).disabled).toBe(true);
  });

  it("resets one tour or all of them, keeping the switch", () => {
    const store = createTourStore(memoryStorage());
    store.finish("a", 1, "completed");
    store.finish("b", 1, "skipped");
    store.setDisabled(true);
    store.reset("a");
    expect(Object.keys(store.getState().tours)).toEqual(["b"]);
    store.resetAll();
    expect(store.getState().tours).toEqual({});
    expect(store.getState().disabled).toBe(true);
  });

  it("survives blocked or broken storage", () => {
    const throwing: TourStorageLike = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    const store = createTourStore(throwing);
    expect(() => store.finish("a", 1, "completed")).not.toThrow();
    expect(store.getState().tours.a?.status).toBe("completed");
    expect(createTourStore(null).getState().tours).toEqual({});
  });

  it("ignores corrupt data", () => {
    expect(parseTourState("not json").tours).toEqual({});
    expect(parseTourState(JSON.stringify({ tours: { a: { status: "weird", version: 1 }, b: { status: "completed", version: "x" } }, disabled: "yes" }))).toEqual({
      schema: 1,
      disabled: true,
      tours: { b: { status: "completed", version: 1, at: 0 } },
    });
  });
});

describe("pending steps and versions", () => {
  it("shows every step of a tour never seen", () => {
    expect(pendingSteps(parseTourState(null), tour(1))).toHaveLength(3);
  });

  it("never repeats a completed tour of the same version", () => {
    const store = createTourStore(memoryStorage());
    store.finish("t", 1, "completed");
    expect(pendingSteps(store.getState(), tour(1))).toEqual([]);
    expect(tourListStatus(store.getState(), tour(1))).toBe("completed");
  });

  it("after a version bump shows only the new steps to who completed the old version", () => {
    const store = createTourStore(memoryStorage());
    store.finish("t", 1, "completed");
    const next = tour(2, [1, 1, 2]);
    expect(pendingSteps(store.getState(), next).map((step) => step.id)).toEqual(["s2"]);
    expect(tourListStatus(store.getState(), next)).toBe("updated");
    store.finish("t", 2, "completed");
    expect(pendingSteps(store.getState(), next)).toEqual([]);
  });

  it("a bump without new steps shows nothing", () => {
    const store = createTourStore(memoryStorage());
    store.finish("t", 1, "completed");
    expect(pendingSteps(store.getState(), tour(2))).toEqual([]);
  });

  it("a skipped tour stays skipped after a bump (only Ver de novo starts it)", () => {
    const store = createTourStore(memoryStorage());
    store.finish("t", 1, "skipped");
    expect(pendingSteps(store.getState(), tour(2, [1, 1, 2]))).toEqual([]);
    expect(tourListStatus(store.getState(), tour(2, [1, 1, 2]))).toBe("skipped");
  });

  it("a reset tour is new again", () => {
    const store = createTourStore(memoryStorage());
    store.finish("t", 1, "completed");
    store.reset("t");
    expect(tourListStatus(store.getState(), tour(1))).toBe("new");
    expect(pendingSteps(store.getState(), tour(1))).toHaveLength(3);
  });
});
