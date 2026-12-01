import { useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useInstitution } from "@/contexts/InstitutionContext";
import { useQueryClient } from "@tanstack/react-query";
import {
  invalidateFlashcardDerivedState,
  pruneOrphanFlashcardDerivedState,
} from "@/features/cards/lib/derivedStateInvalidation";
import { toast } from "sonner";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { countLocalTrash, deleteLocalTrashItem, emptyLocalTrash, listLocalTrash, restoreLocalTrashItem } from "@/local/trashRepository";

export interface TrashItem {
  id: string;
  type: "folder" | "list" | "flashcard";
  title: string;
  deleted_at: string;
  parent_title?: string;
}

export function useTrash() {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [folders, setFolders] = useState<TrashItem[]>([]);
  const [lists, setLists] = useState<TrashItem[]>([]);
  const [flashcards, setFlashcards] = useState<TrashItem[]>([]);
  const [recentItems, setRecentItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(false);
  // Local only: the screen lists the most recent items, and this is everything "Esvaziar" would delete.
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const { selectedInstitution } = useInstitution();

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      if (isDesktopLocalRuntime()) {
        const local = (await listLocalTrash(selectedInstitution?.id || null))
          .sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime());
        setItems(local);
        setFolders(local.filter((item) => item.type === "folder"));
        setLists(local.filter((item) => item.type === "list"));
        setFlashcards(local.filter((item) => item.type === "flashcard"));
        setRecentItems(local.slice(0, 10));
        setTotalCount(await countLocalTrash(selectedInstitution?.id || null));
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const userId = session.user.id;
      const institutionId = selectedInstitution?.id || null;

      // Safety cap per type to keep the trash page light.
      const PER_TYPE_LIMIT = 200;

      // Build folder query with institution filter
      let foldersQuery = supabase
        .from("folders")
        .select("id, title, deleted_at")
        .eq("owner_id", userId)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .limit(PER_TYPE_LIMIT);

      if (institutionId) {
        foldersQuery = foldersQuery.eq("institution_id", institutionId);
      } else {
        foldersQuery = foldersQuery.is("institution_id", null);
      }

      // Build lists query with institution filter via folders
      let listsQuery = supabase
        .from("lists")
        .select("id, title, deleted_at, folders!inner(title, institution_id)")
        .eq("owner_id", userId)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .limit(PER_TYPE_LIMIT);

      if (institutionId) {
        listsQuery = listsQuery.eq("folders.institution_id", institutionId);
      } else {
        listsQuery = listsQuery.is("folders.institution_id", null);
      }

      // Build flashcards query with institution filter via lists→folders
      let flashcardsQuery = supabase
        .from("flashcards")
        .select("id, term, translation, deleted_at, lists!inner(title, folders!inner(institution_id))")
        .eq("user_id", userId)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .limit(PER_TYPE_LIMIT);

      // For flashcards, filter client-side since nested filtering is complex
      const [foldersRes, listsRes, flashcardsRes] = await Promise.all([
        foldersQuery,
        listsQuery,
        flashcardsQuery,
      ]);

      const result: TrashItem[] = [];
      const folderItems: TrashItem[] = (foldersRes.data || []).map((f: any) => ({
        id: f.id,
        type: "folder",
        title: f.title || "Pasta sem nome",
        deleted_at: f.deleted_at,
      }));
      const listItems: TrashItem[] = (listsRes.data || []).map((l: any) => ({
        id: l.id,
        type: "list",
        title: l.title || "Lista sem nome",
        deleted_at: l.deleted_at,
        parent_title: l.folders?.title,
      }));
      const flashcardItems: TrashItem[] = [];
      (flashcardsRes.data || []).forEach((fc: any) => {
        const fcInst = fc.lists?.folders?.institution_id || null;
        if (institutionId ? fcInst === institutionId : fcInst === null) {
          flashcardItems.push({
            id: fc.id,
            type: "flashcard",
            title: `${fc.term || "?"} → ${fc.translation || "?"}`,
            deleted_at: fc.deleted_at,
            parent_title: fc.lists?.title,
          });
        }
      });

      result.push(...folderItems, ...listItems, ...flashcardItems);
      result.sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime());

      setItems(result);
      setFolders(folderItems);
      setLists(listItems);
      setFlashcards(flashcardItems);
      setRecentItems(result.slice(0, 10));
    } catch (err) {
      console.error("Error loading trash:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedInstitution?.id]);

  const restoreItem = useCallback(async (item: TrashItem) => {
    try {
      if (isDesktopLocalRuntime()) {
        await restoreLocalTrashItem(item, selectedInstitution?.id ?? null);
        invalidateFlashcardDerivedState(queryClient);
        toast.success("✅ Item restaurado!");
        await loadTrash();
        return;
      }

      let rpcName = "";
      if (item.type === "folder") rpcName = "restore_folder";
      else if (item.type === "list") rpcName = "restore_list";
      else rpcName = "restore_flashcard";

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const paramName = item.type === "folder" ? "p_folder_id" : item.type === "list" ? "p_list_id" : "p_flashcard_id";

      const { data, error } = await supabase.rpc(rpcName as any, {
        [paramName]: item.id,
        p_user_id: session.user.id,
      } as any);

      if (error) throw error;
      const result = data as any;
      if (result && !result.success) throw new Error(result.error || "Erro ao restaurar");

      invalidateFlashcardDerivedState(queryClient);

      toast.success("✅ Item restaurado!");
      await loadTrash();
    } catch (err: any) {
      toast.error("❌ Erro ao restaurar: " + (err.message || ""));
    }
  }, [loadTrash, queryClient]);

  const permanentDelete = useCallback(async (item: TrashItem) => {
    try {
      if (isDesktopLocalRuntime()) {
        await deleteLocalTrashItem(item);
        invalidateFlashcardDerivedState(queryClient);
        toast.success("🗑️ Item excluído permanentemente!");
        await loadTrash();
        return;
      }

      const table = item.type === "folder" ? "folders" : item.type === "list" ? "lists" : "flashcards";
      const { error } = await supabase.from(table).delete().eq("id", item.id);
      if (error) throw error;

      // Exclusao definitiva: estado derivado do card nao pode sobreviver.
      await pruneOrphanFlashcardDerivedState();
      invalidateFlashcardDerivedState(queryClient);

      toast.success("🗑️ Item excluído permanentemente!");
      await loadTrash();
    } catch (err: any) {
      toast.error("❌ Erro ao excluir: " + (err.message || ""));
    }
  }, [loadTrash, queryClient]);

  const emptyTrash = useCallback(async () => {
    try {
      if (isDesktopLocalRuntime()) {
        await emptyLocalTrash(selectedInstitution?.id || null);
        invalidateFlashcardDerivedState(queryClient);
        toast.success("🗑️ Lixeira esvaziada!");
        // What a folder kept because of something still inside it stays listed.
        await loadTrash();
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const userId = session.user.id;

      // Delete in order: flashcards → lists → folders
      await supabase.from("flashcards").delete().eq("user_id", userId).not("deleted_at", "is", null);
      await supabase.from("lists").delete().eq("owner_id", userId).not("deleted_at", "is", null);
      await supabase.from("folders").delete().eq("owner_id", userId).not("deleted_at", "is", null);

      await pruneOrphanFlashcardDerivedState();
      invalidateFlashcardDerivedState(queryClient);

      toast.success("🗑️ Lixeira esvaziada!");
      setItems([]);
    } catch (err: any) {
      toast.error("❌ Erro ao esvaziar lixeira: " + (err.message || ""));
    }
  }, [loadTrash, queryClient, selectedInstitution?.id]);

  return {
    items,
    totalCount,
    folders,
    lists,
    flashcards,
    recentItems,
    loading,
    loadTrash,
    restoreItem,
    permanentDelete,
    emptyTrash,
  };
}
