/**
 * Portable export contract for the Windows migration.
 *
 * This module deliberately has no Tauri or Supabase dependency. An export can
 * therefore be checked before opening SQLite, and the same checks can be used
 * by a future import UI and by a command-line recovery tool.
 */

export const LOCAL_PACKAGE_VERSION = 1 as const;

export type LocalPackageRow = Record<string, unknown>;

export type LocalPackageTables = {
  institutions?: LocalPackageRow[];
  profiles?: LocalPackageRow[];
  folders?: LocalPackageRow[];
  lists?: LocalPackageRow[];
  flashcards?: LocalPackageRow[];
  account_glossary?: LocalPackageRow[];
  folder_glossary?: LocalPackageRow[];
  list_glossary?: LocalPackageRow[];
  collections?: LocalPackageRow[];
  collection_lists?: LocalPackageRow[];
  local_favorites?: LocalPackageRow[];
  embedded_lists?: LocalPackageRow[];
  embedded_list_cards?: LocalPackageRow[];
  folder_texts?: LocalPackageRow[];
  notes?: LocalPackageRow[];
  videos?: LocalPackageRow[];
  user_study_preferences?: LocalPackageRow[];
  study_sessions?: LocalPackageRow[];
  study_progress_events?: LocalPackageRow[];
  media_assets?: LocalPackageRow[];
  recovery_rows?: LocalPackageRow[];
  app_preferences?: LocalPackageRow[];
  ape_notebooks?: LocalPackageRow[];
  ape_sources?: LocalPackageRow[];
  ape_source_chunks?: LocalPackageRow[];
  ape_notes?: LocalPackageRow[];
  ape_artifacts?: LocalPackageRow[];
  ape_mcp_runs?: LocalPackageRow[];
};

export type LocalPackage = {
  version: number;
  exported_at?: string;
  source_project?: string;
  owner_id?: string;
  source_owner_id?: string;
  tables: LocalPackageTables;
  media?: LocalPackageRow[];
};

export type LocalPackageIssue = {
  code:
    | "invalid-package"
    | "unsupported-version"
    | "invalid-table"
    | "missing-id"
    | "duplicate-id"
    | "missing-owner"
    | "owner-mismatch"
    | "missing-reference"
    | "cross-owner-reference"
    | "invalid-parent"
    | "invalid-media";
  table?: string;
  row?: number;
  field?: string;
  message: string;
};

export type LocalPackageCounts = Record<string, number> & { media: number };

export type LocalPackageValidation = {
  ok: boolean;
  package: LocalPackage | null;
  counts: LocalPackageCounts;
  owners: string[];
  issues: LocalPackageIssue[];
};

const TABLE_NAMES = [
  "institutions",
  "profiles",
  "folders",
  "lists",
  "flashcards",
  "account_glossary",
  "folder_glossary",
  "list_glossary",
  "collections",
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
] as const satisfies readonly (keyof LocalPackageTables)[];

function isRecord(value: unknown): value is LocalPackageRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function rowId(row: LocalPackageRow): string | null {
  return nonEmptyString(row.id) ? row.id.trim() : null;
}

function ownerId(row: LocalPackageRow, table: string): string | null {
  if (table === "profiles") return nonEmptyString(row.id) ? row.id.trim() : (nonEmptyString(row.account_id) ? row.account_id.trim() : null);
  if (table === "recovery_rows") return nonEmptyString(row.owner_id) ? row.owner_id.trim() : null;
  const key = table === "notes" || table === "user_study_preferences" || table === "study_sessions" || table === "study_progress_events"
    ? "user_id"
    : "owner_id";
  return nonEmptyString(row[key]) ? row[key].trim() : null;
}

function tableRows(value: unknown): LocalPackageRow[] | null {
  return Array.isArray(value) && value.every(isRecord) ? value : null;
}

function issue(
  issues: LocalPackageIssue[],
  data: Omit<LocalPackageIssue, "message"> & { message: string },
): void {
  issues.push(data);
}

