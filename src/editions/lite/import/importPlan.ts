/**
 * From the entries of a file to the lists they go to. Pure functions, no React, no database.
 *
 * Two steps, because the second needs the cards of the lists the first one found:
 *  1. resolveGroups: which folder and list each entry goes to, in which languages, and what the student still has to decide.
 *  2. buildImportPlan: what is written in each list, comparing with the cards already there.
 *
 * Rules: the same title in two folders is two lists; the order of the file is kept; repeated cards are looked for inside
 * the destination list only; a doubt (homonyms, languages) stops the import until the student answers.
 */
import type { WordHint } from "@/features/study/lib/wordHints";
import { completeStoredHints, hintFromPair, newMeanings } from "./cardMeanings";
import { findDuplicates, normalizeCardText, toStoredCard, type DuplicateKind } from "./duplicates";
import { glossaryPairProblem, parseGlossaryCell, type GlossaryPair } from "./glossarySyntax";
import type { ImportFolderOption, ImportListOption } from "./importQueries";
import { baseLanguage, languageFromText, sameLanguage } from "./languageOptions";
import type { ParsedEntry } from "./parseSimpleCards";

/** The answer "none of these, create another one" to a question about homonyms. */
export const CREATE_NEW = "new";

export type LanguageChoice =
  /** Existing list: its languages stay as they are. */
  | { kind: "keep" }
  /** Existing list: its languages become the ones of the file. */
  | { kind: "change" }
  /** Existing list: its languages stay, and the texts of the file trade sides to match them. */
  | { kind: "swap" }
  /** The student named the languages. */
  | { kind: "set"; langA: string; langB: string };

export interface PlanChoices {
  /** Folder key → folder id or CREATE_NEW. */
  folders: Record<string, string>;
  /** Group key → list id or CREATE_NEW. */
  lists: Record<string, string>;
  /** Group key → languages. */
  langs: Record<string, LanguageChoice>;
}

export const NO_CHOICES: PlanChoices = { folders: {}, lists: {}, langs: {} };

export type GroupQuestion =
  | { kind: "folder"; folderKey: string; title: string; options: ImportFolderOption[] }
  | { kind: "list"; options: ImportListOption[] }
  /** The rows of one list name more than one language for a side, or a language the app does not know. */
  | { kind: "mixed-languages"; front: string[]; back: string[] }
  | { kind: "other-languages"; list: ImportListOption; langA: string; langB: string; canSwap: boolean };

export interface DestinationGroup {
  key: string;
  folderKey: string;
  folderTitle: string;
  /** null: the folder will be created. */
  folderId: string | null;
  listTitle: string;
  /** null: the list will be created. */
  listId: string | null;
  langA: string;
  langB: string;
  /** The languages must be written on a list that already exists. */
  setLanguages: boolean;
  /** The text before the slash (or the front column) is stored as the back. */
  swapped: boolean;
  entries: ParsedEntry[];
  questions: GroupQuestion[];
}

export interface Library {
  lists: readonly ImportListOption[];
  folders: readonly ImportFolderOption[];
}

export interface ResolveOptions {
  library: Library;
  /** Where the entries that do not name a folder or a list go. */
  fallback: { folderId: string | null; folderTitle: string; listId?: string | null; listTitle: string };
  defaultLanguages: { langA: string; langB: string };
  swapped: boolean;
  choices: PlanChoices;
}

const folderKeyOf = (title: string) => normalizeCardText(title);
const groupKeyOf = (folderTitle: string, listTitle: string) => `${normalizeCardText(folderTitle)}\u0001${normalizeCardText(listTitle)}`;

interface SideLanguages {
  /** The one language of the side, or null when the file does not say. */
  code: string | null;
  /** More than one language, or a name nobody knows. */
  mixed: boolean;
  /** What the cells say, for the question. */
  names: string[];
}

