/**
 * The flashcard each practice sentence brings with it. Every rule that comes in (MCP, Super Importador, the list page or
 * typed by hand) gets cards for its sentences, so the student can repeat in the card games before practising hard in
 * Estudo avançado.
 *
 * Front: the finished sentence, plain (the card games show text as it is, so no marks). Hint: where it came from (the
 * original of a rewrite, or the wrong sentence). Back: the short why of that sentence. Pure: no database here.
 */
import { stripSemanticMarkup } from "@/lib/semanticText";
import { completeSentence, type GrammarItem, type GrammarVariation } from "@/features/kits/grammarKit";

export interface VariationCard {
  term: string;
  translation: string;
  hint: string | null;
  short_explanation: string | null;
}

/** A rewrite exercise is written "original [KEY] → new __"; the card keeps only the new sentence, and the original as hint. */
const ARROW = /\s*(?:→|->|=>)\s*/u;

function splitRewrite(text: string): { before: string | null; after: string } {
  const parts = text.split(ARROW);
  if (parts.length < 2) return { before: null, after: text };
  const after = parts[parts.length - 1];
  const before = parts.slice(0, -1).join(" → ");
  return { before: before.trim() || null, after: after.trim() };
}



/** The card a sentence brings. */
export function cardFromVariation(item: Pick<GrammarItem, "regra" | "explicacao">, variation: GrammarVariation): VariationCard {
  const finished = splitRewrite(completeSentence(variation));
  const term = finished.after;
  const original = splitRewrite(variation.frase).before;
  const hint = original
    ? `Original: ${original}`
    : variation.exercicio === "correcao" && !variation.correta && variation.erro
      ? `✗ ${splitRewrite(variation.frase).after}`
      : null;
  const translation = (variation.explicacao?.trim() || item.explicacao.trim()).slice(0, 1000);
  return { term, translation, hint, short_explanation: item.regra.trim().slice(0, 1000) || null };
}

/** The text of a card front without the bold marks, to tell whether a list already has it. */
export const plainCardText = (text: string) => stripSemanticMarkup(text).replace(/\*\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
