import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FIT_TEXT_RANGES, fitTextSize, measureContent, type FitResult } from "../lib/fitText";

interface FitTextProps {
  children: ReactNode;
  /** Changes whenever the text changes, so the size is found again (the text itself is a good key). */
  measureKey: string;
  range?: keyof typeof FIT_TEXT_RANGES | { min: number; max: number; floor?: number };
  /**
   * How tall the text may get. Omit it when the parent gives the box a definite height (a card face that fills its
   * card); pass a CSS length (e.g. "38dvh") when the text sits above other content or in a box that grows with it.
   */
  maxHeight?: string;
  className?: string;
  /** Classes of the element that holds the text (alignment, weight, colour, balance, padding). */
  textClassName?: string;
  /** Rendered as this element; a <p> by default. */
  as?: "p" | "div" | "h2";
  dataAttributes?: Record<string, string>;
}

const rootFontSize = () => {
  if (typeof window === "undefined") return 16;
  const value = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(value) && value > 0 ? value : 16;
};

/** Words stay whole, broken only between words, with no guessed hyphen; "break" is the last resort of fitTextSize. */
const WHOLE_WORDS: CSSProperties = { overflowWrap: "normal", wordBreak: "normal", hyphens: "manual" };
const BREAKABLE: CSSProperties = { overflowWrap: "anywhere", wordBreak: "normal", hyphens: "manual" };

/**
 * The one way the app sizes the text of a card (every face, layer, mode and screen): the largest readable size at
 * which the text fits its box whole, measured on the real layout. A single word grows to fill the card and stays on one
 * line; a sentence wraps between words at a smaller size; a word too wide for the card shrinks further before it would
 * break; a text too long even at the minimum keeps the minimum and scrolls inside its box. Nothing is cut, hidden or
 * replaced by an ellipsis. Measured before paint, and again when the text, the box, the window, the app's letter size
 * or the fonts change.
 */
export function FitText({ children, measureKey, range = "card", maxHeight, className, textClassName, as = "p", dataAttributes }: FitTextProps) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<FitResult | null>(null);
  const bounds = typeof range === "string" ? FIT_TEXT_RANGES[range] : range;
  const min = bounds.min;
  const max = bounds.max;
  const floor = ("floor" in bounds && bounds.floor ? bounds.floor : bounds.min);

  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deferred = useRef(0);
  const measure = useCallback(() => {
    const container = box.current;
    const element = text.current;
    const inner = content.current;
    if (!container || !element || !inner) return;
    // A box with a cap (maxHeight) grows with its text up to the cap; a filling box has the height its parent gives it.
    const height = maxHeight ? parseFloat(getComputedStyle(container).maxHeight) : container.clientHeight;
    if (container.clientWidth <= 0 || !(height > 0)) return;
    // The lines are read on screen (getClientRects), so a card in the middle of a turn or a scaled entrance would be
    // measured deformed, in perspective, and given a wrong size. Then the box seen differs from its layout size: try again
    // once the movement is over.
    // A box that stays transformed (a card kept small behind another) is measured after a few tries anyway.
    const seen = element.getBoundingClientRect();
    const moving = Math.abs(seen.width - element.offsetWidth) > 1 || Math.abs(seen.height - element.offsetHeight) > 1;
    if (retry.current) { clearTimeout(retry.current); retry.current = null; }
    if (moving && deferred.current < 6) {
      deferred.current += 1;
      retry.current = setTimeout(() => { retry.current = null; measure(); }, 200);
      return;
    }
    deferred.current = 0;
    const rem = rootFontSize();
    const previous = { fontSize: element.style.fontSize, overflowWrap: element.style.overflowWrap, wordBreak: element.style.wordBreak, hyphens: element.style.hyphens };
    Object.assign(element.style, WHOLE_WORDS);
    const result = fitTextSize((size) => {
      element.style.fontSize = `${size}px`;
      return measureContent(element, inner, height);
    }, { min: min * rem, max: max * rem, floor: floor * rem });
    Object.assign(element.style, previous);
    setFit((current) => (current && current.size === result.size && current.mode === result.mode ? current : result));
  }, [floor, max, maxHeight, min]);

  // Before paint: the first frame already has the right size.
  useLayoutEffect(() => { measure(); }, [measure, measureKey]);

  useLayoutEffect(() => {
    const container = box.current;
    if (!container) return;
    let frame = 0;
    const later = () => {
      if (typeof requestAnimationFrame === "undefined") { measure(); return; }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later);
    observer?.observe(container);
    // The text can change size without a new key (the words turn into marks in the selection mode).
    if (content.current) observer?.observe(content.current);
    // The window, its orientation and the app's letter size (a new root font size) change the room or the bounds.
    const win = typeof window === "undefined" ? null : window;
    win?.addEventListener("resize", later);
    win?.addEventListener("orientationchange", later);
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    // The card fonts are bundled, but they may finish loading after the first layout.
    void fonts?.ready.then(later);
    fonts?.addEventListener?.("loadingdone", later);
    return () => {
      if (typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(frame);
      if (retry.current) { clearTimeout(retry.current); retry.current = null; }
      observer?.disconnect();
      win?.removeEventListener("resize", later);
      win?.removeEventListener("orientationchange", later);
      fonts?.removeEventListener?.("loadingdone", later);
    };
  }, [measure]);

  const Tag = as;
  const mode = fit?.mode ?? "fit";
  const style: CSSProperties = { ...(mode === "break" ? BREAKABLE : WHOLE_WORDS), fontSize: fit ? `${fit.size}px` : undefined };
  return (
    <div
      ref={box}
      data-fit-text={fit ? mode : "measuring"}
      // Never clipped: a text longer than the box scrolls inside it.
      className={cn("relative w-full min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain", maxHeight ? undefined : "h-full", className)}
      style={maxHeight ? { maxHeight } : undefined}
      tabIndex={mode === "scroll" ? 0 : undefined}
      aria-label={mode === "scroll" ? "Texto longo: role para ler tudo" : undefined}
    >
      <Tag
        ref={(node: HTMLElement | null) => { text.current = node; }}
        className={cn("m-0 flex w-full flex-col justify-center", maxHeight ? undefined : "min-h-full", textClassName)}
        style={style}
        {...dataAttributes}
      >
        <span ref={content} className="block">{children}</span>
      </Tag>
    </div>
  );
}
