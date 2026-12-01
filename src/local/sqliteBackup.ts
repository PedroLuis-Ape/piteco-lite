/**
 * Backup of the Windows personal database as one standalone SQLite file.
 *
 * SQLite makes the copy: `VACUUM INTO` reads through the app's own connection, so transactions that are committed
 * but still in the WAL are included, and `piteco.db` is never copied while it is open. Nothing is deleted or
 * overwritten: SQLite refuses an existing non-empty target, and destinations inside the data folder are refused here.
 * A backup is reported as done only after the new file passes the integrity, schema-version and row-count checks,
 * and only if the live database did not change while the copy was made.
 *
 * The folder is chosen by the picker module (folderPicker.ts) and handed to this module, which never opens a dialog.
 * The page gets no filesystem permission: SQLite writes the file itself.
 */
import Database from "@tauri-apps/plugin-sql";
import { hasOpenLocalTransaction, openLocalDatabase } from "./database";

export const SQLITE_BACKUP_PREFIX = "piteco-backup-";

/** Tables whose row counts must match between the live database and the copy. */
export const SQLITE_BACKUP_TABLES = [
  "folders",
  "lists",
  "list_documents",
  "list_document_read_state",
  "flashcards",
  "study_sessions",
  "study_progress_events",
  "notes",
  "account_glossary",
  "folder_glossary",
  "list_glossary",
  "local_favorites",
  "ape_notebooks",
  "ape_sources",
  "recovery_rows",
  "media_assets",
] as const;

export type SqliteBackupTable = (typeof SQLITE_BACKUP_TABLES)[number];
export type SqliteBackupCounts = Record<SqliteBackupTable, number>;

export interface SqliteBackupConnection {
  select<T = unknown>(query: string, values?: unknown[]): Promise<T>;
  execute(query: string, values?: unknown[]): Promise<unknown>;
  close?(): Promise<unknown>;
}

export interface SqliteBackupDependencies {
  /** The app's own connection (the tauri-plugin-sql pool). It is shared and must not be closed here. */
  openLive(): Promise<SqliteBackupConnection>;
  /** A separate connection to one file, used only to check a copy. */
  openFile(path: string): Promise<SqliteBackupConnection>;
  hasOpenTransaction(): boolean;
  now(): Date;
}

export const productionSqliteBackupDependencies: SqliteBackupDependencies = {
  openLive: () => openLocalDatabase(),
  openFile: async (path) => {
    const url = `sqlite:${path}`;
    const database = await Database.load(url);
    return {
      select: <T>(query: string, values?: unknown[]) => database.select<T>(query, values),
      execute: (query: string, values?: unknown[]) => database.execute(query, values),
      // Close only this pool. Database.close() without a key closes every pool, the app's included.
      close: () => database.close(url),
    };
  },
  hasOpenTransaction: () => hasOpenLocalTransaction(),
  now: () => new Date(),
};

export type SqliteBackupFailureCode =
  | "destination-invalid"
  | "destination-inside-data"
  | "destination-exists"
  | "destination-unavailable"
  | "no-space"
  | "busy"
  | "data-folder-unknown"
  | "source-unreadable"
  | "copy-failed"
  | "verification-failed"
  | "snapshot-changed";

export type SqliteBackupFailure = {
  ok: false;
  code: SqliteBackupFailureCode;
  /** Text for the user. Never contains row data. */
  message: string;
  /** True when a file with the backup name may be left in the folder and is incomplete. */
  leftover: boolean;
  /** Technical reason for tests and diagnostics; no personal data. */
  detail?: string;
};

export type SqliteBackupResult =
  | { ok: true; path: string; schemaVersion: string; counts: SqliteBackupCounts }
  | SqliteBackupFailure;

export type SqliteBackupVerification =
  | { ok: true; schemaVersion: string; counts: SqliteBackupCounts }
  | { ok: false; reason: "integrity" | "schema-version" | "schema-missing" | "counts" | "unreadable" };

