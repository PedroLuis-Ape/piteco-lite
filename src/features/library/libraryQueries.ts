import { supabase } from "@/integrations/supabase/client";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";
import { LOCAL_LIST_INSTITUTION_SQL, PLAYABLE_CARD_SQL } from "@/local/libraryRepository";

export interface LibraryFolder {
  id: string;
  institution_id?: string | null;
  reference_id?: string | null;
  title: string;
  description: string | null;
  visibility: string;
  owner_id: string;
  emoji?: string | null;
  list_count: number;
  card_count: number;
  isOwner: true;
}

export interface LibraryList {
  id: string;
  institution_id?: string | null;
  reference_id?: string | null;
  emoji?: string | null;
  title: string;
  description: string | null;
  folder_id: string;
  folder_title: string | null;
  card_count: number;
}

export interface LibraryTeacher {
  id: string;
  first_name: string;
  avatar_url?: string | null;
  folder_count?: number;
  list_count?: number;
  card_count?: number;
}

export interface LibraryTermMatch {
  id: string;
  term: string;
  translation: string;
  list_id: string;
}

export interface LibrarySnapshot {
  folders: LibraryFolder[];
  lists: LibraryList[];
}

export const libraryKeys = {
  all: ["library"] as const,
  snapshot: (userId: string, institutionId: string | null) =>
    ["library", "snapshot", userId, institutionId ?? "general"] as const,
  teachers: (userId: string) => ["library", "teachers", userId] as const,
  termSearch: (userId: string, institutionId: string | null, query: string) =>
    ["library", "term-search", userId, institutionId ?? "general", query] as const,
};

export function normalizeLibrarySnapshot(input: {
  folders: any[];
  lists: any[];
  cardCounts: Array<{ list_id: string; card_count: number | string }>;
}): LibrarySnapshot {
  const counts = new Map<string, number>();
  for (const row of input.cardCounts) {
    if (!row || typeof row.list_id !== "string") continue;
    const value = Number(row.card_count);
    counts.set(row.list_id, Number.isFinite(value) ? value : 0);
  }

  const folders: LibraryFolder[] = input.folders.map((folder) => {
    const activeLists = (folder.lists ?? []).filter(
      (list: any) => list?.deleted_at == null
        && (!list?.system_kind || list.system_kind === "user")
        && typeof list?.id === "string",
    );
    return {
      id: folder.id,
      ...(typeof folder.institution_id === "string" ? { institution_id: folder.institution_id } : { institution_id: null }),
      ...(typeof folder.reference_id === "string" ? { reference_id: folder.reference_id } : {}),
      title: folder.title,
      description: folder.description ?? null,
      visibility: folder.visibility,
      owner_id: folder.owner_id,
      emoji: folder.emoji ?? null,
      list_count: activeLists.length,
      card_count: activeLists.reduce(
        (sum: number, list: any) => sum + (counts.get(list.id) ?? 0),
        0,
      ),
      isOwner: true,
    };
  });

  const lists: LibraryList[] = input.lists.map((list) => ({
    id: list.id,
    ...(typeof list.institution_id === "string" ? { institution_id: list.institution_id } : { institution_id: null }),
    ...(typeof list.reference_id === "string" ? { reference_id: list.reference_id } : {}),
    emoji: list.emoji ?? null,
    title: list.title,
    description: list.description ?? null,
    folder_id: list.folder_id,
    folder_title: list.folders?.title ?? list.folder_title ?? null,
    card_count: counts.get(list.id) ?? 0,
  }));

  return { folders, lists };
}

export function removeFoldersFromSnapshot(
  snapshot: LibrarySnapshot | undefined,
  ids: ReadonlySet<string>,
): LibrarySnapshot | undefined {
  if (!snapshot) return snapshot;
  return {
    folders: snapshot.folders.filter((folder) => !ids.has(folder.id)),
    lists: snapshot.lists.filter((list) => !ids.has(list.folder_id)),
  };
}

