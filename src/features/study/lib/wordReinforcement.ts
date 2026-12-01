import { renderedSemanticText } from "@/lib/semanticText";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import type { AccountGlossaryEntry } from "./accountGlossaryTypes";
import { mergeGlossaryAndManual, splitGlossaryAlternatives, type GlossaryItem } from "./glossaryMerge";
import { parseWordHints } from "./wordHints";

export type WordReinforcementSide = "A" | "B";

export interface RenderedCardText {
  text: string;
  /** For each rendered UTF-16 code unit, its start offset in the source card text. */
  sourceOffsets: number[];
}

/** Mirrors withBold: bold delimiters and colour tags are invisible to the learner and to selection offsets. */
export function renderedCardText(raw: string): RenderedCardText {
  return renderedSemanticText(raw);
}

/** Converts a user-selected range in visible card text into the exact source-side phrase. */
export function mapVisibleCardSelection(
  raw: string,
  visibleStart: number,
  visibleEnd: number,
  side: WordReinforcementSide,
) {
  const rendered = renderedCardText(raw);
  if (!Number.isInteger(visibleStart) || !Number.isInteger(visibleEnd) || visibleStart < 0 || visibleEnd > rendered.text.length || visibleEnd <= visibleStart) return null;
  const selected = rendered.text.slice(visibleStart, visibleEnd);
  const leading = selected.length - selected.trimStart().length;
  const trimmedEnd = selected.trimEnd().length;
  const selectedStart = visibleStart + leading;
  const selectedEnd = visibleStart + trimmedEnd;
  if (selectedEnd <= selectedStart) return null;
  const candidate = rendered.text.slice(selectedStart, selectedEnd);
  const tokens = Array.from(candidate.matchAll(/[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*/gu));
  const firstToken = tokens[0];
  const lastToken = tokens[tokens.length - 1];
  if (!firstToken || !lastToken) return null;
  const start = selectedStart + (firstToken.index ?? 0);
  const end = selectedStart + (lastToken.index ?? 0) + lastToken[0].length;
  if (end <= start) return null;
  const word = rendered.text.slice(start, end);
  const offset = rendered.sourceOffsets[start];
  if (!normalizeSelectedWord(word) || offset === undefined) return null;
  return locateCardPhrase(cardWordOccurrences(side === "A" ? raw : "", side === "B" ? raw : ""), word, side, offset);
}

/** Returns text offsets only when both Range boundaries are inside this card-text root. */
export function getTextRangeOffsets(root: HTMLElement, range: Range): { start: number; end: number } | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const offsetToBoundary = (node: Node, offset: number) => {
    const before = document.createRange();
    before.selectNodeContents(root);
    before.setEnd(node, offset);
    return before.toString().length;
  };
  const start = offsetToBoundary(range.startContainer, range.startOffset);
  const end = offsetToBoundary(range.endContainer, range.endOffset);
  return end > start ? { start, end } : null;
}