function languagesOfSide(cells: Array<string | undefined>): SideLanguages {
  const names = new Map<string, string>();
  const codes = new Map<string, string>();
  let unknown = false;
  for (const cell of cells) {
    if (!cell) continue;
    if (!names.has(normalizeCardText(cell))) names.set(normalizeCardText(cell), cell);
    const code = languageFromText(cell);
    if (!code) {
      unknown = true;
      continue;
    }
    // "en" and "en-US" are one language; the one with the region says more.
    const known = codes.get(baseLanguage(code));
    if (!known || code.length > known.length) codes.set(baseLanguage(code), code);
  }
  const mixed = unknown || codes.size > 1;
  return { code: mixed ? null : [...codes.values()][0] ?? null, mixed, names: [...names.values()] };
}

/** Fills the side the file does not name, without making both sides the same language. */
function completePair(langA: string | null, langB: string | null, defaults: { langA: string; langB: string }) {
  const other = (code: string, preferred: string, second: string) => (sameLanguage(code, preferred) ? second : preferred);
  if (langA && langB) return { langA, langB };
  if (langA) return { langA, langB: other(langA, defaults.langB, defaults.langA) };
  if (langB) return { langA: other(langB, defaults.langA, defaults.langB), langB };
  return defaults;
}

function resolveLanguages(
  entries: readonly ParsedEntry[],
  list: ImportListOption | null,
  options: Pick<ResolveOptions, "defaultLanguages" | "swapped">,
  choice: LanguageChoice | undefined,
): Pick<DestinationGroup, "langA" | "langB" | "setLanguages" | "swapped"> & { question: GroupQuestion | null } {
  const { swapped, defaultLanguages } = options;
  const left = languagesOfSide(entries.map((e) => e.langLeft));
  const right = languagesOfSide(entries.map((e) => e.langRight));
  const [front, back] = swapped ? [right, left] : [left, right];
  const listA = list?.langA?.trim() || null;
  const listB = list?.langB?.trim() || null;

  if (choice?.kind === "set") {
    const changes = !!list && !(sameLanguage(choice.langA, listA) && sameLanguage(choice.langB, listB));
    return { langA: choice.langA, langB: choice.langB, setLanguages: changes, swapped, question: null };
  }
  const suggested = completePair(listA ?? front.code, listB ?? back.code, defaultLanguages);
  if (front.mixed || back.mixed) {
    const kept = choice?.kind === "keep" && !!listA && !!listB;
    return {
      ...suggested, setLanguages: false, swapped,
      question: kept ? null : { kind: "mixed-languages", front: front.names, back: back.names },
    };
  }
  if (!list) return { ...completePair(front.code, back.code, defaultLanguages), setLanguages: false, swapped, question: null };

  const differs = (!!listA && !!front.code && !sameLanguage(front.code, listA)) || (!!listB && !!back.code && !sameLanguage(back.code, listB));
  if (!differs) return { ...suggested, setLanguages: !listA || !listB, swapped, question: null };
  const fromFile = completePair(front.code, back.code, { langA: listA ?? defaultLanguages.langA, langB: listB ?? defaultLanguages.langB });
  if (choice?.kind === "change") return { ...fromFile, setLanguages: true, swapped, question: null };
  if (choice?.kind === "keep") return { ...suggested, setLanguages: false, swapped, question: null };
  if (choice?.kind === "swap") return { ...suggested, setLanguages: false, swapped: !swapped, question: null };
  const canSwap = sameLanguage(fromFile.langA, listB) && sameLanguage(fromFile.langB, listA);
  return { ...suggested, setLanguages: false, swapped, question: { kind: "other-languages", list, ...fromFile, canSwap } };
}

