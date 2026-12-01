export type AccountGlossaryScopeKind = "personal" | "institution" | "consolidated";

export interface AccountGlossaryScope {
  id: string;
  kind: AccountGlossaryScopeKind;
  label: string;
  institutionId: string | null;
}

export interface InstitutionScopeRow {
  id: string;
  name: string;
}

export interface ScopeListLike {
  id: string;
  title: string;
  institution_id?: string | null;
  owner_id?: string | null;
}

export interface FilterCoverageListsOptions {
  /**
   * Dono do material auditado. Quando informado, o escopo `personal` passa a
   * significar "minhas listas" de verdade.
   *
   * Antes o escopo pessoal era apenas "lista sem instituição", entao qualquer
   * lista publica de outro professor que o RLS deixasse visivel entrava no
   * denominador. O efeito era um percentual calculado sobre material que o
   * usuario nao controla — e que por isso nao responde "meu material esta
   * coberto?".
   */
  ownerId?: string | null;
}

export function getAccountGlossaryScopeOptions(
  institutions: InstitutionScopeRow[],
): AccountGlossaryScope[] {
  const unique = new Map<string, InstitutionScopeRow>();
  institutions.forEach((institution) => {
    if (institution.id && institution.name.trim()) unique.set(institution.id, institution);
  });

  return [
    { id: "personal", kind: "personal", label: "Pessoal", institutionId: null },
    ...Array.from(unique.values())
      .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"))
      .map((institution) => ({
        id: `institution:${institution.id}`,
        kind: "institution" as const,
        label: institution.name,
        institutionId: institution.id,
      })),
    { id: "consolidated", kind: "consolidated", label: "Consolidado", institutionId: null },
  ];
}

export function filterCoverageListsByScope<T extends ScopeListLike>(
  scope: AccountGlossaryScope,
  lists: T[],
  options: FilterCoverageListsOptions = {},
): T[] {
  const ownerId = options.ownerId ?? null;
  const isOwnList = (list: T) => Boolean(ownerId) && list.owner_id === ownerId;

  if (scope.kind === "consolidated") {
    if (!ownerId) return lists;
    // Consolidado = minhas listas + listas de instituicao visiveis.
    return lists.filter((list) => list.institution_id != null || isOwnList(list));
  }

  if (scope.kind === "personal") {
    if (!ownerId) return lists.filter((list) => list.institution_id == null);
    // Contrato do escopo da conta: TODAS as listas vivas do dono, inclusive as
    // vinculadas a instituicao. Exigir tambem `institution_id == null` deixava
    // listas proprias de fora do denominador.
    return lists.filter(isOwnList);
  }

  return lists.filter((list) => list.institution_id === scope.institutionId);
}

export function accountGlossaryScopeStorageKey(userId: string): string {
  return `app-piteco:account-glossary-scope:${userId}`;
}

export function isAccountGlossaryScope(value: unknown): value is AccountGlossaryScope {
  if (!value || typeof value !== "object") return false;
  const scope = value as Record<string, unknown>;
  return typeof scope.id === "string"
    && (scope.kind === "personal" || scope.kind === "institution" || scope.kind === "consolidated")
    && typeof scope.label === "string"
    && (typeof scope.institutionId === "string" || scope.institutionId === null);
}
