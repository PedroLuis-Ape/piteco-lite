/**
 * Merges folder glossary entries with per-card manual hints.
 * Entries are additive: shorter words and longer expressions coexist.
 *
 * A word the card translates itself shows only the card's meaning ("upfront" = "adiantado" in "paying upfront"),
 * because that is the sense this card teaches. The general glossary keeps every sense; a hint opts back in to the
 * other senses with `suppressGlobal: false`.
 */

import type { WordHint } from "./wordHints";
import { findGlossaryOccurrences } from "./glossaryLayers";
import { findRelevantGlossaryMatches } from "./glossaryIndex";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import { resolveTtsRequest } from "./resolveTtsRequest";
import { getLanguageBaseCode } from "@/lib/languageClassifier";

export interface GlossaryItem {
  original_text: string;
  translated_text: string;
  note?: string | null;
  side: "A" | "B";
  is_active: boolean;
}

export interface MergedHint {
  text: string;
  translations: { text: string; note?: string; source: "global" | "manual" }[];
  startIndex?: number;
  endIndex?: number;
  scope?: WordHint["scope"];
  kind?: WordHint["kind"];
  expression?: string;
  segments?: WordHint["segments"];
  occurrence?: WordHint["occurrence"];
}

export interface ExtendedWordHint extends WordHint {
  /** Default (unset): the card's own translation replaces the glossary's. `false` keeps the glossary's senses beside it. */
  suppressGlobal?: boolean;
}

/** A note on a glossary entry is not a translation of its own: it must not hide the entry it annotates. */
function hidesGlobalSenses(hint: ExtendedWordHint): boolean {
  return !hint.noteOnly && hint.suppressGlobal !== false;
}

const normalize = (value: string) => folderGlossaryIdentity(value);

function mergeNotes(current?: string, next?: string | null) {
  const notes = [current, next]
    .filter((note): note is string => Boolean(note?.trim()))
    .map((note) => note.trim());
  return Array.from(new Map(
    notes.map((note) => [normalize(note), note]),
  ).values()).join(" · ") || undefined;
}

function addTranslation(
  translations: MergedHint["translations"],
  next: MergedHint["translations"][number],
) {
  const existing = translations.find(
    (item) => normalize(item.text) === normalize(next.text),
  );
  if (!existing) {
    translations.push({ ...next, note: next.note?.trim() || undefined });
    return;
  }

  existing.note = mergeNotes(existing.note, next.note);
  if (next.source === "manual") existing.source = "manual";
}

export function splitGlossaryAlternatives(value: string): string[] {
  const unique = new Map<string, string>();
  value.split(/\s*[,;]\s*/u).forEach((part) => {
    const clean = part.trim();
    const key = normalize(clean);
    if (clean && !unique.has(key)) unique.set(key, clean);
  });
  return Array.from(unique.values());
}

export function parseExtendedWordHints(raw: unknown): ExtendedWordHint[] {
  if (!raw || !Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ExtendedWordHint =>
      typeof item === "object" &&
      item !== null &&
      typeof item.text === "string" &&
      item.text.trim().length > 0 &&
      typeof item.translation === "string" &&
      item.translation.trim().length > 0,
  );
}

function manualHintBelongsToSide(
  hint: ExtendedWordHint,
  side: "A" | "B",
  sideAgnostic: boolean,
) {
  if (sideAgnostic) return true;
  const hintSide = hint.side ?? "A";
  return hintSide === side;
}

function addFolderTranslation(
  hintMap: Map<string, MergedHint>,
  suppressedTexts: Map<string, Set<string>>,
  text: string,
  matchText: string,
  translationText: string,
  note?: string | null,
) {
  const cleanMatch = matchText.trim();
  const cleanTranslation = translationText.trim();
  if (!cleanMatch || !cleanTranslation) return;
  if (findGlossaryOccurrences(text, cleanMatch).length === 0) return;

  const key = normalize(cleanMatch);
  // The card gave its own meaning for this word: the glossary's other senses stay out. A glossary translation that
  // says the same thing as the card's still merges in, so its notes are not lost.
  const cardMeanings = suppressedTexts.get(key);
  if (cardMeanings && !cardMeanings.has(normalize(cleanTranslation))) return;

  const merged = hintMap.get(key) ?? { text: cleanMatch, translations: [] };
  addTranslation(merged.translations, {
    text: cleanTranslation,
    note: note || undefined,
    source: "global",
  });
  hintMap.set(key, merged);
}

/**
 * Stored sides are unreliable in imported glossaries, so a term can sit on the opposite side of where the card shows
 * it. Using it blindly would give wrong hints to false friends ("come" inside "Ele come"), so it only counts when the
 * text and the translation are clearly the two different languages of this list.
 */
