import { describe, expect, it } from "vitest";
import { TOUR_MARGIN, TOUR_MAX_WIDTH, bubbleWidth, computePlacement, padBox, type Box, type Placement } from "./placement";

const bubble = (width: number, height = 220) => ({ width, height });

function inside(placement: Placement, height: number, viewport: { width: number; height: number }) {
  expect(placement.left).toBeGreaterThanOrEqual(TOUR_MARGIN);
  expect(placement.top).toBeGreaterThanOrEqual(TOUR_MARGIN);
  expect(placement.left + placement.width).toBeLessThanOrEqual(viewport.width - TOUR_MARGIN);
  expect(placement.top + height).toBeLessThanOrEqual(viewport.height - TOUR_MARGIN);
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

describe("bubble width", () => {
  it("is min(22rem, 100vw - 24px)", () => {
    expect(bubbleWidth(1280)).toBe(TOUR_MAX_WIDTH);
    expect(bubbleWidth(390)).toBe(352);
    expect(bubbleWidth(360)).toBe(336);
    expect(bubbleWidth(320)).toBe(296);
  });
});

describe("placement", () => {
  const desktop = { width: 1280, height: 820 };

  it("puts the bubble below the target when it fits, with an arrow", () => {
    const target = { left: 600, top: 100, width: 100, height: 40 };
    const placement = computePlacement({ target, bubble: bubble(352), viewport: desktop });
    expect(placement.side).toBe("bottom");
    expect(placement.top).toBeGreaterThan(140);
    expect(placement.arrow).not.toBeNull();
    inside(placement, 220, desktop);
  });

  it("flips to the top when the target is at the bottom edge", () => {
    const target = { left: 600, top: 760, width: 100, height: 40 };
    const placement = computePlacement({ target, bubble: bubble(352), viewport: desktop });
    expect(placement.side).toBe("top");
    expect(placement.top + 220).toBeLessThanOrEqual(target.top);
    inside(placement, 220, desktop);
  });

  it("shifts along the edge for a target at the left or right edge", () => {
    const left = computePlacement({ target: { left: 0, top: 200, width: 40, height: 40 }, bubble: bubble(352), viewport: desktop });
    expect(left.left).toBe(TOUR_MARGIN);
    expect(left.arrow).toBeGreaterThanOrEqual(20);
    inside(left, 220, desktop);
    const right = computePlacement({ target: { left: 1240, top: 200, width: 40, height: 40 }, bubble: bubble(352), viewport: desktop });
    expect(right.left + right.width).toBe(desktop.width - TOUR_MARGIN);
    inside(right, 220, desktop);
  });

  it("flips a requested right side to the left near the right edge", () => {
    const placement = computePlacement({ target: { left: 1100, top: 300, width: 160, height: 40 }, bubble: bubble(352), viewport: desktop, preferred: "right" });
    expect(placement.side).not.toBe("right");
    inside(placement, 220, desktop);
  });

  it("uses the right side for the side menu on a wide screen", () => {
    const placement = computePlacement({ target: { left: 0, top: 80, width: 240, height: 300 }, bubble: bubble(352), viewport: desktop, preferred: "right" });
    expect(placement.side).toBe("right");
    expect(placement.left).toBeGreaterThan(240);
    inside(placement, 220, desktop);
  });

  it("centers a step with no target", () => {
    const placement = computePlacement({ target: null, bubble: bubble(352), viewport: desktop });
    expect(placement.side).toBe("center");
    expect(placement.arrow).toBeNull();
    expect(placement.left).toBe((desktop.width - 352) / 2);
  });

  it("never leaves a tiny 320x568 screen and avoids the target when it can", () => {
    const viewport = { width: 320, height: 568 };
    const width = bubbleWidth(viewport.width);
    for (const target of [
      { left: 12, top: 20, width: 100, height: 40 },
      { left: 200, top: 500, width: 100, height: 48 },
    ]) {
      const placement = computePlacement({ target, bubble: bubble(width, 250), viewport });
      inside(placement, 250, viewport);
      expect(placement.width).toBe(width);
      expect(overlaps({ left: placement.left, top: placement.top, width: placement.width, height: 250 }, padBox(target, 6))).toBe(false);
    }
  });

  it("falls back to a sheet when the target is too tall for any side, on the side away from it", () => {
    const viewport = { width: 390, height: 844 };
    const high = computePlacement({ target: { left: 12, top: 60, width: 366, height: 700 }, bubble: bubble(366, 280), viewport });
    expect(["sheet-top", "sheet-bottom"]).toContain(high.side);
    inside(high, 280, viewport);
    const low = computePlacement({ target: { left: 12, top: 300, width: 366, height: 500 }, bubble: bubble(366, 280), viewport });
    expect(low.side).toBe("sheet-top");
    inside(low, 280, viewport);
  });

  it("clamps a bubble taller than the screen", () => {
    const viewport = { width: 320, height: 300 };
    const placement = computePlacement({ target: { left: 20, top: 100, width: 80, height: 40 }, bubble: bubble(296, 600), viewport });
    expect(placement.top).toBeGreaterThanOrEqual(TOUR_MARGIN);
    inside(placement, 300 - TOUR_MARGIN * 2, viewport);
  });

  it("works on an ultrawide screen with the bubble capped at 22rem", () => {
    const viewport = { width: 2560, height: 1080 };
    const placement = computePlacement({ target: { left: 1800, top: 500, width: 300, height: 80 }, bubble: bubble(352, 240), viewport });
    expect(placement.width).toBe(TOUR_MAX_WIDTH);
    expect(placement.side).toBe("bottom");
    inside(placement, 240, viewport);
  });

  it("on a phone only tries above and below, never a sliver at the side", () => {
    const viewport = { width: 390, height: 844 };
    const placement = computePlacement({ target: { left: 12, top: 400, width: 120, height: 40 }, bubble: bubble(366, 220), viewport, preferred: "right" });
    expect(["top", "bottom"]).toContain(placement.side);
    inside(placement, 220, viewport);
  });
});
