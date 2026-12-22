import { resolveDeckOrientation, type StudyDeckCardText } from "./resolveDeckOrientation";
import { resolveEffectiveListSettings } from "./resolveStudySides";

/**
 * Which language each side of a Reforço card speaks — the single rule shared by Study and MixedStudy.
 *
 * Reforço de Palavras (`word_reinforcement`) follows the collection contract (`word.prepare`): side A is
 * always the studied language and side B the meaning in Portuguese, whatever side the word had in the
 * list it was captured from. So the collection's own languages answer, and the origin list never
 * decides: a word taken from the back of a Portuguese→English list ("revenue", Avançado 001) used to be
 * read in Portuguese about a second after the card appeared, once the origin finished loading.
 *
 * Reforço de Frases (`reinforcement`) copies the source sentence as it is, so its sides speak the source
 * list's *effective* languages (list/folder settings, then the deck vote), when the origin is known.
 *
 * Screens must not read `source.lang_a` / `source.lang_b` directly (contract test).
 */
export interface SideLanguages {
  langA: string;
  langB: string;
}

export function reinforcementSideLanguages(input: {
  systemKind: string | null | undefined;
  collection: SideLanguages;
  source?: SideLanguages | null;
}): SideLanguages {
  if (input.systemKind === "reinforcement" && input.source?.langA && input.source.langB) {
    return { langA: input.source.langA, langB: input.source.langB };
  }
  return { langA: input.collection.langA, langB: input.collection.langB };
}

/** The languages a study session of the source list would use: its settings, then the deck vote. */
export function sourceListSideLanguages(
  list: Parameters<typeof resolveEffectiveListSettings>[0],
  folder: Parameters<typeof resolveEffectiveListSettings>[1],
  cards: StudyDeckCardText[],
): SideLanguages {
  const settings = resolveEffectiveListSettings(list, folder);
  const orientation = resolveDeckOrientation({ langA: settings.langA, langB: settings.langB, cards });
  return { langA: orientation.langA, langB: orientation.langB };
}

const foldForMatch = (text: string | null | undefined) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();

/**
 * The side of a Reforço de Palavras card that holds the word, read from the card itself: the side whose
 * text matches the stored word, else the side opposite the stored meaning, else the front (collection
 * contract). `word_side` records where the word was in the *origin* card and must not be used here.
 */
export function reinforcementWordSideOnCard(
  card: { term: string | null | undefined; translation: string | null | undefined },
  point: { word_text: string | null | undefined; translation_text: string | null | undefined },
): "A" | "B" {
  const term = foldForMatch(card.term);
  const translation = foldForMatch(card.translation);
  const word = foldForMatch(point.word_text);
  const meaning = foldForMatch(point.translation_text);
  if (word) {
    if (term === word) return "A";
    if (translation === word) return "B";
  }
  if (meaning) {
    if (translation === meaning) return "A";
    if (term === meaning) return "B";
  }
  return "A";
}
