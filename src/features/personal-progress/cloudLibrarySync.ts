/**
 * The real ends of the library sync: the local SQLite of this device and the owner's Supabase project
 * (public.piteco_sync_rows, protected by row level security: each account only sees its own rows).
 */
import { openLocalDatabase, withLocalTransaction } from "@/local/database";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CloudRow, SyncCloud, SyncDatabase } from "@/local/cloudRowSync";
import { personalProgressClient } from "./cloudBackup";

export const SYNC_ROWS_TABLE = "piteco_sync_rows";

export const localSyncDatabase: SyncDatabase = {
  select: async <T,>(query: string, values: unknown[] = []) => (await openLocalDatabase()).select<T[]>(query, values),
  transaction: (statements) => withLocalTransaction(async (tx) => {
    for (const statement of statements) await tx.execute(statement.query, statement.values);
  }),
};

/** The cloud end for one signed-in client. The app uses its own client; a live test uses one client per device. */
export function createSupabaseSyncCloud(client: SupabaseClient): SyncCloud {
  return {
    async push(rows: CloudRow[]) {
      if (rows.length === 0) return 0;
      const { data, error } = await client.rpc("piteco_sync_push", { rows });
      if (error) throw new Error(`Envio para a nuvem falhou: ${error.message}`);
      return Number(data ?? 0);
    },
    async count() {
      const { count, error } = await client.from(SYNC_ROWS_TABLE).select("row_id", { count: "exact", head: true });
      if (error) throw new Error(`Leitura da nuvem falhou: ${error.message}`);
      return count ?? 0;
    },
    async pull(afterSeq: number, limit: number) {
      const { data, error } = await client
        .from(SYNC_ROWS_TABLE)
        .select("table_name,row_id,data,deleted,row_updated_at,device_id,server_seq")
        .gt("server_seq", afterSeq)
        .order("server_seq", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`Leitura da nuvem falhou: ${error.message}`);
      return (data ?? []) as CloudRow[];
    },
    /** The signed-in account: a device linked to one account never syncs with another. */
    async owner() {
      const { data } = await client.auth.getSession();
      return data.session?.user.id ?? null;
    },
    async fetchTable(table: string, afterSeq: number, limit: number) {
      const { data, error } = await client
        .from(SYNC_ROWS_TABLE)
        .select("table_name,row_id,data,deleted,row_updated_at,device_id,server_seq")
        .eq("table_name", table)
        .gt("server_seq", afterSeq)
        .order("server_seq", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`Leitura da nuvem falhou: ${error.message}`);
      return (data ?? []) as CloudRow[];
    },
    async fetchRows(table: string, rowIds: string[]) {
      if (rowIds.length === 0) return [];
      const { data, error } = await client
        .from(SYNC_ROWS_TABLE)
        .select("table_name,row_id,data,deleted,row_updated_at,device_id,server_seq")
        .eq("table_name", table)
        .in("row_id", rowIds);
      if (error) throw new Error(`Leitura da nuvem falhou: ${error.message}`);
      return (data ?? []) as CloudRow[];
    },
  };
}

export const supabaseSyncCloud: SyncCloud = createSupabaseSyncCloud(personalProgressClient);
