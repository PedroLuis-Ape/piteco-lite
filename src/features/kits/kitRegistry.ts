import { GLOBAL_IMPORT_FORMAT, GLOBAL_IMPORT_LIMITS, GLOBAL_IMPORT_SCHEMA_VERSION } from "@/features/global-import/schema/globalImportSchema";
import type { KitDefinition, KitField } from "./kitDefinition";

/** What the app fills in itself. The AI never writes these. */
const APP_OWNED_FIELDS = [
  "id",
  "owner_id",
  "user_id",
  "institution_id",
  "folder_id",
  "list_id",
  "parent_card_id",
  "created_at",
  "updated_at",
  "deleted_at",
] as const;

const EXPLANATION = GLOBAL_IMPORT_LIMITS.maxExplanationLength;

function cardFields(front: string, back: string): readonly KitField[] {
  return [
    { name: "term", label: "O termo", required: true, maxLength: GLOBAL_IMPORT_LIMITS.maxTermLength, meaning: front },
    { name: "translation", label: "A tradução", required: true, maxLength: GLOBAL_IMPORT_LIMITS.maxTranslationLength, meaning: back },
    { name: "hint", label: "A dica", required: false, maxLength: EXPLANATION, meaning: "Pista curta que ajuda a lembrar sem entregar a resposta." },
    { name: "example_text", label: "O exemplo", required: false, maxLength: EXPLANATION, meaning: "Uma frase que usa o termo." },
    { name: "example_translation", label: "A tradução do exemplo", required: false, maxLength: EXPLANATION, meaning: "A frase de exemplo do outro lado." },
    { name: "detailed_explanation", label: "A explicação detalhada", required: false, maxLength: EXPLANATION, meaning: "Explicação mais longa, para quem quer entender melhor." },
    { name: "usage_notes", label: "As notas de uso", required: false, maxLength: EXPLANATION, meaning: "Quando e como usar, registro, contexto." },
    { name: "common_mistakes", label: "Os erros comuns", required: false, maxLength: EXPLANATION, meaning: "Erros que quem estuda costuma cometer." },
  ];
}

const IMPORT_FORMAT = { format: GLOBAL_IMPORT_FORMAT, schemaVersion: GLOBAL_IMPORT_SCHEMA_VERSION } as const;

/** Every list that holds a pair between two languages: today all the app's language study. */
export const LANGUAGE_KIT: KitDefinition = {
  id: "lingua",
  name: "Língua estrangeira",
  version: 1,
  studyKind: "language",
  studyTypes: ["language"],
  importFormat: IMPORT_FORMAT,
  fields: cardFields(
    "O termo, a palavra ou a frase na língua que se estuda.",
    "A tradução, na língua de quem estuda.",
  ),
  forbiddenFields: APP_OWNED_FIELDS,
};

/** Every list that is a question and its answer in one language. */
export const KNOWLEDGE_KIT: KitDefinition = {
  id: "conhecimento",
  name: "Conhecimento",
  version: 1,
  studyKind: "knowledge",
  studyTypes: ["general", "math", "visual"],
  importFormat: IMPORT_FORMAT,
  fields: cardFields(
    "A pergunta ou o conceito a lembrar.",
    "A resposta.",
  ),
  forbiddenFields: APP_OWNED_FIELDS,
};

export const KITS: readonly KitDefinition[] = [LANGUAGE_KIT, KNOWLEDGE_KIT];

export function kitById(id: string): KitDefinition | undefined {
  return KITS.find((kit) => kit.id === id);
}

/**
 * The kit of a list, by its stored `study_type`. A list without one is a language list, as it always was; any other
 * value is knowledge study, which is how the study screens already read it.
 */
export function kitForStudyType(studyType: string | null | undefined): KitDefinition {
  return !studyType || studyType === LANGUAGE_KIT.studyTypes[0] ? LANGUAGE_KIT : KNOWLEDGE_KIT;
}
