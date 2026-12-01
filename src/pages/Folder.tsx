import { EDITION_FEATURES } from "@/editions/features";
import { useStepState } from "@/hooks/useStepState";
import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
// Shared lang-label resolver for all language fallbacks
import { getLangLabel } from "@/features/study/lib/resolveStudySides";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { runSafeBack } from "@/lib/safeBackNavigation";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllSupabaseRows } from "@/lib/fetchAllSupabaseRows";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { countStudyMaterialByList } from "@/local/itemRepository";
import { folderMaterialLabel, materialLabel } from "@/features/items/materialLabel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ListPlus, FileText, Trash2, Pencil, Share2, Play, CheckSquare, Square, X, Settings, BookOpen, Copy, Sparkles, AlertTriangle, Search, List, LayoutGrid, MoreHorizontal, Star, Layers, Type, Images } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { FolderExportDialog } from "@/features/export/FolderExportDialog";
import { isPersonalEdition } from "@/local/personalEdition";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { VideoList } from "@/components/VideoList";
import { ListStudyTypeSelector, ListStudySettings, getDefaultListStudySettings, settingsToDbColumns } from "@/features/study/components/ListStudyTypeSelector";
import { useFolderText } from "@/hooks/useFolderText";
import { TextReader } from "@/features/study/components/TextReader";
import { useAuthUser } from "@/hooks/useAuthUser";
import { ScrollingTitle } from "@/components/ui/scrolling-title";
import { useFavorites, useToggleFavorite } from "@/hooks/useFavorites";
import { useListAttention, useToggleListAttention } from "@/hooks/useListAttention";
import { ListMarkerButtons } from "@/features/study/components/ListMarkerButtons";
import { ListStudyImageEditor } from "@/features/library/ListStudyImageEditor";
import { ImageBankDialog } from "@/features/library/ImageBankDialog";
import { isLocalAppRuntime } from "@/local/runtime";
import {
  getBrowserStorage,
  LISTS_VIEW_MODE_KEY,
  moveResourceWithinFavoriteGroups,
  persistListOrder,
  persistViewMode,
  readListOrder,
  readViewMode,
  sortListsWithLocalOrder,
  type LibraryViewMode,
} from "@/features/library/viewPreferences";
import { getFolderListGamesPath } from "./folderNavigation";
import { libraryKeys } from "@/features/library/libraryQueries";
import {
  DEFAULT_LIST_EMOJI,
  LIST_EMOJI_CHOICES,
  resolveListEmoji,
} from "@/features/library/listEmoji";
import { ReferenceIdControl } from "@/components/ape/ReferenceIdControl";
import {
  EmbeddedListCreateDialog,
  EmbeddedListManageDialog,
} from "@/features/library/EmbeddedListDialogs";
import {
  createLocalList,
  deleteLocalLists,
  getLocalFolder,
  isDesktopLocalRuntime,
  listLocalFlashcards,
  listLocalLists,
  updateLocalFolder,
  updateLocalList,
} from "@/local";
import { stickerToneFor } from "@/lib/stickerTone";


interface ListType {
  id: string;
  reference_id?: string | null;
  emoji?: string | null;
  title: string;
  description: string | null;
  card_count?: number;
  is_embedded?: boolean;
  source_count?: number;
  system_kind?: "user" | "attention_points" | "reinforcement" | "word_reinforcement";
}


interface FolderType {
  id: string;
  reference_id?: string | null;
  title: string;
  description: string | null;
  owner_id: string;
  visibility?: string;
  class_id?: string | null;
  // Language settings (inherited by new lists)
  study_type?: string;
  lang_a?: string;
  lang_b?: string;
  labels_a?: string | null;
  labels_b?: string | null;
  tts_enabled?: boolean;
  system_kind?: "user" | "attention_points" | "reinforcement" | "word_reinforcement";
  institution_id?: string | null;
}

