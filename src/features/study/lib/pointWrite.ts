import { stripSemanticMarkup } from "@/lib/semanticText";
import { evaluateRewriteAnswer } from "./writeRewriteEvaluation";

/**
 * Escrita pontual: the spelling check of the pencil on a card. It reuses the app's own rewrite evaluation (the one the
 * rewrite activity uses: accents count, casing and terminal punctuation do not) and demands the EXACT text; a close
 * spelling is not accepted. The expected text is always the clean text: formatting markers never belong to the answer.
 */
export type PointWriteVerdict = "right" | "wrong" | "empty";

export function judgePointWrite(typed: string, expected: string): PointWriteVerdict {
  if (!typed.trim()) return "empty";
  const clean = stripSemanticMarkup(expected);
  if (!clean.trim()) return "empty";
  const result = evaluateRewriteAnswer({ userAnswer: stripSemanticMarkup(typed), correctAnswer: clean });
  return result.status === "exact" ? "right" : "wrong";
}
