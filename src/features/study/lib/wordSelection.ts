import { createContext } from "react";
import { cardWordOccurrences, renderedCardText, type WordReinforcementSide } from "./wordReinforcement";

/**
 * Selecting words of the card being practised, to send them to Reforço de Palavras.
 *
 * Holding a word (touch, pen or mouse) starts selection mode with that word marked. In selection mode every tap on a word
 * of the same side marks or unmarks it, so several words, separate or not, can be picked; the card does not flip and the
 * glossary does not open meanwhile. A bottom bar saves them as separate words, as one expression, saves the whole sentence
 * to Reforço de Frases, or cancels. Nothing here touches answers, score or the game's flow.
 */
export interface WordSelectionController {
  /** The card whose text can be selected: only the InteractiveText showing exactly this text takes part. */
  cardText: { A: string; B: string };
  active: boolean;
  side: WordReinforcementSide | null;
  /** Selected words, as offsets into that side's raw text (see cardWordOccurrences). */
  offsets: number[];
  /** Selection mode with this word marked (a long press). */
  begin: (side: WordReinforcementSide, offset: number) => void;
  /** Marks or unmarks a word; a word of the other side starts a new selection there. */
  toggle: (side: WordReinforcementSide, offset: number) => void;
  /** Selection mode with exactly these words marked (an expression from the glossary). */
  select: (side: WordReinforcementSide, offsets: number[]) => void;
  /** Selection mode with nothing marked yet (menu or keyboard). */
  start: () => void;
  cancel: () => void;
}

export const WordSelectionContext = createContext<WordSelectionController | null>(null);

/** How far a finger may move during a hold before it counts as scrolling, in CSS pixels. */
export const HOLD_MOVE_TOLERANCE = 10;
/** How long a press must last to start selection mode. Shorter than the browser's own long press (~500 ms). */
export const HOLD_DELAY_MS = 420;

/**
 * How long a press must last to start selection mode, or null for never. Inside Doom Scroll a finger on the text is
 * mostly a swipe or a slow tap, so there it takes a deliberate, still hold (DOOM_HOLD_DELAY_MS); everywhere else it
 * is HOLD_DELAY_MS. The study tools menu ("Reforçar palavra") starts the same mode.
 */
export const HoldToSelectContext = createContext<number | null>(HOLD_DELAY_MS);
export const DOOM_HOLD_DELAY_MS = 800;

export interface SelectableWord {
  word: string;
  /** Offset in the raw card text: what is saved. */
  offset: number;
  /** Offset in the visible text: where it is drawn. */
  visibleOffset: number;
}

/** The words of one side of a card, in order, with the visible text they are drawn from. */
export function selectableWords(rawText: string, side: WordReinforcementSide): { text: string; words: SelectableWord[] } {
  const text = renderedCardText(rawText).text;
  const words = cardWordOccurrences(side === "A" ? rawText : "", side === "B" ? rawText : "")
    .filter((item) => item.side === side)
    .map((item) => ({ word: item.word, offset: item.offset, visibleOffset: item.visibleOffset }));
  return { text, words };
}

type CaretDocument = Document & {
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

/** The text node and offset under a point, with the standard API first and the WebKit/Chromium one as fallback. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as CaretDocument;
  const position = doc.caretPositionFromPoint?.(x, y);
  if (position?.offsetNode) return { node: position.offsetNode, offset: position.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range) return { node: range.startContainer, offset: range.startOffset };
  return null;
}

/** The word of `root` under a point, or null when the point is not on a word of this text. */
export function wordAtPoint(root: HTMLElement, x: number, y: number, words: SelectableWord[], visibleText: string): SelectableWord | null {
  // A token marked with its own offset answers directly (the selection-mode rendering).
  const element = document.elementFromPoint?.(x, y);
  const tagged = element instanceof HTMLElement ? element.closest<HTMLElement>("[data-word-offset]") : null;
  if (tagged && root.contains(tagged)) {
    const offset = Number(tagged.dataset.wordOffset);
    return words.find((item) => item.offset === offset) ?? null;
  }
  if (root.textContent !== visibleText) return null;
  const caret = caretAt(x, y);
  if (!caret || !root.contains(caret.node)) return null;
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(caret.node, caret.offset);
  const at = before.toString().length;
  return words.find((item) => at >= item.visibleOffset && at <= item.visibleOffset + item.word.length) ?? null;
}