/** Groups the entries by the folder and list the file gives them, in the order of the file. */
export function resolveGroups(entries: readonly ParsedEntry[], options: ResolveOptions): DestinationGroup[] {
  const { library, fallback, choices } = options;
  const raw = new Map<string, { folderTitle: string; ownFolder: boolean; listTitle: string; ownList: boolean; entries: ParsedEntry[] }>();
  for (const entry of entries) {
    const folderTitle = entry.folder ?? fallback.folderTitle;
    const listTitle = entry.list ?? fallback.listTitle;
    const key = groupKeyOf(folderTitle, listTitle);
    const group = raw.get(key);
    if (group) group.entries.push(entry);
    else raw.set(key, { folderTitle, ownFolder: !!entry.folder, listTitle, ownList: !!entry.list, entries: [entry] });
  }

  const byList = new Map<string, DestinationGroup>();
  for (const [key, group] of raw) {
    const questions: GroupQuestion[] = [];
    const folderKey = folderKeyOf(group.folderTitle);

    // The folder: the one the student chose, the only one with this title, or a new one.
    const homonyms = library.folders.filter((f) => folderKeyOf(f.title) === folderKey);
    const fallbackFolder = !group.ownFolder && fallback.folderId ? homonyms.find((f) => f.id === fallback.folderId) : undefined;
    const chosenFolder = choices.folders[folderKey];
    let folder: ImportFolderOption | null = fallbackFolder ?? null;
    if (!folder && chosenFolder !== CREATE_NEW) {
      folder = homonyms.find((f) => f.id === chosenFolder) ?? (homonyms.length === 1 ? homonyms[0] : null);
      if (!folder && homonyms.length > 1) questions.push({ kind: "folder", folderKey, title: group.folderTitle, options: homonyms });
    }

    let list: ImportListOption | null = null;
    if (folder) {
      const sameTitle = library.lists.filter((l) => l.folderId === folder!.id && normalizeCardText(l.title) === normalizeCardText(group.listTitle));
      const chosenList = choices.lists[key] ?? (!group.ownList ? fallback.listId : undefined);
      if (chosenList !== CREATE_NEW) {
        list = sameTitle.find((l) => l.id === chosenList) ?? (sameTitle.length === 1 ? sameTitle[0] : null);
        if (!list && sameTitle.length > 1) questions.push({ kind: "list", options: sameTitle });
      }
    }

    const target = byList.get(list?.id ?? key);
    if (target) {
      target.entries.push(...group.entries);
      continue;
    }
    byList.set(list?.id ?? key, {
      key, folderKey,
      folderTitle: folder?.title ?? group.folderTitle, folderId: folder?.id ?? null,
      listTitle: list?.title ?? group.listTitle, listId: list?.id ?? null,
      langA: "", langB: "", setLanguages: false, swapped: options.swapped,
      entries: group.entries, questions,
    });
  }

  for (const group of byList.values()) {
    const list = group.listId ? library.lists.find((l) => l.id === group.listId) ?? null : null;
    const { question, ...languages } = resolveLanguages(group.entries, list, options, choices.langs[group.key]);
    Object.assign(group, languages);
    // The languages are asked only when the list is known: another list may already have the right ones.
    if (question && group.questions.length === 0) group.questions.push(question);
  }
  return [...byList.values()];
}

/** The key of the only group when everything goes to one list. */
export const SINGLE_GROUP = "single";

export interface SingleTarget {
  /** null: a new list. */
  list: ImportListOption | null;
  folderId: string | null;
  folderTitle: string;
  listTitle: string;
}

/** Everything in one list, the one the student chose, whatever the file says. */
export function singleGroup(entries: readonly ParsedEntry[], target: SingleTarget, options: Omit<ResolveOptions, "fallback">): DestinationGroup {
  const questions: GroupQuestion[] = [];
  const { list } = target;
  if (!list && target.folderId && options.choices.lists[SINGLE_GROUP] !== CREATE_NEW) {
    const title = normalizeCardText(target.listTitle);
    const sameTitle = options.library.lists.filter((l) => l.folderId === target.folderId && normalizeCardText(l.title) === title);
    if (sameTitle.length) questions.push({ kind: "list", options: sameTitle });
  }
  const { question, ...languages } = resolveLanguages(entries, list, options, options.choices.langs[SINGLE_GROUP]);
  if (question) questions.push(question);
  return {
    key: SINGLE_GROUP, folderKey: folderKeyOf(target.folderTitle), folderTitle: target.folderTitle, folderId: target.folderId,
    listTitle: list?.title ?? target.listTitle, listId: list?.id ?? null,
    ...languages, entries: [...entries], questions,
  };
}