function makeCounts(tables: LocalPackageTables, media: LocalPackageRow[]): LocalPackageCounts {
  const counts = { media: media.length } as LocalPackageCounts;
  for (const table of TABLE_NAMES) counts[table] = tables[table]?.length ?? 0;
  return counts;
}

function normalizePackage(input: unknown, issues: LocalPackageIssue[]): LocalPackage | null {
  if (!isRecord(input)) {
    issue(issues, { code: "invalid-package", message: "O pacote precisa ser um objeto JSON." });
    return null;
  }

  const version = input.version;
  if (typeof version !== "number" || !Number.isInteger(version)) {
    issue(issues, { code: "invalid-package", field: "version", message: "version precisa ser um inteiro." });
  } else if (version !== LOCAL_PACKAGE_VERSION) {
    issue(issues, { code: "unsupported-version", field: "version", message: `Versão ${version} não suportada; esperada ${LOCAL_PACKAGE_VERSION}.` });
  }

  const rawTables = isRecord(input.tables) ? input.tables : input;
  const tables = {} as LocalPackageTables;
  for (const table of TABLE_NAMES) {
    const rows = tableRows(rawTables[table]);
    if (rawTables[table] !== undefined && rows === null) {
      issue(issues, { code: "invalid-table", table, message: `${table} precisa ser uma lista de objetos.` });
    }
    tables[table] = rows ?? [];
  }

  const media = tableRows(input.media) ?? [];
  if (input.media !== undefined && !tableRows(input.media)) {
    issue(issues, { code: "invalid-media", field: "media", message: "media precisa ser uma lista de objetos." });
  }

  return {
    version: typeof version === "number" ? version : 0,
    exported_at: typeof input.exported_at === "string" ? input.exported_at : undefined,
    source_project: typeof input.source_project === "string" ? input.source_project : undefined,
    owner_id: typeof input.owner_id === "string" ? input.owner_id : undefined,
    source_owner_id: typeof input.source_owner_id === "string" ? input.source_owner_id : undefined,
    tables,
    media,
  };
}

function validateIdentity(packageData: LocalPackage, issues: LocalPackageIssue[]): void {
  const owners = new Set<string>();
  const idsByTable = new Map<string, Set<string>>();

  for (const table of TABLE_NAMES) {
    const rows = packageData.tables[table] ?? [];
    const ids = new Set<string>();
    idsByTable.set(table, ids);
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const id = rowId(row);
      if (table !== "collection_lists" && table !== "embedded_list_cards" && table !== "embedded_lists" && table !== "user_study_preferences" && table !== "app_preferences" && table !== "recovery_rows" && !id) {
        issue(issues, { code: "missing-id", table, row: index, field: "id", message: `${table}[${index}] não tem id.` });
      } else if (id) {
        if (ids.has(id)) issue(issues, { code: "duplicate-id", table, row: index, field: "id", message: `${table} contém id duplicado ${id}.` });
        ids.add(id);
      }

      if (["institutions", "profiles", "folders", "lists", "flashcards", "account_glossary", "folder_glossary", "list_glossary", "collections", "local_favorites", "notes", "videos", "media_assets", "recovery_rows", "ape_notebooks", "ape_sources", "ape_source_chunks", "ape_notes", "ape_artifacts", "ape_mcp_runs"].includes(table)) {
        const owner = ownerId(row, table);
        if (owner) owners.add(owner);
        else if (table !== "videos" || row.folder_id == null) issue(issues, { code: "missing-owner", table, row: index, field: table === "notes" ? "user_id" : "owner_id", message: `${table}[${index}] não tem dono.` });
      }
    }
  }

  if (packageData.owner_id) owners.add(packageData.owner_id);
  for (const table of TABLE_NAMES) {
    for (let index = 0; index < (packageData.tables[table] ?? []).length; index += 1) {
      const row = packageData.tables[table]![index];
      const owner = ownerId(row, table);
      if (packageData.owner_id && owner && owner !== packageData.owner_id) issue(issues, { code: "owner-mismatch", table, row: index, field: table === "notes" ? "user_id" : "owner_id", message: `${table}[${index}] pertence a ${owner}, mas o pacote declara ${packageData.owner_id}.` });
    }
  }

  validateReferences(packageData, idsByTable, issues);
}

