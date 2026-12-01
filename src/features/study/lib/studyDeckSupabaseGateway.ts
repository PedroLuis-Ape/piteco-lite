import { publicSupabase } from "@/integrations/supabase/publicClient";
import { supabase } from "@/integrations/supabase/client";
import {
  getLocalCollection,
  getLocalList,
  isDesktopLocalRuntime,
  countLocalCollectionFlashcards,
  countLocalFlashcards,
  listLocalCollectionFlashcards,
  listLocalFlashcards,
} from "@/local";
import { resolveListEmbeddedState } from "@/features/library/embeddedLists";
import {
  classifyStudyDeckVerificationError,
  type StudyDeckAvailabilityProbe,
} from "./studyDeckAvailability";
import type {
  StudyDeckPage,
  StudyDeckResourceKind,
  StudyDeckSource,
} from "./studyDeckLoader";


interface StudyDeckGatewayContext {
  resourceId: string;
  resourceKind: StudyDeckResourceKind;
  source: StudyDeckSource;
  signal: AbortSignal;
}

interface StudyDeckPageContext extends StudyDeckGatewayContext {
  from: number;
  to: number;
}

function throwIfAborted(signal: AbortSignal): void {
  if (!signal.aborted) return;
  throw new DOMException("The operation was aborted.", "AbortError");
}

function asRows<T>(data: unknown): T[] | null {
  return Array.isArray(data) ? data as T[] : null;
}

/** Listas combinadas existem apenas no espaço privado do dono. */
function isPrivateListRead(context: StudyDeckGatewayContext): boolean {
  return context.source === "private-rest" && context.resourceKind === "list";
}

function isPrivateCollectionRead(context: StudyDeckGatewayContext): boolean {
  return context.source === "private-rest" && context.resourceKind === "collection";
}

