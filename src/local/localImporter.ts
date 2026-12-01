import { openLocalDatabase, withLocalTransaction, type LocalTransaction } from "./database";
import { clearLocalAccountGlossaryCache } from "./glossaryRepository";
import { buildLocalImportPlan, LOCAL_IMPORT_ORDER, type LocalImportPlan } from "./importPlan";
import type { LocalPackageRow } from "./packageSchema";

type SqliteColumn = { name: string; pk?: number };

const LOCAL_OWNER_ID = "local-admin";

export type LocalImportResult = {
  ok: true;
  insertedRows: number;
  tables: Record<string, number>;
};

export class LocalImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalImportError";
  }
}

function assertPlan(plan: LocalImportPlan): void {
  if (!plan.validation.ok || !plan.package) throw new LocalImportError("O pacote não passou pela validação e não pode ser gravado.");
}

async function existingDataTables(db: Awaited<ReturnType<typeof openLocalDatabase>>): Promise<string[]> {
  const populated: string[] = [];
  for (const table of LOCAL_IMPORT_ORDER) {
    const rows = await db.select<Array<{ count: number }>>(`SELECT COUNT(*) AS count FROM ${table}`);
    const count = Number(rows[0]?.count ?? 0);
    // The migration seeds this profile so the application can boot before the
    // first real export. It is not treated as user content.
    if (table === "profiles" && count === 1) {
      const seeded = await db.select<Array<{ id: string }>>("SELECT id FROM profiles LIMIT 1");
      if (seeded[0]?.id === "local-admin") continue;
    }
    if (count > 0) populated.push(`${table} (${count})`);
  }
  return populated;
}

async function insertRows(
  db: LocalTransaction,
  table: string,
  rows: LocalPackageRow[],
  allowed: Set<string>,
): Promise<number> {
  if (rows.length === 0) return 0;
  let inserted = 0;
  const deferredParents: Array<{ id: unknown; parent: unknown }> = [];
  for (const row of rows) {
    const parentKey = table === "folders" ? "parent_id" : table === "flashcards" ? "parent_card_id" : null;
    if (parentKey && row[parentKey] != null) deferredParents.push({ id: row.id, parent: row[parentKey] });
    const entries = Object.entries(row).filter(([key, value]) => allowed.has(key) && value !== undefined && !(parentKey && key === parentKey));
    if (entries.length === 0) throw new LocalImportError(`${table} contém uma linha sem colunas reconhecidas.`);
    const names = entries.map(([key]) => key);
    const placeholders = names.map((_, index) => `$${index + 1}`);
    const values = entries.map(([, value]) => {
      if (value === undefined || value === null) return null;
      if (typeof value === "boolean") return value ? 1 : 0;
      if (typeof value === "object") return JSON.stringify(value);
      return value;
    });
    await db.execute(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${placeholders.join(", ")})`, values);
    inserted += 1;
  }
  if (deferredParents.length > 0) {
    const parentKey = table === "folders" ? "parent_id" : "parent_card_id";
    for (const parent of deferredParents) {
      await db.execute(`UPDATE ${table} SET ${parentKey} = $1 WHERE id = $2`, [parent.parent, parent.id]);
    }
  }
  return inserted;
}

function remapOwnerReferences(table: string, row: LocalPackageRow, sourceOwnerId?: string): LocalPackageRow {
  const next = { ...row };
  if (!sourceOwnerId) return next;
  const ownerKeys = ["owner_id", "user_id", "created_by", "created_by_user_id", "recipient_user_id", "sender_id", "actor_id", "buyer_id", "student_id", "teacher_id", "owner_teacher_id", "aluno_id", "author_id"];
  for (const key of ownerKeys) if (next[key] === sourceOwnerId) next[key] = LOCAL_OWNER_ID;
  if (table === "profiles" && next.id === sourceOwnerId) next.id = LOCAL_OWNER_ID;
  if (next.source_owner_id === undefined) next.source_owner_id = sourceOwnerId;
  return next;
}

/**
 * Writes a validated package in one transaction. The default empty-database
 * guard intentionally refuses to merge or replace existing content; a future
 * backup/restore flow must make that policy explicit first.
 */
const LOOSE_INSTITUTION_NAME = "A classificar";

export async function applyLocalImportPlan(plan: LocalImportPlan): Promise<LocalImportResult> {
  assertPlan(plan);
  const db = await openLocalDatabase();
  const populated = await existingDataTables(db);
  if (populated.length > 0) throw new LocalImportError(`O banco local já contém dados: ${populated.join(", ")}. Exporte um backup antes de uma operação de substituição.`);

  // Column lists are read before the transaction; the transaction itself runs on
  // one dedicated connection (see withLocalTransaction).
  const allowedByTable = new Map<string, Set<string>>();
  for (const operation of plan.operations) {
    if (allowedByTable.has(operation.table)) continue;
    const columns = await db.select<SqliteColumn[]>(`PRAGMA table_info(${operation.table})`);
    allowedByTable.set(operation.table, new Set(columns.map((column) => column.name)));
  }

  return withLocalTransaction(async (tx) => {
    // An older backup can hold folders outside any institution. Restoring must never fail over that, so they wait in one.
    const looseHome = crypto.randomUUID();
    let looseHomeCreated = false;
    const placeLoose = async (table: string, row: LocalPackageRow, ownerId: unknown): Promise<LocalPackageRow> => {
      const live = row.deleted_at === null || row.deleted_at === undefined;
      const loose = table === "folders" ? row.institution_id == null : table === "lists" && row.folder_id == null && row.institution_id == null;
      if (!live || !loose) return row;
      if (!looseHomeCreated) {
        await tx.execute("INSERT INTO institutions (id, owner_id, name) VALUES ($1, $2, $3)", [looseHome, ownerId, LOOSE_INSTITUTION_NAME]);
        looseHomeCreated = true;
      }
      return { ...row, institution_id: looseHome };
    };
    // The empty-database check permits only the migration's bootstrap profile.
    // Replace that row inside the transaction so failure restores the seed.
    if ((plan.package.tables.profiles?.length ?? 0) > 0) {
      await tx.execute("DELETE FROM profiles WHERE id = $1", [LOCAL_OWNER_ID]);
    }
    const tables: Record<string, number> = {};
    let insertedRows = 0;
    for (const operation of plan.operations) {
      const rows: LocalPackageRow[] = [];
      for (const raw of operation.rows) {
        const row = remapOwnerReferences(operation.table, raw, plan.package.source_owner_id);
        rows.push(await placeLoose(operation.table, row, row.owner_id));
      }
      const inserted = await insertRows(tx, operation.table, rows, allowedByTable.get(operation.table) ?? new Set());
      tables[operation.table] = inserted;
      insertedRows += inserted;
    }
    return { ok: true as const, insertedRows, tables };
  }).then((result) => {
    // The shared read of the account glossary predates this import.
    clearLocalAccountGlossaryCache();
    return result;
  });
}

export async function importLocalPackage(input: unknown): Promise<LocalImportResult> {
  return applyLocalImportPlan(buildLocalImportPlan(input));
}