const Folder = () => {
  const { t } = useTranslation();
  const personal = isPersonalEdition();
  const { data: studyCounts } = useQuery({ queryKey: ["study-material-counts"], queryFn: countStudyMaterialByList, enabled: personal && EDITION_FEATURES.advancedStudy });
  const ruleCounts = useMemo(() => new Map([...(studyCounts ?? new Map()).entries()].map(([listId, counts]) => [listId, counts.rules])), [studyCounts]);
  const [exportRequest, setExportRequest] = useState(0);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id } = useParams();
  const isPublicPortal = pathname.startsWith("/portal/");
  const [folder, setFolder] = useState<FolderType | null>(null);
  const [lists, setLists] = useState<ListType[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [canEdit, setCanEdit] = useState(false); // True if owner OR turma owner
  const [isClassContext, setIsClassContext] = useState(false); // True if folder is linked to a class
  const [dialogOpen, setDialogOpen] = useState(false);
  // Listas combinadas (cards incorporados por referência)
  const [embeddedCreateOpen, setEmbeddedCreateOpen] = useState(false);
  const [managingEmbeddedList, setManagingEmbeddedList] = useState<ListType | null>(null);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [imageBankOpen, setImageBankOpen] = useState(false);
  const [editingList, setEditingList] = useState<ListType | null>(null);
  const [newList, setNewList] = useState({ title: "", description: "" });
  const [newListStudySettings, setNewListStudySettings] = useState<ListStudySettings>(getDefaultListStudySettings());
  // Folder language settings dialog
  const [folderSettingsOpen, setFolderSettingsOpen] = useState(false);
  const [folderSettings, setFolderSettings] = useState<ListStudySettings>(getDefaultListStudySettings());
  const [isSavingFolderSettings, setIsSavingFolderSettings] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [allowPublicPortal, setAllowPublicPortal] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  // Bulk selection state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedLists, setSelectedLists] = useState<Set<string>>(new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [listToDelete, setListToDelete] = useState<ListType | null>(null);
  const [emojiListId, setEmojiListId] = useState<string | null>(null);
  const [draftListEmoji, setDraftListEmoji] = useState("");
  const [isSavingListEmoji, setIsSavingListEmoji] = useState(false);
  // Text tab state
  const [isEditingText, setIsEditingText] = useState(false);
  const [editTextTitle, setEditTextTitle] = useState("");
  const [editTextContent, setEditTextContent] = useState("");
  
  // Folder text hook
  const { folderText, isLoading: textLoading, saveText, isSaving: isSavingText, deleteText } = useFolderText(id);
  
  // PERF: centralized auth (no redundant getUser() / getSession() calls)
  const { user: currentUser } = useAuthUser();
  const userId = currentUser?.id;
  const { data: listFavorites = [] } = useFavorites(userId, "list");
  const toggleFavorite = useToggleFavorite();
  const { data: attentionListIds = [] } = useListAttention(userId);
  const toggleListAttention = useToggleListAttention();
  const isSystemFolder = Boolean(folder?.system_kind && folder.system_kind !== "user");

  const hydrateListEmojis = async (rows: ListType[]): Promise<ListType[]> => {
    if (rows.length === 0) return rows;
    if (isDesktopLocalRuntime()) return rows;

    const emojiByListId = new Map<string, string | null>();
    const ids = rows.map((row) => row.id).filter(Boolean);
    for (let index = 0; index < ids.length; index += 80) {
      const chunk = ids.slice(index, index + 80);
      const { data, error } = await (supabase as any)
        .from("lists")
        .select("id,emoji")
        .in("id", chunk);
      if (error) {
        console.warn("[Folder] Could not hydrate list emojis:", error);
        return rows;
      }
      for (const item of data ?? []) {
        if (typeof item?.id === "string") emojiByListId.set(item.id, item.emoji ?? null);
      }
    }

    return rows.map((row) => ({
      ...row,
      emoji: emojiByListId.get(row.id) ?? row.emoji ?? null,
    }));
  };

  const emojiList = lists.find((list) => list.id === emojiListId) ?? null;

  const openListEmojiDialog = (list: ListType) => {
    setEmojiListId(list.id);
    setDraftListEmoji(list.emoji?.trim() || "");
  };

  const saveListEmoji = async (emoji: string | null) => {
    if (!emojiListId || !userId || isSavingListEmoji) return;
    const listId = emojiListId;
    const normalizedEmoji = emoji?.trim() || null;
    setIsSavingListEmoji(true);

    try {
      if (isDesktopLocalRuntime()) {
        // Personal edition: the emoji is a column of the list (synced, and the MCP can change it).
        await updateLocalList(userId, listId, { emoji: normalizedEmoji });
      } else {
        const { error } = await (supabase as any)
          .from("lists")
          .update({ emoji: normalizedEmoji })
          .eq("id", listId)
          .eq("owner_id", userId);
        if (error) throw error;
      }

      setLists((current) =>
        current.map((list) => list.id === listId ? { ...list, emoji: normalizedEmoji } : list),
      );
      await queryClient.invalidateQueries({ queryKey: libraryKeys.all });
      toast.success(normalizedEmoji ? `Emoji ${normalizedEmoji} salvo e sincronizado.` : "Emoji padrão restaurado e sincronizado.");
      setEmojiListId(null);
    } catch (error) {
      console.error("Error saving list emoji:", error);
      toast.error("Não foi possível sincronizar o emoji da lista.");
    } finally {
      setIsSavingListEmoji(false);
    }
  };

  // Reset permission states when id changes, THEN load data
  useEffect(() => {
    // CRITICAL: Reset permission states first to avoid stale canEdit
    setCanEdit(false);
    setIsOwner(false);
    setIsClassContext(false);
    setFolder(null);
    setLists([]);
    setLoading(true);
    setIsEditingText(false);
    
    loadFolder();
    loadLists();
  }, [id, isPublicPortal]);

  const loadFolder = async () => {
    try {
      if (isDesktopLocalRuntime()) {
        if (!id || !userId) return;
        const localFolder = await getLocalFolder(userId, id);
        if (!localFolder) {
          toast.error(t("library.folder.toast.notFoundOrForbidden"));
          navigate("/folders");
          return;
        }
        setFolder({
          ...localFolder,
          visibility: localFolder.visibility ?? "private",
          owner_id: userId,
          tts_enabled: Boolean(localFolder.tts_enabled ?? true),
          system_kind: "user",
        });
        setIsOwner(true);
        setCanEdit(true);
        setIsClassContext(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();

      if (session && !isPublicPortal) {
        // First try direct query (works for owners due to RLS)
        const { data: directData, error: directError } = await supabase
          .from("folders")
          .select("*, class_id")
          .eq("id", id)
          .maybeSingle();
        
        if (directData) {
          // Got folder directly (user is owner or has RLS access)
          setFolder({
            ...directData,
            system_kind: directData.system_kind === "reinforcement" || directData.system_kind === "attention_points" || directData.system_kind === "word_reinforcement"
              ? directData.system_kind : "user",
          });
          const isDirectOwner = session.user.id === directData.owner_id;
          setIsOwner(isDirectOwner);
          setIsClassContext(!!directData.class_id);
          const directSystemFolder = directData.system_kind === "reinforcement" || directData.system_kind === "attention_points" || directData.system_kind === "word_reinforcement";

          // Check if user is turma owner (if folder is linked to a turma via class_id)
          if (directData.class_id) {
            const { data: turmaData } = await supabase
              .from("turmas")
              .select("owner_teacher_id")
              .eq("id", directData.class_id)
              .maybeSingle();
            
            const isTurmaOwner = turmaData?.owner_teacher_id === session.user.id;
            setCanEdit(!directSystemFolder && (isDirectOwner || isTurmaOwner));
          } else {
            setCanEdit(!directSystemFolder && isDirectOwner);
          }
        } else {
          // If RLS blocked or not owner, use edge function for student access
          console.log("[Folder] Direct query failed, trying edge function for student access");
          
          const { data: edgeFnData, error: edgeFnError } = await supabase.functions.invoke('get-folder-full', {
            body: { folder_id: id }
          });
          
          if (edgeFnError) {
            console.error("[Folder] Edge function error:", edgeFnError);
            toast.error(t("library.folder.toast.notFoundOrForbidden"));
            navigate("/folders");
            return;
          }
          
          if (!edgeFnData?.folder) {
            console.log("[Folder] No folder returned from edge function");
            toast.error(t("library.folder.toast.notFoundOrForbidden"));
            navigate("/folders");
            return;
          }
          
          console.log("[Folder] Loaded via edge function:", edgeFnData.folder.title);
          setFolder(edgeFnData.folder);
          setIsOwner(session.user.id === edgeFnData.folder.owner_id);
          setCanEdit(
            edgeFnData.folder.system_kind !== "reinforcement"
            && edgeFnData.folder.system_kind !== "word_reinforcement"
              && edgeFnData.folder.system_kind !== "attention_points"
              && session.user.id === edgeFnData.folder.owner_id,
          );
          
          // Also set lists if returned by edge function
          if (edgeFnData.lists) {
            setLists(edgeFnData.lists.map((l: any) => ({
              id: l.id,
              title: l.title,
              description: l.description,
              card_count: l.cards_count || 0,
            })));
            setLoading(false);
          }
        }
      } else {
        // Acesso público via portal
        const { data, error } = await supabase.rpc('get_portal_folder', { _id: id });
        
        if (error) {
          console.error("Erro RPC get_portal_folder:", error);
          toast.error(t("library.folder.toast.notShared"));
          navigate("/portal");
          return;
        }
        
        if (!data) {
          console.log("Nenhuma pasta retornada do RPC");
          toast.error(t("library.folder.toast.notShared"));
          navigate("/portal");
          return;
        }
        
        console.log("Pasta carregada via portal:", data);
        setFolder(data as any);
        setIsOwner(false);
      }
    } catch (error: any) {
      console.error("Erro ao carregar pasta:", error);
      toast.error(t("library.folder.toast.loadError", { message: error.message }));
      const { data: { session } } = await supabase.auth.getSession();
      navigate(session ? "/folders" : "/portal");
    }
  };

  const loadLists = async () => {
    setLoading(true);
    try {
      if (isDesktopLocalRuntime()) {
        if (!id || !userId) return;
        const localLists = await listLocalLists(userId, id);
        setLists(localLists.map((list) => ({
          id: list.id,
          reference_id: list.reference_id,
          title: list.title,
          description: list.description,
          card_count: list.card_count ?? 0,
          emoji: null,
          system_kind: "user",
        })));
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      
      // Read every RPC page instead of accepting PostgREST's 1,000-row cap.
      if (session && !isPublicPortal) {
        const data = await fetchAllSupabaseRows<ListType>((from, to) =>
          (supabase as any)
            .rpc('get_lists_with_card_counts', { _folder_id: id })
            .range(from, to),
        );
        setLists(await hydrateListEmojis(data));
      } else {
        const data = await fetchAllSupabaseRows<ListType>((from, to) =>
          (supabase as any)
            .rpc('get_portal_lists_with_counts', { _folder_id: id })
            .range(from, to),
        );
        setLists(await hydrateListEmojis(data));
      }
    } catch (error: any) {
      toast.error(t("library.folder.toast.loadListsError", { message: error.message }));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTitle = async () => {
    if (!editTitle.trim() || !folder) return;
    
    setIsSavingTitle(true);
    try {
      if (isDesktopLocalRuntime() && userId) {
        await updateLocalFolder(userId, folder.id, { title: editTitle.trim() });
        setFolder({ ...folder, title: editTitle.trim() });
        setIsEditingTitle(false);
        toast.success(t("library.folder.toast.titleUpdated"));
        return;
      }

      const { error } = await supabase
        .from("folders")
        .update({ title: editTitle.trim() })
        .eq("id", folder.id);
      
      if (error) throw error;
      
      setFolder({ ...folder, title: editTitle.trim() });
      setIsEditingTitle(false);
      toast.success(t("library.folder.toast.titleUpdated"));
    } catch (error: any) {
      toast.error(t("library.folder.toast.updateError", { message: error.message }));
    } finally {
      setIsSavingTitle(false);
    }
  };

  const handleShareFolder = async () => {
    setSharing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Faça login para compartilhar");
      
      // Update folder visibility
      const { error: folderError } = await supabase
        .from("folders")
        .update({ visibility: "class" })
        .eq("id", id);
      
      if (folderError) throw folderError;

      // Update only normal lists in folder. Embedded lists stay owner-private in v1.
      const normalListIds = lists.filter((list) => !list.is_embedded).map((list) => list.id);
      if (normalListIds.length > 0) {
        const { error: listsError } = await supabase
          .from("lists")
          .update({ visibility: "class" })
          .eq("folder_id", id as string)
          .in("id", normalListIds);

        if (listsError) throw listsError;
      }


      // Enable public portal access if requested
      if (allowPublicPortal) {
        const { error: profileError } = await supabase
          .from("profiles")
          .upsert(
            { id: session.user.id, public_access_enabled: true },
            { onConflict: "id" }
          );
        
        if (profileError) throw profileError;
      }

      toast.success(t("library.folder.toast.shared"));
      setShareDialogOpen(false);
    } catch (error: any) {
      toast.error(t("library.folder.toast.shareError", { message: error.message }));
    } finally {
      setSharing(false);
    }
  };

  // Open folder settings dialog with current folder settings
  const handleOpenFolderSettings = () => {
    if (!folder) return;
    const isLanguageMode = folder.study_type !== "general";
    setFolderSettings({
      studyType: (folder.study_type === "general" ? "general" : "language") as "language" | "general",
      langA: isLanguageMode ? folder.lang_a || "en" : "",
      langB: isLanguageMode ? folder.lang_b || "pt" : "",
      labelsA: folder.labels_a || (folder.study_type === "general" ? "Frente" : getLangLabel(folder.lang_a || "en")),
      labelsB: folder.labels_b || (folder.study_type === "general" ? "Verso" : getLangLabel(folder.lang_b || "pt")),
      ttsEnabled: folder.tts_enabled ?? true,
    });
    setFolderSettingsOpen(true);
  };

  // Save folder settings — also propagate to lists that are still using bare defaults (inheritance)
  const handleSaveFolderSettings = async () => {
    if (!folder) return;
    
    setIsSavingFolderSettings(true);
    try {
      const dbColumns = settingsToDbColumns(folderSettings);
      if (isDesktopLocalRuntime() && userId) {
        await updateLocalFolder(userId, folder.id, dbColumns);
        const localLists = await listLocalLists(userId, folder.id);
        await Promise.all(localLists
          .filter((list) => !list.lang_a || list.lang_a === "en")
          .map((list) => updateLocalList(userId, list.id, dbColumns)));
        setFolder({
          ...folder,
          study_type: folderSettings.studyType,
          lang_a: folderSettings.langA,
          lang_b: folderSettings.langB,
          labels_a: folderSettings.labelsA,
          labels_b: folderSettings.labelsB,
          tts_enabled: folderSettings.ttsEnabled,
        });
        toast.success(t("library.folder.toast.languagesSynced"));
        setFolderSettingsOpen(false);
        return;
      }

      const { error } = await supabase
        .from("folders")
        .update(dbColumns)
        .eq("id", folder.id);
      
      if (error) throw error;

      // Propagate to lists that still have bare defaults (en/pt) — i.e. inheriting lists.
      // Lists with explicit overrides (non-default langs) are NOT touched.
      const { error: propError } = await supabase
        .from("lists")
        .update(dbColumns)
        .eq("folder_id", folder.id)
        .or("lang_a.is.null,lang_a.eq.en")
        .or("lang_b.is.null,lang_b.eq.pt");

      if (propError) {
        console.warn("Propagation warning:", propError.message);
      }
      
      // Update local state
      setFolder({
        ...folder,
        study_type: folderSettings.studyType,
        lang_a: folderSettings.langA,
        lang_b: folderSettings.langB,
        labels_a: folderSettings.labelsA,
        labels_b: folderSettings.labelsB,
        tts_enabled: folderSettings.ttsEnabled,
      });
      
      toast.success(t("library.folder.toast.languagesSynced"));
      setFolderSettingsOpen(false);
    } catch (error: any) {
      toast.error(t("library.folder.toast.saveError", { message: error.message }));
    } finally {
      setIsSavingFolderSettings(false);
    }
  };

  // When dialog opens for new list, inherit folder settings
  const handleOpenNewListDialog = () => {
    if (folder) {
      const studyType = (["language", "general", "math", "visual"].includes(folder.study_type || "")
        ? folder.study_type
        : "language") as ListStudySettings["studyType"];
      const isLanguageMode = studyType === "language";
      setNewListStudySettings({
        studyType,
        langA: isLanguageMode ? folder.lang_a || "en" : "",
        langB: isLanguageMode ? folder.lang_b || "pt" : "",
        labelsA: folder.labels_a || (folder.study_type === "general" ? "Frente" : getLangLabel(folder.lang_a || "en")),
        labelsB: folder.labels_b || (folder.study_type === "general" ? "Verso" : getLangLabel(folder.lang_b || "pt")),
        ttsEnabled: folder.tts_enabled ?? true,
      });
    }
    setDialogOpen(true);
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newList.title.trim()) {
      toast.error(t("library.folder.toast.titleRequired"));
      return;
    }

    try {
      if (isDesktopLocalRuntime() && userId) {
        const studyDbColumns = settingsToDbColumns(newListStudySettings);
        const createdList = await createLocalList({
          owner_id: userId,
          folder_id: id ?? null,
          title: newList.title,
          description: newList.description,
          order_index: lists.length,
          institution_id: folder?.institution_id ?? null,
          ...studyDbColumns,
        });
        toast.success(t("library.folder.toast.listCreated"));
        setDialogOpen(false);
        setNewList({ title: "", description: "" });
        setNewListStudySettings(getDefaultListStudySettings());
        navigate(`/list/${createdList.id}`);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const studyDbColumns = settingsToDbColumns(newListStudySettings);

      const { data: createdList, error } = await supabase
        .from("lists")
        .insert({
          folder_id: id,
          title: newList.title,
          description: newList.description,
          owner_id: session.user.id,
          order_index: lists.length,
          // reference_id é gerado por trigger no banco; enviar undefined omite a chave.
          reference_id: undefined as unknown as string,
          ...studyDbColumns,
        })

        .select()
        .single();

      if (error) throw error;

      toast.success(t("library.folder.toast.listCreated"));
      setDialogOpen(false);
      setNewList({ title: "", description: "" });
      setNewListStudySettings(getDefaultListStudySettings());
      
      // Navegar automaticamente para a lista criada
      if (createdList) {
        navigate(`/list/${createdList.id}`);
      } else {
        loadLists();
      }
    } catch (error: any) {
      toast.error(t("library.folder.toast.createListError", { message: error.message }));
    }
  };

  // "Editar lista" SEMPRE abre o editor completo em /list/:id (cards, edição e
  // exclusão individual). O diálogo de título/descrição é ação separada de
  // renomear/propriedades e nunca deve ocupar o rótulo de edição da lista.
  const handleOpenListEditor = (list: ListType) => {
    navigate(`/list/${list.id}`);
  };

  const handleRenameList = (list: ListType) => {
    setEditingList(list);
    setEditDialogOpen(true);
  };


  const handleUpdateList = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!editingList || !editingList.title.trim()) {
      toast.error(t("library.folder.toast.titleRequired"));
      return;
    }

    try {
      if (isDesktopLocalRuntime() && userId) {
        await updateLocalList(userId, editingList.id, {
          title: editingList.title,
          description: editingList.description,
        });
        toast.success(t("library.folder.toast.listUpdated"));
        setEditDialogOpen(false);
        setEditingList(null);
        await loadLists();
        return;
      }

      const { error } = await supabase
        .from("lists")
        .update({
          title: editingList.title,
          description: editingList.description,
        })
        .eq("id", editingList.id);

      if (error) throw error;

      toast.success(t("library.folder.toast.listUpdated"));
      setEditDialogOpen(false);
      setEditingList(null);
      loadLists();
    } catch (error: any) {
      toast.error(t("library.folder.toast.updateListError", { message: error.message }));
    }
  };

  const handleDeleteList = async (listId: string) => {
    try {
      if (isDesktopLocalRuntime() && userId) {
        await deleteLocalLists(userId, [listId]);
        await loadLists();
        toast.success(t("library.folder.toast.listDeleted", { defaultValue: "Lista excluída" }));
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data, error } = await supabase.rpc("soft_delete_list" as any, {
        p_list_id: listId,
        p_user_id: session.user.id,
      } as any);

      if (error) throw error;

      const { showUndoDeleteToast } = await import("@/lib/deleteUndo");
      showUndoDeleteToast(
        { id: listId, type: "list" },
        () => loadLists(),
      );
      loadLists();
    } catch (error: any) {
      toast.error(t("library.folder.toast.deleteListError", { message: error.message }));
    }
  };

  // Toggle list selection
  const toggleListSelection = (listId: string) => {
    setSelectedLists(prev => {
      const next = new Set(prev);
      if (next.has(listId)) {
        next.delete(listId);
      } else {
        next.add(listId);
      }
      return next;
    });
  };

  // Select/deselect all
  const toggleSelectAll = () => {
    if (selectedLists.size === lists.length) {
      setSelectedLists(new Set());
    } else {
      setSelectedLists(new Set(lists.map(l => l.id)));
    }
  };

  // Bulk delete
  const handleBulkDelete = async () => {
    if (selectedLists.size === 0) return;
    if (isBulkDeleting) return;

    setIsBulkDeleting(true);
    try {
      if (isDesktopLocalRuntime() && userId) {
        const ids = Array.from(selectedLists);
        await deleteLocalLists(userId, ids);
        setSelectedLists(new Set());
        setSelectionMode(false);
        setShowBulkDeleteDialog(false);
        await loadLists();
        toast.success(t("library.folder.toast.deleteSuccess", { defaultValue: "Listas excluídas" }));
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const ids = Array.from(selectedLists);
      const CHUNK = 100;
      const totalChunks = Math.ceil(ids.length / CHUNK);
      let totalLists = 0;
      let totalCards = 0;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunkIndex = Math.floor(i / CHUNK) + 1;
        const chunk = ids.slice(i, i + CHUNK);
        const { data, error } = await supabase.rpc("bulk_soft_delete_lists" as any, {
          p_list_ids: chunk,
          p_user_id: session.user.id,
        } as any);
        if (error) throw error;
        const result = (data ?? {}) as { deleted_lists_count?: number; deleted_cards_count?: number };
        totalLists += result.deleted_lists_count ?? 0;
        totalCards += result.deleted_cards_count ?? 0;
        if (chunkIndex < totalChunks) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      const { showBulkUndoDeleteToast } = await import("@/lib/deleteUndo");
      const undoItems = ids.map((id) => ({ id, type: "list" as const }));
      showBulkUndoDeleteToast(undoItems, () => loadLists());
      if (totalCards) {
        toast.message(
          `📋 ${totalLists} lista(s) (${totalCards} cards) enviadas para a lixeira.`,
        );
      }
      setSelectedLists(new Set());
      setSelectionMode(false);
      setShowBulkDeleteDialog(false);
      loadLists();
    } catch (error: any) {
      toast.error(t("library.folder.toast.deleteError", { message: error?.message || "" }));
    } finally {
      setIsBulkDeleting(false);
    }
  };

  // Copy all vocabulary terms from all lists in this folder
  const handleCopyVocabulary = async () => {
    try {
      // Fetch all flashcards from all lists in this folder
      const flashcards = isDesktopLocalRuntime() && userId
        ? (await Promise.all(lists.map((list) => listLocalFlashcards(userId, list.id)))).flat()
        : (await supabase
          .from("flashcards")
          .select("term, list_id")
          .in("list_id", lists.map(l => l.id))).data;
      
      if (!flashcards || flashcards.length === 0) {
        toast.error(t("library.folder.toast.noTerms"));
        return;
      }
      
      // Get unique terms
      const uniqueTerms = [...new Set(flashcards.map(f => f.term))];
      const vocabulary = uniqueTerms.join(", ");
      
      await navigator.clipboard.writeText(vocabulary);
      toast.success(t("library.folder.toast.termsCopied", { count: uniqueTerms.length }));
    } catch (error: any) {
      toast.error(t("library.folder.toast.copyError", { message: error.message }));
    }
  };

  // Copy pre-formatted AI prompt for story generation
  const handleCopyAIPrompt = async () => {
    try {
      // Fetch all flashcards from all lists in this folder
      const flashcards = isDesktopLocalRuntime() && userId
        ? (await Promise.all(lists.map((list) => listLocalFlashcards(userId, list.id)))).flat()
        : (await supabase
          .from("flashcards")
          .select("term, list_id")
          .in("list_id", lists.map(l => l.id))).data;
      
      if (!flashcards || flashcards.length === 0) {
        toast.error(t("library.folder.toast.noTerms"));
        return;
      }
      
      // Get unique terms
      const uniqueTerms = [...new Set(flashcards.map(f => f.term))];
      const vocabulary = uniqueTerms.join(", ");
      
      // Detect language from folder settings
      const langLabel = folder?.lang_a === "en" ? "Inglês" 
        : folder?.lang_a === "pt" ? "Português"
        : folder?.lang_a === "es" ? "Espanhol"
        : folder?.lang_a || "Inglês";
      
      const prompt = `Crie uma história curta em ${langLabel} usando as seguintes palavras: ${vocabulary}. O texto deve ser adequado para nível iniciante.`;
      
      await navigator.clipboard.writeText(prompt);
      toast.success(t("library.folder.toast.promptCopied"));
    } catch (error: any) {
      toast.error(t("library.folder.toast.copyError", { message: error.message }));
    }
  };

  const [listSearch, setListSearch] = useStepState("folder-list-search", "");
  const [listViewMode, setListViewMode] = useState<LibraryViewMode>(() =>
    readViewMode(getBrowserStorage(), LISTS_VIEW_MODE_KEY, "list"),
  );
  const [listLocalOrder, setListLocalOrder] = useState<string[]>(() => readListOrder(getBrowserStorage(), id ?? ""));
  const [listOrdering, setListOrdering] = useState(false);
  useEffect(() => {
    setListLocalOrder(readListOrder(getBrowserStorage(), id ?? ""));
  }, [id]);
  const handleListViewModeChange = (mode: LibraryViewMode) => {
    setListViewMode(mode);
    persistViewMode(getBrowserStorage(), LISTS_VIEW_MODE_KEY, mode);
  };
  const orderedLists = useMemo(
    () => sortListsWithLocalOrder(lists, listFavorites, listLocalOrder),
    [listFavorites, listLocalOrder, lists],
  );
  const sortedLists = useMemo(() => {
    const sorted = orderedLists;
    if (!listSearch.trim()) return sorted;
    const q = listSearch.toLowerCase();
    return sorted.filter((l) => l.title.toLowerCase().includes(q));
  }, [listSearch, orderedLists]);
  const getListOrderGroup = (listId: string) => {
    const isFavorite = listFavorites.includes(listId);
    return orderedLists.filter((list) => listFavorites.includes(list.id) === isFavorite).map((list) => list.id);
  };
  const moveList = (listId: string, direction: -1 | 1) => {
    const nextOrder = moveResourceWithinFavoriteGroups(lists, listFavorites, listLocalOrder, listId, direction);
    setListLocalOrder(nextOrder);
    if (id) persistListOrder(getBrowserStorage(), id, nextOrder);
  };

  if (!folder) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">{t("library.folder.loading")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ape-content-safe-bottom min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
      <div className="container mx-auto px-4 py-5 sm:py-8">
        <div className={personal ? "mb-4" : "mb-8"}>
          <Button
            variant="ghost"
            size={personal ? "sm" : "default"}
            onClick={() => runSafeBack(navigate, isPublicPortal ? "/portal" : "/folders")}
            className={personal ? "mb-1 -ml-3 w-auto text-muted-foreground" : "mb-4"}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>
          
          <div className={personal ? "flex items-start justify-between gap-3" : undefined}>
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            {isEditingTitle ? (
              <div className="flex items-center gap-2 flex-1">
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="text-2xl font-bold h-12"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle();
                    if (e.key === 'Escape') setIsEditingTitle(false);
                  }}
                />
                <Button onClick={handleSaveTitle} disabled={isSavingTitle} size="sm">
                  {isSavingTitle ? "..." : "Salvar"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setIsEditingTitle(false)}>
                  Cancelar
                </Button>
              </div>
            ) : (
              <>
                <h1 className="min-w-0 break-words text-2xl font-bold sm:text-3xl">{folder.title}</h1>
                {EDITION_FEATURES.webSurfaces && <ReferenceIdControl entityLabel="pasta" referenceId={folder.reference_id} />}
                {canEdit && !personal && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setEditTitle(folder.title);
                      setIsEditingTitle(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </>
            )}
          </div>
          {personal && canEdit && !isEditingTitle && (
            <div className="flex shrink-0 items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="icon" aria-label="Mais ações da pasta" title="Mais ações da pasta">
                    <MoreHorizontal className="h-5 w-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {EDITION_FEATURES.media && isLocalAppRuntime() && id ? <DropdownMenuItem onSelect={() => setImageBankOpen(true)}>
                    <Images className="mr-2 h-4 w-4" />
                    Banco de imagens da pasta
                  </DropdownMenuItem> : null}
                  <DropdownMenuItem onSelect={() => { setEditTitle(folder.title); setIsEditingTitle(true); }}>
                    <Pencil className="mr-2 h-4 w-4" />
                    Renomear
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleOpenFolderSettings}>
                    <Settings className="mr-2 h-4 w-4" />
                    Idiomas
                  </DropdownMenuItem>
                  {EDITION_FEATURES.advancedStudy && isOwner && !isSystemFolder && !isClassContext && id && (
                    <DropdownMenuItem onSelect={() => setEmbeddedCreateOpen(true)}>
                      <Layers className="mr-2 h-4 w-4" />
                      Lista combinada
                    </DropdownMenuItem>
                  )}
                  {lists.length > 0 && (
                    <DropdownMenuItem onSelect={() => { setSelectionMode(true); setSelectedLists(new Set()); }}>
                      <CheckSquare className="mr-2 h-4 w-4" />
                      Selecionar
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setExportRequest((request) => request + 1)}>
                    <FileText className="mr-2 h-4 w-4" />
                    Exportar todos os flashcards
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" className="hidden sm:inline-flex" onClick={() => { handleOpenNewListDialog(); setDialogOpen(true); }}>
                <ListPlus className="mr-1.5 h-4 w-4" />
                Nova lista
              </Button>
            </div>
          )}
          </div>
          {personal && (
            <p className="mt-1 text-sm text-muted-foreground">
              {folderMaterialLabel(lists.length, lists.reduce((total, list) => {
                const counts = studyCounts?.get(list.id);
                return { cards: total.cards + (list.card_count || 0), rules: total.rules + (counts?.rules ?? 0), sentences: total.sentences + (counts?.sentences ?? 0) };
              }, { cards: 0, rules: 0, sentences: 0 }))}
            </p>
          )}
          {personal && canEdit && (
            <Button type="button" className="mt-3 sm:hidden" onClick={() => { handleOpenNewListDialog(); setDialogOpen(true); }}>
              <ListPlus className="mr-1.5 h-4 w-4" />
              Nova lista
            </Button>
          )}
          {personal && id && <FolderExportDialog sources={[{ id }]} openFromMenu={exportRequest} />}
          {folder.description && (
            <p className="text-muted-foreground mt-2">{folder.description}</p>
          )}
          {isSystemFolder && (
            <p className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
              Coleção automática somente leitura. Use a tela correspondente para estudar ou remover itens.
            </p>
          )}
        </div>

        <Tabs defaultValue="lists" className="w-full">
          {(EDITION_FEATURES.explanations || !isDesktopLocalRuntime()) && <TabsList className="mb-6">
            <TabsTrigger value="lists">{t("library.folder.lists")}</TabsTrigger>
            {EDITION_FEATURES.explanations && <TabsTrigger value="texto">
              <BookOpen className="mr-1.5 h-4 w-4" />
              Texto
            </TabsTrigger>}
            {!isDesktopLocalRuntime() && <TabsTrigger value="videos">{t("library.folder.videos")}</TabsTrigger>}
          </TabsList>}

          <TabsContent value="lists">
            {canEdit && (
              <div className={personal ? "hidden" : "ape-action-cluster mb-4 !grid w-full grid-cols-2 gap-2 sm:!flex sm:w-auto sm:flex-wrap"}>
                {/* Folder language settings button */}
                <Button variant="outline" size="sm" className="min-h-11 w-full min-w-0 justify-center sm:w-auto" onClick={handleOpenFolderSettings}>
                  <Settings className="mr-1.5 h-4 w-4" />
                  Idiomas
                </Button>

                {EDITION_FEATURES.advancedStudy && isOwner && !isSystemFolder && !isClassContext && id && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 w-full min-w-0 justify-center sm:w-auto"
                      data-testid="embedded-list-create-trigger"
                      onClick={() => setEmbeddedCreateOpen(true)}
                    >
                      <Layers className="mr-1.5 h-4 w-4" />
                      Lista combinada
                    </Button>
                    <EmbeddedListCreateDialog
                      folderId={id}
                      sourceLists={lists.map((list) => ({
                        id: list.id,
                        title: list.title,
                        card_count: list.card_count,
                        is_embedded: list.is_embedded,
                      }))}
                      open={embeddedCreateOpen}
                      onOpenChange={setEmbeddedCreateOpen}
                      onCreated={() => loadLists()}
                    />
                    {managingEmbeddedList && (
                      <EmbeddedListManageDialog
                        listId={managingEmbeddedList.id}
                        listTitle={managingEmbeddedList.title}
                        folderLists={lists.map((list) => ({
                          id: list.id,
                          title: list.title,
                          card_count: list.card_count,
                          is_embedded: list.is_embedded,
                        }))}
                        open={Boolean(managingEmbeddedList)}
                        onOpenChange={(next) => {
                          if (!next) setManagingEmbeddedList(null);
                        }}
                        onChanged={() => loadLists()}
                      />
                    )}
                  </>
                )}


                
                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="min-h-11 w-full min-w-0 justify-center sm:w-auto" onClick={handleOpenNewListDialog}>
                      <ListPlus className="mr-1.5 h-4 w-4" />
                      Nova Lista
                    </Button>
                  </DialogTrigger>
                   <DialogContent className="max-w-lg max-h-[min(90dvh,calc(100svh-1rem))] min-h-0 flex flex-col overflow-hidden ape-overlay-scroll">
                    <DialogHeader>
                      <DialogTitle>{t("library.folder.createList")}</DialogTitle>
                      <DialogDescription>
                        A lista será criada e você será redirecionado automaticamente para editá-la.
                      </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateList} className="flex flex-col min-h-0 flex-1">
                      <div className="flex-1 min-h-0 overflow-y-auto pr-1 -mr-1">
                        <div className="space-y-4 py-2 pb-4">
                          <div className="space-y-2">
                            <Label htmlFor="title">{t("library.folder.titleLabel")}</Label>
                            <Input
                              id="title"
                              value={newList.title}
                              onChange={(e) => setNewList({ ...newList, title: e.target.value })}
                              placeholder={t("library.folder.titlePlaceholder")}
                              required
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="description">{t("library.folder.descriptionOptional")}</Label>
                            <Textarea
                              id="description"
                              value={newList.description}
                              onChange={(e) => setNewList({ ...newList, description: e.target.value })}
                              placeholder={t("library.folder.descriptionPlaceholder")}
                              rows={3}
                            />
                          </div>
                          
                          {/* Study Type Selector */}
                          <ListStudyTypeSelector
                            value={newListStudySettings}
                            onChange={setNewListStudySettings}
                          />
                        </div>
                      </div>
                      <DialogFooter className="mt-2 flex-shrink-0 border-t pt-2 pb-[max(.75rem,env(safe-area-inset-bottom,0px))]">
                        <Button type="submit" className="min-h-11 w-full touch-manipulation sm:w-auto">{t("library.folder.createListAction")}</Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>

                {!isDesktopLocalRuntime() && <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="secondary" size="sm" className="min-h-11 w-full min-w-0 justify-center sm:w-auto">
                      <Share2 className="mr-1.5 h-4 w-4" />
                      Compartilhar
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t("library.folder.share")}</DialogTitle>
                      <DialogDescription>
                        Torne esta pasta e todo o seu conteúdo visível para seus alunos no Portal do Aluno.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                      <p className="text-sm text-muted-foreground">
                        A pasta será compartilhada com a turma. As listas e flashcards dentro dela também serão compartilhados.
                      </p>
                      <div className="flex items-start gap-2 p-3 bg-primary/5 rounded-lg">
                        <Checkbox
                          id="allow-public"
                          checked={allowPublicPortal}
                          onCheckedChange={(c) => setAllowPublicPortal(Boolean(c))}
                        />
                        <div className="flex-1">
                          <Label htmlFor="allow-public" className="font-semibold cursor-pointer">
                            Permitir acesso sem login no Portal do Aluno
                          </Label>
                          <p className="text-xs text-muted-foreground mt-1">
                            Os alunos poderão acessar o conteúdo em /portal sem precisar fazer login
                          </p>
                        </div>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button onClick={handleShareFolder} disabled={sharing}>
                        {sharing ? "Compartilhando..." : "Compartilhar"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>}

                {/* Selection Mode Toggle */}
                {lists.length > 0 && (
                  <Button 
                    variant={selectionMode ? "default" : "outline"} 
                    size="sm"
                    className="min-h-11 w-full min-w-0 justify-center sm:w-auto"
                    onClick={() => {
                      setSelectionMode(!selectionMode);
                      setSelectedLists(new Set());
                    }}
                  >
                    {selectionMode ? (
                      <>
                        <X className="mr-1.5 h-4 w-4" />
                        Cancelar
                      </>
                    ) : (
                      <>
                        <CheckSquare className="mr-1.5 h-4 w-4" />
                        Selecionar
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}

            {/* Selection Actions Bar */}
            {selectionMode && (personal || selectedLists.size > 0) && (
              <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 p-4 bg-background/95 backdrop-blur border-t z-50 md:relative md:bottom-auto md:mb-4 md:p-3 md:rounded-lg md:border">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={toggleSelectAll}>
                      {selectedLists.size === lists.length ? (
                        <>
                          <Square className="mr-1.5 h-4 w-4" />
                          Desmarcar
                        </>
                      ) : (
                        <>
                          <CheckSquare className="mr-1.5 h-4 w-4" />
                          Todos
                        </>
                      )}
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      {selectedLists.size} selecionado(s)
                    </span>
                  </div>
                  {personal && (
                    <Button variant="ghost" size="sm" className="ml-auto w-auto" onClick={() => { setSelectionMode(false); setSelectedLists(new Set()); }}>
                      <X className="mr-1.5 h-4 w-4" />
                      Cancelar
                    </Button>
                  )}
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={selectedLists.size === 0}
                    onClick={() => setShowBulkDeleteDialog(true)}
                  >
                    <Trash2 className="mr-1.5 h-4 w-4" />
                    Apagar ({selectedLists.size})
                  </Button>
                </div>
              </div>
            )}

            {/* Search and view mode */}
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              {lists.length > 3 && (
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder={t("library.folder.searchList")}
                    className="pl-9 h-10"
                  />
                </div>
              )}
              <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
                <div className="inline-flex min-h-11 rounded-lg border bg-muted/30 p-1" aria-label="Modo de visualização das listas">
                <Button
                  type="button"
                  variant={listViewMode === "list" ? "secondary" : "ghost"}
                  size="sm"
                  className="min-h-9 gap-1.5 px-3"
                  aria-label="Visualizar listas em lista"
                  aria-pressed={listViewMode === "list"}
                  onClick={() => handleListViewModeChange("list")}
                >
                  <List className="h-4 w-4" />
                  <span className={personal ? "sr-only" : "sr-only sm:not-sr-only"}>Lista</span>
                </Button>
                <Button
                  type="button"
                  variant={listViewMode === "grid" ? "secondary" : "ghost"}
                  size="sm"
                  className="min-h-9 gap-1.5 px-3"
                  aria-label="Visualizar listas em grade"
                  aria-pressed={listViewMode === "grid"}
                  onClick={() => handleListViewModeChange("grid")}
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span className={personal ? "sr-only" : "sr-only sm:not-sr-only"}>Grade</span>
                </Button>
                </div>
                <Button
                  type="button"
                  variant={listOrdering ? "secondary" : "outline"}
                  size="sm"
                  className="min-h-11 min-w-0 flex-1 gap-1.5 sm:flex-none"
                  aria-label="Ordenar listas nesta pasta"
                  aria-pressed={listOrdering}
                  onClick={() => setListOrdering((value) => !value)}
                >
                  <ArrowUpDown className="h-4 w-4" />
                  <span>{listOrdering ? "Ordenar nesta pasta" : "Ordenar"}</span>
                </Button>
              </div>
            </div>

            {loading ? (
              <p className="text-center text-sm text-muted-foreground py-4">{t("common.loading")}</p>
            ) : lists.length === 0 ? (
              <Card className="text-center p-8">
                <CardHeader>
                  <CardTitle className="text-lg">{t("library.folder.noLists")}</CardTitle>
                  <CardDescription className="text-sm">
                    {canEdit
                      ? "Crie sua primeira lista de flashcards"
                      : "Esta pasta ainda não possui listas"}
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : listViewMode === "grid" ? (
              <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${selectionMode && selectedLists.size > 0 ? 'pb-24 md:pb-0' : ''}`}>
                {sortedLists.map((list) => {
                  const isSelected = selectedLists.has(list.id);
                  const isFavorite = listFavorites.includes(list.id);
                  const isAttention = attentionListIds.includes(list.id);
                  const orderGroup = getListOrderGroup(list.id);
                  const orderIndex = orderGroup.indexOf(list.id);
                  return (
                    <Card
                      key={list.id}
                      role="button"
                      tabIndex={0}
                      data-band={stickerToneFor(list.id)}
                      aria-label={`Abrir lista ${list.title}`}
                      onClick={() => {
                        if (selectionMode) toggleListSelection(list.id);
                        else navigate(getFolderListGamesPath(list.id, isPublicPortal));
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          if (selectionMode) toggleListSelection(list.id);
                          else navigate(getFolderListGamesPath(list.id, isPublicPortal));
                        }
                      }}
                      className={`group relative min-w-0 cursor-pointer transition-all duration-200 active:scale-[0.98] ${isSelected ? 'ring-2 ring-primary' : ''} ${isAttention ? 'border-red-500/60 bg-red-500/10 md:hover:border-red-500/70 md:hover:bg-red-500/15' : 'md:hover:border-primary/30 md:hover:bg-primary/5'}`}
                    >
                      <CardContent className="flex items-center gap-3 p-3">
                          {selectionMode ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-11 w-11 shrink-0"
                              aria-label={`${isSelected ? "Desmarcar" : "Marcar"} lista ${list.title}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleListSelection(list.id);
                              }}
                            >
                              {isSelected ? <CheckSquare className="h-5 w-5 text-primary" /> : <Square className="h-5 w-5 text-muted-foreground" />}
                            </Button>
                          ) : (
                            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl ${isAttention ? 'bg-red-500/15' : 'bg-secondary/20'}`} aria-hidden="true">
                              {resolveListEmoji(list.emoji)}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <ScrollingTitle
                              text={list.title}
                              className="text-sm font-semibold leading-tight"
                              focusable={false}
                            />
                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className={`text-xs ${isAttention ? 'text-red-600/80 dark:text-red-300/80' : 'text-muted-foreground'}`}>
                                {materialLabel({ cards: list.card_count || 0, ...(personal ? studyCounts?.get(list.id) : undefined) })}
                              </span>
                              {list.is_embedded && (
                                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                  🔗 Combinada{list.source_count ? ` • ${list.source_count} ${list.source_count === 1 ? "fonte" : "fontes"}` : ""}
                                </span>
                              )}
                              {list.reference_id && <span className="truncate font-mono text-[11px] text-muted-foreground/80">{list.reference_id}</span>}
                              {isFavorite && <span className="rounded-full bg-yellow-500/15 px-2 py-0.5 text-[10px] font-semibold text-yellow-600 dark:text-yellow-400">Favorita</span>}
                              {isAttention && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">Revisar</span>}

                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                          {listOrdering && !selectionMode && (
                            <div className="flex shrink-0 items-center gap-1" aria-label={`Ordenar lista ${list.title}`}>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-11 w-11 rounded-xl"
                                aria-label={`Mover ${list.title} para cima`}
                                disabled={orderIndex === 0}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveList(list.id, -1);
                                }}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-11 w-11 rounded-xl"
                                aria-label={`Mover ${list.title} para baixo`}
                                disabled={orderIndex === orderGroup.length - 1}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveList(list.id, 1);
                                }}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                            </div>
                          )}
                          {!selectionMode && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-11 w-11 shrink-0 rounded-xl"
                                  aria-label={`Ações da lista ${list.title}`}
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  <MoreHorizontal className="h-5 w-5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56" onClick={(event) => event.stopPropagation()}>
                                {userId && !isSystemFolder && (
                                  <>
                                    <DropdownMenuItem onSelect={() => toggleFavorite.mutate({ resourceId: list.id, resourceType: "list", isFavorite })}>
                                      <Star className={`mr-2 h-4 w-4 ${isFavorite ? "fill-current text-yellow-500" : ""}`} />
                                      {isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                                    </DropdownMenuItem>
                                    {EDITION_FEATURES.doubts && <DropdownMenuItem onSelect={() => toggleListAttention.mutate({ listId: list.id, isAttention })}>
                                      <AlertTriangle className={`mr-2 h-4 w-4 ${isAttention ? "text-red-500" : ""}`} />
                                      {isAttention ? "Remover ponto de atenção" : "Adicionar ponto de atenção"}
                                    </DropdownMenuItem>}
                                  </>
                                )}
                                {canEdit && (
                                  <>
                                    <DropdownMenuSeparator />
                                    {isOwner && !isSystemFolder && !isDesktopLocalRuntime() && (
                                      <DropdownMenuItem onSelect={() => openListEmojiDialog(list)}>
                                        <span className="mr-2 w-5 text-center text-lg" aria-hidden>{resolveListEmoji(list.emoji)}</span>
                                        Emoji da lista
                                      </DropdownMenuItem>
                                    )}
                                    {list.is_embedded && isOwner && (
                                      <DropdownMenuItem
                                        data-testid="embedded-list-manage-action"
                                        onSelect={() => setManagingEmbeddedList(list)}
                                      >
                                        <Layers className="mr-2 h-4 w-4" />
                                        Gerenciar cards incorporados
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                      data-testid="list-open-editor-action"
                                      onSelect={() => handleOpenListEditor(list)}
                                    >
                                      <Pencil className="mr-2 h-4 w-4" />
                                      Editar lista
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      data-testid="list-rename-action"
                                      onSelect={() => handleRenameList(list)}
                                    >
                                      <Type className="mr-2 h-4 w-4" />
                                      Renomear / propriedades
                                    </DropdownMenuItem>

                                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setListToDelete(list)}>
                                      <Trash2 className="mr-2 h-4 w-4" />
                                      Excluir lista
                                    </DropdownMenuItem>
                                  </>
                                )}

                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                          </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className={`${personal ? "grid-adaptive overflow-hidden rounded-[14px] border border-border bg-card [--grid-min:34rem]" : "space-y-2"} ${selectionMode && selectedLists.size > 0 ? 'pb-24 md:pb-0' : ''}`}>
                {sortedLists.map((list) => {
                  const isSelected = selectedLists.has(list.id);
                  const isFavorite = listFavorites.includes(list.id);
                  const isAttention = attentionListIds.includes(list.id);
                  const orderGroup = getListOrderGroup(list.id);
                  const orderIndex = orderGroup.indexOf(list.id);
                  return (
                    <div
                      key={list.id}
                      onClick={() => {
                        if (selectionMode) {
                          toggleListSelection(list.id);
                        } else if (personal) {
                          // A list with rules opens the choice of how to study it; a list of cards opens the list.
                          if ((ruleCounts?.get(list.id) ?? 0) > 0) navigate(`/list/${list.id}/games`);
                          else handleOpenListEditor(list);
                        } else {
                          navigate(getFolderListGamesPath(list.id, isPublicPortal));
                        }
                      }}
                      className={`w-full text-left cursor-pointer ${personal ? "-mb-px -mr-px border-b border-r border-border" : ""} ${isSelected ? 'ring-2 ring-primary rounded-lg' : ''}`}
                    >
                      <Card
                        className={personal
                          ? "rounded-none border-0 bg-transparent hover:bg-muted"
                          : `transition-all duration-200 md:hover:shadow-md active:scale-[0.98] ${
                          isAttention
                            ? 'border-red-500/60 bg-red-500/10 md:hover:border-red-500/70 md:hover:bg-red-500/15'
                            : 'md:hover:bg-primary/5 md:hover:border-primary/30'
                        }`}
                      >
                        <CardContent className={personal ? "flex min-h-16 min-w-0 items-center gap-3 py-2 pl-4 pr-2" : "flex min-w-0 items-start gap-3 p-3 sm:items-center"}>
                          {listOrdering && !selectionMode && (
                            <div className="flex shrink-0 items-center gap-1" aria-label={`Ordenar lista ${list.title}`}>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-11 w-11 rounded-xl"
                                aria-label={`Mover ${list.title} para cima`}
                                disabled={orderIndex === 0}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveList(list.id, -1);
                                }}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-11 w-11 rounded-xl"
                                aria-label={`Mover ${list.title} para baixo`}
                                disabled={orderIndex === orderGroup.length - 1}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveList(list.id, 1);
                                }}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                            </div>
                          )}
                          {/* Selection checkbox */}
                          {selectionMode && (
                            <div 
                              className="shrink-0" 
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleListSelection(list.id);
                              }}
                            >
                              {isSelected ? (
                                <CheckSquare className="h-5 w-5 text-primary" />
                              ) : (
                                <Square className="h-5 w-5 text-muted-foreground" />
                              )}
                            </div>
                          )}
                          
                          {!selectionMode && !personal && (
                            <div className={`shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-lg ${isAttention ? 'bg-red-500/15' : 'bg-primary/10'}`} aria-hidden="true">
                              {resolveListEmoji(list.emoji)}
                            </div>
                          )}
                          
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <ScrollingTitle
                                text={list.title}
                                className="font-semibold text-sm leading-tight"
                                mobileBehavior="wrap"
                                mobileLines={2}
                                focusable={false}
                              />
                              {isFavorite && !personal && (
                                <span className="shrink-0 rounded-full bg-yellow-500/15 px-2 py-0.5 text-[10px] font-semibold text-yellow-600 dark:text-yellow-400">
                                  Favorita
                                </span>
                              )}
                              {isAttention && (
                                <span className={personal ? "shrink-0 rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-bold text-destructive" : "shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400"}>
                                  Revisar
                                </span>
                              )}
                            </div>
                            <p className={`text-xs leading-tight mt-0.5 ${isAttention && !personal ? 'text-red-600/80 dark:text-red-300/80' : 'text-muted-foreground'}`}>
                              {materialLabel({ cards: list.card_count || 0, ...(personal ? studyCounts?.get(list.id) : undefined) })}
                              {list.is_embedded ? ` • 🔗 Combinada${list.source_count ? ` • ${list.source_count} ${list.source_count === 1 ? "fonte" : "fontes"}` : ""}` : ""}
                              {EDITION_FEATURES.webSurfaces && personal && list.reference_id ? ` · ${list.reference_id}` : ""}
                            </p>

                            {!personal && list.reference_id && <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/80">{list.reference_id}</p>}
                          </div>

                          {/* Play button removed - entire row now navigates to games */}

                          {personal && !selectionMode && (
                            <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="hidden w-auto sm:inline-flex"
                                aria-label={`Estudar ${list.title}`}
                                onClick={() => navigate(getFolderListGamesPath(list.id, isPublicPortal))}
                              >
                                <Play className="mr-1.5 h-4 w-4" />
                                Estudar
                              </Button>
                              {userId && !isSystemFolder && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className={`h-9 w-9 ${isFavorite ? "text-warning" : "text-muted-foreground"}`}
                                  aria-label={isFavorite ? `Remover ${list.title} dos favoritos` : `Favoritar ${list.title}`}
                                  aria-pressed={isFavorite}
                                  title={isFavorite ? "Remover dos favoritos" : "Favoritar"}
                                  onClick={() => toggleFavorite.mutate({ resourceId: list.id, resourceType: "list", isFavorite })}
                                >
                                  <Star className={`h-[18px] w-[18px] ${isFavorite ? "fill-current" : ""}`} />
                                </Button>
                              )}
                            </div>
                          )}

                          {!selectionMode && (
                            <div className={personal ? "shrink-0" : "shrink-0 sm:hidden"} onClick={(e) => e.stopPropagation()}>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className={personal ? "h-9 w-9 shrink-0" : "h-11 w-11 shrink-0 rounded-xl"}
                                    aria-label={`Ações da lista ${list.title}`}
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                    <MoreHorizontal className="h-5 w-5" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-60" onClick={(event) => event.stopPropagation()}>
                                  {personal && (
                                    <DropdownMenuItem className="sm:hidden" onSelect={() => navigate(getFolderListGamesPath(list.id, isPublicPortal))}>
                                      <Play className="mr-2 h-4 w-4" />
                                      Estudar
                                    </DropdownMenuItem>
                                  )}
                                  {userId && !isSystemFolder && (
                                    <>
                                      {!personal && <DropdownMenuItem onSelect={() => toggleFavorite.mutate({ resourceId: list.id, resourceType: "list", isFavorite })}>
                                        <Star className={`mr-2 h-4 w-4 ${isFavorite ? "fill-current text-yellow-500" : ""}`} />
                                        {isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                                      </DropdownMenuItem>}
                                      {EDITION_FEATURES.doubts && <DropdownMenuItem onSelect={() => toggleListAttention.mutate({ listId: list.id, isAttention })}>
                                        <AlertTriangle className={`mr-2 h-4 w-4 ${isAttention ? "text-red-500" : ""}`} />
                                        {isAttention ? "Remover ponto de atenção" : "Adicionar ponto de atenção"}
                                      </DropdownMenuItem>}
                                    </>
                                  )}
                                  {list.is_embedded && isOwner && (
                                    <DropdownMenuItem onSelect={() => setManagingEmbeddedList(list)}>
                                      <Layers className="mr-2 h-4 w-4" />
                                      Gerenciar cards incorporados
                                    </DropdownMenuItem>
                                  )}
                                  {canEdit && (
                                    <>
                                      <DropdownMenuSeparator />
                                      {isOwner && !isSystemFolder && !isDesktopLocalRuntime() && (
                                        <DropdownMenuItem onSelect={() => openListEmojiDialog(list)}>
                                          <span className="mr-2 w-5 text-center text-lg" aria-hidden>{resolveListEmoji(list.emoji)}</span>
                                          Emoji da lista
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        data-testid="list-open-editor-action-row"
                                        onSelect={() => handleOpenListEditor(list)}
                                      >
                                        <Pencil className="mr-2 h-4 w-4" />
                                        Editar lista
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        data-testid="list-rename-action-row"
                                        onSelect={() => handleRenameList(list)}
                                      >
                                        <Type className="mr-2 h-4 w-4" />
                                        Renomear / propriedades
                                      </DropdownMenuItem>

                                      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setListToDelete(list)}>
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Excluir lista
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          )}

                          {!selectionMode && !personal && (
                            <div className="hidden shrink-0 gap-1 sm:flex" onClick={(e) => e.stopPropagation()}>
                              {userId && !isSystemFolder && (
                                <ListMarkerButtons
                                  isFavorite={isFavorite}
                                  isAttention={isAttention}
                                  onToggleFavorite={() => toggleFavorite.mutate({
                                    resourceId: list.id,
                                    resourceType: "list",
                                    isFavorite,
                                  })}
                                  onToggleAttention={() => toggleListAttention.mutate({
                                    listId: list.id,
                                    isAttention,
                                  })}
                                />
                              )}
                              {list.is_embedded && isOwner && (
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 md:hover:bg-primary/10 md:hover:text-primary"
                                        data-testid="embedded-list-manage-action-row"
                                        aria-label={`Gerenciar cards incorporados de ${list.title}`}
                                        title="Gerenciar cards incorporados"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setManagingEmbeddedList(list);
                                        }}
                                      >
                                        <Layers className="h-3.5 w-3.5" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Gerenciar cards incorporados</TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              )}
                              {canEdit && (
                                <>
                                  {isOwner && !isSystemFolder && (
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-lg md:hover:bg-primary/10"
                                            aria-label={`Alterar emoji de ${list.title}`}
                                            title="Emoji da lista"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openListEmojiDialog(list);
                                            }}
                                          >
                                            <span aria-hidden>{resolveListEmoji(list.emoji)}</span>
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>Emoji da lista</TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  )}

                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 md:hover:bg-primary/10 md:hover:text-primary"
                                          data-testid="list-open-editor-icon"
                                          aria-label={`Editar lista ${list.title}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleOpenListEditor(list);
                                          }}
                                        >

                                          <Pencil className="h-3 w-3" />
                                        </Button>
                                      </TooltipTrigger>
                                      <TooltipContent>{t("library.folder.editList")}</TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                  <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8"
                                      >
                                        <Trash2 className="h-3 w-3 text-destructive" />
                                      </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                                      <AlertDialogHeader>
                                        <AlertDialogTitle>{t("library.folder.deleteList")}</AlertDialogTitle>
                                        <AlertDialogDescription>
                                          Esta ação não pode ser desfeita. Todos os flashcards desta lista também serão excluídos.
                                        </AlertDialogDescription>
                                      </AlertDialogHeader>
                                      <AlertDialogFooter>
                                        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                                        <AlertDialogAction onClick={() => handleDeleteList(list.id)}>
                                          Excluir
                                        </AlertDialogAction>
                                      </AlertDialogFooter>
                                    </AlertDialogContent>
                                  </AlertDialog>
                                </>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* TEXT TAB */}
          {EDITION_FEATURES.explanations && <TabsContent value="texto">
            {textLoading ? (
              <Card className="p-8 text-center">
                <p className="text-muted-foreground">{t("common.loading")}</p>
              </Card>
            ) : isEditingText ? (
              // EDIT MODE
              <Card className="p-4 space-y-4">
                {isClassContext && canEdit && (
                  <div className="flex items-center gap-2 p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-700 dark:text-amber-400 text-sm">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Esta alteração afetará todos os alunos da turma.
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="text-title">{t("library.folder.titleLabel")}</Label>
                  <Input
                    id="text-title"
                    value={editTextTitle}
                    onChange={(e) => setEditTextTitle(e.target.value)}
                    placeholder={t("library.folder.textTitlePlaceholder")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="text-content">{t("library.folder.contentLabel")}</Label>
                  <Textarea
                    id="text-content"
                    value={editTextContent}
                    onChange={(e) => setEditTextContent(e.target.value)}
                    placeholder={t("library.folder.textPlaceholder")}
                    className="min-h-[300px] font-mono text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    onClick={() => {
                      saveText({ title: editTextTitle || "Texto", content: editTextContent });
                      setIsEditingText(false);
                    }}
                    disabled={isSavingText}
                  >
                    {isSavingText ? "Salvando..." : "Salvar"}
                  </Button>
                  <Button variant="outline" onClick={() => setIsEditingText(false)}>
                    Cancelar
                  </Button>
                </div>
              </Card>
            ) : folderText?.content ? (
              // VIEW MODE with content
              <Card className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-lg">{folderText.title || "Texto"}</h3>
                  {canEdit && (
                    <div className="flex gap-2">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                // Collect all unique terms from lists
                                const allTerms = lists.flatMap(list => list.title);
                                // This will get terms from flashcards via API
                                handleCopyVocabulary();
                              }}
                            >
                              <Copy className="mr-1.5 h-4 w-4" />
                              Copiar Vocabulário
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t("library.folder.copyTermsHint")}</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditTextTitle(folderText.title || "Texto");
                          setEditTextContent(folderText.content || "");
                          setIsEditingText(true);
                        }}
                      >
                        <Pencil className="mr-1.5 h-4 w-4" />
                        Editar
                      </Button>
                    </div>
                  )}
                </div>
                <TextReader text={folderText.content} fallbackLanguages={[folder?.lang_b, folder?.lang_a]} />
              </Card>
            ) : (
              // EMPTY STATE
              <Card className="p-8 text-center space-y-4">
                <BookOpen className="h-12 w-12 mx-auto text-muted-foreground" />
                <div>
                  <h3 className="font-semibold">{t("library.folder.noTexts")}</h3>
                  <p className="text-sm text-muted-foreground">
                    {canEdit
                      ? "Adicione textos de leitura baseados no vocabulário das listas"
                      : "Esta pasta ainda não possui textos de apoio"}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2 justify-center">
                    <Button
                      onClick={() => {
                        setEditTextTitle("Texto");
                        setEditTextContent("");
                        setIsEditingText(true);
                      }}
                    >
                      <Pencil className="mr-1.5 h-4 w-4" />
                      Criar Texto
                    </Button>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="outline" onClick={handleCopyVocabulary}>
                            <Copy className="mr-1.5 h-4 w-4" />
                            Copiar Vocabulário
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t("library.folder.copyTermsHint")}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="outline" onClick={handleCopyAIPrompt}>
                            <Sparkles className="mr-1.5 h-4 w-4" />
                            Copiar Prompt para IA
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t("library.folder.copyStoryHint")}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                )}
              </Card>
            )}
          </TabsContent>}

          {!isDesktopLocalRuntime() && <TabsContent value="videos">
            <VideoList folderId={id as string} isOwner={!isSystemFolder && isOwner} />
          </TabsContent>}
        </Tabs>

        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent className="max-h-[min(90dvh,calc(100svh-1rem))] min-h-0 flex flex-col overflow-hidden ape-overlay-scroll">
            <DialogHeader>
              <DialogTitle>{t("library.folder.renameList")}</DialogTitle>
              <DialogDescription>
                {t("library.folder.renameListDescription")}
              </DialogDescription>

            </DialogHeader>
            {editingList && (
              <form onSubmit={handleUpdateList} className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 overflow-y-auto space-y-4 py-4 ape-overlay-scroll">
                  <div className="space-y-2">
                    <Label htmlFor="edit-list-title">{t("library.folder.titleLabel")}</Label>
                    <Input
                      id="edit-list-title"
                      value={editingList.title}
                      onChange={(e) => setEditingList({ ...editingList, title: e.target.value })}
                      placeholder={t("library.folder.titlePlaceholder")}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-list-description">{t("library.folder.descriptionOptional")}</Label>
                    <Textarea
                      id="edit-list-description"
                      value={editingList.description || ""}
                      onChange={(e) => setEditingList({ ...editingList, description: e.target.value })}
                      placeholder={t("library.folder.descriptionPlaceholder")}
                    />
                  </div>
                  {EDITION_FEATURES.media && isDesktopLocalRuntime() && userId ? <ListStudyImageEditor listId={editingList.id} /> : null}
                </div>
                <DialogFooter className="border-t pt-2 pb-[max(.75rem,env(safe-area-inset-bottom,0px))]">
                  <Button type="submit" className="min-h-11 touch-manipulation">{t("library.folder.saveChanges")}</Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
        {EDITION_FEATURES.media && isLocalAppRuntime() && canEdit && id ? <ImageBankDialog open={imageBankOpen} onOpenChange={setImageBankOpen} scope={{ kind: "folder", id }} title={`Banco de imagens · ${folder?.title ?? "pasta"}`} /> : null}

        <Dialog
          open={Boolean(emojiListId)}
          onOpenChange={(open) => {
            if (!open && !isSavingListEmoji) setEmojiListId(null);
          }}
        >
          <DialogContent aria-label="Seletor de emoji da lista" className="max-h-[min(90dvh,calc(100svh-1rem))] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Emoji da lista</DialogTitle>
              <DialogDescription>
                Escolha um símbolo para identificar {emojiList?.title ?? "esta lista"} em qualquer dispositivo.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4" role="group" aria-label="Emojis disponíveis para a lista">
              {LIST_EMOJI_CHOICES.map((group) => (
                <div key={group.label} className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
                  <div className="grid grid-cols-6 gap-2 min-[360px]:grid-cols-7 sm:grid-cols-8">
                    {group.emojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl border text-2xl leading-none transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${draftListEmoji.trim() === emoji ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                        aria-label={`Usar emoji ${emoji}`}
                        aria-pressed={draftListEmoji.trim() === emoji}
                        onClick={() => setDraftListEmoji(emoji)}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="list-emoji-custom">Outro emoji</Label>
              <Input
                id="list-emoji-custom"
                value={draftListEmoji}
                onChange={(event) => setDraftListEmoji(event.target.value)}
                placeholder={`Ex.: ${DEFAULT_LIST_EMOJI}`}
                aria-label="Cole qualquer emoji para a lista"
                className="text-2xl"
              />
              <p className="text-xs text-muted-foreground">
                Atual: <span>{emojiList ? resolveListEmoji(emojiList.emoji) : DEFAULT_LIST_EMOJI}</span>
              </p>
            </div>
            <DialogFooter className="sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void saveListEmoji(null)} disabled={isSavingListEmoji}>
                Usar padrão
              </Button>
              <Button type="button" className="min-h-11" onClick={() => void saveListEmoji(draftListEmoji)} disabled={isSavingListEmoji}>
                {isSavingListEmoji ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog open={Boolean(listToDelete)} onOpenChange={(open) => !open && setListToDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("library.folder.deleteList")}</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação não pode ser desfeita. Todos os flashcards desta lista também serão excluídos.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (listToDelete) void handleDeleteList(listToDelete.id);
                  setListToDelete(null);
                }}
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Bulk Delete Confirmation Dialog */}
        <AlertDialog open={showBulkDeleteDialog} onOpenChange={setShowBulkDeleteDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir {selectedLists.size} lista(s)?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação não pode ser desfeita. Todos os flashcards das listas selecionadas também serão excluídos.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isBulkDeleting}>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleBulkDelete}
                disabled={isBulkDeleting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isBulkDeleting ? 'Excluindo...' : `Excluir ${selectedLists.size} lista(s)`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Folder Language Settings Dialog */}
        <Dialog open={folderSettingsOpen} onOpenChange={setFolderSettingsOpen}>
          <DialogContent className="max-w-lg max-h-[min(90dvh,calc(100svh-1rem))] min-h-0 flex flex-col overflow-hidden ape-overlay-scroll">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Idiomas da Pasta
              </DialogTitle>
              <DialogDescription>
                Defina o idioma padrão para novas listas criadas nesta pasta.
              </DialogDescription>
            </DialogHeader>
            <ScrollArea className="min-h-0 flex-1 overflow-y-auto pr-4 ape-overlay-scroll">
              <div className="py-4">
                <ListStudyTypeSelector
                  value={folderSettings}
                  onChange={setFolderSettings}
                />
              </div>
            </ScrollArea>
            <DialogFooter className="border-t pt-2 pb-[max(.75rem,env(safe-area-inset-bottom,0px))]">
              <Button variant="outline" className="min-h-11 touch-manipulation" onClick={() => setFolderSettingsOpen(false)}>
                Cancelar
              </Button>
              <Button className="min-h-11 touch-manipulation" onClick={handleSaveFolderSettings} disabled={isSavingFolderSettings}>
                {isSavingFolderSettings ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default Folder;
