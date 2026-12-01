export interface StudySourceInstitutionInput {
  resourceKind: "list" | "collection";
  listInstitutionId?: string | null;
  selectedInstitutionId?: string | null;
}

export interface CollectionStudyInstitutionInput {
  institutionLoading: boolean;
  selectedInstitutionId?: string | null;
  isPublicRoute: boolean;
}

/**
 * Lists carry their institution on the list row. Legacy collections do not,
 * so collection study follows the active school/class context instead of
 * leaving the Reforço query in its disabled `undefined` scope.
 */
export function resolveStudySourceInstitutionId({
  resourceKind,
  listInstitutionId,
  selectedInstitutionId,
}: StudySourceInstitutionInput): string | null {
  if (resourceKind === "list") return listInstitutionId ?? null;
  return selectedInstitutionId ?? null;
}

/**
 * Collection study has no institution column in the legacy schema. Keep the
 * Reforço query disabled while the sidebar selection is being restored, and
 * never attach a private institution to a public collection route.
 */
export function resolveCollectionStudyInstitutionId({
  institutionLoading,
  selectedInstitutionId,
  isPublicRoute,
}: CollectionStudyInstitutionInput): string | null | undefined {
  if (isPublicRoute) return null;
  if (institutionLoading) return undefined;
  return selectedInstitutionId ?? null;
}
