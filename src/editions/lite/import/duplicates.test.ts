import { describe, expect, it } from "vitest";
import { findDuplicates, normalizeCardText, toStoredCard } from "./duplicates";
import { parseSimpleCards } from "./parseSimpleCards";

const stored = (text: string, swapped = false) =>
  parseSimpleCards(text).entries.filter((e) => !e.error).map((e) => toStoredCard(e, swapped));

describe("orientation", () => {
  it("stores the text before the slash as the front by default", () => {
    expect(stored("house / casa")).toMatchObject([{ front: "house", back: "casa" }]);
  });

  it("swapping stores the text before the slash as the back, before importing", () => {
    expect(stored("casa / house", true)).toMatchObject([{ front: "house", back: "casa" }]);
  });

  it("swapping twice is the same as not swapping", () => {
    const a = stored("a / b", false);
    const b = stored("a / b", true);
    expect(a[0].front).toBe(b[0].back);
    expect(a[0].back).toBe(b[0].front);
  });
});

describe("duplicates", () => {
  it("normalizes case, spaces and unicode form", () => {
    expect(normalizeCardText("  Café   Au  Lait ")).toBe(normalizeCardText("café au lait"));
    expect(normalizeCardText("café")).toBe(normalizeCardText("café"));
  });

  it("flags a repeat inside the input, keeping the first", () => {
    const cards = stored("cat / gato\ndog / cachorro\nCat / Gato");
    const report = findDuplicates(cards, []);
    expect([...report.duplicates.entries()]).toEqual([[cards[2].id, "input"]]);
  });

  it("flags cards already in the list, with the stored orientation", () => {
    const existing = [{ term: "house", translation: "casa" }];
    const normal = findDuplicates(stored("house / casa"), existing);
    expect([...normal.duplicates.values()]).toEqual(["list"]);
    // Same text, but the student chose the opposite orientation: it is a different card.
    const flipped = findDuplicates(stored("house / casa", true), existing);
    expect(flipped.duplicates.size).toBe(0);
  });

  it("the same front with another back is not a duplicate, only noted", () => {
    const cards = stored("bank / banco\nbank / margem");
    const report = findDuplicates(cards, [{ term: "bank", translation: "agência" }]);
    expect(report.duplicates.size).toBe(0);
    expect(report.sameFront.size).toBe(2);
  });
});
