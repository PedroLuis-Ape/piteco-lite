/**
 * Test-only stand-in for the Tauri SQLite bridge. It runs the real production
 * migrations on an in-memory SQLite (node:sqlite) and answers the same calls
 * the app makes: Database.load/select/execute from @tauri-apps/plugin-sql and
 * the local_tx_* commands from src-tauri/src/local_tx.rs. Repository code under
 * test therefore runs its real SQL against the real schema.
 *
 * Use with vi.mock in a test file; see localRepositories.sqlite.test.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../../src-tauri/migrations");

/**
 * The schema_version the newest migration writes. Tests compare with this instead of a number typed by hand, which went
 * stale every time a migration was added.
 */
export function latestSchemaVersion(): string {
  const versions = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .flatMap((name) => [...readFileSync(path.join(MIGRATIONS_DIR, name), "utf8").matchAll(/'schema_version',\s*'(\d+)'/g)].map((match) => match[1]));
  if (!versions.length) throw new Error("no migration writes schema_version");
  return versions[versions.length - 1];
}

type Value = string | number | bigint | null | Uint8Array;

function toSqlite(value: unknown): Value {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number" || typeof value === "string" || typeof value === "bigint") return value;
  if (value instanceof Uint8Array) return value;
  return JSON.stringify(value);
}

// The app writes $1, $2 ... like tauri-plugin-sql; SQLite reads ?1, ?2 ... the same way.
const numbered = (query: string) => query.replace(/\$(\d+)/g, "?$1");

export class SqliteHarness {
  readonly db: DatabaseSync;
  private nextTx = 0;
  private openTx: number | null = null;

  /**
   * Most tests build their rows by hand and are about something else, so the triggers that require an institution
   * are off by default. institutionRule keeps them, for the tests of that rule.
   */
  constructor(file = ":memory:", options: { institutionRule?: boolean } = {}) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA foreign_keys = ON");
    for (const file of readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql")).sort()) {
      this.db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
    }
    if (!options.institutionRule) {
      for (const name of ["folders_institution_required_insert", "folders_institution_required_update", "lists_institution_required_insert", "lists_institution_required_update"]) {
        this.db.exec(`DROP TRIGGER ${name}`);
      }
    }
  }

  select<T = Record<string, unknown>[]>(query: string, values: unknown[] = []): T {
    return this.db.prepare(numbered(query)).all(...values.map(toSqlite)) as T;
  }

  execute(query: string, values: unknown[] = []): { rowsAffected: number; lastInsertId: number } {
    const result = this.db.prepare(numbered(query)).run(...values.map(toSqlite));
    return { rowsAffected: Number(result.changes), lastInsertId: Number(result.lastInsertRowid) };
  }

  /** Database-like object returned by the mocked Database.load. */
  connection() {
    return {
      select: async <T>(query: string, values?: unknown[]) => this.select<T>(query, values),
      execute: async (query: string, values?: unknown[]) => this.execute(query, values),
    };
  }

  /** Answers invoke() for the local_tx_* commands like the Rust side. */
  async invoke(command: string, args: Record<string, unknown> = {}): Promise<unknown> {
    switch (command) {
      case "database_guardian_register_first_run":
        // The native Guardian is exercised by Rust tests. The disposable
        // in-memory harness represents the already-authorized local runtime.
        return null;
      case "local_tx_begin":
        if (this.openTx !== null) throw new Error("database is locked");
        this.db.exec(args.immediate === false ? "BEGIN" : "BEGIN IMMEDIATE");
        this.openTx = ++this.nextTx;
        return this.openTx;
      case "local_tx_execute":
        if (args.id !== this.openTx) throw new Error(`transaction ${String(args.id)} is not open`);
        return { rowsAffected: this.execute(String(args.query), (args.values as unknown[]) ?? []).rowsAffected };
      case "local_tx_commit":
      case "local_tx_rollback": {
        if (args.id !== this.openTx) throw new Error(`transaction ${String(args.id)} is not open`);
        this.openTx = null;
        try {
          this.db.exec(command === "local_tx_commit" ? "COMMIT" : "ROLLBACK");
        } catch (error) {
          if (this.db.isTransaction) this.db.exec("ROLLBACK");
          throw error;
        }
        return null;
      }
      default:
        throw new Error(`unexpected invoke: ${command}`);
    }
  }

  count(table: string, where = "1 = 1", values: unknown[] = []): number {
    return Number((this.select<Array<{ n: number }>>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, values))[0].n);
  }

  integrity(): { integrity: string; foreignKeyViolations: number } {
    const integrity = String(Object.values(this.select<Array<Record<string, string>>>("PRAGMA integrity_check")[0])[0]);
    return { integrity, foreignKeyViolations: this.select<unknown[]>("PRAGMA foreign_key_check").length };
  }
}

/**
 * A plugin-like connection to one SQLite file. The backup check opens the copy this way, as the app opens a
 * database through Database.load("sqlite:<path>"), so the copy is read by the same code path in tests.
 */
export function openSqliteFileConnection(file: string) {
  const db = new DatabaseSync(file);
  let closed = false;
  return {
    db,
    connection: () => ({
      select: async <T>(query: string, values: unknown[] = []): Promise<T> =>
        db.prepare(numbered(query)).all(...values.map(toSqlite)) as T,
      execute: async (query: string, values: unknown[] = []) => {
        const result = db.prepare(numbered(query)).run(...values.map(toSqlite));
        return { rowsAffected: Number(result.changes), lastInsertId: Number(result.lastInsertRowid) };
      },
      close: async () => {
        if (!closed) {
          closed = true;
          db.close();
        }
        return true;
      },
    }),
  };
}
