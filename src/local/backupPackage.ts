import { validateLocalPackage, LOCAL_PACKAGE_VERSION, type LocalPackage, type LocalPackageValidation } from "./packageSchema";
import { openLocalDatabase } from "./database";

export const LOCAL_BACKUP_FORMAT = "piteco-local-backup" as const;

export type LocalBackupEnvelope = {
  format: typeof LOCAL_BACKUP_FORMAT;
  format_version: 1;
  created_at: string;
  package: LocalPackage;
  manifest: {
    package_version: number;
    content_sha256: string;
    table_counts: Record<string, number>;
  };
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
}

export function serializeLocalPackage(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

async function sha256Hex(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("SHA-256 não está disponível neste runtime.");
  const bytes = new TextEncoder().encode(value);
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseJsonRows(rows: Array<{ row_json?: unknown }>): unknown[] {
  return rows.flatMap((row) => {
    if (typeof row.row_json !== "string") return [];
    try {
      const parsed = JSON.parse(row.row_json);
      return parsed && typeof parsed === "object" ? [parsed] : [];
    } catch {
      return [];
    }
  });
}

export async function createLocalBackup(input: unknown, createdAt = new Date().toISOString()): Promise<LocalBackupEnvelope> {
  const validation = validateLocalPackage(input);
  if (!validation.ok || !validation.package) throw new Error(validation.issues[0]?.message ?? "Pacote inválido.");
  const content = serializeLocalPackage(validation.package);
  return {
    format: LOCAL_BACKUP_FORMAT,
    format_version: 1,
    created_at: createdAt,
    package: validation.package,
    manifest: {
      package_version: LOCAL_PACKAGE_VERSION,
      content_sha256: await sha256Hex(content),
      table_counts: validation.counts,
    },
  };
}

/**
 * Reads one consistent local snapshot for the single desktop user. The query
 * set is intentionally explicit: adding a table requires adding its owner or
 * relationship rule here and in packageSchema/importPlan.
 */
export async function exportLocalPackage(ownerId = "local-admin"): Promise<LocalPackage> {
  const db = await openLocalDatabase();
  const tables: Record<string, unknown[]> = {};
  const read = async (table: string, sql: string, args: unknown[] = [ownerId]) => {
    tables[table] = await db.select<unknown[]>(sql, args);
  };
  // Plain reads: an explicit BEGIN sent through the plugin's pool can stay open on
  // another connection and block later writes, so the export reads without one.
  {
    await read("institutions", "SELECT * FROM institutions WHERE owner_id = $1");
    await read("profiles", "SELECT * FROM profiles WHERE id = $1", [ownerId]);
    await read("folders", "SELECT * FROM folders WHERE owner_id = $1");
    await read("lists", "SELECT * FROM lists WHERE owner_id = $1");
    await read("flashcards", "SELECT * FROM flashcards WHERE owner_id = $1");
    await read("account_glossary", "SELECT * FROM account_glossary WHERE owner_id = $1");
    await read("folder_glossary", "SELECT * FROM folder_glossary WHERE owner_id = $1");
    await read("list_glossary", "SELECT * FROM list_glossary WHERE owner_id = $1");
    await read("collections", "SELECT * FROM collections WHERE owner_id = $1");
    await read("collection_lists", "SELECT collection_lists.* FROM collection_lists JOIN collections ON collections.id = collection_lists.collection_id WHERE collections.owner_id = $1");
    await read("local_favorites", "SELECT * FROM local_favorites WHERE owner_id = $1");
    await read("embedded_lists", "SELECT embedded_lists.* FROM embedded_lists JOIN lists ON lists.id = embedded_lists.list_id WHERE lists.owner_id = $1");
    await read("embedded_list_cards", "SELECT embedded_list_cards.* FROM embedded_list_cards JOIN lists ON lists.id = embedded_list_cards.embedded_list_id WHERE lists.owner_id = $1");
    await read("folder_texts", "SELECT folder_texts.* FROM folder_texts JOIN folders ON folders.id = folder_texts.folder_id WHERE folders.owner_id = $1");
    await read("notes", "SELECT * FROM notes WHERE user_id = $1");
    await read("videos", "SELECT videos.* FROM videos LEFT JOIN folders ON folders.id = videos.folder_id WHERE folders.owner_id = $1 OR videos.created_by = $1");
    await read("user_study_preferences", "SELECT * FROM user_study_preferences WHERE user_id = $1");
    await read("study_sessions", "SELECT * FROM study_sessions WHERE user_id = $1");
    await read("study_progress_events", "SELECT * FROM study_progress_events WHERE user_id = $1");
    await read("media_assets", "SELECT * FROM media_assets WHERE owner_id = $1 OR owner_id IS NULL");
    await read("recovery_rows", "SELECT * FROM recovery_rows WHERE owner_id = $1");
    await read("app_preferences", "SELECT * FROM app_preferences", []);
    await read("ape_notebooks", "SELECT * FROM ape_notebooks WHERE owner_id = $1");
    await read("ape_sources", "SELECT * FROM ape_sources WHERE owner_id = $1");
    await read("ape_source_chunks", "SELECT * FROM ape_source_chunks WHERE owner_id = $1");
    await read("ape_notes", "SELECT * FROM ape_notes WHERE owner_id = $1");
    await read("ape_artifacts", "SELECT * FROM ape_artifacts WHERE owner_id = $1");
    await read("ape_mcp_runs", "SELECT * FROM ape_mcp_runs WHERE owner_id = $1");
  }
  const media = parseJsonRows((tables.recovery_rows as Array<{ table_name?: unknown; row_json?: unknown }> ?? [])
    .filter((row) => row.table_name === "storage.objects") as Array<{ row_json?: unknown }>);
  return {
    version: LOCAL_PACKAGE_VERSION,
    exported_at: new Date().toISOString(),
    source_project: "local-tauri",
    owner_id: ownerId,
    tables,
    media,
  } as LocalPackage;
}

export async function verifyLocalBackup(input: unknown): Promise<{
  ok: boolean;
  validation: LocalPackageValidation;
  reason?: string;
}> {
  if (!input || typeof input !== "object") {
    return { ok: false, validation: validateLocalPackage(null), reason: "O backup não é um objeto." };
  }
  const envelope = input as Partial<LocalBackupEnvelope>;
  if (envelope.format !== LOCAL_BACKUP_FORMAT || envelope.format_version !== 1 || !envelope.manifest?.content_sha256) {
    return { ok: false, validation: validateLocalPackage(envelope.package), reason: "Formato ou manifesto de backup inválido." };
  }
  const validation = validateLocalPackage(envelope.package);
  if (!validation.ok || !validation.package) return { ok: false, validation, reason: "O pacote interno não passou pela validação." };
  const actual = await sha256Hex(serializeLocalPackage(validation.package));
  if (actual !== envelope.manifest.content_sha256) return { ok: false, validation, reason: "O hash SHA-256 do conteúdo não confere." };
  return { ok: true, validation };
}