function parseJson(value: string | null | undefined): unknown {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function toLocalStudyRow(card: Awaited<ReturnType<typeof listLocalFlashcards>>[number]): Record<string, unknown> {
  return {
    ...card,
    user_id: card.owner_id,
    word_hints: parseJson(card.word_hints_json),
    accepted_answers_en: parseJson(card.accepted_answers_en_json),
    accepted_answers_pt: parseJson(card.accepted_answers_pt_json),
  };
}

type LocalDeckRows = Awaited<ReturnType<typeof listLocalFlashcards>>;
const localDeckReads = new Map<string, Promise<LocalDeckRows>>();

/**
 * The local deck is read from SQLite ONCE per opening and the loader's pages are cut from
 * that read. Two earlier shapes were both too slow on big lists: re-reading the whole list
 * for every page (O(N^2), the study never started past ~5,000 cards) and paging with
 * LIMIT/OFFSET (every page re-sorts the list and skips `offset` rows; 22 sequential pages
 * for 21,000 cards). The first page (`from === 0`) always starts a fresh read, so an edit
 * made between two openings is never served from an old read; later pages of the same
 * opening reuse it, and the read is dropped when the last page has been served.
 */
async function readLocalDeckPage(
  key: string,
  read: () => Promise<LocalDeckRows>,
  from: number,
  to: number,
): Promise<LocalDeckRows> {
  let pending = from === 0 ? undefined : localDeckReads.get(key);
  if (!pending) {
    pending = read();
    localDeckReads.set(key, pending);
    pending.catch(() => { if (localDeckReads.get(key) === pending) localDeckReads.delete(key); });
  }
  const rows = await pending;
  if (to + 1 >= rows.length && localDeckReads.get(key) === pending) localDeckReads.delete(key);
  return rows.slice(from, to + 1);
}

/** One canonical Supabase read boundary for Study and MixedStudy. */
export async function fetchStudyDeckPage<T>(
  context: StudyDeckPageContext,
): Promise<StudyDeckPage<T>> {
  throwIfAborted(context.signal);

  if (isDesktopLocalRuntime() && isPrivateListRead(context)) {
    const cards = await readLocalDeckPage(`list:${context.resourceId}`, () => listLocalFlashcards("local-admin", context.resourceId), context.from, context.to);
    throwIfAborted(context.signal);
    return { data: cards.map(toLocalStudyRow) as T[], error: null };
  }

  if (isDesktopLocalRuntime() && isPrivateCollectionRead(context)) {
    const cards = await readLocalDeckPage(`collection:${context.resourceId}`, () => listLocalCollectionFlashcards("local-admin", context.resourceId), context.from, context.to);
    throwIfAborted(context.signal);
    return { data: cards.map(toLocalStudyRow) as T[], error: null };
  }

  if (context.source === "portal-list-rpc") {
    const result = await publicSupabase
      .rpc("get_portal_flashcards", { _list_id: context.resourceId })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .abortSignal(context.signal)
      .range(context.from, context.to);
    throwIfAborted(context.signal);
    return { data: asRows<T>(result.data), error: result.error };
  }

  // Lista combinada: devolve as linhas ORIGINAIS de flashcards referenciadas,
  // preservando ids, camadas, progresso, glossário e edições posteriores.
  if (isPrivateListRead(context)
    && await resolveListEmbeddedState(context.resourceId, context.signal) === "embedded") {
    const result = await (supabase.rpc as any)("get_embedded_list_flashcards", {
      _list_id: context.resourceId,
    })
      .abortSignal(context.signal)
      .range(context.from, context.to);
    throwIfAborted(context.signal);
    return { data: asRows<T>(result.data), error: result.error };
  }



  const client = context.source === "portal-collection-rest" ? publicSupabase : supabase;
  const scopedQuery = context.resourceKind === "list"
    ? client
        .from("flashcards")
        .select("*")
        .eq("list_id", context.resourceId)
    : client
        .from("flashcards")
        .select("*")
        .eq("collection_id", context.resourceId);
  const result = await scopedQuery
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .abortSignal(context.signal)
    .range(context.from, context.to);
  throwIfAborted(context.signal);
  return { data: asRows<T>(result.data), error: result.error };
}

async function verifyResourceExists(
  context: StudyDeckGatewayContext,
): Promise<{ exists: boolean; error: unknown }> {
  const client = context.source === "portal-collection-rest" ? publicSupabase : supabase;
  const result = context.resourceKind === "list"
    ? await client
        .from("lists")
        .select("id")
        .eq("id", context.resourceId)
        .is("deleted_at", null)
        .abortSignal(context.signal)
        .maybeSingle()
    : await client
        .from("collections")
        .select("id")
        .eq("id", context.resourceId)
        .abortSignal(context.signal)
        .maybeSingle();
  throwIfAborted(context.signal);
  return { exists: Boolean(result.data?.id), error: result.error };
}

async function countVisibleRows(
  context: StudyDeckGatewayContext,
): Promise<{ count: number | null; error: unknown }> {
  const client = context.source === "portal-collection-rest" ? publicSupabase : supabase;
  const scopedQuery = context.resourceKind === "list"
    ? client
        .from("flashcards")
        .select("id", { count: "exact", head: true })
        .eq("list_id", context.resourceId)
    : client
        .from("flashcards")
        .select("id", { count: "exact", head: true })
        .eq("collection_id", context.resourceId);
  const result = await scopedQuery
    .is("deleted_at", null)
    .abortSignal(context.signal);
  throwIfAborted(context.signal);
  return { count: result.count, error: result.error };
}

/**
 * Independent authority check. It never converts an error, missing RPC or RLS
 * denial into zero.
 */
export async function probeStudyDeckAvailability(
  context: StudyDeckGatewayContext,
): Promise<StudyDeckAvailabilityProbe> {
  throwIfAborted(context.signal);

  if (isDesktopLocalRuntime() && isPrivateListRead(context)) {
    const list = await getLocalList("local-admin", context.resourceId);
    const count = list ? await countLocalFlashcards("local-admin", context.resourceId) : 0;
    throwIfAborted(context.signal);
    return {
      status: "verified",
      resourceExists: Boolean(list),
      rawCount: count,
      playableCount: count,
    };
  }

  if (isDesktopLocalRuntime() && isPrivateCollectionRead(context)) {
    const collection = await getLocalCollection("local-admin", context.resourceId);
    const count = collection
      ? await countLocalCollectionFlashcards("local-admin", context.resourceId)
      : 0;
    throwIfAborted(context.signal);
    return {
      status: "verified",
      resourceExists: Boolean(collection),
      rawCount: count,
      playableCount: count,
    };
  }

  if (context.source === "portal-list-rpc") {
    const result = await (publicSupabase.rpc as any)("get_portal_playable_card_count", { _list_id: context.resourceId })
      .abortSignal(context.signal)
      .maybeSingle();
    throwIfAborted(context.signal);
    if (result.error) {
      return {
        status: "unconfirmed",
        reason: classifyStudyDeckVerificationError(result.error),
      };
    }
    if (!result.data) return { status: "unconfirmed", reason: "unknown" };
    const countRow = result.data as { resource_exists: boolean; raw_count: number; playable_count: number };
    return {
      status: "verified",
      resourceExists: countRow.resource_exists,
      rawCount: Number(countRow.raw_count),
      playableCount: Number(countRow.playable_count),
    };
  }

  if (isPrivateListRead(context)) {
    // Classificação incerta (ex.: recurso ainda não migrado) mantém o caminho
    // privado padrão, que devolve o erro real em vez de inventar zero.
    const state = await resolveListEmbeddedState(context.resourceId, context.signal);
    if (state === "embedded") {

      const result = await (supabase.rpc as any)("get_embedded_list_card_count", {
        _list_id: context.resourceId,
      })
        .abortSignal(context.signal)
        .maybeSingle();
      throwIfAborted(context.signal);
      if (result.error) {
        return {
          status: "unconfirmed",
          reason: classifyStudyDeckVerificationError(result.error),
        };
      }
      if (!result.data) return { status: "unconfirmed", reason: "unknown" };
      const embeddedRow = result.data as {
        resource_exists: boolean;
        raw_count: number;
        playable_count: number;
      };
      return {
        status: "verified",
        resourceExists: embeddedRow.resource_exists,
        rawCount: Number(embeddedRow.raw_count),
        playableCount: Number(embeddedRow.playable_count),
      };
    }
  }

  const resource = await verifyResourceExists(context);

  if (resource.error) {
    return {
      status: "unconfirmed",
      reason: classifyStudyDeckVerificationError(resource.error),
    };
  }
  if (!resource.exists) {
    return { status: "verified", resourceExists: false, rawCount: 0 };
  }

  const countResult = await countVisibleRows(context);
  if (countResult.error) {
    return {
      status: "unconfirmed",
      reason: classifyStudyDeckVerificationError(countResult.error),
    };
  }
  if (countResult.count === null) return { status: "unconfirmed", reason: "unknown" };
  return {
    status: "verified",
    resourceExists: true,
    rawCount: countResult.count,
  };
}
