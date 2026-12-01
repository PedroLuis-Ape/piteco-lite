import type { AccountGlossaryEntry } from "./accountGlossaryTypes";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";

const WORD_TOKEN_REGEX = /[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*/gu;

export interface AccountGlossaryListTextRow {
  term: string;
  translation: string;
}

/** The words of a text, in order, in the same normalised form the glossary compares terms with. */
function tokensOf(value: string): string[] {
  const tokens: string[] = [];
  for (const match of value.matchAll(WORD_TOKEN_REGEX)) {
    const token = folderGlossaryIdentity(match[0]);
    if (token) tokens.push(token);
  }
  return tokens;
}

interface SideIndex {
  /** The words of each card text. */
  texts: string[][];
  /** Word → the card texts (positions in `texts`) that have it. */
  byToken: Map<string, number[]>;
}

function indexTexts(texts: string[]): SideIndex {
  const tokenized = texts.map(tokensOf);
  const byToken = new Map<string, number[]>();
  tokenized.forEach((tokens, position) => {
    for (const token of new Set(tokens)) {
      const bucket = byToken.get(token);
      if (bucket) bucket.push(position);
      else byToken.set(token, [position]);
    }
  });
  return { texts: tokenized, byToken };
}

/** True when `words` appear one after the other in `tokens`. */
function hasSequence(tokens: string[], words: string[]): boolean {
  outer: for (let at = tokens.indexOf(words[0]); at >= 0 && at + words.length <= tokens.length; at = tokens.indexOf(words[0], at + 1)) {
    for (let next = 1; next < words.length; next += 1) if (tokens[at + next] !== words[next]) continue outer;
    return true;
  }
  return false;
}

/**
 * Client fallback for production environments where the optimized list RPC is missing or semantically points at
 * another list owner.
 *
 * We still load the user's account glossary only once (cached by the API layer), then prune it before Study receives
 * it. The pruning compares WORDS, not patterns: a term stays when its words appear one after the other in a card text
 * of the same side. That keeps every entry `findGlossaryOccurrences` would find (it needs the same whole words in the
 * same order) and at most a few more, which Study checks again when it marks the text. Building one Unicode RegExp per
 * entry and card made opening a list with a 47k-term glossary take seconds; this takes milliseconds.
 */
export function filterAccountGlossaryForListTexts(
  glossary: AccountGlossaryEntry[],
  cards: AccountGlossaryListTextRow[],
): AccountGlossaryEntry[] {
  const indexBySide = {
    A: indexTexts(cards.map((card) => card.term).filter(Boolean)),
    B: indexTexts(cards.map((card) => card.translation).filter(Boolean)),
  };

  return glossary.filter((entry) => {
    if (!entry.is_active) return false;
    const words = tokensOf(folderGlossaryIdentity(entry.original_text));
    if (words.length === 0) return false;
    const side = indexBySide[entry.side];
    const candidates = side.byToken.get(words[0]);
    if (!candidates) return false;
    if (words.length === 1) return true;
    return candidates.some((position) => hasSequence(side.texts[position], words));
  });
}
