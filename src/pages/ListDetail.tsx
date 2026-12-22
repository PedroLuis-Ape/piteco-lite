import { EDITION_FEATURES } from "@/editions/features";
import { confirmAction } from "@/lib/confirmAction";
import { SemanticText } from "@/features/study/components/SemanticText";
import { stripSemanticMarkup } from "@/lib/semanticText";
import { useState, useMemo, useCallback, memo, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
// Shared lang-label resolver for all language fallbacks
import { getLangLabel, resolveEffectiveListSettings } from "@/features/study/lib/resolveStudySides";
import { useNavigate, useParams } from "react-router-dom";
import { runSafeBack } from "@/lib/safeBackNavigation";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllSupabaseRows } from "@/lib/fetchAllSupabaseRows";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { prefetchListGlossary } from "@/hooks/useListGlossary";
import { Button } from "@/components/ui/button";
import { ScrollingTitle } from "@/components/ui/scrolling-title";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Play, Trash2, Share2, Copy, Pencil, Lightbulb, FolderPlus, Mic, CheckSquare, Square, Download, ArrowLeftRight, MoreHorizontal, MoreVertical, Settings, Search, Layers, Unlink, Upload, Volume2, ListChecks, Images, FileText } from "lucide-react";
import { DownloadOfflineButton } from "@/components/DownloadOfflineButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTTS } from "@/features/study/hooks/useTTS";
import { HintButton } from "@/features/study/components/HintButton";
import { toBCP47 } from "@/features/study/lib/resolveStudySides";
import { isPersonalEdition } from "@/local/personalEdition";
import { isLiteEdition } from "@/editions/edition";
import { firstStudyPath } from "@/features/study/lib/studyLaunchParams";
import { languageNameInPortuguese } from "@/features/study/lib/cardOrientation";
import { CreateFlashcardForm } from "@/components/CreateFlashcardForm";
import { ItemsSection } from "@/features/items/ItemsSection";
import { countStudyItemsByList } from "@/local/itemRepository";
import { useLibraryChangeRevision } from "@/hooks/useLibraryChangeRevision";
import { BulkImportDialog } from "@/components/BulkImportDialog";
import { EditFlashcardDialog } from "@/components/EditFlashcardDialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { FavoriteButton } from "@/features/study/components/FavoriteButton";
import { RedListButton } from "@/features/study/components/RedListButton";
import { useFavorites, useFavoritesCount } from "@/hooks/useFavorites";
import { useRedList } from "@/hooks/useRedList";
import { resolveLegacyFlashcardGroupId } from "@/lib/resolveFlashcardGroupId";
import { useAuthUser } from "@/hooks/useAuthUser";
import {
  invalidateFlashcardDerivedState,
  pruneOrphanFlashcardDerivedState,
} from "@/features/cards/lib/derivedStateInvalidation";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ListStudyTypeSelector, ListStudySettings, listRowToSettings, settingsToDbColumns } from "@/features/study/components/ListStudyTypeSelector";
import { ListGlossaryManager } from "@/features/study/components/ListGlossaryManager";
import { useListGlossary } from "@/hooks/useListGlossary";
import { parseStoredWordHints } from "@/features/study/lib/wordHints";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { pageMount, perfLog } from "@/lib/perfLog";
import { MergeIntoLayersDialog } from "@/features/cards/components/MergeIntoLayersDialog";
import { LayeredCardPreviewDialog } from "@/features/cards/components/LayeredCardPreviewDialog";
import { unmergeLayers } from "@/features/cards/lib/layeredCards";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { ReferenceIdControl } from "@/components/ape/ReferenceIdControl";
import { ImageBankDialog } from "@/features/library/ImageBankDialog";
import { ListStudyPdfManager } from "@/features/library/ListStudyPdfManager";
import {
  createLocalFlashcard,
  deleteLocalFlashcards,
  getLocalFolder,
  getLocalList,
  isDesktopLocalRuntime,
  listLocalFlashcards,
  listLocalFlashcardsPage,
  swapLocalFlashcardsSides,
  updateLocalFlashcard,
  updateLocalFolder,
  updateLocalList,
} from "@/local";

interface ListType {
  id: string;
  reference_id?: string | null;
  title: string;
  description: string | null;
  folder_id: string;
  owner_id: string;
  class_id?: string | null;
  system_kind?: string;
}

interface FolderType {
  id: string;
  reference_id?: string | null;
  title: string;
  visibility: string;
  class_id?: string | null;
}

interface Flashcard {
  id: string;
  term: string;
  translation: string;
  hint?: string | null;
  audio_url: string | null;
  image_url_a?: string | null;
  image_url_b?: string | null;
  word_hints?: unknown;
  parent_card_id?: string | null;
  layer_index?: number | null;
  example_text?: string | null;
  example_translation?: string | null;
  context_tag?: string | null;
  short_explanation?: string | null;
  /** Computed client-side: number of layers a principal card aggregates. */
  __layerCount?: number;
  /** Computed client-side: search matched an internal layer. */
  __layerSearchHit?: boolean;
  __ownSearchText?: string;
  __layerSearchText?: string;
}