// ---------------------------------------------------------------- glossary corrections

/** Corrections of the glossary by `pairKey`: the new text of the pair, or null to leave it out. */
export type PairFixes = Record<string, string | null>;

export const pairKey = (entryId: number, index: number) => `${entryId}:${index}`;

export interface GlossaryIssue {
  key: string;
  line: number;
  column: "Glossário" | "Glossário verso";
  /** The front of the card, so the student knows where they are. */
  card: string;
  raw: string;
  /** null: the student corrected it, and it stays on the screen while they write. */
  problem: string | null;
}

export interface CheckedGlossary {
  /** Entry id → pairs that can be written. */
  pairs: Map<number, GlossaryPair[]>;
  issues: GlossaryIssue[];
  /** Issues that still have a problem. */
  unresolved: number;
  /** Pairs the student chose to leave out. */
  excluded: number;
}

/** Applies the corrections and tells which pairs would not work. Entries with a problem of their own are not looked at. */
export function checkGlossary(entries: readonly ParsedEntry[], fixes: PairFixes): CheckedGlossary {
  const pairs: CheckedGlossary["pairs"] = new Map();
  const issues: GlossaryIssue[] = [];
  let excluded = 0;
  for (const entry of entries) {
    if (entry.error || !entry.glossary) continue;
    const good: GlossaryPair[] = [];
    entry.glossary.forEach((original, index) => {
      const key = pairKey(entry.id, index);
      const fix = fixes[key];
      if (fix === null) {
        excluded++;
        return;
      }
      const read = fix === undefined ? [original] : parseGlossaryCell(fix, original.of);
      const problem = read.length === 0
        ? "Escreva o vínculo ou deixe-o de fora."
        : read.map((pair) => glossaryPairProblem(pair, entry)).find(Boolean) ?? null;
      if (problem || fix !== undefined) {
        issues.push({
          key, line: entry.line, column: original.of === "left" ? "Glossário" : "Glossário verso",
          card: entry.left, raw: fix ?? original.raw, problem,
        });
      }
      if (!problem) good.push(...read);
    });
    if (good.length) pairs.set(entry.id, good);
  }
  return { pairs, issues, unresolved: issues.filter((issue) => issue.problem).length, excluded };
}

// ---------------------------------------------------------------- the plan

export interface ExistingCard {
  id: string;
  term: string;
  translation: string;
  wordHintsJson: string | null;
}

export interface PlannedCard {
  /** ParsedEntry.id: with the attempt it gives the card its id. */
  key: number;
  front: string;
  back: string;
  hints: WordHint[];
}

export interface PlannedCompletion {
  cardId: string;
  hints: WordHint[];
}

export interface PlannedDestination extends Omit<DestinationGroup, "entries" | "questions"> {
  cards: PlannedCard[];
  completions: PlannedCompletion[];
  /** Every readable card of the group, with why it is not written when it is a repeat. */
  preview: Array<{ entryId: number; front: string; back: string; hints: WordHint[]; duplicate: DuplicateKind | null }>;
  duplicatesInFile: number;
  duplicatesInList: number;
  sameFront: number;
  /** Meanings this import writes: the ones of the new cards and the ones that complete existing cards. */
  glossaryLinks: number;
  /** Of those, how many go to cards that already exist. */
  completedLinks: number;
  /** Meanings left out because the student already explains the word in another way. */
  keptStudentText: number;
}

