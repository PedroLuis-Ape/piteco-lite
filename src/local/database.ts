import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { buildPendingLocalDictionary } from "./glossaryDictionary";
import { assertLocalRuntime } from "./runtime";

const DATABASE_URL = "sqlite:piteco.db";
let databasePromise: Promise<Database> | null = null;
let openLocalTransactions = 0;

export function parseLocalSchemaVersion(value: string | undefined): number {
  const version = Number(value);
  if (!value?.trim() || !Number.isInteger(version) || version < 1) {
    throw new Error("Local database schema metadata is missing or invalid");
  }
  return version;
}

/** Opens the versioned SQLite database managed by tauri-plugin-sql. */
export async function openLocalDatabase(): Promise<Database> {
  assertLocalRuntime();
  databasePromise ??= Database.load(DATABASE_URL).then(async (db) => {
    // Android's SQL plugin creates/migrates the database before this command
    // registers the first-run marker. Existing personal libraries still have
    // to pass the native Guardian; a failure is surfaced to the UI.
    await invoke("database_guardian_register_first_run");
    // Every reader waits for this. A failure rolls back and leaves the app usable, to try again next time.
    try {
      await buildPendingLocalDictionary(db, (work) => runInTransaction(work));
    } catch (error) {
      console.error("[glossary] could not build the dictionary:", error);
    }
    return db;
  });
  return databasePromise;
}

export async function localDatabaseHealth(): Promise<{ ok: true; schemaVersion: number }> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ value: string }>>(
    "SELECT value FROM local_schema_meta WHERE key = 'schema_version' LIMIT 1",
  );
  return { ok: true, schemaVersion: parseLocalSchemaVersion(rows[0]?.value) };
}

export interface LocalTransaction {
  execute(query: string, values?: unknown[]): Promise<{ rowsAffected: number }>;
}

/**
 * Runs statements in one transaction on one dedicated connection.
 *
 * Never send BEGIN/COMMIT through Database.execute: the plugin's pool may run
 * them on different connections, leaving a transaction open that holds the
 * write lock and makes later writes fail with "database is locked".
 */
export async function withLocalTransaction<T>(
  work: (tx: LocalTransaction) => Promise<T>,
  options: { immediate?: boolean } = {},
): Promise<T> {
  await openLocalDatabase();
  return runInTransaction(work, options);
}

async function runInTransaction<T>(work: (tx: LocalTransaction) => Promise<T>, options: { immediate?: boolean } = {}): Promise<T> {
  openLocalTransactions += 1;
  try {
    const id = await invoke<number>("local_tx_begin", { immediate: options.immediate ?? true });
    const tx: LocalTransaction = {
      execute: (query, values = []) => invoke<{ rowsAffected: number }>("local_tx_execute", { id, query, values }),
    };
    try {
      const result = await work(tx);
      await invoke("local_tx_commit", { id });
      return result;
    } catch (error) {
      try { await invoke("local_tx_rollback", { id }); } catch { /* preserve original error */ }
      throw error;
    }
  } finally {
    openLocalTransactions -= 1;
  }
}

export function resetLocalDatabaseConnection(): void {
  databasePromise = null;
}

/** True while a native transaction is open. The backup never starts its VACUUM inside one. */
export function hasOpenLocalTransaction(): boolean {
  return openLocalTransactions > 0;
}

