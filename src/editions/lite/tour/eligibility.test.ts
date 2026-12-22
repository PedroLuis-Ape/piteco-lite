import { describe, expect, it } from "vitest";
import { applicableSteps, autoCandidates, canAutoStart } from "./eligibility";
import { createTourStore, type TourStorageLike } from "./tourStore";
import type { TourDefinition } from "./types";

function memoryStorage(): TourStorageLike {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: (key) => { data.delete(key); } };
}

/** The switch is off for a new student; these rules are about what happens once it is on. */
const autoStore = () => {
  const store = createTourStore(memoryStorage());
  store.setDisabled(false);
  return store;
};

const step = (id: string, since?: number) => ({ id, title: id, body: id, since });
const calm: TourDefinition = { id: "calm", title: "Calma", description: "", version: 1, match: (p) => p === "/dashboard", steps: [step("a"), step("b")] };
const practice: TourDefinition = { id: "practice", title: "Prática", description: "", version: 1, practice: true, match: (p) => /\/study$/.test(p), steps: [step("a")] };
const route = (pathname: string) => ({ pathname, search: "", hash: "" });

describe("automatic start rules", () => {
  it("starts a pending tour on its screen only", () => {
    const store = autoStore();
    expect(canAutoStart(calm, route("/dashboard"), store.getState())).toBe(true);
    expect(canAutoStart(calm, route("/folders"), store.getState())).toBe(false);
  });

  it("starts nothing for a new student, who can still ask for any tour", () => {
    const store = createTourStore(memoryStorage());
    expect(autoCandidates([calm, practice], route("/dashboard"), store.getState())).toEqual([]);
  });

  it("never interrupts with a tour that is only shown on request", () => {
    expect(canAutoStart({ ...calm, onRequest: true }, route("/dashboard"), autoStore().getState())).toBe(false);
  });

  it("does not repeat a completed tour", () => {
    const store = autoStore();
    store.finish("calm", 1, "completed");
    expect(canAutoStart(calm, route("/dashboard"), store.getState())).toBe(false);
  });

  it("does not repeat a skipped tour", () => {
    const store = autoStore();
    store.finish("calm", 1, "skipped");
    expect(canAutoStart(calm, route("/dashboard"), store.getState())).toBe(false);
  });

  it("starts nothing when the automatic tours are off", () => {
    const store = autoStore();
    store.setDisabled(true);
    expect(autoCandidates([calm, practice], route("/dashboard"), store.getState())).toEqual([]);
    expect(autoCandidates([calm, practice], route("/list/1/study"), store.getState())).toEqual([]);
  });

  it("shows again only the new steps after a version bump", () => {
    const store = autoStore();
    store.finish("calm", 1, "completed");
    const bumped: TourDefinition = { ...calm, version: 2, steps: [step("a"), step("b"), step("c", 2)] };
    expect(canAutoStart(bumped, route("/dashboard"), store.getState())).toBe(true);
  });

  it("keeps ordinary tours out of a running practice", () => {
    const store = autoStore();
    const always: TourDefinition = { ...calm, match: () => true };
    for (const path of ["/list/1/study", "/list/1/mixed-study", "/list/1/study/"]) {
      expect(canAutoStart(always, route(path), store.getState()), path).toBe(false);
    }
  });

  it("allows the dedicated in-practice tour during a practice, once", () => {
    const store = autoStore();
    expect(autoCandidates([calm, practice], route("/list/1/study"), store.getState())).toEqual([practice]);
    store.finish("practice", 1, "completed");
    expect(autoCandidates([calm, practice], route("/list/1/study"), store.getState())).toEqual([]);
  });

  it("keeps the in-practice tour away from calm screens", () => {
    const store = autoStore();
    const loose: TourDefinition = { ...practice, match: () => true };
    expect(canAutoStart(loose, route("/list/1"), store.getState())).toBe(false);
  });

  it("leaves out steps whose condition says no or throws", () => {
    const steps = applicableSteps([
      { ...step("a"), when: () => true },
      { ...step("b"), when: () => false },
      { ...step("c"), when: () => { throw new Error("boom"); } },
      step("d"),
    ]);
    expect(steps.map((entry) => entry.id)).toEqual(["a", "d"]);
  });
});