function isTrustworthyOtherSideMatch(
  text: string,
  candidate: { matchText: string; translationText: string },
  langA?: string,
  langB?: string,
): boolean {
  if ((candidate.matchText.match(/\p{L}/gu) ?? []).length < 3) return false;
  const textLanguage = getLanguageBaseCode(resolveTtsRequest(text).languageCode);
  const translationLanguage = getLanguageBaseCode(resolveTtsRequest(candidate.translationText).languageCode);
  const listLanguages = [getLanguageBaseCode(langA), getLanguageBaseCode(langB)];
  return Boolean(textLanguage && translationLanguage)
    && textLanguage !== translationLanguage
    && listLanguages.includes(textLanguage)
    && listLanguages.includes(translationLanguage);
}

export function mergeGlossaryAndManual(
  text: string,
  side: "A" | "B",
  glossary: GlossaryItem[],
  manualHints: ExtendedWordHint[],
  options?: { langA?: string; langB?: string; sideAgnostic?: boolean },
): MergedHint[] {
  if (!text) return [];

  const sideAgnostic = options?.sideAgnostic === true;
  const relevantManual = manualHints.filter((hint) => manualHintBelongsToSide(hint, side, sideAgnostic));
  const hintMap = new Map<string, MergedHint>();
  const suppressedTexts = new Map<string, Set<string>>();
  for (const hint of relevantManual.filter(hidesGlobalSenses)) {
    const key = normalize(hint.text);
    const meanings = suppressedTexts.get(key) ?? new Set<string>();
    for (const alternative of splitGlossaryAlternatives(hint.translation)) meanings.add(normalize(alternative));
    meanings.add(normalize(hint.translation));
    suppressedTexts.set(key, meanings);
  }

  const glossarySides: Array<"A" | "B"> = sideAgnostic
    ? ["A", "B"]
    : [side];

  for (const glossarySide of glossarySides) {
    const candidates = findRelevantGlossaryMatches(text, glossarySide, glossary);
    // A word's own entry says what it means. Terms that merely translate to it only help when it has none: in a
    // dictionary of thousands, "is" would otherwise list esta, esteja, seja and fica beside "é, está".
    const ownEntries = new Set(candidates.filter((candidate) => !candidate.reverse).map((candidate) => normalize(candidate.matchText)));
    for (const candidate of candidates) {
      if (candidate.reverse && ownEntries.has(normalize(candidate.matchText))) continue;
      addFolderTranslation(
        hintMap,
        suppressedTexts,
        text,
        candidate.matchText,
        candidate.translationText,
        candidate.note,
      );
    }
  }

  if (!sideAgnostic) {
    for (const candidate of findRelevantGlossaryMatches(text, side === "A" ? "B" : "A", glossary)) {
      if (hintMap.has(normalize(candidate.matchText))) continue;
      if (!isTrustworthyOtherSideMatch(text, candidate, options?.langA, options?.langB)) continue;
      addFolderTranslation(hintMap, suppressedTexts, text, candidate.matchText, candidate.translationText, candidate.note);
    }
  }

  for (const hint of relevantManual) {
    if (
      findGlossaryOccurrences(text, hint.text).length === 0
      && hint.startIndex === undefined
      && !hint.segments?.length
    ) continue;

    // A term is not an occurrence identity. Two banks in the same sentence
    // may have different senses; never collapse their indexed annotations.
    const contextual = hint.scope !== "global";
    const key = contextual
      ? `context:${normalize(hint.text)}:${hint.startIndex ?? "all"}:${hint.endIndex ?? "all"}:${hint.occurrence ?? "all"}:${JSON.stringify(hint.segments ?? [])}`
      : normalize(hint.text);
    const merged = hintMap.get(key) ?? {
      text: hint.text,
      translations: [],
      startIndex: hint.startIndex,
      endIndex: hint.endIndex,
      scope: contextual ? "contextual" : "global",
      kind: hint.kind,
      expression: hint.expression,
      segments: hint.segments,
      occurrence: hint.occurrence,
    };

    if (hint.startIndex !== undefined) {
      merged.startIndex = hint.startIndex;
      merged.endIndex = hint.endIndex;
    }

    addTranslation(merged.translations, {
      text: hint.translation.trim(),
      note: hint.note || undefined,
      source: "manual",
    });
    hintMap.set(key, merged);
  }

  return Array.from(hintMap.values()).sort((a, b) =>
    b.text.length - a.text.length || a.text.localeCompare(b.text)
  );
}

export function mergedHintsToWordHints(
  merged: MergedHint[],
): (WordHint & { _mergedTranslations?: MergedHint["translations"] })[] {
  return merged.map((hint) => ({
    text: hint.text,
    translation: hint.translations.map((translation) => translation.text).join(" · "),
    note: hint.translations
      .filter((translation) => translation.note)
      .map((translation) => translation.note)
      .join("; ") || undefined,
    startIndex: hint.startIndex,
    endIndex: hint.endIndex,
    _mergedTranslations: hint.translations,
    scope: hint.scope,
    kind: hint.kind,
    expression: hint.expression,
    segments: hint.segments,
    occurrence: hint.occurrence,
  }));
}
