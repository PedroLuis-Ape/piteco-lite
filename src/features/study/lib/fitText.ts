/**
 * Picking the font size of a card's text from the room the card really has (not from a character count).
 *
 * `measure(size)` lays the text out at that size, with words that never break, and says whether it stays inside the
 * box's content area in width (no word wider than a line) and in height. The rules, in order:
 *  1. the largest size between `min` and `max` at which the text fits whole (one word stays on one line);
 *  2. a text whose words fit at `min` but whose lines are too many for the height (a long sentence): `min`, scrolling;
 *  3. a word wider than the box even at `min`: the font goes on shrinking, down to `floor`, before a word is split;
 *  4. only past `floor`: the word may break (no hyphen guessing), the last resort.
 * Fitting is monotonic in practice (a smaller font never takes more room), so binary searches over whole pixels find
 * each size in a handful of layouts. Nothing is ever cut or replaced by an ellipsis: what does not fit scrolls.
 */
export interface FitMeasure {
  width: boolean;
  height: boolean;
}

export type FitMode = "fit" | "scroll" | "break";

export interface FitResult {
  size: number;
  mode: FitMode;
}

/** The largest whole size in [low, high] for which `ok` holds, or null when it holds for none. */
function largest(ok: (size: number) => boolean, low: number, high: number): number | null {
  if (high < low) return null;
  if (ok(high)) return high;
  if (!ok(low)) return null;
  let good = low;
  let bad = high;
  while (bad - good > 1) {
    const middle = Math.floor((good + bad) / 2);
    if (ok(middle)) good = middle;
    else bad = middle;
  }
  return good;
}

export function fitTextSize(measure: (size: number) => FitMeasure, bounds: { min: number; max: number; floor?: number }): FitResult {
  const min = Math.max(1, Math.floor(Math.min(bounds.min, bounds.max)));
  const max = Math.max(min, Math.floor(Math.max(bounds.min, bounds.max)));
  const floor = Math.max(1, Math.min(min, Math.floor(bounds.floor ?? min)));
  const cache = new Map<number, FitMeasure>();
  const at = (size: number) => {
    let found = cache.get(size);
    if (!found) {
      found = measure(size);
      cache.set(size, found);
    }
    return found;
  };

  const whole = largest((size) => { const m = at(size); return m.width && m.height; }, min, max);
  if (whole !== null) return { size: whole, mode: "fit" };
  if (at(min).width) return { size: min, mode: "scroll" };
  // A word wider than a line at the minimum: smaller letters before a split word.
  const narrow = largest((size) => at(size).width, floor, min - 1);
  if (narrow !== null) return { size: narrow, mode: at(narrow).height ? "fit" : "scroll" };
  return { size: floor, mode: "break" };
}

/**
 * Sizes in rem, so they follow the app's "Tamanho da tela e da letra" setting and the user's own font size. `floor` is
 * how far a single long word may shrink before it would have to break.
 */
export const FIT_TEXT_RANGES = {
  /** The text of a flashcard face: a single word fills the card, a paragraph stays readable. */
  card: { min: 1.05, max: 3.6, floor: 0.8 },
  /** A prompt above answers (multiple choice, writing, ordering): it must leave room for them. */
  prompt: { min: 1.05, max: 2.4, floor: 0.8 },
} as const;

/** Room kept free at the end of a line, so a rounding difference never puts a letter on the edge. */
const EDGE = 1;

/**
 * Measures `content` (the text, inside `element`) against the content box of `element`: its width minus its padding,
 * and `height` minus its vertical padding. Every line box of the text is read (getClientRects), so a word that runs
 * into the padding, or past it, is caught; scrollWidth would miss the first case.
 */
export function measureContent(element: HTMLElement, content: HTMLElement, height: number): FitMeasure {
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();
  const left = box.left + parseFloat(style.borderLeftWidth || "0") + parseFloat(style.paddingLeft || "0");
  const right = box.right - parseFloat(style.borderRightWidth || "0") - parseFloat(style.paddingRight || "0");
  const room = height - parseFloat(style.paddingTop || "0") - parseFloat(style.paddingBottom || "0");
  const range = document.createRange();
  range.selectNodeContents(content);
  let width = true;
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width === 0) continue;
    if (rect.left < left - 0.5 || rect.right > right - EDGE + 0.5) { width = false; break; }
  }
  range.detach?.();
  return { width, height: content.getBoundingClientRect().height <= room + 0.5 };
}
