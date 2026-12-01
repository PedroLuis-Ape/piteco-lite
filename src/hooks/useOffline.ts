/**
 * useOffline — React hooks for offline list management.
 */

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  saveOfflineList,
  getOfflineList,
  removeOfflineList,
  type OfflineListData,
} from "@/lib/offlineStore";
import { fetchAllSupabaseRows } from "@/lib/fetchAllSupabaseRows";
import { buildOfflineDeckVerification } from "@/lib/offlineDeckProof";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

/** Detect online/offline */
export function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return online;
}

/** Status of a single list's offline availability */
export function useOfflineStatus(listId: string | undefined) {
  const { userId } = useAuth();
  const [isAvailable, setIsAvailable] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!listId) return;
    const data = await getOfflineList(listId, userId);
    setIsAvailable(!!data);
    setLastSync(data?.downloadedAt ?? null);
  }, [listId, userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const download = useCallback(async () => {
    if (!listId) return;
    setIsDownloading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Faça login para disponibilizar uma lista offline");
      const { data: listData, error: listErr } = await supabase
        .from("lists")
        .select("*")
        .eq("id", listId)
        .maybeSingle();

      if (listErr || !listData) throw new Error("Falha ao buscar dados da lista");

      // Paginated on purpose: one request is silently cut at the PostgREST row limit.
      const cards = await fetchAllSupabaseRows((from, to) => supabase
        .from("flashcards")
        .select("id, term, translation, hint, accepted_answers_en, accepted_answers_pt, image_url_a, image_url_b, word_hints")
        .eq("list_id", listId)
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(from, to)).catch(() => {
        throw new Error("Falha ao buscar flashcards");
      });

      // The authoritative count uses the same predicate. Without a matching count the snapshot stays unproven.
      const { count: expectedRawCount, error: countErr } = await supabase
        .from("flashcards")
        .select("id", { count: "exact", head: true })
        .eq("list_id", listId)
        .is("deleted_at", null);
      const deckVerification = countErr
        ? null
        : buildOfflineDeckVerification({
            listId,
            userId: user.id,
            flashcardIds: cards.map((card) => card.id),
            expectedRawCount: expectedRawCount ?? null,
            verifiedAt: new Date().toISOString(),
          });

      let favIds: string[] = [];
      if (user) {
        const cardIds = (cards || []).map(c => c.id);
        if (cardIds.length > 0) {
          const { data: favs } = await supabase
            .from("user_favorites")
            .select("resource_id")
            .eq("user_id", user.id)
            .eq("resource_type", "flashcard")
            .in("resource_id", cardIds);
          favIds = (favs || []).map(f => f.resource_id);
        }
      }

      const listRow = listData as typeof listData & { primary_side?: string };
      const offlineData: OfflineListData = {
        listId,
        userId: user.id,
        listMeta: {
          title: listRow.title,
          lang_a: listRow.lang_a || "en",
          lang_b: listRow.lang_b || "pt",
          labels_a: listRow.labels_a || "Termo",
          labels_b: listRow.labels_b || "Definição",
          study_type: listRow.study_type || "language",
          tts_enabled: listRow.tts_enabled ?? true,
          folder_id: listRow.folder_id || undefined,
        },
        flashcards: cards || [],
        favorites: favIds,
        downloadedAt: new Date().toISOString(),
        version: 1,
        deckVerification,
      };

      (offlineData.listMeta as typeof offlineData.listMeta & { primary_side?: "a" | "b" }).primary_side =
        listRow.primary_side === "b" ? "b" : "a";

      await saveOfflineList(offlineData);
      if (deckVerification) {
        toast.success(`"${listRow.title}" disponível offline (${cards.length} cards)`);
      } else {
        toast.warning(`"${listRow.title}" foi baixada sem comprovação de integridade. Baixe novamente com conexão estável para salvar o progresso offline.`);
      }
      await refresh();
    } catch (err: any) {
      console.error("Offline download error:", err);
      toast.error(err.message || "Erro ao baixar para offline");
    } finally {
      setIsDownloading(false);
    }
  }, [listId, refresh]);

  const remove = useCallback(async () => {
    if (!listId) return;
    await removeOfflineList(listId, userId);
    toast.info("Lista removida do armazenamento offline");
    await refresh();
  }, [listId, refresh, userId]);

  return { isAvailable, isDownloading, lastSync, download, remove };
}