export interface ImportPlan {
  destinations: PlannedDestination[];
  totals: {
    folders: number;
    newFolders: number;
    lists: number;
    newLists: number;
    cards: number;
    glossaryLinks: number;
    completedLinks: number;
    duplicates: number;
    sameFront: number;
    keptStudentText: number;
  };
}

export function buildImportPlan(
  groups: readonly DestinationGroup[],
  glossary: ReadonlyMap<number, GlossaryPair[]>,
  cardsOf: (listId: string) => readonly ExistingCard[],
  options: { skipDuplicates: boolean; completeGlossary: boolean },
): ImportPlan {
  const destinations = groups.map((group): PlannedDestination => {
    const { entries, questions: _questions, ...target } = group;
    const existing = group.listId ? cardsOf(group.listId) : [];
    const stored = entries.filter((e) => !e.error).map((e) => toStoredCard(e, group.swapped));
    const report = findDuplicates(stored, existing);
    const hintsOf = (id: number) => (glossary.get(id) ?? []).map((pair) => hintFromPair(pair, group.swapped));

    const cards = new Map<number, PlannedCard>();
    const forExisting = new Map<string, WordHint[]>();
    const preview = stored.map((card) => {
      const hints = newMeanings([], hintsOf(card.id));
      const duplicate = report.duplicates.get(card.id) ?? null;
      const same = report.sameAs.get(card.id);
      if (!duplicate || !options.skipDuplicates) {
        cards.set(card.id, { key: card.id, front: card.front, back: card.back, hints });
      } else if (same?.entryId !== undefined) {
        // The same card twice in one list: one card, with the meanings of both rows.
        const first = cards.get(same.entryId);
        first?.hints.push(...newMeanings(first.hints, hints));
      } else if (same?.storedId) {
        const pending = forExisting.get(same.storedId) ?? [];
        forExisting.set(same.storedId, [...pending, ...newMeanings(pending, hints)]);
      }
      return { entryId: card.id, front: card.front, back: card.back, hints, duplicate };
    });

    const completions: PlannedCompletion[] = [];
    let keptStudentText = 0;
    if (options.completeGlossary) {
      const byId = new Map(existing.map((card) => [card.id, card]));
      for (const [cardId, hints] of forExisting) {
        const completion = completeStoredHints(byId.get(cardId)?.wordHintsJson, hints);
        keptStudentText += completion.keptStudentText.length;
        if (completion.add.length) completions.push({ cardId, hints: completion.add });
      }
    }
    const kinds = [...report.duplicates.values()];
    const completedLinks = completions.reduce((sum, c) => sum + c.hints.length, 0);
    return {
      ...target,
      cards: [...cards.values()],
      completions,
      preview,
      duplicatesInFile: kinds.filter((k) => k === "input").length,
      duplicatesInList: kinds.filter((k) => k === "list").length,
      sameFront: report.sameFront.size,
      glossaryLinks: [...cards.values()].reduce((sum, c) => sum + c.hints.length, 0) + completedLinks,
      completedLinks,
      keptStudentText,
    };
  }).filter((destination) => destination.preview.length > 0);

  const sum = (value: (d: PlannedDestination) => number) => destinations.reduce((total, d) => total + value(d), 0);
  const folderKeys = new Set(destinations.map((d) => d.folderId ?? d.folderKey));
  // A folder or list is created only with its first card.
  const created = destinations.filter((d) => !d.listId && d.cards.length > 0);
  return {
    destinations,
    totals: {
      folders: folderKeys.size,
      newFolders: new Set(created.filter((d) => !d.folderId).map((d) => d.folderKey)).size,
      lists: destinations.length,
      newLists: created.length,
      cards: sum((d) => d.cards.length),
      glossaryLinks: sum((d) => d.glossaryLinks),
      completedLinks: sum((d) => d.completedLinks),
      duplicates: sum((d) => d.duplicatesInFile + d.duplicatesInList),
      sameFront: sum((d) => d.sameFront),
      keptStudentText: sum((d) => d.keptStudentText),
    },
  };
}
