import {
  classifyLanguageText,
  languageCodesMatch,
  type LanguageScore,
} from "@/lib/languageClassifier";

export interface StudyDeckCardText {
  term: string;
  translation: string;
}

export interface DeckOrientationEvidence {
  inspectedCards: number;
  classifiedCards: number;
  invertedCards: number;
  inversionRatio: number;
  minimumClassifiedCards: number;
  minimumInvertedCards: number;
  requiredInversionRatio: number;
  samples: Array<{
    term: LanguageScore;
    translation: LanguageScore;
    inverted: boolean;
  }>;
}

export interface DeckOrientation {
  langA: string;
  langB: string;
  inverted: boolean;
  evidence: DeckOrientationEvidence;
}

export const MINIMUM_CLASSIFIED_CARDS = 8;
export const REQUIRED_INVERSION_RATIO = 0.8;
export const MINIMUM_INVERTED_CARDS = 8;
export const MINIMUM_WORDS_PER_SIDE = 2;
/**
 * The decision is an aggregate vote (>= 8 voters and >= 80% agreement), so a spread sample
 * answers the same as the full deck. Classifying every card of a 21,000-card list cost
 * ~200 ms of main thread before the first card could appear. Decks up to this size are
 * still inspected card by card, so nothing changes for them.
 */
export const MAXIMUM_ORIENTATION_SAMPLE = 600;

/**
 * Um lado só vota se tiver conteúdo suficiente para ser evidência: palavra
 * única ("the", "com", "Hotel.", "Pizza.") não decide orientação de deck.
 */
export function isVoteWorthyText(text: string): boolean {
  const words = String(text ?? "")
    .trim()
    .split(/\s+/)
    .filter((word) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(word));
  return words.length >= MINIMUM_WORDS_PER_SIDE;
}

// Short noun phrases ("assento no corredor" / "aisle seat") carry none of the words the classifier
// votes with, so whole decks reached no vote and Portuguese was spoken with the English voice. Spelling
// tells these two languages apart: on the 29,000 phrases of a real library the classifier was sure
// about, this agrees 98% of the time. It only ever compares the two sides of one card.
const PORTUGUESE_SPELLING = /ção|ções|ão\b|ões\b|nh|lh|[ãõçáéíóúâêô]|\b(?:o|os|as|um|uma|de|do|da|dos|das|no|na|nos|nas|em|para|com|por|que|e|eu|meu|minha)\b|(?:ado|ada|ados|adas|ento|mento|eiro|eira|dade|agem|oso|osa|ar|ir|ia|ico|ica)\b/giu;
const ENGLISH_SPELLING = /\b(?:the|an|of|in|on|at|to|for|with|and|or|by|from|my|your)\b|th|sh|ck|ght|wh|oo|ee|ing\b|tion\b|ly\b|ness\b|ment\b|(?:ed|er|le|y|ge|te)\b/giu;
/** A small deck can decide only if every card agrees. */
export const MINIMUM_UNANIMOUS_SPELLING_CARDS = 5;

const portugueseLean = (text: string) => (text.match(PORTUGUESE_SPELLING)?.length ?? 0) - (text.match(ENGLISH_SPELLING)?.length ?? 0);

/** For an English/Portuguese deck the classifier could not judge: do its sides read the wrong way round? */
export function spellingSaysInverted(langA: string, langB: string, cards: readonly StudyDeckCardText[]): boolean {
  const portugueseOnB = languageCodesMatch(langA, "en") && languageCodesMatch(langB, "pt");
  const portugueseOnA = languageCodesMatch(langA, "pt") && languageCodesMatch(langB, "en");
  if (!portugueseOnA && !portugueseOnB) return false;
  let inverted = 0;
  let voters = 0;
  const stride = Math.max(1, Math.ceil(cards.length / MAXIMUM_ORIENTATION_SAMPLE));
  for (let index = 0; index < cards.length; index += stride) {
    const { term, translation } = cards[index];
    if (!isVoteWorthyText(term) || !isVoteWorthyText(translation)) continue;
    const termLean = portugueseLean(term);
    const translationLean = portugueseLean(translation);
    if (termLean === translationLean) continue;
    voters += 1;
    if ((termLean > translationLean) === portugueseOnB) inverted += 1;
  }
  if (voters >= MINIMUM_CLASSIFIED_CARDS) return inverted >= MINIMUM_INVERTED_CARDS && inverted / voters >= REQUIRED_INVERSION_RATIO;
  return voters >= MINIMUM_UNANIMOUS_SPELLING_CARDS && inverted === voters;
}

/**
 * Resolve the effective languages for a deck without mutating cards or
 * persisting anything. Both sides of a card must be high-confidence before
 * they can contribute to the aggregate decision.
 */
export function resolveDeckOrientation({
  langA,
  langB,
  cards,
}: {
  langA: string;
  langB: string;
  cards: readonly StudyDeckCardText[];
}): DeckOrientation {
  const samples: DeckOrientationEvidence["samples"] = [];

  // Evenly spaced and deterministic: the same deck always yields the same sample.
  const stride = Math.max(1, Math.ceil(cards.length / MAXIMUM_ORIENTATION_SAMPLE));
  let inspected = 0;
  for (let index = 0; index < cards.length; index += stride) {
    const card = cards[index];
    inspected += 1;
    const term = classifyLanguageText(card.term);
    const translation = classifyLanguageText(card.translation);
    // O classificador devolve null para texto ambíguo/curto ("No.", "OK.",
    // "Hotel.", "Pizza."). Esses cards simplesmente não votam. Exigir
    // confiança `high` POR CARD matava o sinal em frases reais e curtas
    // ("Eu sou o Pedro"), então a decisão é agregada: muitos votos concordando.
    // Além disso, palavra única não vota: sem esta guarda, 8 cards triviais
    // ("com" → "the") atingiriam o mínimo e inverteriam o deck.
    if (!term || !translation) continue;
    if (!isVoteWorthyText(card.term) || !isVoteWorthyText(card.translation)) continue;

    samples.push({
      term,
      translation,
      inverted: languageCodesMatch(term.lang, langB) && languageCodesMatch(translation.lang, langA),
    });
  }

  const invertedCards = samples.filter((sample) => sample.inverted).length;
  const inversionRatio = samples.length > 0 ? invertedCards / samples.length : 0;
  const judged = samples.length >= MINIMUM_CLASSIFIED_CARDS;
  const inverted = languageCodesMatch(langA, langB) === false
    && (judged
      ? invertedCards >= MINIMUM_INVERTED_CARDS && inversionRatio >= REQUIRED_INVERSION_RATIO
      : spellingSaysInverted(langA, langB, cards));

  return {
    langA: inverted ? langB : langA,
    langB: inverted ? langA : langB,
    inverted,
    evidence: {
      inspectedCards: inspected,
      classifiedCards: samples.length,
      invertedCards,
      inversionRatio,
      minimumClassifiedCards: MINIMUM_CLASSIFIED_CARDS,
      minimumInvertedCards: MINIMUM_INVERTED_CARDS,
      requiredInversionRatio: REQUIRED_INVERSION_RATIO,
      samples: samples.slice(0, 12),
    },
  };
}

/** Keeps custom labels attached to the effective side after a safe inversion. */
export function resolveEffectiveSideLabels({
  labelA,
  labelB,
  inverted,
}: {
  labelA: string;
  labelB: string;
  inverted: boolean;
}): { labelA: string; labelB: string } {
  return inverted ? { labelA: labelB, labelB: labelA } : { labelA, labelB };
}