const searchableTextForCard = (card: Flashcard) =>
  [
    card.term,
    card.translation,
    card.hint,
    card.example_text,
    card.example_translation,
    card.context_tag,
    card.short_explanation,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();

// ── PERF: Memoized card row to avoid re-render on selection/search ──
/** Lite: "Frente · Inglês", or only the position when the side has no other name. */
const sideLabel = (position: string, name: string, lang: string) => {
  const language = languageNameInPortuguese(lang);
  const shown = language && name === getLangLabel(lang) ? language.charAt(0).toLocaleUpperCase("pt-BR") + language.slice(1) : name;
  return !shown || shown === position ? position : `${position} · ${shown}`;
};

const FlashcardRow = memo(({
  flashcard,
  isSelected,
  canEdit,
  isSystemCollection,
  userId,
  isFavorite,
  isRedListed,
  onToggleSelection,
  onEdit,
  onDelete,
  onUnmerge,
  onViewLayers,
  onPlay,
}: {
  flashcard: Flashcard;
  isSelected: boolean;
  canEdit: boolean;
  isSystemCollection: boolean;
  userId?: string;
  isFavorite: boolean;
  isRedListed: boolean;
  onToggleSelection: (id: string) => void;
  onEdit: (f: Flashcard) => void;
  onDelete: (id: string) => void;
  onUnmerge?: (id: string) => void;
  onViewLayers: (f: Flashcard) => void;
  onPlay?: (text: string) => void;
}) => {
  const { t: tRow } = useTranslation();
  const personal = isPersonalEdition();
  return (
  <Card
    className={`${personal ? "rounded-none border-0 bg-transparent py-2 pl-4 pr-2 hover:bg-muted" : "p-4 sm:p-6"} transition-shadow ${flashcard.__layerCount && flashcard.__layerCount > 0 ? 'cursor-pointer hover:shadow-md hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary' : ''} ${isSelected ? 'ring-2 ring-primary' : ''}`}
    role={flashcard.__layerCount && flashcard.__layerCount > 0 ? "button" : undefined}
    tabIndex={flashcard.__layerCount && flashcard.__layerCount > 0 ? 0 : undefined}
    aria-label={flashcard.__layerCount && flashcard.__layerCount > 0 ? `Ver ${flashcard.__layerCount} camadas do card ${stripSemanticMarkup(flashcard.term)}` : undefined}
    onClick={() => {
      if (flashcard.__layerCount && flashcard.__layerCount > 0) onViewLayers(flashcard);
    }}
    onKeyDown={(event) => {
      if (!flashcard.__layerCount || flashcard.__layerCount <= 0) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onViewLayers(flashcard);
      }
    }}
  >
    <div data-card-row className="flex items-start gap-3">
      {canEdit && (
        <div className="pt-1" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <Checkbox
            aria-label={`Selecionar ${stripSemanticMarkup(flashcard.term)}`}
            checked={isSelected}
            onCheckedChange={() => onToggleSelection(flashcard.id)}
          />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className={personal ? "font-bold break-words" : "font-semibold text-base sm:text-lg mb-1 break-words"}><SemanticText text={flashcard.term} /></p>
        {flashcard.__layerCount && flashcard.__layerCount > 0 ? (
          <p className="text-muted-foreground break-words italic text-sm">
            Card em camadas — {flashcard.__layerCount} significado{flashcard.__layerCount === 1 ? "" : "s"}
          </p>
        ) : (
          <p className={personal ? "text-sm text-muted-foreground break-words" : "text-muted-foreground break-words"}><SemanticText text={flashcard.translation} /></p>
        )}
        {flashcard.__layerCount && flashcard.__layerCount > 0 ? (
          <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">
            <Layers className="h-3 w-3" />
            {flashcard.__layerCount} camadas
          </span>
        ) : null}
        {flashcard.__layerSearchHit ? (
          <span className="inline-flex items-center gap-1 mt-2 ml-2 px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground text-xs font-medium">
            Encontrado em camada
          </span>
        ) : null}
        {flashcard.hint && (
          // A lâmpada abre a explicação de uso ao clicar (mesmo botão da tela de estudo).
          <div className="mt-1" onClick={(event) => event.stopPropagation()}>
            <HintButton hint={flashcard.hint} />
          </div>
        )}
      </div>
      {personal && onPlay && (
        <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
          <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label={`Ouvir ${stripSemanticMarkup(flashcard.term)}`} title="Ouvir" onClick={() => onPlay(flashcard.term)}>
            <Volume2 className="h-[18px] w-[18px]" />
          </Button>
        </div>
      )}
      <div className="flex items-center gap-1 shrink-0" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        {userId && !isSystemCollection && (
          <>
            <FavoriteButton
              resourceId={flashcard.id}
              resourceType="flashcard"
              isFavorite={isFavorite}
              statusGroupUid={(flashcard as any).status_group_uid ?? null}
              isRedListed={isRedListed}
              size="sm"
            />
            <RedListButton
              flashcardId={flashcard.id}
              isFavorite={isFavorite}
              isRedListed={isRedListed}
              statusGroupUid={(flashcard as any).status_group_uid ?? null}
              size="sm"
            />
          </>
        )}
        {canEdit && personal && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Ações do card ${stripSemanticMarkup(flashcard.term)}`} title="Mais ações">
                <MoreHorizontal className="h-[18px] w-[18px]" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(flashcard)}>
                <Pencil className="mr-2 h-4 w-4" />
                Editar
              </DropdownMenuItem>
              {flashcard.__layerCount && flashcard.__layerCount > 0 && onUnmerge ? (
                <DropdownMenuItem onSelect={() => onUnmerge(flashcard.id)}>
                  <Unlink className="mr-2 h-4 w-4" />
                  {tRow("library.list.separateLayers")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onDelete(flashcard.id)}>
                <Trash2 className="mr-2 h-4 w-4" />
                Apagar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canEdit && !personal && (
          <>
            <Button variant="ghost" size="icon" onClick={() => onEdit(flashcard)} className="h-9 w-9">
              <Pencil className="h-4 w-4" />
            </Button>
            {flashcard.__layerCount && flashcard.__layerCount > 0 && onUnmerge && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onUnmerge(flashcard.id)}
                className="h-9 w-9 text-muted-foreground hover:text-foreground"
                title={tRow("library.list.separateLayers")}
              >
                <Unlink className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={() => onDelete(flashcard.id)} className="h-9 w-9 text-destructive hover:text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
    </div>
  </Card>
  );
});
FlashcardRow.displayName = "FlashcardRow";

// ── PERF: Memoized list wrapper ──
const MemoizedCardList = memo(({
  flashcards,
  selectedCards,
  canEdit,
  isSystemCollection,
  userId,
  favorites,
  redListIds,
  onToggleSelection,
  onEdit,
  onDelete,
  onUnmerge,
  onViewLayers,
  onPlay,
}: {
  flashcards: Flashcard[];
  selectedCards: string[];
  canEdit: boolean;
  isSystemCollection: boolean;
  userId?: string;
  favorites: string[];
  redListIds: string[];
  onToggleSelection: (id: string) => void;
  onEdit: (f: Flashcard) => void;
  onDelete: (id: string) => void;
  onUnmerge?: (id: string) => void;
  onViewLayers: (f: Flashcard) => void;
  onPlay?: (text: string) => void;
}) => {
  // Convert to Set for O(1) lookups
  const selectedSet = useMemo(() => new Set(selectedCards), [selectedCards]);
  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const redSet = useMemo(() => new Set(redListIds), [redListIds]);

  return (
    <>
      {flashcards.map((flashcard) => (
        (() => {
          // CLARA MASTER P0 — Favorite/Red list live on the canonical group id.
          const groupId = resolveLegacyFlashcardGroupId(flashcard) ?? flashcard.id;
          return (
            <FlashcardRow
              key={flashcard.id}
              flashcard={flashcard}
              isSelected={selectedSet.has(flashcard.id)}
              canEdit={canEdit}
              isSystemCollection={isSystemCollection}
              userId={userId}
              isFavorite={favSet.has(groupId)}
              isRedListed={redSet.has(groupId)}
              onToggleSelection={onToggleSelection}
              onEdit={onEdit}
              onDelete={onDelete}
              onUnmerge={onUnmerge}
              onViewLayers={onViewLayers}
              onPlay={onPlay}
            />
          );
        })()
      ))}
    </>
  );
});
MemoizedCardList.displayName = "MemoizedCardList";

const ListDetail = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const personal = isPersonalEdition();
  const lite = isLiteEdition();
  const [importRequest, setImportRequest] = useState(0);
  const { speak } = useTTS();
  const playLanguage = useRef("");
  const playCard = useCallback((text: string) => {
    void speak(text, { langOverride: toBCP47(playLanguage.current) });
  }, [speak]);
  // Retorno seguro: a lista volta para a pasta quando ela existe. Como o
  // fallback depende de dados que chegam depois, ele é aplicado no handler.
  const queryClient = useQueryClient();
  const { id } = useParams();
  const libraryRevision = useLibraryChangeRevision();
  const { data: ruleCounts } = useQuery({
    queryKey: ["study-rule-counts", libraryRevision],
    queryFn: countStudyItemsByList,
    enabled: EDITION_FEATURES.advancedStudy,
  });
  const ruleCount = id ? ruleCounts?.get(id) ?? 0 : 0;

  // DEV-only mount marker — runs after first paint so it never blocks rendering.
  useEffect(() => {
    pageMount("ListDetail", { id });
  }, [id]);

  const [isSharing, setIsSharing] = useState(false);
  const [editingFlashcard, setEditingFlashcard] = useState<Flashcard | null>(null);
  const [viewingLayeredCard, setViewingLayeredCard] = useState<Flashcard | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bulkDeleteProgress, setBulkDeleteProgress] = useState<string>("");
  const isBulkDeletingRef = useRef(false);
  // Pagination for very large lists: render in pages to avoid freezing the UI.
  const PAGE_SIZE = 200;
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_SIZE);
  const [fullFlashcardsRequestedFor, setFullFlashcardsRequestedFor] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [itemsRequested, setItemsRequested] = useState(false);
  const [exportText, setExportText] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [swapDialogOpen, setSwapDialogOpen] = useState(false);
  const [isSwapping, setIsSwapping] = useState(false);
  const [mergeLayersOpen, setMergeLayersOpen] = useState(false);
  const isUnmergingRef = useRef(false);
  // List settings dialog
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [imageBankOpen, setImageBankOpen] = useState(false);
  const [pdfManagerOpen, setPdfManagerOpen] = useState(false);
  const [listSettings, setListSettings] = useState<ListStudySettings | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [cardSearch, setCardSearch] = useState("");

  // Glossary for bulk import deduplication
  const { glossary } = useListGlossary(EDITION_FEATURES.glossary ? id : undefined);

  // PERF: centralized auth (no redundant getUser() call per page mount)
  const { user: currentUser } = useAuthUser();

  const userId = currentUser?.id;
  const favoritesScope = useMemo(() => (id ? { listId: id } : undefined), [id]);
  const { data: favorites = [] } = useFavorites(userId, 'flashcard', favoritesScope);
  // PERF: prefetch favorites count so the GamesHub opens with warm data (no flash)
  useFavoritesCount(userId, 'flashcard', favoritesScope);
  const { data: redListIds = [] } = useRedList(userId, id);

  const { data: list, isLoading: listLoading } = useQuery({
    queryKey: ["list", id],
    queryFn: async () => {
      if (isDesktopLocalRuntime()) {
        const localList = await getLocalList(currentUser?.id ?? "local-admin", id!);
        return localList as (ListType & { study_type?: string; lang_a?: string; lang_b?: string; labels_a?: string; labels_b?: string; tts_enabled?: boolean; class_id?: string | null }) | null;
      }
      const { data, error } = await supabase
        .from("lists")
        .select("*, study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled, class_id, system_kind")
        .eq("id", id)
        .maybeSingle();
      
      if (error) throw error;
      return data as (ListType & { study_type?: string; lang_a?: string; lang_b?: string; labels_a?: string; labels_b?: string; tts_enabled?: boolean; class_id?: string | null }) | null;
    },
    staleTime: 60_000,
  });

  // Query to check if user is turma owner (only if list has class_id)
  const { data: turmaOwnerData } = useQuery({
    queryKey: ["turma-owner-check", list?.class_id, userId],
    queryFn: async () => {
      if (!list?.class_id || !userId) return null;
      const { data } = await supabase
        .from("turmas")
        .select("owner_teacher_id")
        .eq("id", list.class_id)
        .maybeSingle();
      return data;
    },
    // Desktop offline: turmas são remotas; a lista local é sempre do próprio perfil.
    enabled: !!list?.class_id && !!userId && !isDesktopLocalRuntime(),
    staleTime: 60_000,
  });

  // DERIVED STATE: Calculate isOwner and canEdit from data (not side effects!)
  const isOwner = !!(userId && list?.owner_id === userId);
  const isTurmaOwner = !!(turmaOwnerData?.owner_teacher_id === userId);
  const isSystemCollection = Boolean(list?.system_kind && list.system_kind !== "user");
  const canEdit = !isSystemCollection && (isOwner || isTurmaOwner);

  const { data: folder, isLoading: folderLoading } = useQuery({
    queryKey: ["folder", list?.folder_id],
    queryFn: async () => {
      if (!list?.folder_id) return null;
      if (isDesktopLocalRuntime()) {
        return getLocalFolder(currentUser?.id ?? "local-admin", list.folder_id) as unknown as Promise<(FolderType & { study_type?: string; lang_a?: string; lang_b?: string; labels_a?: string | null; labels_b?: string | null; tts_enabled?: boolean }) | null>;
      }
      const runFolderQuery = (columns: string) =>
        (supabase as any)
          .from("folders")
          .select(columns)
          .eq("id", list.folder_id)
          .maybeSingle();

      let attempt = await runFolderQuery(
        "id, reference_id, title, visibility, study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled",
      );
      if (attempt.error) {
        // Keep the page usable while `folders.reference_id` is still being migrated.
        attempt = await runFolderQuery(
          "id, title, visibility, study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled",
        );
      }

      if (attempt.error) throw attempt.error;
      return attempt.data as (FolderType & { study_type?: string; lang_a?: string; lang_b?: string; labels_a?: string | null; labels_b?: string | null; tts_enabled?: boolean }) | null;
    },
    enabled: !!list?.folder_id,
    staleTime: 60_000,
  });

  // Aquece o glossário efetivo enquanto o usuário ainda está na lista: assim o
  // primeiro card do Study tende a abrir já com todas as anotações, em vez de
  // ganhar sublinhados alguns segundos depois.
  useEffect(() => {
    if (!EDITION_FEATURES.glossary || !list?.folder_id) return;
    void prefetchListGlossary(queryClient, id);
  }, [id, list?.folder_id, queryClient]);

  // Resolve effective settings: list → folder fallback
  const effectiveSettings = useMemo(
    () => resolveEffectiveListSettings(list, folder),
    [list, folder]
  );

  // PERF: a primeira página é buscada isoladamente para primeiro paint rápido
  // em listas grandes; o conjunto completo continua sendo carregado em seguida
  // porque busca, seleção, camadas e exportação operam na lista inteira.
  const fetchFlashcardPage = useCallback(async (from: number, to: number, signal?: AbortSignal) => {
    if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
    if (isDesktopLocalRuntime()) {
      const localCards = await listLocalFlashcardsPage(
        currentUser?.id ?? "local-admin",
        id!,
        from,
        to - from + 1,
      );
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      // The database keeps the word meanings as JSON text. Without this the edit dialog would open without them and
      // saving any correction would erase the glossary of the card.
      return { data: localCards.map((card) => ({ ...card, word_hints: parseStoredWordHints(card.word_hints_json) })), error: null };
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      return (supabase as any)
        .rpc('get_portal_flashcards', { _list_id: id })
        .range(from, to);
    }
    return (supabase as any)
      .from("flashcards")
      .select("*")
      .eq("list_id", id)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  }, [currentUser?.id, id]);

  const { data: firstFlashcardPage } = useQuery({
    queryKey: ["flashcards", id, "first-page"],
    queryFn: async ({ signal }) => {
      const page = await fetchFlashcardPage(0, PAGE_SIZE - 1, signal);
      if (page.error) throw page.error;
      return (page.data ?? []) as Flashcard[];
    },
    staleTime: 30_000,
  });

  const shouldLoadFullFlashcards = !isDesktopLocalRuntime()
    || fullFlashcardsRequestedFor === id
    || (isDesktopLocalRuntime() && firstFlashcardPage !== undefined && firstFlashcardPage.length < PAGE_SIZE);

  useEffect(() => {
    if (!isDesktopLocalRuntime() || !id || !firstFlashcardPage || firstFlashcardPage.length < PAGE_SIZE) return;
    if (fullFlashcardsRequestedFor === id) return;

    let cancelled = false;
    const request = () => {
      if (!cancelled) setFullFlashcardsRequestedFor(id);
    };
    const requestIdle = (window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    }).requestIdleCallback;
    const handle = requestIdle
      ? requestIdle(request, { timeout: 1500 })
      : window.setTimeout(request, 1200);
    return () => {
      cancelled = true;
      if (requestIdle) {
        (window as Window & { cancelIdleCallback?: (value: number) => void }).cancelIdleCallback?.(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [firstFlashcardPage, fullFlashcardsRequestedFor, id]);

  const {
    data: allFlashcards,
    isLoading: allFlashcardsLoading,
    refetch: refetchAllFlashcards,
  } = useQuery({
    queryKey: ["flashcards", id],
    queryFn: ({ signal }) => fetchAllSupabaseRows<Flashcard>(
      (from, to) => fetchFlashcardPage(from, to, signal),
      isDesktopLocalRuntime() ? { pageSize: PAGE_SIZE, concurrency: 1 } : undefined,
    ),
    enabled: shouldLoadFullFlashcards,
    staleTime: 30_000,
  });

  // Full-list operations remain explicit. On Windows the first page is shown first;
  // a mutation or export can request the complete, bounded read when it actually needs it.
  const loadFlashcards = useCallback(async () => {
    if (isDesktopLocalRuntime() && id) setFullFlashcardsRequestedFor(id);
    await refetchAllFlashcards();
  }, [id, refetchAllFlashcards]);

  // Enquanto o conjunto completo não chega, a página renderiza a primeira
  // página real (nunca dados inventados) e sinaliza o carregamento.
  const flashcards: Flashcard[] = useMemo(
    () => allFlashcards ?? firstFlashcardPage ?? [],
    [allFlashcards, firstFlashcardPage],
  );

  const flashcardsLoading = allFlashcardsLoading && !firstFlashcardPage;
  const isFullListLoading = allFlashcardsLoading && !!firstFlashcardPage
    && (firstFlashcardPage?.length ?? 0) >= PAGE_SIZE;


  const viewingLayers = useMemo(() => {
    if (!viewingLayeredCard) return [];
    return (flashcards as Flashcard[])
      .filter((card) => card.parent_card_id === viewingLayeredCard.id)
      .sort((left, right) => {
        const leftIndex = left.layer_index ?? Number.MAX_SAFE_INTEGER;
        const rightIndex = right.layer_index ?? Number.MAX_SAFE_INTEGER;
        return leftIndex - rightIndex || left.id.localeCompare(right.id);
      });
  }, [flashcards, viewingLayeredCard]);

  // ── PERF: Memoized filtered flashcard list ──
  const visibleFlashcards = useMemo(() => {
    const layersByParent = new Map<string, Flashcard[]>();
    for (const f of flashcards as Flashcard[]) {
      if (f.parent_card_id) {
        const group = layersByParent.get(f.parent_card_id) ?? [];
        group.push(f);
        layersByParent.set(f.parent_card_id, group);
      }
    }
    return (flashcards as Flashcard[])
      .filter((f) => !f.parent_card_id)
      .map((f) => {
        const layers = layersByParent.get(f.id) ?? [];
        return {
          ...f,
          __layerCount: EDITION_FEATURES.layeredCards ? layers.length : 0,
          __ownSearchText: searchableTextForCard(f),
          __layerSearchText: layers.map(searchableTextForCard).join("\n"),
        };
      });
  }, [flashcards]);

  const filteredFlashcards = useMemo(() => {
    if (!cardSearch.trim()) return visibleFlashcards.map((f) => ({ ...f, __layerSearchHit: false }));
    const q = cardSearch.toLowerCase();
    return visibleFlashcards
      .filter((f) => f.__ownSearchText?.includes(q) || f.__layerSearchText?.includes(q))
      .map((f) => ({ ...f, __layerSearchHit: !f.__ownSearchText?.includes(q) && !!f.__layerSearchText?.includes(q) }));
  }, [visibleFlashcards, cardSearch]);

  const filteredFlashcardIds = useMemo(
    () => filteredFlashcards.map((f) => f.id),
    [filteredFlashcards]
  );
  const filteredFlashcardIdSet = useMemo(
    () => new Set(filteredFlashcardIds),
    [filteredFlashcardIds]
  );
  // Page-limited slice rendered in the DOM. Selection / bulk actions still
  // operate on the full filtered set when "select all" is used.
  const pagedFlashcards = useMemo(
    () => filteredFlashcards.slice(0, visibleLimit),
    [filteredFlashcards, visibleLimit]
  );
  const pagedIdSet = useMemo(
    () => new Set(pagedFlashcards.map((f) => f.id)),
    [pagedFlashcards]
  );
  const selectedSetMemo = useMemo(() => new Set(selectedCards), [selectedCards]);
  const selectedVisibleCount = useMemo(() => {
    let n = 0;
    for (const cid of selectedCards) if (filteredFlashcardIdSet.has(cid)) n++;
    return n;
  }, [selectedCards, filteredFlashcardIdSet]);
  const allVisibleSelected = filteredFlashcardIds.length > 0 && selectedVisibleCount === filteredFlashcardIds.length;

  // Reset pagination whenever the underlying filtered set changes shape.
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [cardSearch, flashcards.length]);

  /**
   * After a card is stored, the list on screen is read again. A failure here never sends the card again: the card is
   * already in the list, only the screen is behind.
   */
  const refreshAfterAdd = async () => {
    if (isDesktopLocalRuntime() && id) setFullFlashcardsRequestedFor(id);
    const result = await refetchAllFlashcards();
    invalidateFlashcardDerivedState(queryClient);
    if (!result.isError) return;
    toast.warning("O card foi salvo, mas a lista não atualizou na tela.", {
      action: { label: "Atualizar", onClick: () => { void refreshAfterAdd(); } },
    });
  };

  /** Resolves once the card is stored and rejects when it is not (the form keeps the text and offers to retry). */
  const handleAddFlashcard = async (term: string, translation: string, hint?: string, imageUrlA?: string, imageUrlB?: string, wordHints?: unknown): Promise<void> => {
    const hints = Array.isArray(wordHints) && wordHints.length > 0 ? wordHints : null;
    try {
      if (isDesktopLocalRuntime() && userId && id) {
        await createLocalFlashcard({
          owner_id: userId,
          list_id: id,
          term,
          translation,
          hint: hint || null,
          image_url_a: imageUrlA || null,
          image_url_b: imageUrlB || null,
          word_hints_json: hints ? JSON.stringify(hints) : null,
        });
      } else {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error(t("library.collection.mustBeSignedIn"));

        const insertData: Record<string, unknown> = {
          list_id: id,
          user_id: session.user.id,
          term,
          translation,
          hint: hint || null,
        };
        if (imageUrlA) insertData.image_url_a = imageUrlA;
        if (imageUrlB) insertData.image_url_b = imageUrlB;
        if (hints) insertData.word_hints = hints;

        const { error } = await supabase
          .from("flashcards")
          .insert(insertData as any);

        if (error) throw error;
      }
    } catch (error: any) {
      throw new Error(t("library.list.toast.addCardError", { message: error?.message ?? String(error) }));
    }
    void refreshAfterAdd();
  };

  const handleDeleteFlashcard = useCallback(async (flashcardId: string) => {
    try {
      if (isDesktopLocalRuntime() && userId && id) {
        await deleteLocalFlashcards(userId, id, [flashcardId]);
        await loadFlashcards();
        toast.success(t("library.list.toast.cardDeleted", { defaultValue: "Card excluído" }));
        return;
      }

      const { error } = await supabase
        .from("flashcards")
        .update({ deleted_at: new Date().toISOString() })
        .or(`id.eq.${flashcardId},parent_card_id.eq.${flashcardId}`);

      if (error) throw error;
      loadFlashcards();
      // O card mudou de estado: nenhum estado derivado pode sobreviver a ele.
      invalidateFlashcardDerivedState(queryClient);
      void pruneOrphanFlashcardDerivedState();
      const { showUndoDeleteToast } = await import("@/lib/deleteUndo");
      showUndoDeleteToast(
        { id: flashcardId, type: "flashcard" },
        () => { loadFlashcards(); invalidateFlashcardDerivedState(queryClient); },
      );
    } catch (error: any) {
      toast.error(t("library.list.toast.deleteError", { message: error.message }));
    }
  }, [loadFlashcards, queryClient, t]);

  const handleBulkDelete = async () => {
    if (isBulkDeletingRef.current) return;
    if (selectedCards.length === 0) return;
    const visibleSelection = selectedCards.filter((cardId) => filteredFlashcardIdSet.has(cardId));
    if (visibleSelection.length === 0) return;

    isBulkDeletingRef.current = true;
    setIsDeleting(true);
    setBulkDeleteProgress("Preparando exclusão...");
    try {
      if (isDesktopLocalRuntime() && userId && id) {
        await deleteLocalFlashcards(userId, id, visibleSelection);
        setSelectedCards([]);
        await loadFlashcards();
        toast.success(t("library.list.toast.cardsDeleted", { count: visibleSelection.length, defaultValue: "Cards excluídos" }));
        return;
      }

      const CHUNK = 100;
      const nowIso = new Date().toISOString();
      const total = visibleSelection.length;
      const totalChunks = Math.ceil(total / CHUNK);
      for (let i = 0; i < total; i += CHUNK) {
        const chunkIndex = Math.floor(i / CHUNK) + 1;
        const chunk = visibleSelection.slice(i, i + CHUNK);
        setBulkDeleteProgress(`Excluindo bloco ${chunkIndex}/${totalChunks}...`);

        // 1) soft delete the cards themselves
        const { error: e1 } = await supabase
          .from("flashcards")
          .update({ deleted_at: nowIso })
          .in("id", chunk);
        if (e1) throw e1;

        // 2) soft delete any child layers that referenced these as parents
        const { error: e2 } = await supabase
          .from("flashcards")
          .update({ deleted_at: nowIso })
          .in("parent_card_id", chunk);
        if (e2) throw e2;

        // yield to the event loop so the UI stays responsive
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      setSelectedCards([]);
      loadFlashcards();
      invalidateFlashcardDerivedState(queryClient);
      void pruneOrphanFlashcardDerivedState();
      const { showBulkUndoDeleteToast } = await import("@/lib/deleteUndo");
      const undoItems = visibleSelection.map((id) => ({ id, type: "flashcard" as const }));
      showBulkUndoDeleteToast(undoItems, () => { loadFlashcards(); invalidateFlashcardDerivedState(queryClient); });
    } catch (error: any) {
      toast.error(t("library.list.toast.deleteError", { message: error?.message || "" }));
    } finally {
      setBulkDeleteProgress("");
      setIsDeleting(false);
      isBulkDeletingRef.current = false;
    }
  };

  const toggleCardSelection = useCallback((cardId: string) => {
    setSelectedCards(prev => 
      prev.includes(cardId) 
        ? prev.filter(id => id !== cardId)
        : [...prev, cardId]
    );
  }, []);

  const handleUnmergeLayers = useCallback(async (principalId: string) => {
    if (isUnmergingRef.current) return;
    if (!await confirmAction(t("library.list.toast.separateLayersConfirm"))) return;
    isUnmergingRef.current = true;
    try {
      await unmergeLayers(principalId);
      toast.success(t("library.list.toast.layersSeparated"));
      await loadFlashcards();
      invalidateFlashcardDerivedState(queryClient);
    } catch (err: any) {
      toast.error(err?.message || t("library.list.toast.separateLayersError"));
    } finally {
      isUnmergingRef.current = false;
    }
  }, [loadFlashcards, queryClient, t]);

  const toggleSelectAll = useCallback(async () => {
    if (allVisibleSelected) {
      setSelectedCards([]);
      return;
    }
    // Semântica explícita: "selecionar todos" significa a lista inteira, então
    // não permitimos a ação enquanto a lista completa ainda está carregando.
    if (isFullListLoading) {
      toast.info(t("library.list.loadingFullList", { defaultValue: "Carregando a lista completa. Aguarde para selecionar todos." }));
      return;
    }
    if (filteredFlashcardIds.length > 500) {
      const ok = await confirmAction(
        `Você está prestes a selecionar ${filteredFlashcardIds.length} cards. Continuar?`
      );
      if (!ok) return;
    }
    setSelectedCards(filteredFlashcardIds);
  }, [allVisibleSelected, filteredFlashcardIds, isFullListLoading, t]);


  const handleUpdateFlashcard = async (flashcardId: string, term: string, translation: string, hint: string, imageUrlA?: string, imageUrlB?: string, wordHints?: unknown) => {
    try {
      const updateData: Record<string, unknown> = { term, translation, hint: hint || null };
      updateData.image_url_a = imageUrlA || null;
      updateData.image_url_b = imageUrlB || null;
      updateData.word_hints = (wordHints && Array.isArray(wordHints) && wordHints.length > 0) ? wordHints : null;

      if (isDesktopLocalRuntime() && userId) {
        await updateLocalFlashcard(userId, flashcardId, {
          term,
          translation,
          hint: hint || null,
          image_url_a: imageUrlA || null,
          image_url_b: imageUrlB || null,
          word_hints_json: wordHints && Array.isArray(wordHints) && wordHints.length > 0 ? JSON.stringify(wordHints) : null,
        });
        await loadFlashcards();
        toast.success(t("library.list.toast.cardUpdated"));
        invalidateFlashcardDerivedState(queryClient);
        return;
      }

      const { data: updatedCard, error } = await supabase
        .from("flashcards")
        .update(updateData as any)
        .eq("id", flashcardId)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!updatedCard?.id) {
        throw new Error("O banco não confirmou a atualização deste card.");
      }
      toast.success(t("library.list.toast.cardUpdated"));

      // Optimistic in-place update — preserves card position
      queryClient.setQueryData<Flashcard[]>(["flashcards", id], (old) => {
        if (!old) return old;
        return old.map(card =>
          card.id === flashcardId
            ? {
                ...card,
                term,
                translation,
                hint: hint || null,
                image_url_a: imageUrlA || null,
                image_url_b: imageUrlB || null,
                word_hints: (wordHints && Array.isArray(wordHints) && (wordHints as unknown[]).length > 0) ? wordHints : null,
              }
            : card
        );
      });
      invalidateFlashcardDerivedState(queryClient);
    } catch (error: any) {
      toast.error(t("library.list.toast.updateError", { message: error.message }));
    }
  };

  const handleToggleSharing = async () => {
    if (!folder) return;
    
    setIsSharing(true);
    try {
      const newVisibility = folder.visibility === 'class' ? 'private' : 'class';

      if (isDesktopLocalRuntime() && userId) {
        await updateLocalFolder(userId, folder.id, { visibility: newVisibility });
        queryClient.invalidateQueries({ queryKey: ["folder", folder.id] });
        toast.success(newVisibility === 'class' ? "Pasta compartilhada localmente" : "Compartilhamento desativado");
        return;
      }
      
      const { error } = await supabase
        .from("folders")
        .update({ visibility: newVisibility })
        .eq("id", folder.id);

      if (error) throw error;

      toast.success(
        newVisibility === 'class' 
          ? "Pasta compartilhada com sucesso!" 
          : "Compartilhamento desativado"
      );
    } catch (error: any) {
      toast.error(t("library.list.toast.shareError", { message: error.message }));
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyShareLink = () => {
    if (!folder) return;
    const shareUrl = `${window.location.origin}/share/folder/${folder.id}`;
    navigator.clipboard.writeText(shareUrl);
    toast.success(t("library.list.toast.linkCopied"));
  };

  // NEW: Clone list to user's account
  const handleCloneList = async () => {
    if (!list || !userId || isOwner) return;
    
    setIsCloning(true);
    try {
      // First, get user's default folder or create one
      let { data: userFolders } = await supabase
        .from("folders")
        .select("id")
        .eq("owner_id", userId)
        .limit(1);
      
      let targetFolderId: string;
      
      if (!userFolders || userFolders.length === 0) {
        // Create a default folder
        const { data: newFolder, error: folderError } = await supabase
          .from("folders")
          .insert({
            owner_id: userId,
            title: "Minhas Pastas",
            visibility: "private",
            // reference_id é gerado por trigger no banco.
            reference_id: undefined as unknown as string
          })
          .select("id")
          .single();
        
        if (folderError) throw folderError;
        targetFolderId = newFolder.id;
      } else {
        targetFolderId = userFolders[0].id;
      }
      
      // Create the cloned list
      const { data: clonedList, error: listError } = await supabase
        .from("lists")
        .insert({
          owner_id: userId,
          folder_id: targetFolderId,
          title: `${list.title} (Cópia)`,
          description: list.description,
          visibility: "private",
          // reference_id é gerado por trigger no banco.
          reference_id: undefined as unknown as string
        })

        .select("id")
        .single();
      
      if (listError) throw listError;
      
      // Clone all flashcards
      if (flashcards.length > 0) {
        const clonedCards = flashcards.map(card => ({
          user_id: userId,
          list_id: clonedList.id,
          term: card.term,
          translation: card.translation,
          hint: card.hint || null,
          image_url_a: card.image_url_a || null,
          image_url_b: card.image_url_b || null,
          word_hints: (card.word_hints as any) || null,
        }));
        
        const { error: cardsError } = await supabase
          .from("flashcards")
          .insert(clonedCards);
        
        if (cardsError) throw cardsError;
      }
      
      toast.success(t("library.list.toast.cloned", { count: flashcards.length }));
      queryClient.invalidateQueries({ queryKey: ["lists"] });
      queryClient.invalidateQueries({ queryKey: ["folders"] });
      invalidateFlashcardDerivedState(queryClient);
      
      // Navigate to the cloned list
      navigate(`/list/${clonedList.id}`);
    } catch (error: any) {
      console.error("Clone error:", error);
      toast.error(t("library.list.toast.cloneError", { message: error.message }));
    } finally {
      setIsCloning(false);
    }
  };

  // Export all flashcards with pagination for 1000+ items
  const handleExport = async () => {
    if (!id) return;
    
    setIsExporting(true);
    setExportDialogOpen(true);
    setExportText("Carregando...");

    try {
      let allCards: { term: string; translation: string }[] = [];
      if (isDesktopLocalRuntime() && userId) {
        allCards = (await listLocalFlashcards(userId, id)).map((card) => ({ term: card.term, translation: card.translation }));
      }
      let offset = 0;
      const pageSize = 1000;

      // Paginate to get ALL cards (beyond 1000 limit)
      while (!isDesktopLocalRuntime()) {
        const { data, error } = await supabase
          .from("flashcards")
          .select("term, translation")
          .eq("list_id", id)
          .order("created_at", { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) throw error;
        if (!data || data.length === 0) break;

        allCards = [...allCards, ...data];
        if (data.length < pageSize) break;
        offset += pageSize;
      }

      // Format: remove internal line breaks to keep one card per line
      const formatted = allCards.map(card => {
        const term = (card.term || "").replace(/[\r\n]+/g, " ").trim();
        const translation = (card.translation || "").replace(/[\r\n]+/g, " ").trim();
        return `${term} / ${translation}`;
      }).join("\n");

      setExportText(formatted || "Nenhum card encontrado");
    } catch (error: any) {
      console.error("Export error:", error);
      setExportText("Erro ao exportar: " + error.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyExport = () => {
    navigator.clipboard.writeText(exportText);
    toast.success(t("library.list.toast.copied"));
  };

  // ────────────────────────────────────────────────────────────────────
  // 🛡️ PROTECTED FUNCTION — "Inverter conteúdo dos cards"
  // ────────────────────────────────────────────────────────────────────
  // Swaps card CONTENT only (term ↔ translation) for ALL cards in this
  // list, in a SINGLE atomic Supabase RPC call: `swap_flashcards_sides`.
  //
  // RULES (DO NOT BREAK — see docs/SWAP_CONTENT_PROTECTED.md):
  //   • Must be ONE RPC call. NEVER loop card-by-card on the client.
  //   • Must NEVER touch list/folder settings (lang_a, lang_b,
  //     labels_a, labels_b, study_type, tts_enabled). Inverting
  //     labels/languages is a separate operation (`swap_list_sides`).
  //   • Must invalidate ONLY: ["flashcards", id], ["gameshub-list", id],
  //     ["study-flashcards", id], plus the offline copy.
  //
  // Regression test: src/pages/__tests__/swapFlashcardsSides.contract.test.ts
  // ────────────────────────────────────────────────────────────────────
  const handleSwapSides = async () => {
    if (!id || flashcards.length === 0) return;
    if (isSwapping) return; // prevent concurrent runs

    setIsSwapping(true);
    try {
      if (isDesktopLocalRuntime() && userId) {
        const swapped = await swapLocalFlashcardsSides(userId, id);
        toast.success(t("library.list.toast.swapDone", { count: swapped || flashcards.length }));
        await loadFlashcards();
        setSwapDialogOpen(false);
        return;
      }

      if (import.meta.env.DEV) {
        console.debug("[SwapSides]", {
          listId: id,
          totalCards: flashcards.length,
          usingRpc: true,
        });
      }

      // Single atomic RPC call replaces the previous client-side chunked loop.
      // Server-side: validates permission, swaps every card's term ↔ translation
      // in one transaction, returns the affected count. Mobile-safe.
      const { data, error } = await supabase.rpc("swap_flashcards_sides", {
        _list_id: id,
      });

      if (error) throw error;

      const result = data as { success: boolean; cards_swapped?: number; message?: string; error?: string } | null;
      if (!result?.success) {
        throw new Error(result?.message || "Não foi possível inverter o conteúdo.");
      }

      const swapped = result.cards_swapped ?? flashcards.length;
      toast.success(t("library.list.toast.swapDone", { count: swapped }));

      // Invalidate every cache that holds card content so the UI reflects the swap
      // immediately (list view, hub, study session, offline copy).
      queryClient.invalidateQueries({ queryKey: ["flashcards", id] });
      queryClient.invalidateQueries({ queryKey: ["gameshub-list", id] });
      queryClient.invalidateQueries({ queryKey: ["study-flashcards", id] });
      invalidateFlashcardDerivedState(queryClient);
      // Drop offline copy if any — it's no longer accurate
      try {
        const { removeOfflineList } = await import("@/lib/offlineStore");
        await removeOfflineList(id, userId).catch(() => {});
      } catch {
        // offlineStore not available — safe to ignore
      }

      setSwapDialogOpen(false);
    } catch (error: any) {
      console.error("Swap error:", error);
      toast.error(t("library.list.toast.swapError", { message: error.message }));
    } finally {
      setIsSwapping(false);
    }
  };

  // Open settings dialog with current list settings
  const handleOpenSettings = () => {
    if (!list) return;
    setListSettings(listRowToSettings({
      study_type: list.study_type,
      lang_a: list.lang_a,
      lang_b: list.lang_b,
      labels_a: list.labels_a,
      labels_b: list.labels_b,
      tts_enabled: list.tts_enabled,
    }));
    setSettingsDialogOpen(true);
  };

  // Save list settings
  const handleSaveSettings = async () => {
    if (!list || !listSettings) return;
    
    setIsSavingSettings(true);
    try {
      const dbColumns = settingsToDbColumns(listSettings);
      if (isDesktopLocalRuntime() && userId) {
        await updateLocalList(userId, list.id, dbColumns);
        toast.success(t("library.list.toast.settingsSaved"));
        setSettingsDialogOpen(false);
        queryClient.invalidateQueries({ queryKey: ["list", id] });
        return;
      }

      const { error } = await supabase
        .from("lists")
        .update(dbColumns)
        .eq("id", list.id);
      
      if (error) throw error;
      
      toast.success(t("library.list.toast.settingsSaved"));
      setSettingsDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["list", id] });
    } catch (error: any) {
      toast.error(t("library.list.toast.saveError", { message: error.message }));
    } finally {
      setIsSavingSettings(false);
    }
  };

  const loading = listLoading || flashcardsLoading || folderLoading;

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">{t("common.loading")}</div>;
  }

  if (!list) {
    return <div className="min-h-screen flex items-center justify-center">{t("library.list.notFound")}</div>;
  }

  if (!folder) {
    return <div className="min-h-screen flex items-center justify-center">{t("library.list.folderNotFound")}</div>;
  }

  playLanguage.current = effectiveSettings.langA;
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5 ape-content-safe-bottom">
      <div className="container mx-auto px-4 py-4 sm:py-8">
        <div className={personal ? "mb-4" : "mb-8"}>
          <Button
            variant="ghost"
            size={personal ? "sm" : "default"}
            onClick={() => runSafeBack(
              navigate,
              list?.folder_id ? `/folder/${list.folder_id}` : "/dashboard",
            )}
            className={personal ? "mb-1 -ml-3 w-auto text-muted-foreground" : "mb-4"}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            {personal ? folder.title : "Voltar"}
          </Button>
          
          <div className={personal ? "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between" : "space-y-4"}>
            <div className={personal ? "min-w-0" : undefined}>
              {!personal && <div className="flex min-w-0 items-center gap-2">
                <ScrollingTitle
                  text={folder.title}
                  className="mb-1 min-w-0 flex-1 text-sm text-muted-foreground"
                  mobileBehavior="wrap"
                  mobileLines={2}
                  desktopBehavior="wrap"
                  desktopLines={2}
                  focusable={false}
                />
                {EDITION_FEATURES.webSurfaces && <ReferenceIdControl entityLabel="pasta" referenceId={folder.reference_id} />}
              </div>}
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="min-w-0 text-2xl md:text-3xl font-bold">
                  <ScrollingTitle
                    text={list.title}
                    className="font-bold"
                    mobileBehavior="wrap"
                    mobileLines={2}
                    desktopBehavior="wrap"
                    desktopLines={2}
                    focusable={false}
                  />
                </h1>
                {EDITION_FEATURES.webSurfaces && <ReferenceIdControl entityLabel="lista" referenceId={list.reference_id} />}
              </div>
              {list.description && (
                <p className="text-muted-foreground mt-2 text-sm line-clamp-2">{list.description}</p>
              )}
              {isSystemCollection && (
                <p className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                  Coleção automática somente leitura.
                  {list.system_kind === "reinforcement"
                    ? " Use a tela Reforço para estudar ou remover cards."
                    : " Use a tela Pontos de atenção para consultar e exportar."}
                </p>
              )}
              {/* Language direction indicator */}
              {effectiveSettings.studyType === "language" && (
                <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
                  <span className="px-2 py-0.5 rounded bg-muted font-medium">
                    {lite ? sideLabel("Frente", effectiveSettings.labelsA, effectiveSettings.langA) : `A: ${effectiveSettings.labelsA}`}
                  </span>
                  <span>→</span>
                  <span className="px-2 py-0.5 rounded bg-muted font-medium">
                    {lite ? sideLabel("Verso", effectiveSettings.labelsB, effectiveSettings.langB) : `B: ${effectiveSettings.labelsB}`}
                  </span>
                  {!effectiveSettings.isListOverride && !personal && (
                    <span className="text-muted-foreground/60 italic text-[10px]">{t("library.list.inheritedFromFolder")}</span>
                  )}
                </div>
              )}
            </div>
            
            {/* Action buttons - grid on mobile, flex on desktop */}
            <div className={personal ? "flex shrink-0 flex-wrap items-center gap-2 sm:flex-row-reverse" : "ape-action-cluster grid grid-cols-2 sm:flex sm:flex-row gap-3"}>
              {EDITION_FEATURES.advancedStudy && personal && ruleCount > 0 && flashcards.length === 0 && (
                <Button
                  onClick={() => navigate(`/list/${id}/games`)}
                  className="ape-action-btn col-span-2 min-w-0 gap-1.5 px-2 text-sm sm:col-span-1 sm:gap-2 sm:px-4 sm:text-base"
                >
                  <Play className="h-5 w-5 shrink-0" />
                  Estudar
                </Button>
              )}
              {flashcards.length > 0 && (
                <>
                  <Button
                    onClick={() => navigate(isOwner ? `/list/${id}/games` : `/portal/list/${id}/games`)}
                    className="ape-action-btn col-span-1 min-w-0 gap-1.5 px-2 text-sm sm:gap-2 sm:px-4 sm:text-base"
                  >
                    <Play className="h-5 w-5 shrink-0" />
                    Estudar
                  </Button>
                  {EDITION_FEATURES.pronunciation && (
                    <Button
                      variant={personal ? "outline" : "secondary"}
                      onClick={() => navigate(`/list/${id}/study?mode=pronunciation`)}
                      className="ape-action-btn col-span-1 min-w-0 gap-1.5 px-2 text-sm sm:gap-2 sm:px-4 sm:text-base"
                    >
                      <Mic className="h-5 w-5 shrink-0" />
                      Pronúncia
                    </Button>
                  )}
                </>
              )}
              {/* Clone button for non-owners */}
              {!isSystemCollection && !canEdit && userId && (
                <Button
                  variant="outline"
                  onClick={handleCloneList}
                  disabled={isCloning}
                  className="ape-action-btn col-span-2 sm:col-span-1"
                >
                  <FolderPlus className="h-5 w-5 shrink-0" />
                  {isCloning ? "Clonando..." : "Clonar"}
                </Button>
              )}
              {/* Offline download */}
              {id && !isDesktopLocalRuntime() && <DownloadOfflineButton listId={id} />}
              {personal && canEdit && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="Mais ações da lista" title="Mais ações da lista">
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    {EDITION_FEATURES.media && (
                      <>
                        <DropdownMenuItem onSelect={() => setImageBankOpen(true)}>
                          <Images className="mr-2 h-4 w-4" />
                          Banco de imagens
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setPdfManagerOpen(true)}>
                          <FileText className="mr-2 h-4 w-4" />
                          Documentos PDF
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuItem onSelect={() => (EDITION_FEATURES.superImporter ? setImportRequest((request) => request + 1) : navigate(`/import?list=${id}`))}>
                      <Upload className="mr-2 h-4 w-4" />
                      Importar para esta lista
                    </DropdownMenuItem>
                    {EDITION_FEATURES.advancedStudy && (
                      <DropdownMenuItem onSelect={() => setItemsRequested(true)}>
                        <ListChecks className="mr-2 h-4 w-4" />
                        Estudo avançado
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem disabled={flashcards.length === 0} onSelect={handleExport}>
                      <Download className="mr-2 h-4 w-4" />
                      Exportar
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleOpenSettings}>
                      <Settings className="mr-2 h-4 w-4" />
                      {lite ? "Configurações da lista" : "Configurações A/B"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setSwapDialogOpen(true)}>
                      <ArrowLeftRight className="mr-2 h-4 w-4" />
                      Inverter conteúdo dos cards
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </div>

        {EDITION_FEATURES.superImporter && personal && canEdit && (
          <BulkImportDialog
            collectionId={id!}
            existingCards={flashcards.map(f => ({ term: f.term, translation: f.translation }))}
            existingGlossary={glossary.map(g => ({ original_text: g.original_text, translated_text: g.translated_text }))}
            onImported={loadFlashcards}
            labelA={effectiveSettings.labelsA}
            labelB={effectiveSettings.labelsB}
            langA={effectiveSettings.langA}
            langB={effectiveSettings.langB}
            openFromMenu={importRequest}
          />
        )}

        {EDITION_FEATURES.webSurfaces && canEdit && !personal && (
          <Card className="p-4 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              {isDesktopLocalRuntime() ? <div /> : <div className="flex items-center gap-3">
                <Switch
                  id="share-mode"
                  checked={folder.visibility === 'class'}
                  onCheckedChange={handleToggleSharing}
                  disabled={isSharing}
                />
                <Label htmlFor="share-mode" className="cursor-pointer">
                  <div className="flex items-center gap-2">
                    <Share2 className="h-4 w-4" />
                    <span className="font-semibold">
                      {folder.visibility === 'class' ? "Pasta Compartilhada" : "Compartilhar Pasta"}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground font-normal">
                    {folder.visibility === 'class' 
                      ? "Alunos podem acessar via link" 
                      : "Ative para gerar link de acesso"}
                  </p>
                </Label>
              </div>}
              <div className="ape-action-cluster flex items-center gap-2 flex-wrap">
                {folder.visibility === 'class' && !isDesktopLocalRuntime() && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyShareLink}
                  >
                    <Copy className="mr-2 h-4 w-4" />
                    Copiar Link
                  </Button>
                )}
                <BulkImportDialog
                  collectionId={id!}
                  existingCards={flashcards.map(f => ({ term: f.term, translation: f.translation }))}
                  existingGlossary={glossary.map(g => ({ original_text: g.original_text, translated_text: g.translated_text }))}
                  onImported={loadFlashcards}
                  labelA={effectiveSettings.labelsA}
                  labelB={effectiveSettings.labelsB}
                  langA={effectiveSettings.langA}
                  langB={effectiveSettings.langB}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExport}
                  disabled={flashcards.length === 0}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Exportar
                </Button>
                
                {/* More actions dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label="Mais ações da lista"
                      title="Mais ações da lista"
                      className="w-auto min-h-11 min-w-11 touch-manipulation"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={handleOpenSettings}>
                      <Settings className="mr-2 h-4 w-4" />
                      Configurações A/B
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSwapDialogOpen(true)}>
                      <ArrowLeftRight className="mr-2 h-4 w-4" />
                      Inverter conteúdo dos cards
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </Card>
        )}

        {/* Export Dialog */}
        <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[min(90dvh,calc(100svh-1rem))] ape-overlay-scroll">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Download className="h-5 w-5" />
                Exportar Lista ({flashcards.length} cards)
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Formato: <span className="font-semibold text-foreground">{lite ? sideLabel("Frente", effectiveSettings.labelsA, effectiveSettings.langA) : `A (${effectiveSettings.labelsA})`}</span>
                {" / "}
                <span className="font-semibold text-foreground">{lite ? sideLabel("Verso", effectiveSettings.labelsB, effectiveSettings.langB) : `B (${effectiveSettings.labelsB})`}</span>
              </p>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto space-y-4">
              <Textarea
                value={exportText}
                readOnly
                className="min-h-[300px] font-mono text-sm"
                placeholder={t("common.loading")}
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setExportDialogOpen(false)}>
                  Fechar
                </Button>
                <Button onClick={handleCopyExport} disabled={isExporting || !exportText}>
                  <Copy className="mr-2 h-4 w-4" />
                  Copiar Tudo
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Swap A/B Confirmation Dialog */}
        <AlertDialog open={swapDialogOpen} onOpenChange={setSwapDialogOpen}>
          <AlertDialogContent className="max-w-lg">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <ArrowLeftRight className="h-5 w-5" />
                {t("library.list.swap.title")}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-sm text-muted-foreground">
                  <p>{t("library.list.swap.intro", { count: flashcards.length })}</p>

                  {/* Before / After preview */}
                  {flashcards[0] && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1.5">
                        <p className="font-semibold text-foreground text-xs uppercase tracking-wide">{t("library.list.swap.before")}</p>
                        <div className="text-xs space-y-0.5">
                          <p className="truncate"><span className="font-medium text-foreground">{t("library.list.swap.sideA")}</span> <em>{flashcards[0].term}</em></p>
                          <p className="truncate"><span className="font-medium text-foreground">{t("library.list.swap.sideB")}</span> <em>{flashcards[0].translation}</em></p>
                        </div>
                      </div>
                      <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-1.5">
                        <p className="font-semibold text-foreground text-xs uppercase tracking-wide">{t("library.list.swap.after")}</p>
                        <div className="text-xs space-y-0.5">
                          <p className="truncate"><span className="font-medium text-foreground">{t("library.list.swap.sideA")}</span> <em>{flashcards[0].translation}</em></p>
                          <p className="truncate"><span className="font-medium text-foreground">{t("library.list.swap.sideB")}</span> <em>{flashcards[0].term}</em></p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-md border border-border bg-muted/30 p-2.5 text-xs space-y-1">
                    <p>{t("library.list.swap.note1")}</p>
                    <p>{t("library.list.swap.note2")}</p>
                    <p>{t("library.list.swap.note3")}</p>
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSwapping}>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction 
                onClick={handleSwapSides} 
                disabled={isSwapping}
              >
                {isSwapping ? t("library.list.swap.running") : t("library.list.swap.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <div className={personal ? "space-y-4" : "space-y-8"}>
          {EDITION_FEATURES.advancedStudy && personal && id && <ItemsSection listId={id} requested={itemsRequested} canEdit={canEdit} />}
          {canEdit && (
            <CreateFlashcardForm 
              onAdd={handleAddFlashcard}
              labelA={lite ? sideLabel("Frente", effectiveSettings.labelsA, effectiveSettings.langA) : effectiveSettings.labelsA}
              labelB={lite ? sideLabel("Verso", effectiveSettings.labelsB, effectiveSettings.langB) : effectiveSettings.labelsB}
              studyType={effectiveSettings.studyType}
              onStudy={lite && id ? () => navigate(firstStudyPath(id)) : undefined}
              hasCards={flashcards.length > 0}
            />
          )}

          {/* Glossary Manager — visible to owners for language lists */}
          {EDITION_FEATURES.glossary && list?.study_type === 'language' && (
            <ListGlossaryManager
              listId={id!}
              labelA={effectiveSettings.labelsA}
              labelB={effectiveSettings.labelsB}
              // Desktop offline: o glossário local é somente leitura.
              canEdit={canEdit && !isDesktopLocalRuntime()}
            />
          )}

          {loading ? (
            <p className="text-center text-muted-foreground">{t("common.loading")}</p>
          ) : flashcards.length === 0 ? (
            <Card className="text-center p-12">
              <p className="text-muted-foreground">
                {canEdit
                  ? "Nenhum flashcard ainda. Adicione o primeiro!"
                  : "Esta lista ainda não possui flashcards."}
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Bulk selection controls */}
              {canEdit && visibleFlashcards.length > 0 && (
                <div className={personal ? "flex items-center justify-between gap-2" : "flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg"}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={toggleSelectAll}
                    className="gap-2"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                    {allVisibleSelected ? "Desmarcar Todos" : "Selecionar Todos"}
                  </Button>
                  
                  {selectedVisibleCount > 0 && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={isDeleting}
                          className="gap-2"
                        >
                          <Trash2 className="h-4 w-4" />
                          Excluir ({selectedVisibleCount})
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("library.list.confirmDelete")}</AlertDialogTitle>
                          <AlertDialogDescription>
                            Tem certeza que deseja excluir {selectedVisibleCount} cards visíveis? Esta ação não pode ser desfeita.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                          <AlertDialogAction onClick={handleBulkDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            Excluir
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}

                  {EDITION_FEATURES.layeredCards && FEATURE_FLAGS.layered_cards && selectedVisibleCount >= 2 && canEdit && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="gap-2"
                      onClick={() => setMergeLayersOpen(true)}
                    >
                      <Layers className="h-4 w-4" />
                      Mesclar em camadas ({selectedVisibleCount})
                    </Button>
                  )}
                </div>
              )}

              {/* Search cards */}
              {flashcards.length > 5 && (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={cardSearch}
                    onChange={(e) => setCardSearch(e.target.value)}
                    placeholder={t("library.list.searchCard")}
                    className="pl-9 h-10"
                  />
                  {isFullListLoading && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("library.list.loadingFullList", { defaultValue: "Carregando a lista completa para busca e seleção…" })}
                    </p>
                  )}
                </div>
              )}


              {/* ── PERF: Memoized filtered list + memoized card rows ── */}
              <div className={personal ? "overflow-hidden rounded-[14px] border border-border bg-card divide-y divide-border" : "contents"}>
              <MemoizedCardList
                flashcards={pagedFlashcards}
                selectedCards={selectedCards}
                canEdit={canEdit}
                isSystemCollection={Boolean(isSystemCollection)}
                userId={userId}
                favorites={favorites}
                redListIds={redListIds}
                onToggleSelection={toggleCardSelection}
                onEdit={setEditingFlashcard}
                 onDelete={handleDeleteFlashcard}
                 onUnmerge={handleUnmergeLayers}
                 onViewLayers={setViewingLayeredCard}
                 onPlay={personal && effectiveSettings.ttsEnabled ? playCard : undefined}
              />
              </div>

              {filteredFlashcards.length > pagedFlashcards.length && (
                <div className="flex flex-col items-center gap-2 pt-2">
                  <p className="text-xs text-muted-foreground">
                    {t("library.list.showing", { shown: pagedFlashcards.length, total: filteredFlashcards.length })}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setVisibleLimit((v) => v + PAGE_SIZE)}
                  >
                    Carregar mais
                  </Button>
                </div>
              )}

              {isDeleting && bulkDeleteProgress && (
                <p className="text-center text-xs text-muted-foreground" aria-live="polite">
                  {bulkDeleteProgress}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Read-only layered card preview opened by clicking the card row */}
      {EDITION_FEATURES.layeredCards && <LayeredCardPreviewDialog
        open={!!viewingLayeredCard}
        onOpenChange={(open) => {
          if (!open) setViewingLayeredCard(null);
        }}
        title={viewingLayeredCard ? stripSemanticMarkup(viewingLayeredCard.term) : undefined}
        layers={viewingLayers}
        labelA={effectiveSettings.labelsA}
        labelB={effectiveSettings.labelsB}
      />}

      {/* Edit Dialog */}
      <EditFlashcardDialog
        flashcard={editingFlashcard}
        isOpen={!!editingFlashcard}
        onClose={() => setEditingFlashcard(null)}
        onSave={handleUpdateFlashcard}
        studyType={effectiveSettings.studyType}
        labelA={lite ? sideLabel("Frente", effectiveSettings.labelsA, effectiveSettings.langA) : effectiveSettings.labelsA}
        labelB={lite ? sideLabel("Verso", effectiveSettings.labelsB, effectiveSettings.langB) : effectiveSettings.labelsB}
      />

      {/* Merge into layers dialog */}
      {EDITION_FEATURES.layeredCards && FEATURE_FLAGS.layered_cards && id && (
        <MergeIntoLayersDialog
          open={mergeLayersOpen}
          onOpenChange={setMergeLayersOpen}
          listId={id}
          candidates={flashcards
            .filter((f) => selectedSetMemo.has(f.id) && filteredFlashcardIdSet.has(f.id))
            .map((f) => ({ id: f.id, term: f.term, translation: f.translation }))}
          onMerged={() => {
            setSelectedCards([]);
            loadFlashcards();
          }}
        />
      )}

      {/* List Settings Dialog */}
      <Dialog open={settingsDialogOpen} onOpenChange={setSettingsDialogOpen}>
        <DialogContent className="max-w-lg max-h-[min(90dvh,calc(100svh-1rem))] ape-overlay-scroll">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              Configurações da Lista
            </DialogTitle>
            <DialogDescription>
              Altere os idiomas e configurações de estudo desta lista.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="min-h-0 flex-1 overflow-y-auto pr-4">
            <div className="py-4">
              {listSettings && (
                <ListStudyTypeSelector
                  value={listSettings}
                  onChange={setListSettings}
                />
              )}
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSettingsDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveSettings} disabled={isSavingSettings}>
              {isSavingSettings ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {EDITION_FEATURES.media && personal && canEdit && id ? <ImageBankDialog open={imageBankOpen} onOpenChange={setImageBankOpen} scope={{ kind: "list", id }} title={`Banco de imagens · ${list?.title ?? "lista"}`} /> : null}
      {EDITION_FEATURES.media && personal && canEdit && id ? <ListStudyPdfManager listId={id} listTitle={list?.title ?? "lista"} open={pdfManagerOpen} onOpenChange={setPdfManagerOpen} /> : null}
    </div>
  );
};

export default ListDetail;
