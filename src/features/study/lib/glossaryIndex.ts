import type { GlossaryItem } from "./glossaryMerge";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import { expressionForms } from "./glossaryExpressions";

export interface IndexedGlossaryMatch {
  matchText: string;
  translationText: string;
  note?: string | null;
  /** Found through another term's translation, not as a term of its own. */
  reverse?: boolean;
}

type GlossaryIndex = Map<string, IndexedGlossaryMatch[]>;

const WORD_TOKEN_REGEX = /[\p{L}\p{M}\p{N}_]+(?:['‘’‛′＇\-‐‑‒–—−][\p{L}\p{M}\p{N}_]+)*/gu;
const indexCache = new WeakMap<GlossaryItem[], GlossaryIndex>();
/** Letters and digits only: apostrophes, hyphens, spaces and punctuation all split words here. */
const WORD_RUN_REGEX = /[\p{L}\p{M}\p{N}_]+/gu;
const candidateRuns = new WeakMap<IndexedGlossaryMatch, string[]>();

const plainNormalize = (value: string) => folderGlossaryIdentity(value);
// While an index is being built, the same translations and notes come up thousands of times: each is folded once.
let buildMemo: Map<string, string> | null = null;
const normalize = (value: string) => {
  if (!buildMemo) return plainNormalize(value);
  let folded = buildMemo.get(value);
  if (folded === undefined) {
    folded = plainNormalize(value);
    buildMemo.set(value, folded);
  }
  return folded;
};

function firstToken(value: string) {
  return normalize(value).match(WORD_TOKEN_REGEX)?.[0] ?? normalize(value);
}

/**
 * The words of a text, lowercased, for a cheap "can this term be in here at all" test. The term search
 * (findGlossaryOccurrences) only matches whole words, so every word of a term it finds is also a whole word of the
 * text. Folding here is at least as loose as that search's case-insensitive match (final sigma counts as sigma).
 */
function wordRuns(value: string): string[] {
  return Array.from(normalize(value).replace(/ς/gu, "σ").matchAll(WORD_RUN_REGEX), (match) => match[0]);
}

function runsOf(match: IndexedGlossaryMatch): string[] {
  let runs = candidateRuns.get(match);
  if (!runs) {
    runs = wordRuns(match.matchText);
    candidateRuns.set(match, runs);
  }
  return runs;
}

function splitAlternatives(value: string) {
  const unique = new Map<string, string>();
  value.split(/\s*[,;]\s*/u).forEach((part) => {
    const clean = part.trim();
    const key = normalize(clean);
    if (clean && !unique.has(key)) unique.set(key, clean);
  });
  return Array.from(unique.values());
}

function addMatch(
  index: GlossaryIndex,
  seen: Set<string>,
  side: "A" | "B",
  match: IndexedGlossaryMatch,
) {
  const token = firstToken(match.matchText);
  if (!token) return;

  const identity = [
    side,
    normalize(match.matchText),
    normalize(match.translationText),
    normalize(match.note ?? ""),
  ].join("|");
  if (seen.has(identity)) return;
  seen.add(identity);

  const key = `${side}|${token}`;
  const bucket = index.get(key) ?? [];
  bucket.push(match);
  index.set(key, bucket);
}

export function buildGlossaryIndex(glossary: GlossaryItem[]): GlossaryIndex {
  const cached = indexCache.get(glossary);
  if (cached) return cached;

  const index: GlossaryIndex = new Map();
  const seen = new Set<string>();
  buildMemo = new Map();
  try {
  for (const entry of glossary) {
    if (!entry.is_active) continue;

    for (const form of expressionForms(entry.original_text)) {
      addMatch(index, seen, entry.side, {
        matchText: form,
        translationText: entry.translated_text,
        note: entry.note,
      });
    }

    const reverseSide = entry.side === "A" ? "B" : "A";
    for (const alternative of splitAlternatives(entry.translated_text)) {
      addMatch(index, seen, reverseSide, {
        matchText: alternative,
        translationText: entry.original_text,
        note: entry.note,
        reverse: true,
      });
    }
  }

  } finally {
    buildMemo = null;
  }

  indexCache.set(glossary, index);
  return index;
}

export function findRelevantGlossaryMatches(
  text: string,
  side: "A" | "B",
  glossary: GlossaryItem[],
): IndexedGlossaryMatch[] {
  const index = buildGlossaryIndex(glossary);
  const tokens = new Set(
    Array.from(text.matchAll(WORD_TOKEN_REGEX), (match) => normalize(match[0])),
  );
  // A dictionary of thousands has hundreds of terms starting with "the" or "to". Those whose other words are not in
  // the text cannot match, and testing each with its own pattern was most of the time a card took to show its glossary.
  const textRuns = new Set(wordRuns(text));
  const result: IndexedGlossaryMatch[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    for (const candidate of index.get(`${side}|${token}`) ?? []) {
      if (!runsOf(candidate).every((run) => textRuns.has(run))) continue;
      const key = [
        normalize(candidate.matchText),
        normalize(candidate.translationText),
        normalize(candidate.note ?? ""),
      ].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(candidate);
    }
  }

  return result;
}
