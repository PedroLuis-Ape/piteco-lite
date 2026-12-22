import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getLocalFolder, getLocalList, listLocalFlashcards, type LocalList } from "@/local/libraryRepository";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { readLocalReinforcementOrigin } from "@/local/reinforcementRepository";
import { loadListGlossaryRuntime } from "../lib/listGlossaryRuntime";
import { sourceListSideLanguages, type SideLanguages } from "../lib/reinforcementSideLanguages";

/** A list's effective languages change only with its settings or a big edit of its cards. */
const SOURCE_LANGUAGES_STALE_MS = 10 * 60_000;

function reinforcementSourceLanguagesQuery(owner: string, source: LocalList) {
  return {
    queryKey: ["reinforcement-source-languages", owner, source.id, source.folder_id, source.lang_a, source.lang_b] as const,
    queryFn: async (): Promise<SideLanguages> => {
      const [folder, cards] = await Promise.all([
        source.folder_id ? getLocalFolder(owner, source.folder_id) : Promise.resolve(null),
        listLocalFlashcards(owner, source.id),
      ]);
      return sourceListSideLanguages({ ...source, tts_enabled: Boolean(source.tts_enabled) }, folder, cards.map((card) => ({ term: card.term ?? "", translation: card.translation ?? "" })));
    },
    staleTime: SOURCE_LANGUAGES_STALE_MS,
  };
}

export const nativeReinforcementOriginKey = (owner: string, cardId: string) => ["native-reinforcement-origin", owner, cardId] as const;

/** Origin of a Reforço card: the source card/list, its glossary and the source list's effective languages. */
export function nativeReinforcementOriginQuery(queryClient: QueryClient, owner: string, cardId: string) {
  return {
    queryKey: nativeReinforcementOriginKey(owner, cardId),
    queryFn: async () => {
      const origin = await readLocalReinforcementOrigin(owner, cardId);
      if (!origin) return null;
      const source = origin.source_list_id ? await getLocalList(owner, origin.source_list_id) : null;
      if (!source) return { origin, source: null, sourceLanguages: null, glossary: [] };
      const [runtime, sourceLanguages] = await Promise.all([
        loadListGlossaryRuntime(source.id),
        queryClient.fetchQuery(reinforcementSourceLanguagesQuery(owner, source)).catch(() => null),
      ]);
      const glossary = runtime.glossary;
      return { origin, source, sourceLanguages, glossary: origin.glossary_entry_id ? glossary.filter((entry) => entry.id === origin.glossary_entry_id) : glossary };
    },
    staleTime: 30_000,
  };
}

export type NativeReinforcementOrigin = Awaited<ReturnType<ReturnType<typeof nativeReinforcementOriginQuery>["queryFn"]>>;

export function useNativeReinforcementContext(owner: string | undefined, cardId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    ...nativeReinforcementOriginQuery(queryClient, owner ?? "", cardId ?? ""),
    enabled: isDesktopLocalRuntime() && !!owner && !!cardId && enabled,
  });
}

/** Loads the origin of the cards about to appear, so their languages are known before they show up. */
export function usePrefetchNativeReinforcementOrigins(owner: string | undefined, cardIds: Array<string | null | undefined>, enabled: boolean) {
  const queryClient = useQueryClient();
  const ids = cardIds.filter((id): id is string => Boolean(id)).join("\n");
  useEffect(() => {
    if (!enabled || !owner || !ids || !isDesktopLocalRuntime()) return;
    for (const id of ids.split("\n")) void queryClient.prefetchQuery(nativeReinforcementOriginQuery(queryClient, owner, id));
  }, [enabled, owner, ids, queryClient]);
}

/** The source list's effective languages of a card whose origin is already in the cache, or null. */
export function cachedReinforcementSourceLanguages(queryClient: QueryClient, owner: string | undefined, cardId: string | undefined): SideLanguages | null {
  if (!owner || !cardId) return null;
  return queryClient.getQueryData<NativeReinforcementOrigin>(nativeReinforcementOriginKey(owner, cardId))?.sourceLanguages ?? null;
}
