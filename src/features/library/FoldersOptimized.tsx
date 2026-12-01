import { EDITION_FEATURES } from "@/editions/features";
import { useStepState } from "@/hooks/useStepState";
import { layoutName, withLayoutTransition } from "@/lib/motionLayout";
import { useEffect, useMemo, useRef, useState } from "react";
import { SemanticText } from "@/features/study/components/SemanticText";
import { stripSemanticMarkup } from "@/lib/semanticText";
import { isPersonalEdition } from "@/local/personalEdition";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, CircleAlert, CheckSquare, FolderInput, FolderPlus, LayoutGrid, List, MoreHorizontal, RefreshCcw, Search, Square, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { ApeCardFolder } from "@/components/ape/ApeCardFolder";
import { ApeCardList } from "@/components/ape/ApeCardList";
import { ScrollingTitle } from "@/components/ui/scrolling-title";
import { ApeCardProfessor } from "@/components/ape/ApeCardProfessor";
import { ApeTabs } from "@/components/ape/ApeTabs";
import { ContextualHelp } from "@/features/help/components/ContextualHelp";
import { LibraryExportDialog } from "@/features/export/LibraryExportDialog";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SkeletonGrid } from "@/components/ui/skeleton-card";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useInstitution } from "@/contexts/InstitutionContext";
import {
  fetchLibrarySnapshot,
  fetchSubscribedTeachers,
  insertFolderIntoSnapshot,
  libraryKeys,
  removeFoldersFromSnapshot,
  searchLibraryTerms,
  type LibrarySnapshot,
} from "@/features/library/libraryQueries";
import {
  applyLocalFolderOrder,
  FOLDERS_VIEW_MODE_KEY,
  getBrowserStorage,
  persistFolderOrder,
  persistViewMode,
  readFolderOrder,
  readViewMode,
  sortFoldersWithLocalOrder,
  type LibraryViewMode,
} from "@/features/library/viewPreferences";
import {
  DEFAULT_FOLDER_EMOJI,
  FOLDER_EMOJI_CHOICES,
  persistLocalEmoji,
  readLocalEmoji,
  resolveFolderEmoji,
} from "@/features/library/folderEmoji";
import { useAuthUser } from "@/hooks/useAuthUser";
import { useFavorites, useToggleFavorite } from "@/hooks/useFavorites";
import { useResourceAttention, useToggleResourceAttention } from "@/hooks/useResourceAttention";
import { useReinforcement } from "@/hooks/useReinforcement";
import { supabase } from "@/integrations/supabase/client";
import { pageMount } from "@/lib/perfLog";
import { recordRuntimePerf } from "@/lib/runtimePerformance";
import { createLocalFolder, deleteLocalFolders, isDesktopLocalRuntime, updateLocalFoldersInstitution } from "@/local";
import { updateLocalFolder } from "@/local/libraryRepository";