const MESSAGES: Record<SqliteBackupFailureCode, string> = {
  "destination-invalid":
    "Informe o caminho completo de uma pasta existente, por exemplo C:\\Users\\SeuNome\\Documents. Não use aspas, '..' nem os caracteres < > \" | ? * : # %.",
  "destination-inside-data":
    "Escolha uma pasta fora da pasta de dados do Piteco. Um backup ali ficaria junto do banco que ele protege.",
  "destination-exists":
    "Já existe um arquivo com este nome nesta pasta. Nada foi substituído. Escolha outra pasta ou apague o arquivo antigo manualmente.",
  "destination-unavailable":
    "Não foi possível gravar nesta pasta. Confira se ela existe e se o Windows permite gravar nela.",
  "no-space": "Não há espaço suficiente no destino. Libere espaço ou escolha outra pasta. O banco atual não foi alterado.",
  busy: "Há uma gravação em andamento. Aguarde o estudo terminar e tente de novo.",
  "data-folder-unknown": "Não foi possível localizar a pasta de dados do Piteco. Nada foi gravado.",
  "source-unreadable": "Não foi possível ler o banco atual. Nada foi gravado nem alterado.",
  "copy-failed": "A cópia não foi concluída. O banco atual não foi alterado.",
  "verification-failed":
    "A cópia foi criada, mas não passou na verificação e não deve ser usada. O banco atual não foi alterado.",
  "snapshot-changed":
    "Os dados mudaram enquanto a cópia era feita. Feche o estudo e tente de novo. O banco atual não foi alterado.",
};

const MAX_FOLDER_LENGTH = 200;
// Characters that are unsafe in a folder typed by hand. The colon of the drive letter is checked separately.
const FORBIDDEN_CHARACTERS = /[<>"|?*:#%\u0000-\u001f]/;

/** Name of the file the backup writes: piteco-backup-AAAAMMDD-HHMM.db, in local time. */
export function sqliteBackupFileName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `${SQLITE_BACKUP_PREFIX}${day}-${pad(now.getHours())}${pad(now.getMinutes())}.db`;
}

