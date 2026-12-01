import { supabase } from "@/integrations/supabase/client";
import { fetchAllSupabaseRows } from "@/lib/fetchAllSupabaseRows";
import type { GlossaryTransferEntry } from "./glossaryTransfer";
import type { AccountGlossaryEntry } from "./accountGlossaryTypes";
import {
  filterAccountGlossaryForListTexts,
  type AccountGlossaryListTextRow,
} from "./accountGlossaryRuntimeFallback";
import { markGlossaryRuntime } from "./glossaryRuntimeTelemetry";
import { withTimeout } from "@/lib/withTimeout";
import { clearLocalAccountGlossaryCache, createLocalGlossaryEntry, deactivateLocalGlossaryEntriesAnywhere, editLocalGlossaryEntryAnywhere, findLocalGlossaryDuplicate, importLocalGlossaryEntries, isDesktopLocalRuntime, listLocalAccountGlossary, listLocalAccountGlossaryForList, listLocalAccountGlossaryForManagement, pageLocalAccountGlossaryRows, statsLocalAccountGlossary } from "@/local";

/** Perfil local do aplicativo Windows (sem sessão Supabase). */
const LOCAL_OWNER_ID = "local-admin";
/** Leitura local (apenas entradas ativas, como o repositório SQLite expõe). */
async function loadLocalAccountGlossary(): Promise<AccountGlossaryEntry[]> {
  return listLocalAccountGlossary(LOCAL_OWNER_ID);
}

/**
 * Teto da camada GLOBAL do glossário.
 *
 * Fica aqui, e não em volta da resolução inteira, por dois motivos: os callers
 * já tratam falha do global como degradação (preservando pasta/turma), e um
 * erro de refetch não substitui por lista vazia um glossário já carregado.
 */
const ACCOUNT_GLOSSARY_TIMEOUT_MS = 8_000;

export async function currentUserId() {
  if (isDesktopLocalRuntime()) return LOCAL_OWNER_ID;
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Você precisa estar autenticado.");
  return data.user.id;
}

const ACCOUNT_GLOSSARY_RUNTIME_CACHE_MS = 5 * 60_000;
let runtimeGlossaryCache: {
  ownerId: string;
  expiresAt: number;
  promise: Promise<AccountGlossaryEntry[]>;
} | null = null;

