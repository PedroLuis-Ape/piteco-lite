/**
 * Finding the real elements a tour points at. Selectors are tried in order and only a visible element counts:
 * the phone and the wide layout render different buttons, so "the first visible match" picks the right one.
 */
import type { TourTarget } from "./types";

export function isVisible(element: Element): boolean {
  if (!element.isConnected) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(element);
  return style.visibility !== "hidden" && style.display !== "none";
}

/** All visible elements that match a selector (an invalid selector matches nothing). */
export function queryVisible(selector: string, root: ParentNode = document): Element[] {
  try {
    return Array.from(root.querySelectorAll(selector)).filter(isVisible);
  } catch {
    return [];
  }
}

export function resolveTarget(target: TourTarget | undefined): Element | null {
  if (!target) return null;
  if (typeof target === "function") {
    try {
      const found = target();
      return found && isVisible(found) ? found : null;
    } catch {
      return null;
    }
  }
  const selectors = typeof target === "string" ? [target] : target;
  for (const selector of selectors) {
    const found = queryVisible(selector)[0];
    if (found) return found;
  }
  return null;
}

/** First visible element matching `selector` whose text matches `pattern` (a button by its label, for instance). */
export function findByText(selector: string, pattern: RegExp, root: ParentNode = document): Element | null {
  return queryVisible(selector, root).find((element) => pattern.test((element.textContent ?? "").replace(/\s+/g, " ").trim())) ?? null;
}

/** First visible element matching `selector` whose aria-label matches `pattern`. */
export function findByLabel(selector: string, pattern: RegExp, root: ParentNode = document): Element | null {
  return queryVisible(selector, root).find((element) => pattern.test(element.getAttribute("aria-label") ?? element.getAttribute("title") ?? "")) ?? null;
}

/** The nth visible child-like match, for a row of tiles. */
export function nthVisible(selector: string, index: number): Element | null {
  return queryVisible(selector)[index] ?? null;
}

/** The smallest ancestor that is a rounded card or panel around a field, so the highlight covers label and input. */
export function closestField(element: Element | null): Element | null {
  return element ? (element.closest("[data-tour-field], .space-y-1\\.5, .rounded-lg.border, section, form") ?? element) : null;
}
