/**
 * The one place that decides, for any kind of study, what a card asks, what it expects back and what the task says.
 * Language study goes between two languages. Knowledge study is a question and its answer, and needs only one language.
 */
import { getLanguageBaseCode } from "@/lib/languageClassifier";
import { kitForStudyType } from "@/features/kits/kitRegistry";
import type { StudyKind } from "@/features/kits/kitDefinition";
import { fitsUnscramble, isExerciseAllowed } from "@/features/exercises/exerciseRegistry";
import { cleanStudySide, resolveStudySides, type Direction, type StudySide } from "./resolveStudySides";
import { directionToRewriteSide, resolveRewriteSideForCard, type WriteActivityMode, type WriteRewritePromptMode } from "./writeActivityMode";

export type { StudyKind };

/** Which kind of study a list is: decided by its kit, the one place that knows what each kit covers. */
export function studyKindOf(studyType: string | null | undefined): StudyKind {
  return kitForStudyType(studyType).studyKind;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "inglês", pt: "português", fr: "francês", es: "espanhol", de: "alemão", it: "italiano", ja: "japonês", zh: "chinês", ko: "coreano", ru: "russo", ar: "árabe", hi: "híndi", nl: "holandês", pl: "polonês", tr: "turco", sv: "sueco",
};

/** A language as a Portuguese sentence says it, or null when it is not a language this list knows. */
export function languageNameInPortuguese(code: string | null | undefined): string | null {
  return LANGUAGE_NAMES[getLanguageBaseCode(code) ?? ""] ?? null;
}

const inLanguage = (side: Pick<StudySide, "lang" | "label">) => {
  const name = languageNameInPortuguese(side.lang);
  return name ? `em ${name}` : side.label ? `em ${side.label}` : "";
};

/** Which side is fixed by a chosen rewrite language. Null when the choice does not apply to this list. */
export function rewriteSideOfLanguage(language: string | null | undefined, langA: string | null | undefined, langB: string | null | undefined): "a" | "b" | null {
  const wanted = getLanguageBaseCode(language);
  if (!wanted) return null;
  const a = getLanguageBaseCode(langA);
  const b = getLanguageBaseCode(langB);
  if (a === b) return null;
  return wanted === a ? "a" : wanted === b ? "b" : null;
}

/** Rewriting in a language only has a choice to make when a language list really has two. */
export function asksRewriteLanguage(kind: StudyKind, langA: string | null | undefined, langB: string | null | undefined): boolean {
  if (kind !== "language") return false;
  const a = getLanguageBaseCode(langA);
  const b = getLanguageBaseCode(langB);
  return Boolean(a && b && a !== b);
}

export interface CardTask {
  instruction: string;
  placeholder: string;
  ariaLabel: string;
}

/** A short front with no question of its own reads as a term to define. Anything longer already says what it asks. */
function knowledgeInstruction(prompt: string): string {
  const text = prompt.trim();
  const isTerm = text.split(/\s+/).length <= 4 && !/[?:!.…]$/.test(text);
  return isTerm ? `Qual é a definição de “${text}”?` : "Responda:";
}

export interface CardOrientationInput {
  kind: StudyKind;
  sideA: StudySide;
  sideB: StudySide;
  direction: Direction | string;
  cardKey: string;
  activity?: WriteActivityMode;
  rewritePromptMode?: WriteRewritePromptMode;
  /** Whether the rewrite target is still hidden behind the audio. */
  listening?: boolean;
  rewriteLanguage?: string | null;
}

export interface CardOrientation {
  promptSide: StudySide;
  answerSide: StudySide;
  isAFirst: boolean;
  rewriteSide: "a" | "b";
  rewriting: boolean;
  task: CardTask;
}

export function resolveCardOrientation(input: CardOrientationInput): CardOrientation {
  const rewriting = input.kind === "language" && input.activity === "rewrite";
  const fixedSide = rewriteSideOfLanguage(input.rewriteLanguage, input.sideA.lang, input.sideB.lang);
  const rewriteSide = fixedSide ?? resolveRewriteSideForCard(input.cardKey, directionToRewriteSide(input.direction));

  if (rewriting) {
    const target = rewriteSide === "a" ? input.sideA : input.sideB;
    const where = inLanguage(target);
    const visible = input.rewritePromptMode !== "listening";
    const task: CardTask = visible
      ? { instruction: `Reescreva ${where} exatamente a frase acima:`.replace(/\s+/g, " "), placeholder: "Reescreva a frase exatamente como está acima...", ariaLabel: "Reescreva a frase que está visível" }
      : input.listening
        ? { instruction: `Ouça e escreva ${where} a frase sem vê-la:`.replace(/\s+/g, " "), placeholder: "Digite o que você ouviu...", ariaLabel: "Digite a frase que você ouviu" }
        : { instruction: `Reescreva ${where} a frase revelada:`.replace(/\s+/g, " "), placeholder: "Reescreva a frase correta...", ariaLabel: "Reescreva a frase correta" };
    // The rewrite target is both what is asked and what is expected: clean for judging, stored text to draw.
    const side = cleanStudySide(target);
    return { promptSide: side, answerSide: side, isAFirst: rewriteSide === "a", rewriteSide, rewriting, task };
  }

  const sides = resolveStudySides(input.sideA, input.sideB, input.kind === "knowledge" ? "a-b" : input.direction, input.cardKey);
  const task: CardTask = input.kind === "knowledge"
    ? { instruction: knowledgeInstruction(sides.promptSide.text), placeholder: "Digite sua resposta...", ariaLabel: "Digite sua resposta" }
    : { instruction: inLanguage(sides.answerSide) ? `Escreva ${inLanguage(sides.answerSide)}:` : "Escreva a resposta:", placeholder: "Digite sua resposta...", ariaLabel: "Digite sua resposta" };
  return { ...sides, rewriteSide, rewriting, task };
}

export function choiceTask(kind: StudyKind, answerSide: Pick<StudySide, "lang" | "label">) {
  return kind === "knowledge"
    ? { instruction: "Escolha a resposta certa:", correct: "Você escolheu a resposta certa." }
    : { instruction: `Escolha a tradução ${inLanguage(answerSide)}:`.replace(/\s+/g, " "), correct: "Você escolheu a tradução certa." };
}

export type StudyModeChoice = "flip" | "write" | "multiple" | "unscramble" | "mixed" | "pronunciation";

/** Knowledge has no pronunciation to practise: nobody is learning how the answer sounds. */
export function isModeAllowed(kind: StudyKind, mode: string): boolean {
  return isExerciseAllowed(kind, mode);
}

export { fitsUnscramble };
