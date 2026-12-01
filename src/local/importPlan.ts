import {
  validateLocalPackage,
  type LocalPackage,
  type LocalPackageIssue,
  type LocalPackageRow,
  type LocalPackageValidation,
} from "./packageSchema";

/** Tables are ordered so foreign-key parents are written before children. */
export const LOCAL_IMPORT_ORDER = [
  "institutions",
  "profiles",
  "folders",
  "lists",
  "collections",
  "flashcards",
  "account_glossary",
  "folder_glossary",
  "list_glossary",
  "collection_lists",
  "local_favorites",
  "embedded_lists",
  "embedded_list_cards",
  "folder_texts",
  "notes",
  "videos",
  "user_study_preferences",
  "study_sessions",
  "study_progress_events",
  "media_assets",
  "recovery_rows",
  "app_preferences",
  "ape_notebooks",
  "ape_sources",
  "ape_source_chunks",
  "ape_notes",
  "ape_artifacts",
  "ape_mcp_runs",
] as const;

export type LocalImportOperation = {
  table: string;
  rows: LocalPackageRow[];
};

export type LocalImportPlan = {
  package: LocalPackage;
  validation: LocalPackageValidation;
  operations: LocalImportOperation[];
  totalRows: number;
  summary: string;
};

/**
 * Builds a deterministic write plan. It performs no writes; callers can show
 * the summary for review and then run the operations inside one SQLite
 * transaction. Invalid input returns a plan with no operations.
 */
export function buildLocalImportPlan(input: unknown): LocalImportPlan {
  const validation = validateLocalPackage(input);
  if (!validation.ok || !validation.package) {
    return {
      package: validation.package as LocalPackage,
      validation,
      operations: [],
      totalRows: 0,
      summary: "Importação recusada: corrija os erros de validação antes de gravar.",
    };
  }

  const operations = LOCAL_IMPORT_ORDER
    .map((table) => ({ table, rows: validation.package!.tables[table] ?? [] }))
    .filter((operation) => operation.rows.length > 0);
  const totalRows = operations.reduce((total, operation) => total + operation.rows.length, 0);
  const tableSummary = operations.map((operation) => `${operation.rows.length} ${operation.table}`).join(", ");
  return {
    package: validation.package,
    validation,
    operations,
    totalRows,
    summary: `Importação validada: ${totalRows} registros (${tableSummary || "sem registros"}).`,
  };
}

export function formatImportIssues(issues: LocalPackageIssue[], limit = 8): string[] {
  return issues.slice(0, limit).map((item) => {
    const location = `${item.table ?? ""}${item.row === undefined ? "" : `[${item.row}]`}${item.field ? `.${item.field}` : ""}`;
    return `${location ? `${location}: ` : ""}${item.message}`;
  });
}