export default function FoldersOptimized() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, userId, isLoading: authLoading } = useAuthUser();
  const { selectedInstitution, institutions } = useInstitution();
  const institutionId = selectedInstitution?.id ?? null;
  const reinforcementQuery = useReinforcement(EDITION_FEATURES.reinforcement ? userId : undefined, institutionId);
  const reinforcementSnapshot = reinforcementQuery.data;
  const snapshotKey = userId
    ? libraryKeys.snapshot(userId, institutionId)
    : libraryKeys.snapshot("anonymous", institutionId);

  useEffect(() => {
    pageMount("Folders");
  }, []);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth", { replace: true });
  }, [authLoading, navigate, user]);

  const libraryQuery = useQuery({
    queryKey: snapshotKey,
    queryFn: () => fetchLibrarySnapshot(userId!, institutionId),
    enabled: Boolean(userId),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const teachersQuery = useQuery({
    queryKey: userId ? libraryKeys.teachers(userId) : ["library", "teachers", "anonymous"],
    queryFn: () => fetchSubscribedTeachers(userId!),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const folders = libraryQuery.data?.folders ?? [];
  const lists = libraryQuery.data?.lists ?? [];
  const teachers = teachersQuery.data ?? [];
  const loading = authLoading || (libraryQuery.isPending && !libraryQuery.data);
  const libraryReadyReported = useRef(false);

  useEffect(() => {
    if (userId && !loading && libraryQuery.data && !libraryReadyReported.current) {
      libraryReadyReported.current = true;
      recordRuntimePerf({
        kind: "route_ready",
        label: "library-ready",
        duration: performance.now(),
        count: folders.length + lists.length,
      });
    }
  }, [folders.length, libraryQuery.data, lists.length, loading, userId]);

  const { data: folderFavorites = [] } = useFavorites(userId, "folder");
  const { data: listFavorites = [] } = useFavorites(userId, "list");
  const toggleFavorite = useToggleFavorite();
  const { data: folderAttention = [] } = useResourceAttention(userId, "folder");
  const toggleFolderAttention = useToggleResourceAttention();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newFolder, setNewFolder] = useState({ title: "", description: "", visibility: "private" });
  const [isCreating, setIsCreating] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [foldersToMove, setFoldersToMove] = useState<string[]>([]);
  const [moveDestination, setMoveDestination] = useState("general");
  const [isMoving, setIsMoving] = useState(false);
  // Kept for this visit: Voltar from a folder finds the search as it was.
  const [folderSearch, setFolderSearch] = useStepState("library-search", "");
  const [debouncedFolderSearch, setDebouncedFolderSearch] = useState(folderSearch);
  const [folderViewMode, setFolderViewMode] = useState<LibraryViewMode>(() =>
    readViewMode(getBrowserStorage(), FOLDERS_VIEW_MODE_KEY, "grid"),
  );
  const folderOrderScope = `${userId ?? "anonymous"}:${institutionId ?? "general"}`;
  const [folderLocalOrder, setFolderLocalOrder] = useState<string[]>(() => readFolderOrder(getBrowserStorage(), folderOrderScope));
  const [localOrdering, setLocalOrdering] = useState(false);
  const [localFolderEmojis, setLocalFolderEmojis] = useState<Record<string, string>>(() => readLocalEmoji(getBrowserStorage()));
  const [emojiFolderId, setEmojiFolderId] = useState<string | null>(null);
  const [draftFolderEmoji, setDraftFolderEmoji] = useState("");
  const [isSavingEmoji, setIsSavingEmoji] = useState(false);

  useEffect(() => {
    setFolderLocalOrder(readFolderOrder(getBrowserStorage(), folderOrderScope));
  }, [folderOrderScope]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedFolderSearch(folderSearch.trim());
    }, 250);
    return () => window.clearTimeout(timeoutId);
  }, [folderSearch]);

  // Personal edition: emojis chosen before they were a column of the folder sat in this device's browser storage. They
  // are moved into the library (where they sync and the MCP can change them) the first time the folder is on screen.
  useEffect(() => {
    if (!userId || !isDesktopLocalRuntime()) return;
    const pending = folders.filter((folder) => !folder.emoji?.trim() && Boolean(localFolderEmojis[folder.id]?.trim()));
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      const storage = getBrowserStorage();
      for (const folder of pending) {
        const emoji = localFolderEmojis[folder.id]?.trim();
        if (!emoji) continue;
        try {
          await updateLocalFolder(userId, folder.id, { emoji });
          persistLocalEmoji(storage, folder.id, null);
        } catch {
          // The emoji stays in the old storage and is tried again the next time.
        }
      }
      if (cancelled) return;
      setLocalFolderEmojis(readLocalEmoji(storage));
      await queryClient.invalidateQueries({ queryKey: snapshotKey });
    })();
    return () => { cancelled = true; };
  }, [folders, localFolderEmojis, queryClient, snapshotKey, userId]);

  // One-time migration for emojis chosen before cloud persistence existed.
  // Cloud is authoritative; local storage is only used as a recovery source.
  useEffect(() => {
    if (!userId || isDesktopLocalRuntime()) return;
    const pending = folders.filter(
      (folder) => !folder.emoji?.trim() && Boolean(localFolderEmojis[folder.id]?.trim()),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    void (async () => {
      const storage = getBrowserStorage();
      let migratedAny = false;

      for (const folder of pending) {
        const emoji = localFolderEmojis[folder.id]?.trim();
        if (!emoji) continue;

        const { error } = await (supabase as any)
          .from("folders")
          .update({ emoji })
          .eq("id", folder.id)
          .eq("owner_id", userId)
          .is("emoji", null);

        if (!error) {
          persistLocalEmoji(storage, folder.id, null);
          migratedAny = true;
        }
      }

      if (cancelled || !migratedAny) return;
      setLocalFolderEmojis(readLocalEmoji(storage));
      await queryClient.invalidateQueries({ queryKey: snapshotKey });
    })();

    return () => {
      cancelled = true;
    };
  }, [folders, localFolderEmojis, queryClient, snapshotKey, userId]);

  const emojiFolder = folders.find((folder) => folder.id === emojiFolderId) ?? null;
  const getFolderEmoji = (folder: { id: string; emoji?: string | null }) =>
    resolveFolderEmoji(folder.emoji, localFolderEmojis[folder.id]);

  const openFolderEmojiDialog = (folder: { id: string; emoji?: string | null }) => {
    setEmojiFolderId(folder.id);
    setDraftFolderEmoji(folder.emoji?.trim() || localFolderEmojis[folder.id] || "");
  };

  const saveFolderEmoji = async (emoji: string | null) => {
    if (!emojiFolderId || !userId || isSavingEmoji) return;
    const folderId = emojiFolderId;
    const normalizedEmoji = emoji?.trim() || null;
    const storage = getBrowserStorage();
    setIsSavingEmoji(true);

    try {
      if (isDesktopLocalRuntime()) {
        // Personal edition: the emoji is a column of the folder, so it syncs between devices and the MCP can change it too.
        await updateLocalFolder(userId, folderId, { emoji: normalizedEmoji });
        persistLocalEmoji(storage, folderId, null);
        setLocalFolderEmojis(readLocalEmoji(storage));
        toast.success(normalizedEmoji ? `Emoji ${normalizedEmoji} salvo.` : "Emoji padrão restaurado.");
        return;
      }

      const { error } = await (supabase as any)
        .from("folders")
        .update({ emoji: normalizedEmoji })
        .eq("id", folderId)
        .eq("owner_id", userId);
      if (error) throw error;

      // Remove the old device-only shadow after the cloud write succeeds.
      persistLocalEmoji(storage, folderId, null);
      setLocalFolderEmojis(readLocalEmoji(storage));
      toast.success(normalizedEmoji ? `Emoji ${normalizedEmoji} salvo e sincronizado.` : "Emoji padrão restaurado e sincronizado.");
    } catch (error) {
      console.error("Error saving folder emoji:", error);
      // Keep a best-effort local fallback only when the cloud is unavailable.
      persistLocalEmoji(storage, folderId, normalizedEmoji);
      setLocalFolderEmojis(readLocalEmoji(storage));
      toast.warning("Não foi possível sincronizar o emoji agora; ele ficou salvo neste dispositivo.");
    } finally {
      await queryClient.invalidateQueries({ queryKey: snapshotKey });
      setIsSavingEmoji(false);
      setEmojiFolderId(null);
    }
  };

  const handleFolderViewModeChange = (mode: LibraryViewMode) => {
    // Motion avançado: each folder glides from its place in the grid to its row in the list (and back).
    withLayoutTransition(() => setFolderViewMode(mode));
    persistViewMode(getBrowserStorage(), FOLDERS_VIEW_MODE_KEY, mode);
  };

  // Ordem em nuvem exigiria uma coluna order_index em folders (migration); fica local nesta missão.
  const moveFolder = (folderId: string, direction: -1 | 1) => {
    const currentIds = applyLocalFolderOrder(folders, folderLocalOrder).map((folder) => folder.id);
    const currentIndex = currentIds.indexOf(folderId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= currentIds.length) return;
    [currentIds[currentIndex], currentIds[targetIndex]] = [currentIds[targetIndex], currentIds[currentIndex]];
    // Motion avançado: the two folders swap places with a glide instead of jumping.
    withLayoutTransition(() => setFolderLocalOrder(currentIds));
    persistFolderOrder(getBrowserStorage(), currentIds, folderOrderScope);
  };

  const refreshCurrent = () => queryClient.invalidateQueries({ queryKey: snapshotKey });

  const createFolder = async () => {
    const title = newFolder.title.trim();
    if (!title) {
      toast.error("Digite um título para a pasta");
      return;
    }
    if (!userId || isCreating) return;

    setIsCreating(true);
    try {
      if (isDesktopLocalRuntime()) {
        const id = await createLocalFolder({
          owner_id: userId,
          title,
          description: newFolder.description.trim() || null,
          institution_id: institutionId,
        });
        queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
          insertFolderIntoSnapshot(current, {
            id,
            title,
            description: newFolder.description.trim() || null,
            visibility: newFolder.visibility,
            owner_id: userId,
            list_count: 0,
            card_count: 0,
            isOwner: true,
          }),
        );
        setDialogOpen(false);
        setNewFolder({ title: "", description: "", visibility: "private" });
        toast.success("✅ Pasta criada com sucesso!");
        void refreshCurrent();
        return;
      }

      const { data, error } = await (supabase as any)
        .from("folders")
        .insert({
          owner_id: userId,
          title,
          description: newFolder.description.trim() || null,
          visibility: newFolder.visibility,
          institution_id: institutionId,
        })
        .select("id,title,description,visibility,owner_id")
        .single();
      if (error) throw error;

      queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
        insertFolderIntoSnapshot(current, {
          ...data,
          list_count: 0,
          card_count: 0,
          isOwner: true,
        }),
      );
      setDialogOpen(false);
      setNewFolder({ title: "", description: "", visibility: "private" });
      toast.success("✅ Pasta criada com sucesso!");
      void refreshCurrent();
    } catch (error) {
      console.error("Error creating folder:", error);
      toast.error(isDesktopLocalRuntime() && error instanceof Error ? error.message : "❌ Erro ao criar pasta");
    } finally {
      setIsCreating(false);
    }
  };

  const handleMoveFolders = async () => {
    if (!userId || !foldersToMove.length) return;
    const desktopDestination = isDesktopLocalRuntime() ? (moveDestination === "general" ? institutions.find((item) => item.id !== institutionId)?.id ?? null : moveDestination) : null;
    if (isDesktopLocalRuntime() && !desktopDestination) {
      toast.error("Crie outra instituição para mover esta pasta.");
      return;
    }
    const destinationId = isDesktopLocalRuntime() ? desktopDestination : moveDestination === "general" ? null : moveDestination;
    setIsMoving(true);
    try {
      if (isDesktopLocalRuntime()) {
        await updateLocalFoldersInstitution(userId, foldersToMove, destinationId as string);
      } else {
        const { error } = await supabase
          .from("folders")
          .update({ institution_id: destinationId })
          .in("id", foldersToMove);
        if (error) throw error;
      }

      queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
        removeFoldersFromSnapshot(current, new Set(foldersToMove)),
      );
      void queryClient.invalidateQueries({ queryKey: snapshotKey });
      void queryClient.invalidateQueries({ queryKey: libraryKeys.snapshot(userId, destinationId) });

      const destinationName = destinationId
        ? institutions.find((item) => item.id === destinationId)?.name ?? "destino"
        : "Biblioteca Geral";
      toast.success(`✅ ${foldersToMove.length} pasta(s) movida(s) para ${destinationName}!`);
      setMoveDialogOpen(false);
      setFoldersToMove([]);
      setMoveDestination("general");
      setSelectedFolders(new Set());
      setSelectMode(false);
    } catch (error) {
      console.error("Error moving folders:", error);
      toast.error("❌ Erro ao mover pastas");
      void refreshCurrent();
    } finally {
      setIsMoving(false);
    }
  };

  const deleteFolder = async () => {
    if (!folderToDelete || !userId) return;
    const id = folderToDelete;
    setIsDeleting(true);
    try {
      if (isDesktopLocalRuntime()) {
        await deleteLocalFolders(userId, [id]);
        queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
          removeFoldersFromSnapshot(current, new Set([id])),
        );
        setFolderToDelete(null);
        toast.success("✅ Pasta excluída");
        void refreshCurrent();
        return;
      }

      const { error } = await supabase.rpc("soft_delete_folder" as any, {
        p_folder_id: id,
        p_user_id: userId,
      } as any);
      if (error) throw error;

      queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
        removeFoldersFromSnapshot(current, new Set([id])),
      );
      const { showUndoDeleteToast } = await import("@/lib/deleteUndo");
      showUndoDeleteToast({ id, type: "folder" }, () => void refreshCurrent());
      setFolderToDelete(null);
      void refreshCurrent();
    } catch (error) {
      console.error("Error soft-deleting folder:", error);
      toast.error("❌ Erro ao excluir pasta");
      void refreshCurrent();
    } finally {
      setIsDeleting(false);
    }
  };

  const bulkDeleteFolders = async () => {
    if (!selectedFolders.size || !userId || isDeleting) return;
    const ids = Array.from(selectedFolders);
    setIsDeleting(true);
    try {
      if (isDesktopLocalRuntime()) {
        await deleteLocalFolders(userId, ids);
        queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
          removeFoldersFromSnapshot(current, new Set(ids)),
        );
        setSelectedFolders(new Set());
        setSelectMode(false);
        setShowBulkDeleteDialog(false);
        toast.success(`✅ ${ids.length} pasta(s) excluída(s)`);
        void refreshCurrent();
        return;
      }

      let totalFolders = 0;
      let totalLists = 0;
      let totalCards = 0;
      const chunkSize = 100;
      for (let index = 0; index < ids.length; index += chunkSize) {
        const chunk = ids.slice(index, index + chunkSize);
        const { data, error } = await supabase.rpc("bulk_soft_delete_folders" as any, {
          p_folder_ids: chunk,
          p_user_id: userId,
        } as any);
        if (error) throw error;
        const result = (data ?? {}) as any;
        totalFolders += result.deleted_folders_count ?? 0;
        totalLists += result.deleted_lists_count ?? 0;
        totalCards += result.deleted_cards_count ?? 0;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      queryClient.setQueryData<LibrarySnapshot>(snapshotKey, (current) =>
        removeFoldersFromSnapshot(current, new Set(ids)),
      );
      const { showBulkUndoDeleteToast } = await import("@/lib/deleteUndo");
      showBulkUndoDeleteToast(ids.map((id) => ({ id, type: "folder" as const })), () => void refreshCurrent());
      if (totalLists || totalCards) {
        toast.message(`📁 ${totalFolders} pasta(s) (${totalLists} listas, ${totalCards} cards) enviadas para a lixeira.`);
      }
      setSelectedFolders(new Set());
      setSelectMode(false);
      setShowBulkDeleteDialog(false);
      void refreshCurrent();
    } catch (error: any) {
      console.error("Error soft-deleting folders:", error);
      toast.error(`❌ Erro ao excluir pastas: ${error?.message || "desconhecido"}`);
      void refreshCurrent();
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleFolderSelection = (folderId: string) => {
    setSelectedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  // Desktop app: the adaptive grid fits many folders per row, so a folder's actions sit in its "···" menu (as on a
  // phone) and the card keeps its width; the web edition keeps the icons beside the card from sm up.
  const gridInlineActions = isPersonalEdition() ? "" : "sm:inline-flex";
  const gridMenuOnly = isPersonalEdition() ? "" : "sm:hidden";
  const filteredFolders = useMemo(
    () => sortFoldersWithLocalOrder(
      folders.filter((folder) => folder.title.toLocaleLowerCase().includes(folderSearch.toLocaleLowerCase())),
      folderFavorites,
      folderLocalOrder,
    ),
    [folderFavorites, folderLocalOrder, folderSearch, folders],
  );
  const libraryListIds = useMemo(() => lists.map((list) => list.id), [lists]);
  const libraryListById = useMemo(
    () => new Map(lists.map((list) => [list.id, list] as const)),
    [lists],
  );
  const libraryTermSearchScope = useMemo(
    () => [...libraryListIds].sort().join(","),
    [libraryListIds],
  );
  const termSearchQuery = useQuery({
    queryKey: [
      ...libraryKeys.termSearch(userId ?? "anonymous", institutionId, debouncedFolderSearch),
      libraryTermSearchScope,
    ],
    queryFn: ({ signal }) => searchLibraryTerms(libraryListIds, debouncedFolderSearch, signal),
    enabled: Boolean(userId && debouncedFolderSearch.length >= 1 && libraryListIds.length > 0),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
  });
  const termMatches = termSearchQuery.data ?? [];
  const visibleSearch = folderSearch.trim();
  const termSearchWaiting = visibleSearch.length >= 1 && visibleSearch !== debouncedFolderSearch;

  const localFolderIds = applyLocalFolderOrder(folders, folderLocalOrder).map((folder) => folder.id);
  const favoritedFolders = folders.filter((folder) => folderFavorites.includes(folder.id));
  const favoritedLists = lists.filter((list) => listFavorites.includes(list.id));
  const totalFavorites = favoritedFolders.length + favoritedLists.length;

  const folderGrid = libraryQuery.isError && !libraryQuery.data ? (
    <div className="p-6 text-center">
      <p className="text-sm text-destructive">Não foi possível carregar a Biblioteca.</p>
      <Button className="mt-3" variant="outline" onClick={() => void libraryQuery.refetch()}>Tentar novamente</Button>
    </div>
  ) : loading ? (
    <SkeletonGrid count={5} variant="folder" />
  ) : folders.length === 0 ? (
    <div className="py-8 text-center text-muted-foreground">
      <p className="text-sm">Nenhuma pasta ainda</p>
      <p className="mt-1 text-xs">Crie sua primeira pasta de estudos</p>
    </div>
  ) : folderViewMode === "grid" ? (
    <div className={isPersonalEdition() ? "grid-adaptive items-start gap-2.5 sm:gap-3 [--grid-min:20rem]" : "grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4"}>
      {filteredFolders.map((folder) => {
        const isFavorite = folderFavorites.includes(folder.id);
        const isAttention = folderAttention.includes(folder.id);
        const isSelected = selectedFolders.has(folder.id);
        return (
          <div key={folder.id} className="flex min-w-0 items-center gap-2" style={layoutName("folder", folder.id)}>
            {localOrdering && !selectMode && (
              <div className="flex shrink-0 flex-col gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 rounded-xl"
                  aria-label={`Mover ${folder.title} para cima`}
                  disabled={localFolderIds.indexOf(folder.id) === 0}
                  onClick={() => moveFolder(folder.id, -1)}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 rounded-xl"
                  aria-label={`Mover ${folder.title} para baixo`}
                  disabled={localFolderIds.indexOf(folder.id) === localFolderIds.length - 1}
                  onClick={() => moveFolder(folder.id, 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
              </div>
            )}
            {selectMode && (
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => toggleFolderSelection(folder.id)}>
                {isSelected ? <CheckSquare className="h-5 w-5 text-primary" /> : <Square className="h-5 w-5 text-muted-foreground" />}
              </Button>
            )}
            <div className="min-w-0 flex-1" onClick={() => selectMode ? toggleFolderSelection(folder.id) : navigate(`/folder/${folder.id}`)}>
              <ApeCardFolder
                toneId={folder.id}
                title={folder.title}
                referenceId={EDITION_FEATURES.webSurfaces ? folder.reference_id : undefined}
                listCount={folder.list_count}
                cardCount={folder.card_count}
                emoji={getFolderEmoji(folder)}
                className={isAttention ? "border-red-500/60 bg-red-500/10 md:hover:border-red-500/70 md:hover:bg-red-500/15" : undefined}
                onClick={undefined}
              />
            </div>
            {!selectMode && (
              <>
                {EDITION_FEATURES.institutions && (
                  <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl ${gridInlineActions}`} onClick={() => { setFoldersToMove([folder.id]); setMoveDialogOpen(true); }} title="Mover pasta">
                    <FolderInput className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl text-lg ${gridInlineActions}`} onClick={() => openFolderEmojiDialog(folder)} title="Emoji da pasta" aria-label={`Alterar emoji de ${folder.title}`}>
                  <span aria-hidden>{getFolderEmoji(folder)}</span>
                </Button>
                <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl ${gridInlineActions} ${isFavorite ? "text-yellow-500" : "text-muted-foreground hover:text-yellow-500"}`} onClick={() => toggleFavorite.mutate({ resourceId: folder.id, resourceType: "folder", isFavorite })}>
                  <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
                </Button>
                {EDITION_FEATURES.doubts && (
                  <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl ${gridInlineActions} ${isAttention ? "bg-red-500/15 text-red-500" : "text-muted-foreground hover:text-red-500"}`} onClick={() => userId && toggleFolderAttention.mutate({ userId, resourceType: "folder", resourceId: folder.id, isAttention })}>
                    <CircleAlert className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl text-destructive ${gridInlineActions}`} onClick={() => setFolderToDelete(folder.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`h-11 w-11 shrink-0 rounded-xl ${gridMenuOnly}`}
                      aria-label={`Ações da pasta ${folder.title}`}
                      title="Ações da pasta"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                  </DropdownMenuTrigger>
                   <DropdownMenuContent align="end" className="w-56">
                     <DropdownMenuItem onSelect={() => openFolderEmojiDialog(folder)}>
                       <span className="mr-2 w-5 text-center text-lg" aria-hidden>{getFolderEmoji(folder)}</span>
                       Emoji
                     </DropdownMenuItem>
                    {EDITION_FEATURES.institutions && (
                       <DropdownMenuItem onSelect={() => { setFoldersToMove([folder.id]); setMoveDialogOpen(true); }}>
                        <FolderInput className="mr-2 h-4 w-4" />
                        Mover pasta
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => toggleFavorite.mutate({ resourceId: folder.id, resourceType: "folder", isFavorite })}>
                      <Star className={`mr-2 h-4 w-4 ${isFavorite ? "fill-current text-yellow-500" : ""}`} />
                      {isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                    </DropdownMenuItem>
                    {EDITION_FEATURES.doubts && (
                      <DropdownMenuItem onSelect={() => userId && toggleFolderAttention.mutate({ userId, resourceType: "folder", resourceId: folder.id, isAttention })}>
                        <CircleAlert className={`mr-2 h-4 w-4 ${isAttention ? "text-red-500" : ""}`} />
                        {isAttention ? "Remover dos pontos de atenção" : "Adicionar aos pontos de atenção"}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setFolderToDelete(folder.id)}>
                      <Trash2 className="mr-2 h-4 w-4" />
                      Excluir pasta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        );
      })}
    </div>
  ) : (
    <div className="space-y-2">
      {filteredFolders.map((folder) => {
        const isFavorite = folderFavorites.includes(folder.id);
        const isAttention = folderAttention.includes(folder.id);
        const isSelected = selectedFolders.has(folder.id);
        const localIndex = localFolderIds.indexOf(folder.id);
        return (
          <div key={folder.id} style={layoutName("folder", folder.id)} className={`flex min-w-0 items-center gap-2 rounded-xl border bg-card p-1.5 ${isAttention ? "border-red-500/60 bg-red-500/10" : ""}`}>
            {localOrdering && !selectMode && (
              <div className="flex shrink-0 flex-col gap-0.5">
                <Button variant="ghost" size="icon" className="h-11 w-11 rounded-xl" aria-label={`Mover ${folder.title} para cima`} disabled={localIndex === 0} onClick={() => moveFolder(folder.id, -1)}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-11 w-11 rounded-xl" aria-label={`Mover ${folder.title} para baixo`} disabled={localIndex === localFolderIds.length - 1} onClick={() => moveFolder(folder.id, 1)}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
              </div>
            )}
            {selectMode && (
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`${isSelected ? "Desmarcar" : "Marcar"} pasta ${folder.title}`} onClick={() => toggleFolderSelection(folder.id)}>
                {isSelected ? <CheckSquare className="h-5 w-5 text-primary" /> : <Square className="h-5 w-5 text-muted-foreground" />}
              </Button>
            )}
            <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 text-left transition-colors md:hover:bg-primary/5" onClick={() => selectMode ? toggleFolderSelection(folder.id) : navigate(`/folder/${folder.id}`)}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl ${isAttention ? "bg-red-500/15" : "bg-primary/15"}`} aria-hidden="true">{getFolderEmoji(folder)}</span>
              <span className="min-w-0 flex-1">
                <ScrollingTitle
                  text={folder.title}
                  className="text-sm font-semibold"
                  focusable={false}
                />
                <span className="mt-1 block truncate text-xs text-muted-foreground">{folder.list_count} {folder.list_count === 1 ? "lista" : "listas"} • {folder.card_count} {folder.card_count === 1 ? "card" : "cards"}</span>
              </span>
              {isFavorite && <Star className="h-4 w-4 shrink-0 fill-current text-yellow-500" aria-label="Favorita" />}
              {isAttention && <CircleAlert className="h-4 w-4 shrink-0 text-red-500" aria-label="Ponto de atenção" />}
            </button>
            {!selectMode && (
              <>
                {EDITION_FEATURES.institutions && (
                  <Button variant="ghost" size="icon" className="hidden h-11 w-11 shrink-0 rounded-xl sm:inline-flex" onClick={() => { setFoldersToMove([folder.id]); setMoveDialogOpen(true); }} title="Mover pasta" aria-label={`Mover pasta ${folder.title}`}>
                    <FolderInput className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="hidden h-11 w-11 shrink-0 rounded-xl text-lg sm:inline-flex" onClick={() => openFolderEmojiDialog(folder)} title="Emoji da pasta" aria-label={`Alterar emoji de ${folder.title}`}>
                  <span aria-hidden>{getFolderEmoji(folder)}</span>
                </Button>
                <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl sm:inline-flex ${isFavorite ? "text-yellow-500" : "text-muted-foreground hover:text-yellow-500"}`} onClick={() => toggleFavorite.mutate({ resourceId: folder.id, resourceType: "folder", isFavorite })} aria-label={`${isFavorite ? "Remover" : "Adicionar"} ${folder.title} dos favoritos`}>
                  <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
                </Button>
                {EDITION_FEATURES.doubts && (
                  <Button variant="ghost" size="icon" className={`hidden h-11 w-11 shrink-0 rounded-xl sm:inline-flex ${isAttention ? "bg-red-500/15 text-red-500" : "text-muted-foreground hover:text-red-500"}`} onClick={() => userId && toggleFolderAttention.mutate({ userId, resourceType: "folder", resourceId: folder.id, isAttention })} aria-label={`${isAttention ? "Remover" : "Adicionar"} ponto de atenção de ${folder.title}`}>
                    <CircleAlert className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="hidden h-11 w-11 shrink-0 rounded-xl text-destructive sm:inline-flex" onClick={() => setFolderToDelete(folder.id)} aria-label={`Excluir pasta ${folder.title}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-xl sm:hidden" aria-label={`Ações da pasta ${folder.title}`}>
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                  </DropdownMenuTrigger>
                   <DropdownMenuContent align="end" className="w-56">
                     <DropdownMenuItem onSelect={() => openFolderEmojiDialog(folder)}>
                       <span className="mr-2 w-5 text-center text-lg" aria-hidden>{getFolderEmoji(folder)}</span>
                       Emoji
                     </DropdownMenuItem>
                    {EDITION_FEATURES.institutions && <DropdownMenuItem onSelect={() => { setFoldersToMove([folder.id]); setMoveDialogOpen(true); }}><FolderInput className="mr-2 h-4 w-4" />Mover pasta</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => toggleFavorite.mutate({ resourceId: folder.id, resourceType: "folder", isFavorite })}><Star className={`mr-2 h-4 w-4 ${isFavorite ? "fill-current text-yellow-500" : ""}`} />{isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}</DropdownMenuItem>
                    {EDITION_FEATURES.doubts && <DropdownMenuItem onSelect={() => userId && toggleFolderAttention.mutate({ userId, resourceType: "folder", resourceId: folder.id, isAttention })}><CircleAlert className={`mr-2 h-4 w-4 ${isAttention ? "text-red-500" : ""}`} />{isAttention ? "Remover dos pontos de atenção" : "Adicionar aos pontos de atenção"}</DropdownMenuItem>}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setFolderToDelete(folder.id)}><Trash2 className="mr-2 h-4 w-4" />Excluir pasta</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  const foldersTab = (
    <div className="space-y-3 p-4">
      <div className="flex flex-col gap-2 py-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="ape-action-cluster !grid w-full grid-cols-2 gap-2 sm:!flex sm:w-auto sm:flex-wrap">
          {folders.length > 0 && (
            <Button size="sm" variant={selectMode ? "secondary" : "outline"} className="min-h-11 w-full min-w-0 justify-center sm:w-auto" onClick={() => { setSelectMode((value) => !value); if (selectMode) setSelectedFolders(new Set()); }}>
              {selectMode ? <><X className="mr-2 h-4 w-4" />Cancelar</> : <><CheckSquare className="mr-2 h-4 w-4" />Selecionar</>}
            </Button>
          )}
          <LibraryExportDialog userId={userId} label="Exportar" className="min-h-11 w-full min-w-0 justify-center sm:w-auto" />

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild><Button size="sm" className="col-span-2 min-h-11 w-full min-w-0 justify-center sm:col-auto sm:w-auto"><FolderPlus className="mr-2 h-4 w-4" />Nova pasta</Button></DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Nova Pasta</DialogTitle><DialogDescription>Crie uma pasta para organizar suas listas de estudo</DialogDescription></DialogHeader>
              <div className="space-y-4">
                <div><Label htmlFor="folder-title">Título</Label><Input id="folder-title" value={newFolder.title} onChange={(event) => setNewFolder({ ...newFolder, title: event.target.value })} placeholder="Ex: Inglês Básico" /></div>
                <div><Label htmlFor="folder-description">Descrição (opcional)</Label><Textarea id="folder-description" value={newFolder.description} onChange={(event) => setNewFolder({ ...newFolder, description: event.target.value })} /></div>
              </div>
              <DialogFooter><Button variant="outline" onClick={() => setDialogOpen(false)} disabled={isCreating}>Cancelar</Button><Button onClick={createFolder} disabled={isCreating}>{isCreating ? "Criando..." : "Criar Pasta"}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <div className="inline-flex min-h-11 shrink-0 rounded-lg border bg-muted/30 p-1" aria-label="Modo de visualização das pastas">
            <Button type="button" variant={folderViewMode === "list" ? "secondary" : "ghost"} size="sm" className="min-h-9 gap-1.5 px-3" aria-label="Visualizar pastas em lista" aria-pressed={folderViewMode === "list"} onClick={() => handleFolderViewModeChange("list")}>
              <List className="h-4 w-4" /><span className="sr-only sm:not-sr-only">Lista</span>
            </Button>
            <Button type="button" variant={folderViewMode === "grid" ? "secondary" : "ghost"} size="sm" className="min-h-9 gap-1.5 px-3" aria-label="Visualizar pastas em grade" aria-pressed={folderViewMode === "grid"} onClick={() => handleFolderViewModeChange("grid")}>
              <LayoutGrid className="h-4 w-4" /><span className="sr-only sm:not-sr-only">Grade</span>
            </Button>
          </div>
          <Button type="button" variant={localOrdering ? "secondary" : "outline"} size="sm" className="min-h-11 min-w-0 flex-1 gap-1.5 sm:flex-none" aria-pressed={localOrdering} aria-label="Ordenar pastas neste dispositivo" onClick={() => setLocalOrdering((value) => !value)}>
            <ArrowUpDown className="h-4 w-4" />
            <span>{localOrdering ? "Ordenar neste dispositivo" : "Ordenar"}</span>
          </Button>
        </div>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={folderSearch}
          onChange={(event) => setFolderSearch(event.target.value)}
          placeholder="Buscar pasta ou termo..."
          className="h-10 pl-9"
        />
      </div>

      {visibleSearch.length >= 1 && (
        <div className="rounded-xl border border-border/70 bg-card/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Termos nos flashcards
            </p>
            {(termSearchWaiting || termSearchQuery.isFetching) && (
              <span className="text-xs text-muted-foreground">Buscando...</span>
            )}
          </div>

          {termSearchQuery.isError ? (
            <p className="text-sm text-destructive">Não foi possível pesquisar os termos agora.</p>
          ) : !termSearchWaiting && !termSearchQuery.isFetching && termMatches.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum flashcard encontrado nesta biblioteca.
            </p>
          ) : termMatches.length > 0 ? (
            <div className="space-y-1.5">
              {termMatches.map((match) => {
                const list = libraryListById.get(match.list_id);
                if (!list) return null;
                return (
                  <button
                    key={match.id}
                    type="button"
                    className="flex w-full min-w-0 flex-col gap-0.5 rounded-lg border border-border/60 px-3 py-2 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    onClick={() => navigate(`/list/${match.list_id}/games`)}
                    aria-label={`Abrir lista ${list?.title ?? "Lista"} com o termo ${stripSemanticMarkup(match.term)}`}
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-semibold"><SemanticText text={match.term} /></span>
                      <span className="block break-words text-xs text-muted-foreground"><SemanticText text={match.translation} /></span>
                    </span>
                    <span className="min-w-0 break-words text-xs text-muted-foreground sm:max-w-[45%] sm:text-right">
                      {list?.folder_title ?? "Sem pasta"} › {list?.title ?? "Lista"}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {folderGrid}
      {selectMode && selectedFolders.size > 0 && <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 border-t bg-background/95 p-4 backdrop-blur md:static md:mt-4 md:border-0 md:bg-transparent md:p-0"><div className="flex gap-2">{EDITION_FEATURES.institutions && <Button variant="outline" className="min-h-[48px] flex-1" onClick={() => { setFoldersToMove(Array.from(selectedFolders)); setMoveDialogOpen(true); }}><FolderInput className="mr-2 h-4 w-4" />Mover ({selectedFolders.size})</Button>}<Button variant="destructive" className="min-h-[48px] flex-1" onClick={() => setShowBulkDeleteDialog(true)}><Trash2 className="mr-2 h-4 w-4" />Apagar ({selectedFolders.size})</Button></div></div>}
    </div>
  );

  const favoritesTab = (
    <div className="space-y-6 p-4">
      {loading ? <div className="py-4 text-center text-sm text-muted-foreground">Carregando...</div> : totalFavorites === 0 ? <div className="py-8 text-center text-muted-foreground"><Star className="mx-auto mb-3 h-12 w-12 opacity-30" /><p className="text-sm">Nenhum favorito ainda</p></div> : <>
        {favoritedFolders.length > 0 && <div className="space-y-3"><h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Pastas favoritas</h3><div className="grid-adaptive gap-3">{favoritedFolders.map((folder) => <div key={folder.id} className="flex items-center gap-2"><div className="min-w-0 flex-1"><ApeCardFolder toneId={folder.id} title={folder.title} referenceId={EDITION_FEATURES.webSurfaces ? folder.reference_id : undefined} listCount={folder.list_count} cardCount={folder.card_count} emoji={getFolderEmoji(folder)} onClick={() => navigate(`/folder/${folder.id}`)} /></div><Button variant="ghost" size="icon" className="h-11 w-11 text-yellow-500" aria-label={`Remover ${folder.title} dos favoritos`} onClick={() => toggleFavorite.mutate({ resourceId: folder.id, resourceType: "folder", isFavorite: true })}><Star className="h-4 w-4 fill-current" /></Button></div>)}</div></div>}
        {favoritedLists.length > 0 && <div className="space-y-3"><h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Listas favoritas</h3><div className="grid-adaptive gap-3">{favoritedLists.map((list) => <div key={list.id} className="flex items-center gap-2"><div className="min-w-0 flex-1"><ApeCardList toneId={list.id} title={list.title} referenceId={EDITION_FEATURES.webSurfaces ? list.reference_id : undefined} subtitle={list.folder_title ?? undefined} cardCount={list.card_count} emoji={list.emoji} onClick={() => navigate(`/list/${list.id}/games`)} onPlayClick={() => navigate(`/list/${list.id}/games`)} /></div><Button variant="ghost" size="icon" className="h-11 w-11 text-yellow-500" onClick={() => toggleFavorite.mutate({ resourceId: list.id, resourceType: "list", isFavorite: true })}><Star className="h-4 w-4 fill-current" /></Button></div>)}</div></div>}
      </>}
    </div>
  );

  const teachersTab = (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between py-1"><h2 className="text-lg font-semibold">Meus professores</h2><Button size="sm" variant="outline" onClick={() => navigate("/my-teachers")}>Gerenciar</Button></div>
      {teachersQuery.isPending && !teachersQuery.data ? <div className="py-4 text-center text-sm text-muted-foreground">Carregando...</div> : teachers.length === 0 ? <div className="py-8 text-center text-muted-foreground"><p className="text-sm">Você ainda não segue nenhum professor</p><Button size="sm" variant="outline" className="mt-3" onClick={() => navigate("/my-teachers")}>Buscar Professores</Button></div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{teachers.map((teacher) => <ApeCardProfessor key={teacher.id} name={teacher.first_name || "Professor"} email="" folderCount={teacher.folder_count} listCount={teacher.list_count} cardCount={teacher.card_count} onClick={() => navigate(`/teacher/${teacher.id}/folders`)} />)}</div>}
    </div>
  );

  const personal = isPersonalEdition();
  const tabs = [
    { value: "folders", label: "Pastas", count: folders.length, content: foldersTab },
    { value: "favorites", label: "Favoritas", count: totalFavorites, content: favoritesTab },
    ...(personal ? [] : [{ value: "teachers", label: "Professores", count: teachers.length, content: teachersTab }]),
  ];

  return (
    <div className="ape-content-safe-bottom min-h-screen bg-background">
      <ApeAppBar
        title="Biblioteca"
        variant="home"
        rightContent={<ContextualHelp entryId="library.browse" />}
      />
      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-4 lg:px-8">
        {EDITION_FEATURES.reinforcement && !personal && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-3 sm:p-5">
            <div className="flex min-w-0 items-start gap-3 sm:flex-1 sm:items-center">
              <RefreshCcw className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Revisão pessoal</p>
                <p className="line-clamp-2 break-words text-sm font-medium">🔁 Reforço · {reinforcementSnapshot?.items.length ?? 0} cards</p>
              </div>
            </div>
            <Button variant="outline" className="min-h-11 w-full shrink-0 sm:w-auto" onClick={() => navigate("/reinforcement")}>
              Abrir
            </Button>
          </CardContent>
        </Card>
        )}
        <ApeTabs tabs={tabs} defaultValue="folders" />
      </div>

      {EDITION_FEATURES.institutions && <Dialog open={moveDialogOpen} onOpenChange={setMoveDialogOpen}>
        <DialogContent><DialogHeader><DialogTitle>Mover {foldersToMove.length > 1 ? `${foldersToMove.length} pastas` : "pasta"}</DialogTitle><DialogDescription>{isDesktopLocalRuntime() ? "Selecione o destino. As pistas passam a vir do dicionário dessa instituição, e os termos da origem continuam lá. O progresso, os idiomas das listas e o áudio não mudam." : "Selecione o destino"}</DialogDescription></DialogHeader><div className="py-4"><Label htmlFor="destination">Destino</Label><Select value={isDesktopLocalRuntime() && moveDestination === "general" ? institutions.find((item) => item.id !== institutionId)?.id ?? "general" : moveDestination} onValueChange={setMoveDestination}><SelectTrigger id="destination" className="mt-2"><SelectValue /></SelectTrigger><SelectContent>{!isDesktopLocalRuntime() && <SelectItem value="general">📚 Biblioteca Geral</SelectItem>}{institutions.map((institution) => <SelectItem key={institution.id} value={institution.id}><ScrollingTitle text={`🏫 ${institution.name}`} className="w-full" focusable={false} /></SelectItem>)}</SelectContent></Select></div><DialogFooter><Button variant="outline" onClick={() => setMoveDialogOpen(false)} disabled={isMoving}>Cancelar</Button><Button onClick={handleMoveFolders} disabled={isMoving}>{isMoving ? "Movendo..." : "Mover"}</Button></DialogFooter></DialogContent>
      </Dialog>}

      <Dialog
        open={Boolean(emojiFolderId)}
        onOpenChange={(open) => {
          if (!open && !isSavingEmoji) setEmojiFolderId(null);
        }}
      >
        <DialogContent aria-label="Seletor de emoji da pasta" className="max-h-[min(90dvh,calc(100svh-1rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Emoji da pasta</DialogTitle>
            <DialogDescription>
              Escolha um símbolo para identificar {emojiFolder?.title ?? "esta pasta"}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4" role="group" aria-label="Emojis disponíveis para a pasta">
            {FOLDER_EMOJI_CHOICES.map((group) => (
              <div key={group.label} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
                <div className="grid grid-cols-6 gap-2 min-[360px]:grid-cols-7 sm:grid-cols-8">
                  {group.emojis.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl border text-2xl leading-none transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${draftFolderEmoji.trim() === emoji ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                      aria-label={`Usar emoji ${emoji}`}
                      aria-pressed={draftFolderEmoji.trim() === emoji}
                      onClick={() => setDraftFolderEmoji(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="folder-emoji-custom">Outro emoji</Label>
            <Input
              id="folder-emoji-custom"
              value={draftFolderEmoji}
              onChange={(event) => setDraftFolderEmoji(event.target.value)}
              placeholder={`Ex.: ${DEFAULT_FOLDER_EMOJI}`}
              aria-label="Cole qualquer emoji para a pasta"
              className="text-2xl"
            />
            <p className="text-xs text-muted-foreground">
              Atual: <span aria-label={`Emoji atual ${emojiFolder ? getFolderEmoji(emojiFolder) : DEFAULT_FOLDER_EMOJI}`}>{emojiFolder ? getFolderEmoji(emojiFolder) : DEFAULT_FOLDER_EMOJI}</span>
            </p>
          </div>
          <DialogFooter className="sm:flex-row sm:justify-between">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void saveFolderEmoji(null)} disabled={isSavingEmoji}>
              Usar padrão
            </Button>
            <Button type="button" className="min-h-11" onClick={() => void saveFolderEmoji(draftFolderEmoji)} disabled={isSavingEmoji}>
              {isSavingEmoji ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showBulkDeleteDialog} onOpenChange={setShowBulkDeleteDialog}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Confirmar exclusão</AlertDialogTitle><AlertDialogDescription>Excluir {selectedFolders.size} pasta(s) e todo o conteúdo?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel><AlertDialogAction onClick={bulkDeleteFolders} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">{isDeleting ? "Excluindo..." : "Excluir"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>

      <AlertDialog open={Boolean(folderToDelete)} onOpenChange={(open) => !open && setFolderToDelete(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir pasta?</AlertDialogTitle><AlertDialogDescription>Todas as listas e cards dentro desta pasta serão enviados para a lixeira.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel><AlertDialogAction onClick={deleteFolder} disabled={isDeleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{isDeleting ? "Excluindo..." : "Excluir"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
