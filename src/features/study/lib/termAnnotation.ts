import { folderGlossaryIdentity } from "./folderGlossaryCompact";

export type TermAnnotationScopeType = "personal" | "institution";

export interface TermAnnotationContext {
  scopeType: TermAnnotationScopeType;
  institutionId: string | null;
  side: "A" | "B";
  sourceLanguage: string | null;
  targetLanguage: string | null;
}

export interface TermAnnotationIdentity {
  scopeType: TermAnnotationScopeType;
  institutionId: string | null;
  normalizedTerm: string;
  side: "A" | "B";
  sourceLanguage: string | null;
  targetLanguage: string | null;
}

export interface TermAnnotationRecord extends TermAnnotationIdentity {
  id: string;
  userId: string;
  displayTerm: string;
  content: string;
  reminderEnabled: boolean;
  createdFromFlashcardId: string | null;
}

export function normalizeTermAnnotation(value: string): string {
  return folderGlossaryIdentity(value)
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function buildTermAnnotationIdentity(
  term: string,
  context: TermAnnotationContext,
): TermAnnotationIdentity {
  return {
    scopeType: context.scopeType,
    institutionId: context.scopeType === "institution" ? context.institutionId : null,
    normalizedTerm: normalizeTermAnnotation(term),
    side: context.side,
    sourceLanguage: context.sourceLanguage?.trim().toLowerCase() || null,
    targetLanguage: context.targetLanguage?.trim().toLowerCase() || null,
  };
}

export function matchesTermAnnotation(
  record: TermAnnotationIdentity,
  term: string,
  context: TermAnnotationContext,
): boolean {
  const identity = buildTermAnnotationIdentity(term, context);
  return record.scopeType === identity.scopeType
    && record.institutionId === identity.institutionId
    && record.normalizedTerm === identity.normalizedTerm
    && record.side === identity.side
    && record.sourceLanguage === identity.sourceLanguage
    && record.targetLanguage === identity.targetLanguage;
}