/** Removes the quotes Explorer adds to "Copy as path", unifies separators and drops trailing ones. */
export function normalizeBackupFolder(input: string): string {
  let folder = input.trim();
  if (folder.length >= 2 && folder.startsWith('"') && folder.endsWith('"')) folder = folder.slice(1, -1).trim();
  folder = folder.replace(/\//g, "\\");
  if (/^[A-Za-z]:\\*$/.test(folder)) return `${folder[0]}:\\`;
  return folder.replace(/\\+$/, "");
}

function normalizeForCompare(path: string): string {
  return path.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

/** True when `folder` is `parent` or lies inside it. Windows paths compare without case. */
export function isInsideFolder(folder: string, parent: string): boolean {
  const child = normalizeForCompare(folder);
  const root = normalizeForCompare(parent);
  return child === root || child.startsWith(`${root}\\`);
}

/** Checks the typed folder before any SQL runs. The folder itself must already be normalized. */
export function checkBackupFolder(
  folder: string,
  dataFolder: string | null,
): { ok: true } | { ok: false; code: SqliteBackupFailureCode } {
  if (dataFolder === null || dataFolder.trim() === "") return { ok: false, code: "data-folder-unknown" };
  const drive = /^[A-Za-z]:\\/.test(folder);
  const network = /^\\\\[^\\]+\\[^\\]+/.test(folder);
  if (folder.length === 0 || folder.length > MAX_FOLDER_LENGTH || (!drive && !network)) {
    return { ok: false, code: "destination-invalid" };
  }
  if (FORBIDDEN_CHARACTERS.test(folder.slice(2))) return { ok: false, code: "destination-invalid" };
  if (/(^|\\)\.{1,2}(\\|$)/.test(folder)) return { ok: false, code: "destination-invalid" };
  if (isInsideFolder(folder, dataFolder)) return { ok: false, code: "destination-inside-data" };
  return { ok: true };
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Maps the SQLite error of VACUUM INTO to a user-facing code. Unknown errors are copy failures. */
export function classifyCopyError(error: unknown): SqliteBackupFailureCode {
  const text = errorText(error).toLowerCase();
  if (text.includes("already exists")) return "destination-exists";
  if (/database or disk is full|disk is full|sqlite_full|no space left|not enough space/.test(text)) return "no-space";
  if (/database is locked|database table is locked|sqlite_busy/.test(text)) return "busy";
  if (/unable to open|cannot open|no such file|not a directory|readonly|read-only|access is denied|permission denied|sqlite_cantopen/.test(text)) {
    return "destination-unavailable";
  }
  return "copy-failed";
}

type Snapshot = { schemaVersion: string; counts: SqliteBackupCounts };

async function readSchemaVersion(connection: SqliteBackupConnection): Promise<string> {
  const rows = await connection.select<Array<{ value?: unknown }>>(
    "SELECT value FROM local_schema_meta WHERE key = 'schema_version' LIMIT 1",
  );
  const value = typeof rows[0]?.value === "string" ? rows[0].value.trim() : "";
  if (!value) throw new Error("schema metadata missing");
  return value;
}

async function readCounts(connection: SqliteBackupConnection): Promise<SqliteBackupCounts> {
  const counts = {} as SqliteBackupCounts;
  for (const table of SQLITE_BACKUP_TABLES) {
    // Table names come from the constant list above, never from user input.
    const [row] = await connection.select<Array<{ n?: unknown }>>(`SELECT COUNT(*) AS n FROM ${table}`);
    const n = Number(row?.n);
    if (!Number.isInteger(n)) throw new Error(`count unavailable for ${table}`);
    counts[table] = n;
  }
  return counts;
}

async function readSnapshot(connection: SqliteBackupConnection): Promise<Snapshot> {
  return { schemaVersion: await readSchemaVersion(connection), counts: await readCounts(connection) };
}

function sameCounts(left: SqliteBackupCounts, right: SqliteBackupCounts): boolean {
  return SQLITE_BACKUP_TABLES.every((table) => left[table] === right[table]);
}

function sameSnapshot(left: Snapshot, right: Snapshot): boolean {
  return left.schemaVersion === right.schemaVersion && sameCounts(left.counts, right.counts);
}

/** A copy must be a standalone file: switch it back from WAL so no -wal or -shm is left next to it. */
async function normalizeJournalMode(connection: SqliteBackupConnection): Promise<void> {
  try {
    const [row] = await connection.select<Array<{ journal_mode?: unknown }>>("PRAGMA journal_mode");
    if (String(row?.journal_mode).toLowerCase() === "wal") await connection.select("PRAGMA journal_mode=DELETE");
  } catch {
    // The checks below decide whether the copy is usable; a journal mode that cannot change is not a failure.
  }
}

async function verifyConnection(
  connection: SqliteBackupConnection,
  expectedSchemaVersion: string,
): Promise<SqliteBackupVerification> {
  try {
    const integrity = await connection.select<Array<Record<string, unknown>>>("PRAGMA integrity_check");
    const lines = integrity.map((row) => String(Object.values(row)[0]));
    if (lines.length !== 1 || lines[0] !== "ok") return { ok: false, reason: "integrity" };

    const schemaVersion = await readSchemaVersion(connection).catch(() => null);
    if (schemaVersion === null) return { ok: false, reason: "schema-missing" };
    if (schemaVersion !== expectedSchemaVersion) return { ok: false, reason: "schema-version" };

    const counts = await readCounts(connection).catch(() => null);
    if (counts === null) return { ok: false, reason: "schema-missing" };

    await normalizeJournalMode(connection);
    return { ok: true, schemaVersion, counts };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

/**
 * Opens one file as a separate connection, checks it and closes it. The file is never changed except for its
 * journal mode, which is set back to a single-file mode.
 */
export async function verifySqliteBackup(
  path: string,
  expectedSchemaVersion: string,
  dependencies: SqliteBackupDependencies = productionSqliteBackupDependencies,
): Promise<SqliteBackupVerification> {
  let copy: SqliteBackupConnection;
  try {
    copy = await dependencies.openFile(path);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  try {
    return await verifyConnection(copy, expectedSchemaVersion);
  } finally {
    try {
      await copy.close?.();
    } catch {
      // The verification result above stands; a close error does not make the copy valid or invalid.
    }
  }
}

function failure(
  code: SqliteBackupFailureCode,
  options: { fileName?: string; leftover?: boolean; detail?: string } = {},
): SqliteBackupFailure {
  const leftover = Boolean(options.leftover && options.fileName);
  const message = leftover
    ? `${MESSAGES[code]} Se o arquivo ${options.fileName} aparecer nesta pasta, ele está incompleto: apague-o manualmente.`
    : MESSAGES[code];
  return { ok: false, code, message, leftover, detail: options.detail };
}

function joinBackupPath(folder: string, fileName: string): string {
  return folder.endsWith("\\") ? `${folder}${fileName}` : `${folder}\\${fileName}`;
}

async function runSqliteBackup(
  input: { folder: string; dataFolder: string | null },
  dependencies: SqliteBackupDependencies,
): Promise<SqliteBackupResult> {
  const folder = normalizeBackupFolder(input.folder);
  const check = checkBackupFolder(folder, input.dataFolder);
  if (check.ok === false) return failure(check.code);
  if (dependencies.hasOpenTransaction()) return failure("busy");

  const fileName = sqliteBackupFileName(dependencies.now());
  const target = joinBackupPath(folder, fileName);

  let live: SqliteBackupConnection;
  let before: Snapshot;
  try {
    live = await dependencies.openLive();
    before = await readSnapshot(live);
  } catch {
    return failure("source-unreadable");
  }

  try {
    await live.execute("VACUUM INTO $1", [target]);
  } catch (error) {
    const code = classifyCopyError(error);
    // A full disk or an interrupted write may already have created part of the file.
    const leftover = code === "no-space" || code === "copy-failed";
    return failure(code, { fileName, leftover, detail: code });
  }

  const verification = await verifySqliteBackup(target, before.schemaVersion, dependencies);
  if (verification.ok === false) {
    return failure("verification-failed", { fileName, leftover: true, detail: verification.reason });
  }

  // The copy is only comparable with the database when nothing was written while it was made.
  let after: Snapshot;
  try {
    after = await readSnapshot(live);
  } catch {
    return failure("snapshot-changed", { fileName, leftover: true, detail: "source-after" });
  }
  if (!sameSnapshot(before, after)) return failure("snapshot-changed", { fileName, leftover: true });
  if (!sameCounts(verification.counts, before.counts)) {
    return failure("verification-failed", { fileName, leftover: true, detail: "counts" });
  }

  return { ok: true, path: target, schemaVersion: before.schemaVersion, counts: verification.counts };
}

let backupRunning = false;

/**
 * Creates the backup file in `folder` and reports success only after it is verified. One backup runs at a time,
 * and a backup never overwrites a file.
 */
export async function createSqliteBackup(
  input: { folder: string; dataFolder: string | null },
  dependencies: SqliteBackupDependencies = productionSqliteBackupDependencies,
): Promise<SqliteBackupResult> {
  if (backupRunning) return failure("busy");
  backupRunning = true;
  try {
    return await runSqliteBackup(input, dependencies);
  } catch {
    // Unexpected errors fail closed: no success message, and the live database is not touched by this code.
    return failure("copy-failed", { detail: "unexpected" });
  } finally {
    backupRunning = false;
  }
}
