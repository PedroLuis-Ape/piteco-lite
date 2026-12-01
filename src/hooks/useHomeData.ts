import { supabase } from "@/integrations/supabase/client";
import { useInstitution } from "@/contexts/InstitutionContext";
import { useQuery } from "@tanstack/react-query";
import { useAuthUser } from "@/hooks/useAuthUser";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";
import { LOCAL_LIST_INSTITUTION_SQL, PLAYABLE_CARD_SQL } from "@/local/libraryRepository";
import { measureRuntimeAsync } from "@/lib/runtimePerformance";

interface LastSession {
  id: string;
  title: string;
  total: number;
  reviewed: number;
  mode: string;
}

interface RecentList {
  id: string;
  title: string;
  emoji?: string | null;
  count: number;
  folder_name?: string;
  is_own: boolean;
  last_activity?: string | null;
}

export interface RecentFolder {
  id: string;
  title: string;
  emoji?: string | null;
  list_count: number;
  card_count: number;
  last_activity: string | null;
  institution_id: string | null;
}

interface TeacherInfo {
  id: string;
  name: string;
  folder_count: number;
}

interface Stats {
  total_lists: number;
  total_cards: number;
  teachers_count: number;
}

interface HomeData {
  last: LastSession | null;
  recents: RecentList[];
  recentFolders: RecentFolder[];
  teachers: TeacherInfo[];
  stats: Stats;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

type HomeDataPayload = Omit<HomeData, 'refetch' | 'loading' | 'error'>;

const EMPTY_PAYLOAD: HomeDataPayload = {
  last: null,
  recents: [],
  recentFolders: [],
  teachers: [],
  stats: { total_lists: 0, total_cards: 0, teachers_count: 0 },
};

const toArray = <T,>(value: T[] | null | undefined): T[] => Array.isArray(value) ? value : [];
const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const toText = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim().length > 0 ? value : fallback;

export async function fetchLocalHomeData(userId: string, institutionId: string | null): Promise<HomeDataPayload> {
  const db = await openLocalDatabase();
  const userFilter = "(system_kind IS NULL OR system_kind = 'user')";
  const listInstitutionFilter = `AND ${LOCAL_LIST_INSTITUTION_SQL} ${institutionId ? "= $2" : "IS NULL"}`;
  const folderInstitutionFilter = institutionId ? "AND f.institution_id = $2" : "AND f.institution_id IS NULL";
  const institutionArgs = institutionId ? [userId, institutionId] : [userId];
  const homeReads = await measureRuntimeAsync("sqlite:home.reads", () => Promise.all([
    db.select<Array<Record<string, unknown>>>(
      `SELECT id, title, updated_at, folder_id FROM lists WHERE owner_id = $1 AND ${userFilter} AND deleted_at IS NULL ${listInstitutionFilter} ORDER BY updated_at DESC, title COLLATE NOCASE LIMIT 20`,
      institutionArgs,
    ),
    db.select<Array<Record<string, unknown>>>(
      `SELECT f.id, f.title, f.updated_at, f.institution_id,
          COUNT(DISTINCT l.id) AS list_count,
          COUNT(DISTINCT c.id) AS card_count
       FROM folders f
       LEFT JOIN lists l ON l.folder_id = f.id AND l.owner_id = $1 AND ${userFilter.replaceAll("system_kind", "l.system_kind")} AND l.deleted_at IS NULL
       LEFT JOIN flashcards c ON c.list_id = l.id AND c.owner_id = $1 AND c.deleted_at IS NULL
       WHERE f.owner_id = $1 AND ${userFilter.replaceAll("system_kind", "f.system_kind")} AND f.deleted_at IS NULL ${folderInstitutionFilter}
       GROUP BY f.id ORDER BY f.updated_at DESC, f.title COLLATE NOCASE LIMIT 5`,
      institutionArgs,
    ),
    db.select<Array<{ list_id: string; card_count: number }>>(
      `SELECT list_id, COUNT(*) AS card_count FROM flashcards WHERE owner_id = $1 AND deleted_at IS NULL AND ${PLAYABLE_CARD_SQL} GROUP BY list_id`,
      [userId],
    ),
    db.select<Array<{ count: number }>>(
      `SELECT COUNT(*) AS count FROM lists WHERE owner_id = $1 AND ${userFilter} AND deleted_at IS NULL ${listInstitutionFilter}`,
      institutionArgs,
    ),
    db.select<Array<{ count: number }>>(
      `SELECT COUNT(*) AS count FROM flashcards WHERE owner_id = $1 AND deleted_at IS NULL AND ${PLAYABLE_CARD_SQL} AND list_id IN (SELECT id FROM lists WHERE owner_id = $1 AND ${userFilter} AND deleted_at IS NULL ${listInstitutionFilter})`,
      institutionArgs,
    ),
    db.select<Array<Record<string, unknown>>>(
      `SELECT s.list_id, s.mode, s.current_index, s.cards_order_json, l.title
       FROM study_sessions s JOIN lists l ON l.id = s.list_id
       WHERE s.user_id = $1 AND s.completed = 0
       ORDER BY s.updated_at DESC LIMIT 1`,
      [userId],
    ),
  ]), {
    kind: "sqlite_query",
    count: (reads) => reads.reduce((total, rows) => total + rows.length, 0),
  });
  const [lists, folders, cardCounts, listCount, cardCount, sessions] = homeReads;

  const perListCardCounts = new Map(cardCounts.map((row) => [row.list_id, toNumber(row.card_count)]));
  const recentLists: RecentList[] = lists.map((list) => ({
    id: String(list.id),
    title: toText(list.title, "Sem título"),
    count: perListCardCounts.get(String(list.id)) ?? 0,
    folder_name: "Minhas Listas",
    is_own: true,
    last_activity: typeof list.updated_at === "string" ? list.updated_at : null,
  }));
  let last: LastSession | null = null;
  const session = sessions[0];
  if (session?.list_id) {
    let total = 0;
    try {
      const parsed = JSON.parse(String(session.cards_order_json ?? "[]"));
      total = Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      total = 0;
    }
    last = {
      id: String(session.list_id),
      title: toText(session.title, "Sem título"),
      total,
      reviewed: Math.max(0, Math.min(toNumber(session.current_index), total)),
      mode: toText(session.mode, "flip"),
    };
  }

  return {
    last,
    recents: recentLists.slice(0, 5),
    recentFolders: folders.map((folder) => ({
      id: String(folder.id),
      title: toText(folder.title, "Sem título"),
      list_count: toNumber(folder.list_count),
      card_count: toNumber(folder.card_count),
      last_activity: typeof folder.updated_at === "string" ? folder.updated_at : null,
      institution_id: typeof folder.institution_id === "string" ? folder.institution_id : null,
    })),
    teachers: [],
    stats: {
      total_lists: toNumber(listCount[0]?.count),
      total_cards: toNumber(cardCount[0]?.count),
      teachers_count: 0,
    },
  };
}

function applyInstitutionFilter<T extends { eq: Function; is: Function }>(query: T, institutionId: string | null): T {
  return (institutionId
    ? query.eq("institution_id", institutionId)
    : query.is("institution_id", null)) as T;
}

async function fetchHomeData(userId: string, institutionId: string | null): Promise<HomeDataPayload> {
  if (import.meta.env.DEV) console.time('[HomeData] load');

  try {
    if (isDesktopLocalRuntime()) return await fetchLocalHomeData(userId, institutionId);

    let ownListsQuery = supabase
      .from("lists")
      .select("id, title, emoji, updated_at, folder_id, folders(title)")
      .eq("owner_id", userId)
      .eq("system_kind", "user")
      .is("class_id", null)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(20);
    ownListsQuery = applyInstitutionFilter(ownListsQuery, institutionId);

    let listCountQuery = supabase
      .from("lists")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .eq("system_kind", "user")
      .is("class_id", null)
      .is("deleted_at", null);
    listCountQuery = applyInstitutionFilter(listCountQuery, institutionId);

    let recentFoldersQuery = supabase
      .from("folders")
      .select("id, title, emoji, updated_at, institution_id")
      .eq("owner_id", userId)
      .eq("system_kind", "user")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(5);
    recentFoldersQuery = applyInstitutionFilter(recentFoldersQuery, institutionId);

    const [
      sessionResult,
      ownListsResult,
      subscribedTeachersResult,
      activityResult,
      turmaTeachersResult,
      listCountResult,
      cardCountsResult,
      recentFoldersResult,
    ] = await Promise.all([
      supabase
        .from("study_sessions")
        .select("list_id, mode, current_index, cards_order, lists(id, title, institution_id)")
        .eq("user_id", userId)
        .eq("completed", false)
        .order("updated_at", { ascending: false })
        .limit(10),
      ownListsQuery,
      (supabase.rpc as any)('get_subscribed_teachers_with_stats', { _student_id: userId }),
      supabase
        .from("user_list_activity")
        .select("list_id, last_studied_at, last_opened_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(500),
      supabase
        .from("turma_membros")
        .select("turma_id, turmas(owner_teacher_id, nome, institution_id)")
        .eq("user_id", userId)
        .eq("ativo", true),
      listCountQuery,
      supabase.rpc('get_user_card_counts', {
        _user_id: userId,
        _institution_id: institutionId,
      }),
      recentFoldersQuery,
    ]);

    const criticalErrors = [
      sessionResult.error,
      ownListsResult.error,
      activityResult.error,
      turmaTeachersResult.error,
      listCountResult.error,
      cardCountsResult.error,
      recentFoldersResult.error,
    ].filter(Boolean);
    if (criticalErrors.length > 0) throw criticalErrors[0];

    const subscribedRows = toArray<any>(subscribedTeachersResult.data as any[]);
    const subscriptionTeacherIds = subscribedRows
      .map((row) => row?.teacher_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const turmaTeacherIds = toArray<any>(turmaTeachersResult.data as any[])
      .filter((member) => {
        const turma = Array.isArray(member?.turmas) ? member.turmas[0] : member?.turmas;
        return institutionId ? turma?.institution_id === institutionId : true;
      })
      .map((member) => {
        const turma = Array.isArray(member?.turmas) ? member.turmas[0] : member?.turmas;
        return turma?.owner_teacher_id;
      })
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const allTeacherIds = [...new Set([...subscriptionTeacherIds, ...turmaTeacherIds])];
    const subscribedIdSet = new Set(subscriptionTeacherIds);
    const missingTurmaTeacherIds = turmaTeacherIds.filter((id) => !subscribedIdSet.has(id));
    const recentFolderIds = toArray<any>(recentFoldersResult.data as any[])
      .map((folder) => folder?.id)
      .filter((id): id is string => typeof id === "string");

    let sharedQuery: any = null;
    if (allTeacherIds.length > 0) {
      sharedQuery = supabase
        .from("lists")
        .select("id, title, emoji, updated_at, folders(title, owner_id), flashcards(count)")
        .in("owner_id", allTeacherIds)
        .eq("system_kind", "user")
        .eq("visibility", "class")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(10);
      sharedQuery = applyInstitutionFilter(sharedQuery, institutionId);
    }

    const [sharedResult, folderListsResult, missingProfilesResult, missingFoldersResult] = await Promise.all([
      sharedQuery ?? Promise.resolve({ data: [], error: null }),
      recentFolderIds.length > 0
        ? supabase
            .from("lists")
            .select("id, folder_id")
            .in("folder_id", recentFolderIds)
            .eq("owner_id", userId)
            .eq("system_kind", "user")
            .is("class_id", null)
            .is("deleted_at", null)
        : Promise.resolve({ data: [], error: null }),
      missingTurmaTeacherIds.length > 0
        ? supabase.from("profiles").select("id, first_name").in("id", missingTurmaTeacherIds)
        : Promise.resolve({ data: [], error: null }),
      missingTurmaTeacherIds.length > 0
        ? supabase
            .from("folders")
            .select("owner_id")
            .in("owner_id", missingTurmaTeacherIds)
            .eq("visibility", "class")
            .is("deleted_at", null)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const secondaryErrors = [
      sharedResult.error,
      folderListsResult.error,
      missingProfilesResult.error,
      missingFoldersResult.error,
    ].filter(Boolean);
    if (secondaryErrors.length > 0) throw secondaryErrors[0];

    const perListCardCounts: Record<string, number> = {};
    for (const row of toArray<any>(cardCountsResult.data as any[])) {
      if (typeof row?.list_id === "string") perListCardCounts[row.list_id] = toNumber(row.card_count);
    }

    const activityMap = new Map<string, string | null>();
    for (const activity of toArray<any>(activityResult.data as any[])) {
      if (typeof activity?.list_id !== "string") continue;
      activityMap.set(activity.list_id, activity.last_studied_at || activity.last_opened_at || null);
    }

    const ownListsMapped: RecentList[] = toArray<any>(ownListsResult.data as any[]).map((list) => {
      const folder = Array.isArray(list?.folders) ? list.folders[0] : list?.folders;
      return {
        id: list.id,
        title: toText(list.title, "Sem título"),
        emoji: typeof list.emoji === "string" ? list.emoji : null,
        count: toNumber(perListCardCounts[list.id]),
        folder_name: toText(folder?.title, "Minhas Listas"),
        is_own: true,
        last_activity: activityMap.get(list.id) || list.updated_at || null,
      };
    });

    const sharedListsMapped: RecentList[] = toArray<any>(sharedResult.data as any[]).map((list) => {
      const folder = Array.isArray(list?.folders) ? list.folders[0] : list?.folders;
      const count = Array.isArray(list?.flashcards) ? list.flashcards[0]?.count : list?.flashcards?.count;
      return {
        id: list.id,
        title: toText(list.title, "Sem título"),
        emoji: typeof list.emoji === "string" ? list.emoji : null,
        count: toNumber(count),
        folder_name: toText(folder?.title, "Compartilhado"),
        is_own: false,
        last_activity: activityMap.get(list.id) || list.updated_at || null,
      };
    });

    const recents = [...ownListsMapped, ...sharedListsMapped]
      .sort((a, b) => new Date(b.last_activity || 0).getTime() - new Date(a.last_activity || 0).getTime())
      .slice(0, 5);

    const folderListMap = new Map<string, string[]>();
    for (const list of toArray<any>(folderListsResult.data as any[])) {
      if (typeof list?.folder_id !== "string" || typeof list?.id !== "string") continue;
      const ids = folderListMap.get(list.folder_id) || [];
      ids.push(list.id);
      folderListMap.set(list.folder_id, ids);
    }

    const recentFolders: RecentFolder[] = toArray<any>(recentFoldersResult.data as any[]).map((folder) => {
      const listIds = folderListMap.get(folder.id) || [];
      return {
        id: folder.id,
        title: toText(folder.title, "Sem título"),
        emoji: typeof folder.emoji === "string" ? folder.emoji : null,
        list_count: listIds.length,
        card_count: listIds.reduce((sum, listId) => sum + toNumber(perListCardCounts[listId]), 0),
        last_activity: folder.updated_at || null,
        institution_id: folder.institution_id || null,
      };
    });

    const teachers: TeacherInfo[] = subscribedRows
      .filter((row) => typeof row?.teacher_id === "string")
      .map((row) => ({
        id: row.teacher_id,
        name: toText(row.first_name, "Professor"),
        folder_count: toNumber(row.folder_count),
      }));

    const folderCountMap = new Map<string, number>();
    for (const folder of toArray<any>(missingFoldersResult.data as any[])) {
      if (typeof folder?.owner_id !== "string") continue;
      folderCountMap.set(folder.owner_id, (folderCountMap.get(folder.owner_id) || 0) + 1);
    }
    for (const profile of toArray<any>(missingProfilesResult.data as any[])) {
      if (typeof profile?.id !== "string") continue;
      teachers.push({
        id: profile.id,
        name: toText(profile.first_name, "Professor"),
        folder_count: folderCountMap.get(profile.id) || 0,
      });
    }

    let last: LastSession | null = null;
    const rawSession = toArray<any>(sessionResult.data as any[]).find((session) => {
      const list = Array.isArray(session?.lists) ? session.lists[0] : session?.lists;
      const listInstitution = list?.institution_id || null;
      return institutionId ? listInstitution === institutionId : listInstitution === null;
    });
    if (rawSession?.list_id) {
      const list = Array.isArray(rawSession.lists) ? rawSession.lists[0] : rawSession.lists;
      const cardsOrder = toArray<any>(rawSession.cards_order as any[]);
      last = {
        id: rawSession.list_id,
        title: toText(list?.title, "Sem título"),
        total: cardsOrder.length,
        reviewed: Math.max(0, Math.min(toNumber(rawSession.current_index), cardsOrder.length)),
        mode: toText(rawSession.mode, "flip"),
      };
    }

    // Card stats must follow the same user-visible list scope. System
    // collections (Reforço/Pontos de atenção) are intentionally excluded from
    // Home's ordinary library counters.
    const visibleListIds = new Set([
      ...ownListsMapped.map((list) => list.id),
      ...sharedListsMapped.map((list) => list.id),
    ]);
    const totalCards = Array.from(visibleListIds)
      .reduce((sum, listId) => sum + toNumber(perListCardCounts[listId]), 0);

    return {
      last,
      recents,
      recentFolders,
      teachers: teachers.slice(0, 3),
      stats: {
        total_lists: listCountResult.count || 0,
        total_cards: totalCards,
        teachers_count: allTeacherIds.length,
      },
    };
  } finally {
    if (import.meta.env.DEV) console.timeEnd('[HomeData] load');
  }
}

export function useHomeData(): HomeData {
  const { selectedInstitution } = useInstitution();
  const { userId } = useAuthUser();
  const institutionId = selectedInstitution?.id ?? null;

  const query = useQuery<HomeDataPayload>({
    queryKey: ['home-data', userId, selectedInstitution?.id ?? 'general'],
    queryFn: () => fetchHomeData(userId as string, institutionId),
    enabled: !!userId,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const payload = query.data ?? EMPTY_PAYLOAD;
  return {
    ...payload,
    loading: !!userId && query.isLoading,
    error: query.isError ? "Erro ao carregar dados" : null,
    refetch: () => { void query.refetch(); },
  };
}