export function insertFolderIntoSnapshot(
  snapshot: LibrarySnapshot | undefined,
  folder: LibraryFolder,
): LibrarySnapshot {
  return {
    folders: [folder, ...(snapshot?.folders ?? []).filter((item) => item.id !== folder.id)],
    lists: snapshot?.lists ?? [],
  };
}

export async function fetchLibrarySnapshot(
  userId: string,
  institutionId: string | null,
): Promise<LibrarySnapshot> {
  if (isDesktopLocalRuntime()) {
    const db = await openLocalDatabase();
    const institutionClause = institutionId ? "= $2" : "IS NULL";
    const institutionArgs = institutionId ? [userId, institutionId] : [userId];
    const folders = await db.select<Array<Record<string, unknown>>>(
      `SELECT id, title, description, visibility, owner_id, reference_id, system_kind, institution_id, emoji FROM folders WHERE owner_id = $1 AND deleted_at IS NULL AND COALESCE(system_kind, 'user') NOT IN ('reinforcement', 'word_reinforcement') AND institution_id ${institutionClause} ORDER BY updated_at DESC, title COLLATE NOCASE`,
      institutionArgs,
    );
    const lists = await db.select<Array<Record<string, unknown>>>(
      `SELECT lists.id, lists.title, lists.description, lists.folder_id, lists.reference_id, lists.emoji, ${LOCAL_LIST_INSTITUTION_SQL} AS institution_id, folders.title AS folder_title FROM lists LEFT JOIN folders ON folders.id = lists.folder_id WHERE lists.owner_id = $1 AND lists.deleted_at IS NULL AND COALESCE(lists.system_kind, 'user') NOT IN ('reinforcement', 'word_reinforcement') AND ${LOCAL_LIST_INSTITUTION_SQL} ${institutionClause} ORDER BY lists.order_index, lists.title COLLATE NOCASE`,
      institutionArgs,
    );
    const cardCounts = await db.select<Array<{ list_id: string; card_count: number }>>(
      `SELECT list_id, COUNT(*) AS card_count FROM flashcards WHERE owner_id = $1 AND deleted_at IS NULL AND ${PLAYABLE_CARD_SQL} GROUP BY list_id`,
      [userId],
    );
    const listsByFolder = new Map<string, any[]>();
    for (const list of lists) {
      const folderId = typeof list.folder_id === "string" ? list.folder_id : null;
      if (!folderId) continue;
      const current = listsByFolder.get(folderId) ?? [];
      current.push(list);
      listsByFolder.set(folderId, current);
    }
    return normalizeLibrarySnapshot({
      folders: folders.map((folder) => ({ ...folder, lists: listsByFolder.get(String(folder.id)) ?? [] })),
      lists,
      cardCounts,
    });
  }

  const client = supabase as any;

  type LibrarySchemaVariant = {
    emoji: boolean;
    referenceId: boolean;
    systemKind: boolean;
  };

  const schemaVariants: LibrarySchemaVariant[] = [
    { emoji: true, referenceId: true, systemKind: true },
    { emoji: true, referenceId: false, systemKind: true },
    { emoji: false, referenceId: true, systemKind: true },
    { emoji: false, referenceId: false, systemKind: true },
    { emoji: true, referenceId: true, systemKind: false },
    { emoji: true, referenceId: false, systemKind: false },
    { emoji: false, referenceId: true, systemKind: false },
    { emoji: false, referenceId: false, systemKind: false },
  ];

  const buildFoldersQuery = (variant: LibrarySchemaVariant) => {
    const nestedListColumns = [
      "id",
      ...(variant.referenceId ? ["reference_id"] : []),
      "deleted_at",
      ...(variant.systemKind ? ["system_kind"] : []),
    ];
    const folderColumns = [
      ...(variant.emoji ? ["emoji"] : []),
      "id",
      ...(variant.referenceId ? ["reference_id"] : []),
      "title",
      "description",
      "visibility",
      "owner_id",
      "institution_id",
      ...(variant.systemKind ? ["system_kind"] : []),
      `lists(${nestedListColumns.join(",")})`,
    ].join(",");

    let query = client
      .from("folders")
      .select(folderColumns)
      .eq("owner_id", userId)
      .is("class_id", null)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false });

    if (variant.systemKind) query = query.eq("system_kind", "user");
    if (institutionId) query = query.eq("institution_id", institutionId);
    else query = query.is("institution_id", null);
    return query;
  };

  const buildListsQuery = (variant: LibrarySchemaVariant) => {
    const listColumns = [
      "id",
      ...(variant.referenceId ? ["reference_id"] : []),
      ...(variant.emoji ? ["emoji"] : []),
      "title",
      "description",
      "folder_id",
      ...(variant.systemKind ? ["system_kind"] : []),
      `folders!inner(${[
        "title",
        "owner_id",
        "institution_id",
        "class_id",
        ...(variant.systemKind ? ["system_kind"] : []),
      ].join(",")})`,
    ].join(",");

    let query = client
      .from("lists")
      .select(listColumns)
      .eq("folders.owner_id", userId)
      .is("folders.class_id", null)
      .is("deleted_at", null);

    if (variant.systemKind) {
      query = query
        .eq("system_kind", "user")
        .eq("folders.system_kind", "user");
    }

    if (institutionId) query = query.eq("folders.institution_id", institutionId);
    else query = query.is("folders.institution_id", null);
    return query;
  };

  const runWithSchemaFallback = async (
    builder: (variant: LibrarySchemaVariant) => any,
  ) => {
    let lastResult: any = null;
    for (const variant of schemaVariants) {
      lastResult = await builder(variant);
      if (!lastResult?.error) return lastResult;
    }
    return lastResult;
  };

  const [foldersResult, listsResult, countsResult] = await Promise.all([
    runWithSchemaFallback(buildFoldersQuery),
    runWithSchemaFallback(buildListsQuery),
    client.rpc("get_user_card_counts", {
      _user_id: userId,
      _institution_id: institutionId,
    }),
  ]);

  if (foldersResult?.error) throw foldersResult.error;
  if (listsResult?.error) throw listsResult.error;

  return normalizeLibrarySnapshot({
    folders: foldersResult?.data ?? [],
    lists: listsResult?.data ?? [],
    cardCounts: Array.isArray(countsResult.data) ? countsResult.data : [],
  });
}

