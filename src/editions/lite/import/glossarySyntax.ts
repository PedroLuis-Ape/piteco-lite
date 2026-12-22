/**
 * The text of a "Glossário" cell: `good = bom | morning = manhã`.
 *
 * - Pairs are separated by `|`. In each pair the first `=` divides the expression from its translation; any other `=`
 *   belongs to the translation.
 * - `\|`, `\=` and `\\` are the characters themselves. A backslash before anything else is just a backslash.
 * - A pair that cannot be read comes back with an `error`: nothing is dropped silently.
 * The quotes of the CSV are read before this, by parseSimpleCards.
 */
import { findGlossaryOccurrences } from "@/features/study/lib/glossaryLayers";

/** Which text of the line a pair explains: the one before the slash (or the front column), or the other one. */
export type GlossarySide = "left" | "right";

export interface GlossaryPair {
  of: GlossarySide;
  /** The pair as it is written in the file; the student corrects this text. */
  raw: string;
  text: string;
  translation: string;
  /** Only the JSON files have it. */
  note?: string;
  error: string | null;
}

export const MAX_GLOSSARY_TEXT = 500;

const MSG_NO_EQUALS = "Falta o sinal de igual. Escreva assim: palavra = tradução.";
const MSG_NO_TEXT = "Falta a palavra antes do sinal de igual.";
const MSG_NO_TRANSLATION = "Falta a tradução depois do sinal de igual.";
const MSG_LONG = `Texto muito longo (mais de ${MAX_GLOSSARY_TEXT} letras).`;

/** Cuts on every separator that is not escaped, leaving the escapes in place. */
function splitUnescaped(text: string, separator: string, limit = Infinity): string[] {
  const parts: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && i + 1 < text.length) {
      current += text[i] + text[i + 1];
      i++;
    } else if (text[i] === separator && parts.length < limit - 1) {
      parts.push(current);
      current = "";
    } else {
      current += text[i];
    }
  }
  return [...parts, current];
}

const unescape = (text: string) => text.replace(/\\([|=\\])/g, "$1").trim();
const escape = (text: string) => text.replace(/[|=\\]/g, "\\$&");

export function parseGlossaryPair(raw: string, of: GlossarySide): GlossaryPair {
  const trimmed = raw.trim();
  const parts = splitUnescaped(trimmed, "=", 2);
  const text = unescape(parts[0]);
  const translation = unescape(parts[1] ?? "");
  let error: string | null = null;
  if (parts.length < 2) error = MSG_NO_EQUALS;
  else if (!text) error = MSG_NO_TEXT;
  else if (!translation) error = MSG_NO_TRANSLATION;
  else if (text.length > MAX_GLOSSARY_TEXT || translation.length > MAX_GLOSSARY_TEXT) error = MSG_LONG;
  return { of, raw: trimmed, text, translation, error };
}

/** Every pair of a cell, in order. An empty piece ("a = b |") holds no data and is not a pair. */
export function parseGlossaryCell(cell: string, of: GlossarySide): GlossaryPair[] {
  return splitUnescaped(cell, "|").filter((part) => part.trim()).map((part) => parseGlossaryPair(part, of));
}

/** The opposite of parseGlossaryCell, for templates and for a pair that did not come from a cell. */
export function formatGlossaryPairs(pairs: ReadonlyArray<Pick<GlossaryPair, "text" | "translation">>): string {
  return pairs.map((pair) => `${escape(pair.text)} = ${escape(pair.translation)}`).join(" | ");
}

/** Why a well written pair would never show in the study: its expression is not in the text of the card. */
export function glossaryPairProblem(pair: GlossaryPair, card: { left: string; right: string }): string | null {
  if (pair.error) return pair.error;
  if (findGlossaryOccurrences(pair.of === "left" ? card.left : card.right, pair.text).length > 0) return null;
  return `"${pair.text}" não aparece ${pair.of === "left" ? "na frente" : "no verso"} deste card.`;
}
