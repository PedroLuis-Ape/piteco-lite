/**
 * The exercises a card can be practised with, and the rules that pick which one is on screen.
 *
 * Until now these rules were scattered inline in the study screens (the mixed rotation, "knowledge has no
 * pronunciation", "a long answer is written instead of ordered"). They live here once, so a new exercise is a new
 * entry plus its view, and the screens ask this module instead of re-deciding.
 *
 * Nothing about what the student sees changes: the functions below are the same decisions, moved.
 */
import type { StudyKind } from "@/features/kits/kitDefinition";

export type ExerciseId = "flip" | "write" | "multiple-choice" | "unscramble" | "pronunciation";

/** How the student answers. */
export type ExerciseAnswer = "self-assess" | "type" | "choose" | "order" | "speak";
/** How the answer is judged. */
export type ExerciseCorrection = "self" | "tolerant" | "options" | "exact-order" | "speech";

export interface ExerciseDefinition {
  id: ExerciseId;
  answer: ExerciseAnswer;
  correction: ExerciseCorrection;
  /** The kinds of study this exercise makes sense for. */
  studyKinds: readonly StudyKind[];
}

const BOTH: readonly StudyKind[] = ["language", "knowledge"];

export const EXERCISES: readonly ExerciseDefinition[] = [
  { id: "flip", answer: "self-assess", correction: "self", studyKinds: BOTH },
  { id: "write", answer: "type", correction: "tolerant", studyKinds: BOTH },
  { id: "multiple-choice", answer: "choose", correction: "options", studyKinds: BOTH },
  { id: "unscramble", answer: "order", correction: "exact-order", studyKinds: BOTH },
  // Knowledge has no pronunciation to practise: nobody is learning how the answer sounds.
  { id: "pronunciation", answer: "speak", correction: "speech", studyKinds: ["language"] },
];

export function exerciseById(id: string): ExerciseDefinition | undefined {
  return EXERCISES.find((exercise) => exercise.id === id);
}

/** Whether an exercise is offered for this kind of study. */
export function isExerciseAllowed(kind: StudyKind, id: string): boolean {
  const exercise = exerciseById(id);
  // A mode that is not an exercise of its own ("mixed") is always allowed.
  return exercise ? exercise.studyKinds.includes(kind) : true;
}

/** The exercises "mixed" goes through, card after card, in this order. */
export const MIXED_ROTATION = ["flip", "write", "multiple-choice", "unscramble"] as const satisfies readonly ExerciseId[];

export function mixedExerciseFor(index: number): ExerciseId {
  return MIXED_ROTATION[index % MIXED_ROTATION.length];
}

/** Ordering words only works on a short sentence: one word has no order, and a paragraph is a chore. */
const UNSCRAMBLE_MIN_WORDS = 2;
const UNSCRAMBLE_MAX_WORDS = 14;

export function fitsUnscramble(answer: string | null | undefined): boolean {
  const words = String(answer ?? "").trim().split(/\s+/).filter(Boolean).length;
  return words >= UNSCRAMBLE_MIN_WORDS && words <= UNSCRAMBLE_MAX_WORDS;
}

/**
 * The exercise a requested mode turns into at a position. "mixed" rotates; and a knowledge list has no pronunciation,
 * so an old link to that mode opens writing instead.
 */
export function resolveExercise(mode: string, index: number, sideAgnostic: boolean): string {
  if (mode === "mixed") return mixedExerciseFor(index);
  if (mode === "pronunciation" && sideAgnostic) return "write";
  return mode;
}

/**
 * What is really drawn for a card. A knowledge answer too short or too long to put in order is written instead.
 * With no card yet there is nothing to judge, and the exercise stays.
 */
export function renderedExercise(exercise: string, sideAgnostic: boolean, card: { translation: string | null | undefined } | null | undefined): string {
  return exercise === "unscramble" && sideAgnostic && card && !fitsUnscramble(card.translation) ? "write" : exercise;
}
