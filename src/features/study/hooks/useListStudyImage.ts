import { useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isLocalAppRuntime } from "@/local/runtime";
import { getLocalListStudyImage, setLocalListStudyImage } from "@/local/libraryRepository";
import { formatStudyImageReference, parseStudyImageReference } from "@/local/studyImageReference";
import type { StoredStudyImage } from "@/local/imageFileStore";

const key = (listId: string | null | undefined) => ["list-study-image", listId] as const;

/** Loads the one shared image reference for the displayed card's list. */
export function useListStudyImage(listId: string | null | undefined) {
  const queryClient = useQueryClient();
  const local = isLocalAppRuntime();
  const query = useQuery({
    queryKey: key(listId),
    queryFn: () => getLocalListStudyImage("local-admin", listId as string),
    enabled: local && Boolean(listId),
    staleTime: Infinity,
  });

  const onSave = useCallback(async (value: string | null) => {
    if (!local || !listId) throw new Error("A imagem compartilhada só pode ser alterada em uma lista local.");
    let reference = value?.trim() || null;
    if (reference && !parseStudyImageReference(reference)) {
      let url: URL;
      try { url = new URL(reference); } catch { throw new Error("Selecione um arquivo de imagem ou informe uma URL HTTPS."); }
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Use uma URL HTTPS segura para importar a imagem.");
      // Import first: the list never points at a temporary URL and the file is available offline immediately.
      const stored = await invoke<StoredStudyImage>("image_import_url", { url: url.toString() });
      reference = formatStudyImageReference(stored);
    }
    await setLocalListStudyImage("local-admin", listId, reference);
    queryClient.setQueryData(key(listId), reference);
  }, [listId, local, queryClient]);

  return { image: query.data ?? null, loading: query.isLoading, onSave };
}