async function fetchOwnAccountGlossary(ownerId: string): Promise<AccountGlossaryEntry[]> {
  return fetchAllSupabaseRows<AccountGlossaryEntry>((from, to) =>
    (supabase as any)
      .from("account_glossary")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
}

export function clearAccountGlossaryRuntimeCache() {
  runtimeGlossaryCache = null;
}

export async function loadOwnAccountGlossary(): Promise<AccountGlossaryEntry[]> {
  if (isDesktopLocalRuntime()) return loadLocalAccountGlossary();
  const ownerId = await currentUserId();
  const rows = await fetchOwnAccountGlossary(ownerId);
  runtimeGlossaryCache = {
    ownerId,
    expiresAt: Date.now() + ACCOUNT_GLOSSARY_RUNTIME_CACHE_MS,
    promise: Promise.resolve(rows),
  };
  return rows;
}

async function loadOwnAccountGlossaryCached(
  ownerId: string,
): Promise<{ rows: AccountGlossaryEntry[]; cacheHit: boolean }> {
  if (
    runtimeGlossaryCache
    && runtimeGlossaryCache.ownerId === ownerId
    && runtimeGlossaryCache.expiresAt > Date.now()
  ) {
    return { rows: await runtimeGlossaryCache.promise, cacheHit: true };
  }

  const promise = fetchOwnAccountGlossary(ownerId);
  runtimeGlossaryCache = {
    ownerId,
    expiresAt: Date.now() + ACCOUNT_GLOSSARY_RUNTIME_CACHE_MS,
    promise,
  };

  try {
    return { rows: await promise, cacheHit: false };
  } catch (error) {
    if (runtimeGlossaryCache?.promise === promise) runtimeGlossaryCache = null;
    throw error;
  }
}


export interface AccountGlossaryPageInput {
  page: number;
  pageSize: number;
  search?: string;
  status?: "all" | "active" | "inactive";
  side?: "all" | "A" | "B";
  /** On Windows, the institution whose dictionary is on screen. */
  institutionId?: string | null;
}

export interface AccountGlossaryPageResult {
  rows: AccountGlossaryEntry[];
  total: number;
}

export interface AccountGlossaryStats {
  total: number;
  active: number;
  sideA: number;
  sideB: number;
}

function safePostgrestSearch(value: string): string {
  return value
    .trim()
    .replace(/[,%()]/gu, " ")
    .replace(/[\\]/gu, " ")
    .slice(0, 160);
}

async function pageLocalAccountGlossary(
  input: AccountGlossaryPageInput,
): Promise<AccountGlossaryPageResult> {
  const page = Math.max(0, Math.floor(input.page));
  const pageSize = Math.min(200, Math.max(10, Math.floor(input.pageSize)));
  // The database cuts the page and counts the total; only a search that needs Unicode
  // case folding (SQLite folds ASCII only) reads the whole glossary and filters here.
  const fromSql = await pageLocalAccountGlossaryRows({
    ownerId: LOCAL_OWNER_ID,
    offset: page * pageSize,
    limit: pageSize,
    status: input.status,
    side: input.side,
    search: input.search,
    institutionId: input.institutionId,
  });
  if (fromSql) return fromSql;
  const search = (input.search ?? "").trim().toLocaleLowerCase();
  const rows = (await loadLocalAccountGlossary()).filter((entry) => {
    if (input.institutionId !== undefined && (entry as { institution_id?: string | null }).institution_id !== input.institutionId) return false;
    if (input.status === "active" && !entry.is_active) return false;
    if (input.status === "inactive" && entry.is_active) return false;
    if ((input.side === "A" || input.side === "B") && entry.side !== input.side) return false;
    if (!search) return true;
    return [entry.original_text, entry.translated_text, entry.note]
      .some((value) => String(value ?? "").toLocaleLowerCase().includes(search));
  });
  return {
    rows: rows.slice(page * pageSize, page * pageSize + pageSize),
    total: rows.length,
  };
}

export async function loadOwnAccountGlossaryPage(
  input: AccountGlossaryPageInput,
): Promise<AccountGlossaryPageResult> {
  if (isDesktopLocalRuntime()) return pageLocalAccountGlossary(input);
  const ownerId = await currentUserId();
  const page = Math.max(0, Math.floor(input.page));
  const pageSize = Math.min(200, Math.max(10, Math.floor(input.pageSize)));
  const from = page * pageSize;
  const to = from + pageSize - 1;

  let query = (supabase as any)
    .from("account_glossary")
    .select("*", { count: "exact" })
    .eq("owner_id", ownerId);

  if (input.status === "active") query = query.eq("is_active", true);
  if (input.status === "inactive") query = query.eq("is_active", false);
  if (input.side === "A" || input.side === "B") query = query.eq("side", input.side);

  const search = safePostgrestSearch(input.search ?? "");
  if (search) {
    query = query.or(
      `original_text.ilike.%${search}%,translated_text.ilike.%${search}%,note.ilike.%${search}%`,
    );
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to);

  if (error) throw error;
  return {
    rows: (data ?? []) as AccountGlossaryEntry[],
    total: Number(count ?? 0),
  };
}

async function countOwnAccountGlossary(
  ownerId: string,
  apply?: (query: any) => any,
): Promise<number> {
  let query = (supabase as any)
    .from("account_glossary")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  if (apply) query = apply(query);
  const { error, count } = await query;
  if (error) throw error;
  return Number(count ?? 0);
}

export async function loadOwnAccountGlossaryStats(institutionId?: string | null): Promise<AccountGlossaryStats> {
  if (isDesktopLocalRuntime()) return statsLocalAccountGlossary(LOCAL_OWNER_ID, institutionId);
  const ownerId = await currentUserId();
  const [total, active, sideA, sideB] = await Promise.all([
    countOwnAccountGlossary(ownerId),
    countOwnAccountGlossary(ownerId, (query) => query.eq("is_active", true)),
    countOwnAccountGlossary(ownerId, (query) => query.eq("side", "A")),
    countOwnAccountGlossary(ownerId, (query) => query.eq("side", "B")),
  ]);
  return { total, active, sideA, sideB };
}

async function loadAccountGlossaryForListRpc(
  listId: string,
  version: "v1" | "v2" = "v1",
) {
  return fetchAllSupabaseRows<AccountGlossaryEntry>((from, to) =>
    (supabase as any)
      .rpc(`get_account_glossary_for_list_${version}`, { _list_id: listId })
      .range(from, to),
  );
}

async function loadListOwnerId(listId: string): Promise<string | null> {
  const { data, error } = await (supabase as any)
    .from("lists")
    .select("owner_id")
    .eq("id", listId)
    .maybeSingle();
  if (error) throw error;
  return typeof data?.owner_id === "string" ? data.owner_id : null;
}

async function loadListTextRows(listId: string): Promise<AccountGlossaryListTextRow[]> {
  return fetchAllSupabaseRows<AccountGlossaryListTextRow>((from, to) =>
    (supabase as any)
      .from("flashcards")
      .select("term, translation")
      .eq("list_id", listId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .range(from, to),
  );
}

function devWarn(message: string, error?: unknown) {
  if (!import.meta.env.DEV) return;
  console.warn(message, error);
}

/**
 * Runtime account glossary aligned with the coverage audit.
 *
 * - Own list: use the optimized RPC when available.
 * - Institution/shared list: use the current authenticated user's global
 *   glossary, because that is the same authority measured by /glossary.
 * - Missing/stale production RPC must never make the whole Study glossary fail.
 * - Anonymous sessions keep the RPC-only path; if unavailable, folder/class
 *   glossary still loads normally.
 */
export async function loadAccountGlossaryForList(listId: string): Promise<AccountGlossaryEntry[]> {
  markGlossaryRuntime("accountGlossaryStart", { listId });
  if (isDesktopLocalRuntime()) {
    // Desktop offline: mesma autoridade (glossário da conta) lida do SQLite; o
    // casamento exato do termo continua no cliente.
    const rows = await listLocalAccountGlossaryForList(LOCAL_OWNER_ID, listId);
    markGlossaryRuntime("accountGlossaryReady", { listId, source: "local-sqlite", entries: rows.length });
    return rows;
  }
  const ready = (rows: AccountGlossaryEntry[], source: string, cacheHit?: boolean) => {
    markGlossaryRuntime("accountGlossaryReady", {
      listId,
      source,
      entries: rows.length,
      cacheHit,
    });
    return rows;
  };

  // Sem teto, uma RPC presa deixava a sessão em "carregando o glossário" para
  // sempre. Com o teto, a falha vira camada global ausente e o resto segue.
  return withTimeout(
    resolveAccountGlossaryForList(listId, ready),
    ACCOUNT_GLOSSARY_TIMEOUT_MS,
    "glossário global da lista",
  );
}

async function resolveAccountGlossaryForList(
  listId: string,
  ready: (rows: AccountGlossaryEntry[], source: string, cacheHit?: boolean) => AccountGlossaryEntry[],
): Promise<AccountGlossaryEntry[]> {
  let userId: string | null = null;
  try {
    userId = await currentUserId();
  } catch {
    try {
      return ready(await loadAccountGlossaryForListRpc(listId), "rpc-anon");
    } catch (error) {
      devWarn("[GlossaryRuntime] account RPC unavailable for anonymous study; continuing without global layer", error);
      return ready([], "sem-conta");
    }
  }

  let listOwnerId: string | null = null;
  try {
    listOwnerId = await loadListOwnerId(listId);
  } catch (error) {
    devWarn("[GlossaryRuntime] could not resolve list owner; using current account glossary fallback", error);
  }

  // Caminho preferencial: v2 devolve o glossário do auth.uid() pré-filtrado
  // pelos tokens da lista via hash join no servidor. A v1 fazia regex por
  // entrada do glossário e era reavaliada a cada página — numa lista real de
  // 202 cards ela passava de 8s e era cancelada, então a camada global nunca
  // chegava e o Study mostrava só o glossário da pasta. A verificação EXATA do
  // termo continua no cliente (mergeGlossaryAndManual), então a v2 só precisa
  // ser um superconjunto barato — e é, porque exige o primeiro token.
  try {
    const rows = await loadAccountGlossaryForListRpc(listId, "v2");
    return ready(rows, "rpc-v2-uid");
  } catch (error) {
    devWarn("[GlossaryRuntime] RPC v2 indisponível; tentando o caminho anterior", error);
  }

  if (listOwnerId === userId) {
    try {
      return ready(await loadAccountGlossaryForListRpc(listId, "v1"), "rpc-v1-dono");
    } catch (error) {
      devWarn("[GlossaryRuntime] optimized account RPC unavailable; using cached account fallback", error);
    }
  }

  try {
    const [cached, cards] = await Promise.all([
      loadOwnAccountGlossaryCached(userId),
      loadListTextRows(listId),
    ]);
    const filtered = filterAccountGlossaryForListTexts(cached.rows, cards);
    return ready(filtered, "fallback-filtrado", cached.cacheHit);
  } catch (error) {
    devWarn("[GlossaryRuntime] global account fallback failed; preserving folder/class glossary", error);
    markGlossaryRuntime("accountGlossaryReady", {
      listId,
      source: "fallback-indisponivel",
      entries: 0,
    });
    return [];
  }
}

export async function importAccountGlossary(entries: GlossaryTransferEntry[], dryRun = false, institutionId: string | null = null) {
  if (isDesktopLocalRuntime()) {
    const result = await importLocalGlossaryEntries({ scope: "account", institution_id: institutionId }, entries, dryRun);
    clearLocalAccountGlossaryCache();
    return { ...result, total: entries.length, dry_run: dryRun } as Record<string, unknown>;
  }
  const { data, error } = await (supabase as any).rpc(
    "import_account_glossary_v1",
    { _entries: entries, _dry_run: dryRun },
  );
  if (error) throw error;
  clearAccountGlossaryRuntimeCache();
  return data as Record<string, unknown>;
}

export async function addAccountGlossaryEntry(entry: GlossaryTransferEntry & { institution_id?: string | null }) {
  if (isDesktopLocalRuntime()) {
    const target = { scope: "account" as const, institution_id: entry.institution_id ?? null };
    if (await findLocalGlossaryDuplicate(target, entry.original_text, entry.side, undefined, entry.translated_text)) throw new Error(`O termo "${entry.original_text.trim()}" já existe neste glossário.`);
    await createLocalGlossaryEntry(target, entry);
    clearLocalAccountGlossaryCache();
    return;
  }
  const ownerId = await currentUserId();
  const { error } = await (supabase as any)
    .from("account_glossary")
    .insert({ ...entry, owner_id: ownerId });
  if (error) throw error;
  clearAccountGlossaryRuntimeCache();
}

export async function updateAccountGlossaryEntry(id: string, fields: Partial<GlossaryTransferEntry>) {
  if (isDesktopLocalRuntime()) {
    await editLocalGlossaryEntryAnywhere(id, fields);
    clearLocalAccountGlossaryCache();
    return;
  }
  const { error } = await (supabase as any)
    .from("account_glossary")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  clearAccountGlossaryRuntimeCache();
}

export async function deleteAccountGlossaryEntries(ids: string[]) {
  if (isDesktopLocalRuntime()) {
    await deactivateLocalGlossaryEntriesAnywhere(ids);
    clearLocalAccountGlossaryCache();
    return;
  }
  const chunkSize = 250;
  for (let index = 0; index < ids.length; index += chunkSize) {
    const { error } = await (supabase as any)
      .from("account_glossary")
      .delete()
      .in("id", ids.slice(index, index + chunkSize));
    if (error) throw error;
  }
  clearAccountGlossaryRuntimeCache();
}
