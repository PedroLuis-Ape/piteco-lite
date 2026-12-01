import { useQuery } from "@tanstack/react-query";
import { getLocalList } from "@/local/libraryRepository";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { readLocalReinforcementOrigin } from "@/local/reinforcementRepository";
import { loadListGlossaryRuntime } from "../lib/listGlossaryRuntime";

export function useNativeReinforcementContext(owner: string | undefined, cardId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["native-reinforcement-origin", owner, cardId],
    enabled: isDesktopLocalRuntime() && !!owner && !!cardId && enabled,
    queryFn: async () => {
      const origin = await readLocalReinforcementOrigin(owner!, cardId!);
      if (!origin) return null;
      const source = origin.source_list_id ? await getLocalList(owner!, origin.source_list_id) : null;
      const glossary = source ? (await loadListGlossaryRuntime(source.id)).glossary : [];
      return { origin, source, glossary: origin.glossary_entry_id ? glossary.filter((entry) => entry.id === origin.glossary_entry_id) : glossary };
    },
    staleTime: 30_000,
  });
}