export function cardWordOccurrences(term: string, translation: string) {
  return ([["A", term], ["B", translation]] as const).flatMap(([side, raw]) => {
    const rendered = renderedCardText(raw);
    return Array.from(rendered.text.matchAll(/[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*/gu), (match) => {
      const visibleOffset = match.index ?? 0;
      return {
        word: match[0], side, offset: rendered.sourceOffsets[visibleOffset], visibleOffset, context: rendered.text,
      };
    });
  });
}

type CardWordOccurrence = ReturnType<typeof cardWordOccurrences>[number];

export function selectCardPhrase(first: CardWordOccurrence, last: CardWordOccurrence) {
  if (first.side !== last.side || first.offset > last.offset) return null;
  const word = first.context.slice(first.visibleOffset, last.visibleOffset + last.word.length);
  return normalizeSelectedWord(word) ? { word, side: first.side, offset: first.offset } : null;
}

export function locateCardPhrase(occurrences: CardWordOccurrence[], word: string, side: WordReinforcementSide, offset?: number) {
  const normalized = normalizeSelectedWord(word);
  if (!normalized) return null;
  const count = normalized.split(" ").length;
  for (const [index, first] of occurrences.entries()) {
    if (first.side !== side || (offset !== undefined && first.offset !== offset)) continue;
    const last = occurrences[index + count - 1];
    const phrase = last && selectCardPhrase(first, last);
    if (phrase && folderGlossaryIdentity(phrase.word) === folderGlossaryIdentity(normalized)) return phrase;
  }
  return null;
}

export function cardPhraseEndIndices(occurrences: CardWordOccurrence[], start: number): number[] {
  const first = occurrences[start];
  if (!first) return [];
  const ends = [start];
  for (let index = start + 1; index < occurrences.length; index++) {
    const previous = occurrences[index - 1];
    const next = occurrences[index];
    if (next.side !== first.side || !/^\s+$/u.test(first.context.slice(previous.visibleOffset + previous.word.length, next.visibleOffset))) break;
    ends.push(index);
  }
  return ends;
}

export interface WordReinforcementChoice {
  text: string;
  note?: string;
  glossaryEntryId?: string;
  source: "glossary" | "card";
}

export function normalizeSelectedWord(value: string): string | null {
  const word = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (!word || !word.split(" ").every((token) => /^[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*$/u.test(token))) return null;
  return word;
}

function mergeChoice(
  choices: Map<string, WordReinforcementChoice>,
  next: WordReinforcementChoice,
) {
  const key = folderGlossaryIdentity(next.text);
  if (!key) return;
  const existing = choices.get(key);
  if (!existing) {
    choices.set(key, next);
    return;
  }
  const notes = [existing.note, next.note]
    .filter((note): note is string => Boolean(note?.trim()));
  const uniqueNotes = Array.from(new Map(
    notes.map((note) => [folderGlossaryIdentity(note), note.trim()]),
  ).values());
  choices.set(key, {
    text: existing.text,
    note: uniqueNotes.join(" · ") || undefined,
    glossaryEntryId: existing.glossaryEntryId ?? next.glossaryEntryId,
    source: existing.source === "glossary" || next.source === "glossary" ? "glossary" : "card",
  });
}

/**
 * Returns only meanings attached to the exact selected word or expression. Ambiguous senses
 * remain separate so the learner must choose instead of receiving a guess.
 */
export function resolveWordReinforcementChoices(input: {
  word: string;
  side: WordReinforcementSide;
  glossary: AccountGlossaryEntry[];
  cardWordHints?: unknown;
  offset?: number;
}): WordReinforcementChoice[] {
  const word = normalizeSelectedWord(input.word);
  if (!word) return [];

  const choices = new Map<string, WordReinforcementChoice>();
  const glossaryHints = mergeGlossaryAndManual(word, input.side, input.glossary as GlossaryItem[], []);
  for (const hint of glossaryHints) {
    if (folderGlossaryIdentity(hint.text) !== folderGlossaryIdentity(word)) continue;
    for (const translation of hint.translations) {
      for (const text of splitGlossaryAlternatives(translation.text)) {
        const id = input.glossary.find((entry) => entry.is_active && (entry.side === input.side
          ? folderGlossaryIdentity(entry.original_text) === folderGlossaryIdentity(word)
            && splitGlossaryAlternatives(entry.translated_text).some((meaning) => folderGlossaryIdentity(meaning) === folderGlossaryIdentity(text))
          : folderGlossaryIdentity(entry.original_text) === folderGlossaryIdentity(text)
            && splitGlossaryAlternatives(entry.translated_text).some((meaning) => folderGlossaryIdentity(meaning) === folderGlossaryIdentity(word))))?.id;
        mergeChoice(choices, { text, note: translation.note, source: "glossary", glossaryEntryId: id });
      }
    }
  }

  for (const hint of parseWordHints(input.cardWordHints)) {
    if (folderGlossaryIdentity(hint.text) !== folderGlossaryIdentity(word)) continue;
    if ((hint.side ?? "A") !== input.side || hint.noteOnly || (hint.segments?.length ?? 0) > 1) continue;
    if (hint.startIndex !== undefined && hint.startIndex !== input.offset) continue;
    mergeChoice(choices, { text: hint.translation, note: hint.note, source: "card" });
  }

  return Array.from(choices.values()).sort((left, right) => left.text.localeCompare(right.text));
}

export function findWordReinforcementChoice(
  choices: WordReinforcementChoice[],
  selected: string,
): WordReinforcementChoice | undefined {
  const identity = folderGlossaryIdentity(selected);
  return choices.find((choice) => folderGlossaryIdentity(choice.text) === identity);
}