function validateReferences(packageData: LocalPackage, idsByTable: Map<string, Set<string>>, issues: LocalPackageIssue[]): void {
  const has = (table: keyof LocalPackageTables, id: unknown): boolean => nonEmptyString(id) && idsByTable.get(table)?.has(id) === true;
  const folders = packageData.tables.folders ?? [];
  for (let row = 0; row < folders.length; row += 1) {
    const parent = folders[row].parent_id;
    if (parent !== null && parent !== undefined && !has("folders", parent)) issue(issues, { code: "missing-reference", table: "folders", row, field: "parent_id", message: `Pasta pai ${String(parent)} não existe.` });
    if (parent === folders[row].id) issue(issues, { code: "invalid-parent", table: "folders", row, field: "parent_id", message: "Uma pasta não pode ser pai de si mesma." });
  }
  const lists = packageData.tables.lists ?? [];
  for (let row = 0; row < lists.length; row += 1) if (lists[row].folder_id != null && !has("folders", lists[row].folder_id)) issue(issues, { code: "missing-reference", table: "lists", row, field: "folder_id", message: `Pasta ${String(lists[row].folder_id)} não existe.` });
  const cards = packageData.tables.flashcards ?? [];
  for (let row = 0; row < cards.length; row += 1) {
    if (!has("lists", cards[row].list_id)) issue(issues, { code: "missing-reference", table: "flashcards", row, field: "list_id", message: `Lista ${String(cards[row].list_id)} não existe.` });
    if (cards[row].parent_card_id != null && !has("flashcards", cards[row].parent_card_id)) issue(issues, { code: "missing-reference", table: "flashcards", row, field: "parent_card_id", message: `Cartão pai ${String(cards[row].parent_card_id)} não existe.` });
    if (cards[row].parent_card_id === cards[row].id) issue(issues, { code: "invalid-parent", table: "flashcards", row, field: "parent_card_id", message: "Um cartão não pode ser pai de si mesmo." });
  }
  for (const [row, link] of (packageData.tables.collection_lists ?? []).entries()) {
    if (!has("collections", link.collection_id)) issue(issues, { code: "missing-reference", table: "collection_lists", row, field: "collection_id", message: `Coleção ${String(link.collection_id)} não existe.` });
    if (!has("lists", link.list_id)) issue(issues, { code: "missing-reference", table: "collection_lists", row, field: "list_id", message: `Lista ${String(link.list_id)} não existe.` });
  }
  for (const [row, link] of (packageData.tables.embedded_lists ?? []).entries()) if (!has("lists", link.list_id)) issue(issues, { code: "missing-reference", table: "embedded_lists", row, field: "list_id", message: `Lista incorporada ${String(link.list_id)} não existe.` });
  for (const [row, link] of (packageData.tables.embedded_list_cards ?? []).entries()) {
    if (!has("lists", link.embedded_list_id)) issue(issues, { code: "missing-reference", table: "embedded_list_cards", row, field: "embedded_list_id", message: `Lista incorporada ${String(link.embedded_list_id)} não existe.` });
    if (!has("flashcards", link.flashcard_id)) issue(issues, { code: "missing-reference", table: "embedded_list_cards", row, field: "flashcard_id", message: `Cartão incorporado ${String(link.flashcard_id)} não existe.` });
    if (link.source_list_id != null && !has("lists", link.source_list_id)) issue(issues, { code: "missing-reference", table: "embedded_list_cards", row, field: "source_list_id", message: `Lista de origem ${String(link.source_list_id)} não existe.` });
  }
  for (const [row, text] of (packageData.tables.folder_texts ?? []).entries()) if (!has("folders", text.folder_id)) issue(issues, { code: "missing-reference", table: "folder_texts", row, field: "folder_id", message: `Pasta do texto ${String(text.folder_id)} não existe.` });
  for (const [row, video] of (packageData.tables.videos ?? []).entries()) if (video.folder_id != null && !has("folders", video.folder_id)) issue(issues, { code: "missing-reference", table: "videos", row, field: "folder_id", message: `Pasta do vídeo ${String(video.folder_id)} não existe.` });
  for (const [row, session] of (packageData.tables.study_sessions ?? []).entries()) if (!has("lists", session.list_id)) issue(issues, { code: "missing-reference", table: "study_sessions", row, field: "list_id", message: `Lista da sessão ${String(session.list_id)} não existe.` });
  for (const [row, progress] of (packageData.tables.study_progress_events ?? []).entries()) {
    if (!has("lists", progress.list_id)) issue(issues, { code: "missing-reference", table: "study_progress_events", row, field: "list_id", message: `Lista do progresso ${String(progress.list_id)} não existe.` });
    if (!has("flashcards", progress.flashcard_id)) issue(issues, { code: "missing-reference", table: "study_progress_events", row, field: "flashcard_id", message: `Cartão do progresso ${String(progress.flashcard_id)} não existe.` });
  }
  for (const [row, source] of (packageData.tables.ape_sources ?? []).entries()) if (!has("ape_notebooks", source.notebook_id)) issue(issues, { code: "missing-reference", table: "ape_sources", row, field: "notebook_id", message: `Notebook da fonte ${String(source.notebook_id)} não existe.` });
  for (const [row, chunk] of (packageData.tables.ape_source_chunks ?? []).entries()) if (!has("ape_sources", chunk.source_id)) issue(issues, { code: "missing-reference", table: "ape_source_chunks", row, field: "source_id", message: `Fonte do chunk ${String(chunk.source_id)} não existe.` });
  for (const [row, note] of (packageData.tables.ape_notes ?? []).entries()) {
    if (!has("ape_notebooks", note.notebook_id)) issue(issues, { code: "missing-reference", table: "ape_notes", row, field: "notebook_id", message: `Notebook da nota ${String(note.notebook_id)} não existe.` });
    if (note.source_id != null && !has("ape_sources", note.source_id)) issue(issues, { code: "missing-reference", table: "ape_notes", row, field: "source_id", message: `Fonte da nota ${String(note.source_id)} não existe.` });
  }
  for (const [row, artifact] of (packageData.tables.ape_artifacts ?? []).entries()) {
    if (!has("ape_notebooks", artifact.notebook_id)) issue(issues, { code: "missing-reference", table: "ape_artifacts", row, field: "notebook_id", message: `Notebook do artefato ${String(artifact.notebook_id)} não existe.` });
    if (artifact.source_id != null && !has("ape_sources", artifact.source_id)) issue(issues, { code: "missing-reference", table: "ape_artifacts", row, field: "source_id", message: `Fonte do artefato ${String(artifact.source_id)} não existe.` });
  }
}

export function validateLocalPackage(input: unknown): LocalPackageValidation {
  const issues: LocalPackageIssue[] = [];
  const packageData = normalizePackage(input, issues);
  if (!packageData) return { ok: false, package: null, counts: { media: 0 }, owners: [], issues };
  validateIdentity(packageData, issues);
  const owners = new Set<string>();
  for (const table of TABLE_NAMES) for (const row of packageData.tables[table] ?? []) {
    const owner = ownerId(row, table);
    if (owner) owners.add(owner);
  }
  return { ok: issues.length === 0, package: packageData, counts: makeCounts(packageData.tables, packageData.media ?? []), owners: [...owners].sort(), issues };
}