const LIBRARY_TERM_SEARCH_LIST_CHUNK_SIZE = 60;
const LIBRARY_TERM_SEARCH_LIMIT = 100;
const LIBRARY_TERM_SEARCH_CONCURRENCY = 4;

function escapeIlikeLiteral(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

function normalizeSearchValue(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase();
}

function rankLibraryTermMatch(match: LibraryTermMatch, normalizedQuery: string): number {
  const term = normalizeSearchValue(match.term);
  const translation = normalizeSearchValue(match.translation);
  if (term === normalizedQuery) return 0;
  if (translation === normalizedQuery) return 1;
  if (term.startsWith(normalizedQuery)) return 2;
  if (translation.startsWith(normalizedQuery)) return 3;
  return 4;
}

export async function searchLibraryTerms(
  listIds: string[],
  query: string,
  signal?: AbortSignal,
): Promise<LibraryTermMatch[]> {
  const normalized = query.normalize("NFKC").trim();
  if (!normalized || listIds.length === 0) return [];

  const uniqueListIds = Array.from(new Set(listIds.filter(Boolean)));
  const chunks: string[][] = [];
  for (let index = 0; index < uniqueListIds.length; index += LIBRARY_TERM_SEARCH_LIST_CHUNK_SIZE) {
    chunks.push(uniqueListIds.slice(index, index + LIBRARY_TERM_SEARCH_LIST_CHUNK_SIZE));
  }

  const pattern = `%${escapeIlikeLiteral(normalized)}%`;
  const matches = new Map<string, LibraryTermMatch>();
  if (isDesktopLocalRuntime()) {
    const db = await openLocalDatabase();
    const placeholders = uniqueListIds.map((_, index) => `$${index + 1}`).join(", ");
    const rows = await db.select<Array<LibraryTermMatch>>(
      `SELECT id, term, translation, list_id FROM flashcards WHERE list_id IN (${placeholders}) AND deleted_at IS NULL AND (LOWER(term) LIKE LOWER($${uniqueListIds.length + 1}) OR LOWER(translation) LIKE LOWER($${uniqueListIds.length + 1})) LIMIT ${LIBRARY_TERM_SEARCH_LIMIT}`,
      [...uniqueListIds, `%${normalized}%`],
    );
    const normalizedQuery = normalizeSearchValue(normalized);
    return rows
      .filter((row) => typeof row.id === "string" && typeof row.term === "string" && typeof row.translation === "string" && typeof row.list_id === "string")
      .sort((a, b) => {
        const rankDiff = rankLibraryTermMatch(a, normalizedQuery) - rankLibraryTermMatch(b, normalizedQuery);
        return rankDiff !== 0 ? rankDiff : a.term.localeCompare(b.term, undefined, { sensitivity: "base" });
      })
      .slice(0, LIBRARY_TERM_SEARCH_LIMIT);
  }

  const client = supabase as any;

  const searchChunk = async (chunk: string[], column: "term" | "translation") => {
    let request = client
      .from("flashcards")
      .select("id,term,translation,list_id")
      .in("list_id", chunk)
      .is("deleted_at", null)
      .ilike(column, pattern)
      .limit(LIBRARY_TERM_SEARCH_LIMIT);

    if (signal) request = request.abortSignal(signal);
    const { data, error } = await request;
    if (error) throw error;

    for (const row of data ?? []) {
      if (
        typeof row?.id !== "string"
        || typeof row?.term !== "string"
        || typeof row?.translation !== "string"
        || typeof row?.list_id !== "string"
      ) {
        continue;
      }
      matches.set(row.id, {
        id: row.id,
        term: row.term,
        translation: row.translation,
        list_id: row.list_id,
      });
    }
  };

  for (let index = 0; index < chunks.length; index += LIBRARY_TERM_SEARCH_CONCURRENCY) {
    const batch = chunks.slice(index, index + LIBRARY_TERM_SEARCH_CONCURRENCY);
    await Promise.all(
      batch.flatMap((chunk) => [
        searchChunk(chunk, "term"),
        searchChunk(chunk, "translation"),
      ]),
    );
  }

  const normalizedQuery = normalizeSearchValue(normalized);
  return Array.from(matches.values())
    .sort((a, b) => {
      const rankDiff = rankLibraryTermMatch(a, normalizedQuery) - rankLibraryTermMatch(b, normalizedQuery);
      if (rankDiff !== 0) return rankDiff;
      return a.term.localeCompare(b.term, undefined, { sensitivity: "base" });
    })
    .slice(0, LIBRARY_TERM_SEARCH_LIMIT);
}

export async function fetchSubscribedTeachers(userId: string): Promise<LibraryTeacher[]> {
  if (isDesktopLocalRuntime()) return [];
  const client = supabase as any;
  const { data: subscriptions, error } = await client
    .from("subscriptions")
    .select("teacher_id")
    .eq("student_id", userId);
  if (error) throw error;

  const ids = Array.from(
    new Set<string>((subscriptions ?? []).map((row: any) => row.teacher_id).filter(Boolean)),
  );
  if (!ids.length) return [];

  const { data: profiles, error: profilesError } = await client
    .from("profiles")
    .select("id,first_name,avatar_url")
    .in("id", ids);
  if (profilesError) throw profilesError;
  return profiles ?? [];
}
