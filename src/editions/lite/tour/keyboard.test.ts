import { describe, expect, it } from "vitest";
import { classifyTourKey, type TourKeyContext } from "./keyboard";

const base: TourKeyContext = { key: "", ctrlKey: false, metaKey: false, altKey: false, inBubble: false, editable: false, modalBehind: false };
const press = (key: string, extra: Partial<TourKeyContext> = {}) => classifyTourKey({ ...base, key, ...extra });

describe("tour keyboard", () => {
  it("handles Escape and the arrows", () => {
    expect(press("Escape")).toBe("close");
    expect(press("ArrowRight")).toBe("next");
    expect(press("ArrowLeft")).toBe("prev");
  });

  it("keeps every other key away from the screen behind (study shortcuts)", () => {
    for (const key of ["a", "1", " ", "ArrowUp", "ArrowDown", "Backspace", "f"]) expect(press(key)).toBe("swallow");
  });

  it("lets a focused bubble button act on Enter and Space", () => {
    expect(press("Enter", { inBubble: true })).toBe("allow");
    expect(press(" ", { inBubble: true })).toBe("allow");
  });

  it("Enter outside the bubble goes to the next step", () => {
    expect(press("Enter")).toBe("next");
  });

  it("traps Tab, unless a dialog behind owns it", () => {
    expect(press("Tab")).toBe("trap");
    expect(press("Tab", { modalBehind: true })).toBe("allow");
  });

  it("does not touch zoom and system combinations", () => {
    expect(press("+", { ctrlKey: true })).toBe("pass");
    expect(press("ArrowLeft", { altKey: true })).toBe("pass");
  });

  it("allows typing in a text field of a dialog behind", () => {
    expect(press("a", { editable: true })).toBe("allow");
  });
});
