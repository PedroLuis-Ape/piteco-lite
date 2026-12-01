/**
 * A kit says what one kind of study content looks like: which fields an item has, what each one means and which
 * limits it keeps. The contract the AI receives and the validator the importer runs are generated from it, so they
 * cannot drift apart.
 *
 * This is the first step of the move from "a card is a language pair" to "any kind of study". Nothing about stored
 * data changes here: a kit only describes content that already exists.
 */
export type StudyKind = "language" | "knowledge";

export interface KitField {
  /** The name used in the import file and in the database. */
  name: string;
  /** How a message names it: "O termo", "A tradução". */
  label: string;
  required: boolean;
  maxLength: number;
  /** What the AI must put there. Written for the AI, in Portuguese. */
  meaning: string;
}

export interface KitDefinition {
  /** Stable. It never changes once a kit exists. */
  id: string;
  name: string;
  /** Raised whenever fields or rules change, so a file can say which contract it was written for. */
  version: number;
  studyKind: StudyKind;
  /** The `lists.study_type` values this kit covers. */
  studyTypes: readonly string[];
  /** The import file format this kit is written in. */
  importFormat: { format: string; schemaVersion: number };
  fields: readonly KitField[];
  /** Fields the AI must never write: they belong to the app. */
  forbiddenFields: readonly string[];
}

/** `lingua@1`: what a file declares to say which contract it follows. */
export function kitContractId(kit: Pick<KitDefinition, "id" | "version">): string {
  return `${kit.id}@${kit.version}`;
}
