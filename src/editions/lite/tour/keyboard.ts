/**
 * What the tour does with a key while it is open. The overlay listens on `window` in the capture phase, so it sees
 * the key before any shortcut of the screen behind it (the study screen has many) and can keep it away from them.
 * Pure function: tested without a screen.
 */
export type TourKeyAction =
  /** Close the tour (counts as skipped). */
  | "close"
  | "next"
  | "prev"
  /** Keep focus inside the bubble. */
  | "trap"
  /** Let the browser do its default (a button press) but keep the key from reaching the screen behind. */
  | "allow"
  /** Keep the key from the screen behind and cancel its default (scrolling, typing letters as shortcuts). */
  | "swallow"
  /** Do not touch it (zoom shortcuts, system keys). */
  | "pass";

export interface TourKeyContext {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** The key press came from inside the bubble. */
  inBubble: boolean;
  /** The key press came from a text field (behind a dialog, for example). */
  editable: boolean;
  /** A modal dialog of the screen is open behind the bubble: its own focus trap owns Tab. */
  modalBehind: boolean;
}

export function classifyTourKey(context: TourKeyContext): TourKeyAction {
  if (context.ctrlKey || context.metaKey || context.altKey) return "pass";
  switch (context.key) {
    case "Escape":
      return "close";
    case "ArrowRight":
      return context.editable ? "allow" : "next";
    case "ArrowLeft":
      return context.editable ? "allow" : "prev";
    case "Tab":
      return context.modalBehind ? "allow" : "trap";
    case "Enter":
      if (context.inBubble || context.editable) return "allow";
      return "next";
    case " ":
    case "Spacebar":
      return context.inBubble || context.editable ? "allow" : "swallow";
    default:
      return context.editable ? "allow" : "swallow";
  }
}
