import { EDITION_FEATURES } from "@/editions/features";
import { leavePractice } from "@/lib/navigationPolicy";
import { BugReportButton } from "@/features/bug-report/BugReport";
import { ZoomButton } from "@/features/settings/ZoomControl";
import { SplitScreenButton } from "@/features/split-screen/SplitScreenButton";
import { ReinforcementExample } from "@/features/study/components/ReinforcementExample";
import { NativeReinforcementNote } from "@/features/study/components/NativeReinforcementNote";
import { WordSelectionBar } from "@/features/study/components/WordSelectionBar";
import { WordSelectionContext } from "@/features/study/lib/wordSelection";
import { cachedReinforcementSourceLanguages, useNativeReinforcementContext, usePrefetchNativeReinforcementOrigins } from "@/features/study/hooks/useNativeReinforcementContext";
import { reinforcementSideLanguages } from "@/features/study/lib/reinforcementSideLanguages";
import { useWordSelection } from "@/features/study/hooks/useWordSelection";
import { useBackGuard } from "@/features/study/hooks/useBackGuard";
import { lazy, Suspense, useState, useEffect, useMemo, useRef, useCallback, type TouchEvent } from "react";
import { useKeyboardShortcuts as useStudyShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { publicSupabase } from "@/integrations/supabase/publicClient";
import { readPlatformRuntime } from "@/integrations/supabase/platformRuntime";
import { getLangLabel, resolveEffectiveListSettings } from "@/features/study/lib/resolveStudySides";
import { resolveDeckOrientation, resolveEffectiveSideLabels } from "@/features/study/lib/resolveDeckOrientation";
import { normalizeDirection, type Direction } from "@/features/study/lib/gameCore";
import { hashToBool } from "@/features/study/lib/gameCore";
import { normalizeStudyMode, type StudyMode } from "@/features/study/lib/studyMode";
import { isSideAgnosticStudyType } from "@/features/study/lib/studyTypeConfig";
import { isPersonalEdition } from "@/local/personalEdition";
import { languageNameInPortuguese, studyKindOf } from "@/features/study/lib/cardOrientation";
import { renderedExercise, resolveExercise } from "@/features/exercises/exerciseRegistry";
import { StudyDoubtDialog } from "@/features/doubts/StudyDoubtDialog";
import { useRewriteLanguage } from "@/features/study/hooks/useRewriteLanguage";
import { getLanguageBaseCode } from "@/lib/languageClassifier";
import { RewriteLanguageQuestion } from "@/features/study/components/RewriteLanguageQuestion";
import { getOfflineList } from "@/lib/offlineStore";
import { proveOfflineDeck } from "@/lib/offlineDeckProof";
import { getLocalFolder, getLocalList, isDesktopLocalRuntime, isLocalAppRuntime, updateLocalFlashcard } from "@/local";
import { patchStudyCardImage, saveStudyCardImage } from "@/features/study/lib/saveStudyCardImage";
import { prepareLayeredStudyDeck } from "@/lib/studyDeck";
import {
  createStudyDeckRequestId,
  loadStudyDeck,
} from "@/features/study/lib/studyDeckLoader";
import {
  fetchStudyDeckPage,
  probeStudyDeckAvailability,
} from "@/features/study/lib/studyDeckSupabaseGateway";
import { resolveStudyResourceContext } from "@/features/study/lib/studyResourceContext";
import {
  buildStudyDeckRequestContextKey,
  isStudyDeckRequestCurrent,
} from "@/features/study/lib/studyDeckRequestIdentity";
import {
  isStudyDeckLoading,
  studyDeckRecoveryReason,
  studyDeckTechnicalId,
  type StudyDeckLoadState,
} from "@/features/study/lib/studyDeckLoadState";
import { useListGlossary } from "@/hooks/useListGlossary";
import { markGlossaryRuntime } from "@/features/study/lib/glossaryRuntimeTelemetry";
import { mergeGlossaryAndManual, parseExtendedWordHints, type MergedHint } from "@/features/study/lib/glossaryMerge";
import { useStudyPreferences } from "@/hooks/useStudyPreferences";
import { trackProductEventOnce } from "@/lib/productEvents";
import { FEATURE_FLAGS, getFlag } from "@/lib/featureFlags";
import { ImagesBeforeAnswerProvider, imagesBeforeAnswerFor } from "@/features/study/components/GameImageViewer";
import { StudyListImageProvider } from "@/features/study/components/StudyListImageContext";
import { ListStudyPdfPracticeButton } from "@/features/library/ListStudyPdfManager";
import { useListStudyImage } from "@/features/study/hooks/useListStudyImage";
import { useImageBeforeAnswer } from "@/features/study/hooks/useImageBeforeAnswer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { FlipStudyView } from "@/features/study/components/FlipStudyView";
import { WordCollectionControls } from "@/features/study/components/WordCollectionControls";
import { ReinforcementMasteryButton } from "@/features/study/components/ReinforcementMasteryButton";
import { WriteStudyView } from "@/features/study/components/WriteStudyView";
import { MultipleChoiceStudyView } from "@/features/study/components/MultipleChoiceStudyView";
import { UnscrambleStudyView } from "@/features/study/components/UnscrambleStudyView";
import { PronunciationStudyView } from "@/features/study/components/PronunciationStudyView";
import { DetailedExplanationPanel } from "@/features/study/components/DetailedExplanationPanel";
import { StudyVideoButton } from "@/features/study/components/StudyVideoButton";
import { GameSettingsModal, GameSettings } from "@/features/study/components/GameSettingsModal";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  readFlipDoomScrollPreference,
  writeFlipDoomScrollPreference,
} from "@/features/study/lib/flipDoomScroll";
import {
  readFlipEntryAudioPreference,
  writeFlipEntryAudioPreference,
} from "@/features/study/lib/flipEntryAudioPreference";
import { useStudySettingsController } from "@/features/study/hooks/useStudySettingsController";
import { awaitSaveProgress, describeSaveProgressResult } from "@/features/study/lib/saveProgressResult";
import {
  clearStudyResumePointerForSession,
  markStudySessionCompleted,
} from "@/features/study/lib/studyResumePointer";
import {
  parseRequestedResumeSessionId,
  stripResumeSessionParamFromUrl,
} from "@/features/study/lib/studyResumeRoute";
import {
  isDirectionLockedByFlowMode,
  resolveEffectiveStudyDirection,
  type StudySettingsPatchV3,
  type StudySettingsSnapshotV3,
} from "@/features/study/lib/studySettingsSnapshotV3";
import { legacyPlayToTarget } from "@/features/study/preferences/studyPreset";
import { useStudyEngine } from "@/features/study/hooks/useStudyEngine";
import { StudyCompletionModal } from "@/features/study/components/StudyCompletionModal";
import { StudyProgressHud } from "@/features/study/components/StudyProgressHud";
import { StudyCommandsPanel } from "@/features/study/components/StudyCommandsPanel";
import {
  isStudyCommandAvailable,
  type StudyCommandContext,
} from "@/features/study/lib/studyCommandRegistry";
import { StudySessionRecovery } from "@/features/study/components/StudySessionRecovery";
import { StudyDeckEmptyState } from "@/features/study/components/StudyDeckEmptyState";
import { StudyScopeEmptyState } from "@/features/study/components/StudyScopeEmptyState";
import { SkipCardConfirmDialog } from "@/features/study/components/SkipCardConfirmDialog";
import { resolveStudyProgressMetrics } from "@/features/study/lib/studyProgressMetrics";
import {
  resolveStudyAnswerIdentity,
  resolveStudySessionReadiness,
  STUDY_RECOVERY_WATCHDOG_MS,
  STUDY_REMOTE_RESTORE_TIMEOUT_MS,
  STUDY_REQUIRED_LOAD_TIMEOUT_MS,
  withStudyRuntimeTimeout,
  logStudyRuntime,
  normalizeStudyRuntimeFailureReason,
} from "@/features/study/lib/studySessionRuntime";
import { EditFlashcardDialog } from "@/components/EditFlashcardDialog";
import { useFavorites, useToggleFavorite } from "@/hooks/useFavorites";
import { useRedList, useToggleRedList } from "@/hooks/useRedList";
import { useSpecialFlashcards, type SpecialFocusContext } from "@/hooks/useSpecialFlashcards";
import { useReinforcement, useReinforcementMutation } from "@/hooks/useReinforcement";
import { useSetFavoriteGroup } from "@/hooks/useSetFavoriteGroup";
import { useSetRedListGroup } from "@/hooks/useSetRedListGroup";
import { useSetSpecialLayer } from "@/hooks/useSetSpecialLayer";
import { resolveCardStatusIdentity } from "@/features/cards/lib/cardStatusIdentity";
import { invalidateFlashcardDerivedState } from "@/features/cards/lib/derivedStateInvalidation";
import { useGroupStatusGate } from "@/features/cards/hooks/useGroupStatusGate";
import { useSetFlashcardGroupStatus } from "@/features/cards/hooks/useFlashcardGroupStatus";
import {
  filterCardsForStudyScope,
  isStudyScopeDataUsable,
  resolveStudyScopeDataStatus,
  resolvePersonalStudySubset,
} from "@/features/study/lib/studyScopePolicy";
import { useAuth } from "@/contexts/AuthContext";
import { useInstitution } from "@/contexts/InstitutionContext";
import { hasConfirmedStudyIdentity, resolveStudyAccess } from "@/lib/resolveStudyAccess";
import { isWriteAnswerLocked, subscribeWriteAnswerLock } from "@/features/study/lib/writeAnswerLock";
import { ArrowLeft, Check, RefreshCcw, RotateCcw, CheckCircle, Flame, Layers, ChevronRight, ChevronLeft, Loader2, Menu as MenuIcon, Settings, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveReinforcementDisplayState } from "@/features/study/lib/reinforcementDisplayState";
import {
  resolveCollectionStudyInstitutionId,
  resolveStudySourceInstitutionId,
} from "@/features/study/lib/studyReinforcementScope";
import { preloadOfflineNeuralTts, warmOfflineNeuralTts } from "@/features/study/lib/offlineNeuralTts";
import { audioJobsForText, setStudyLookahead, STUDY_LOOKAHEAD_CARDS } from "@/features/study/lib/neuralAudioQueue";

/** Rótulos curtos do modo atual, usados no topo mobile. */
const STUDY_MODE_LABELS: Record<string, string> = {
  flip: "Flip",
  write: "Escrever",
  "multiple-choice": "Múltipla",
  unscramble: "Embaralhar",
  pronunciation: "Pronúncia",
  mixed: "Misto",
};

function isLayerSwipeBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      [
        "button",
        "a",
        "input",
        "textarea",
        "select",
        "[contenteditable='true']",
        "[role='slider']",
        "[data-no-card-swipe='true']",
        "[data-no-swipe]",
        "[data-doom-scroll-drag-through='true']",
      ].join(", "),
    ),
  );
}

function isMobileTouchSurface(): boolean {
  if (typeof window === "undefined") return false;
  const coarsePointer = typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)").matches
    : false;
  return coarsePointer || window.innerWidth < 768;
}
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { countStudyItemsByList } from "@/local/itemRepository";
import { invalidateStudyResumeCaches } from "@/features/study/lib/studyResumeCache";
import { shouldBlockSessionEscape } from "@/features/study/lib/keyboardCommandRouter";
import { useStudyResumePublisher } from "@/features/study/hooks/useStudyResumePublisher";
import { buildStudyReturnRoute, buildStudySettingsRoute } from "@/features/study/lib/studyCompletionNavigation";
import { pageMount } from "@/lib/perfLog";
import {
  readStudyLayerSnapshot,
  writeStudyLayerSnapshot,
} from "@/features/study/lib/studyLayerSnapshot";
import type { StudySessionSettingsSnapshot } from "@/features/study/lib/studySessionContext";
import { useFlashcardReviewFlags, useFlashcardReviewFlagMutation } from "@/hooks/useFlashcardReviewFlags";
import { LearningNoteSheet } from "@/features/study/components/LearningNoteSheet";
// The Lite's simple local note on a card (only the Lite build renders it).
const LiteCardNoteDialog = /* @__PURE__ */ lazy(() => import("@/editions/lite/notes/LiteCardNoteDialog"));
import { createLearningNote } from "@/features/study/lib/learningNotesRepository";
import {
  createLayerAttemptState,
  markLayerPlayed,
  resolveLayerAttemptIdentity,
  snapshotLayerAttempt,
  type LayerAttemptState,
  type LayerAttemptSnapshot,
} from "@/features/study/lib/studyLayerAttemptTracking";
import {
  resolveHorizontalStudySwipe,
  shouldConsumeSwipeForLayer,
} from "@/features/study/lib/layerSwipeNavigation";
import { animateLayerChange, layerDragOffset, layerDragStyle, settleLayerCard } from "@/features/study/lib/layerSwipeMotion";

interface Flashcard {
  id: string;
  term: string;
  translation: string;
  hint?: string | null;
  accepted_answers_en?: string[];
  accepted_answers_pt?: string[];
  image_url_a?: string | null;
  image_url_b?: string | null;
  word_hints?: unknown;
  parent_card_id?: string | null;
  status_group_uid?: string | null;
  layer_index?: number | null;
  list_id?: string | null;
  example_text?: string | null;
  example_translation?: string | null;
  context_tag?: string | null;
  short_explanation?: string | null;
  detailed_explanation?: string | null;
  usage_notes?: string | null;
  common_mistakes?: string | null;
  /** When set, this card is the entry-point of a layered group; siblings hold all layers (including this one) sorted by layer_index. */
  __layers?: Flashcard[];
  /** Visual-only metadata for layered cards (each layer is its own deck entry). */
  __groupTitle?: string | null;
  __statusGroupUid?: string | null;
  __layerIndex?: number;
  __layerCount?: number;
  /** Pre-parsed word hints computed at load time to avoid Main Thread stalls */
  preParsedHints?: ReturnType<typeof parseExtendedWordHints>;
}

interface VideoInfo {
  videoId: string;
  title: string | null;
}

interface ListSettings {
  studyType: "language" | "general";
  langA: string;
  langB: string;
  labelsA: string;
  labelsB: string;
  ttsEnabled: boolean;
}

const getDefaultListSettings = (): ListSettings => ({
  studyType: "language",
  langA: "en",
  langB: "pt",
  labelsA: "English",
  labelsB: "Português",
  ttsEnabled: true,
});

const Study = () => {
  const { id, collectionId } = useParams();
  const location = useLocation();
  const resourceContext = useMemo(
    () => resolveStudyResourceContext({ pathname: location.pathname, id, collectionId }),
    [collectionId, id, location.pathname],
  );
  const resolvedId = resourceContext.resourceId;
  const isListRoute = resourceContext.resourceKind === "list";
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // DEV-only mount marker (helps localize freezes when entering study).
  useEffect(() => {
    pageMount("Study", { id: resolvedId });
  }, [resolvedId]);

  // ── Persistent study preferences ──
  // The URL identifies the game being opened. The saved preset configures that
  // mode, but can never silently replace it with another mode from stale state.
  const { status: authStatus, userId: authUserId, session: authSession } = useAuth();
  // The desktop runtime has a deliberate local identity (`local-admin`) and
  // no Supabase session object. Treat that identity as the confirmed auth
  // boundary so the local SQLite deck can enter the same loader/engine path.
  const hasConfirmedAuthSession = hasConfirmedStudyIdentity({
    authStatus,
    userId: authUserId,
    session: authSession,
    localRuntime: isDesktopLocalRuntime(),
  });
  const requestedMode: StudyMode = normalizeStudyMode(searchParams.get("mode") ?? "flip");
  const isPrivateListRoute = isListRoute && !resourceContext.isPublic;
  const {
    prefs,
    updatePrefs,
    setSessionOverrides,
    updateForCurrentScope,
    effectivePreset,
    isHydrating: preferencesHydrating,
  } = useStudyPreferences(authUserId, {
    listId: isPrivateListRoute ? resolvedId : undefined,
    gameMode: requestedMode,
    persistScope: isPrivateListRoute ? "list" : "global",
    canPersistList: isPrivateListRoute,
  });
  // URL overrides are applied at load time inside useStudyPreferences,
  // but the URL is ALSO read directly here as the launch-intent SSOT. A
  // valid resumed session is applied later and intentionally wins over both
  // the URL intent and the current preset.
  const urlDirRaw = searchParams.get("dir") || searchParams.get("direction");
  const urlDirection: Direction | null = urlDirRaw && ["a-b", "b-a", "any"].includes(urlDirRaw)
    ? (urlDirRaw as Direction)
    : null;
  const restoredSessionDirectionRef = useRef<Direction | null>(null);

  // Single canonical mode token for the entire engine + view chain.
  const normalizedMode: StudyMode = requestedMode;

  // SSOT for direction before session restoration: URL wins over prefs. A
  // restored session direction is applied through the ref above and then
  // supersedes this launch-time value.
  const initialDir: Direction = restoredSessionDirectionRef.current ?? urlDirection ?? prefs.direction;
  const initialOrder = prefs.order;
  const canUsePersonalFavorites = authStatus === "authenticated" && Boolean(authUserId);
  const favoriteSubsetResolution = resolvePersonalStudySubset(
    prefs.favoritesOnly ? "favorites" : "all",
    canUsePersonalFavorites,
  );
  const urlFavoritesOnly = favoriteSubsetResolution.subset === "favorites";

  // ── Launch intent explícito do Hub ──
  // `favorites=true|false` na rota é a escolha visível do usuário no momento do
  // clique e vence o preset antigo do modo clicado. Depois que o contexto está
  // hidratado, persistimos essa escolha para lista + modo pelo mecanismo de
  // preferências existente (sem criar um segundo sistema).
  const launchScopeIntent = useMemo<"all" | "favorites" | null>(() => {
    const raw = searchParams.get("favorites");
    if (raw === "true") return "favorites";
    if (raw === "false") return "all";
    return null;
  }, [searchParams]);
  const persistedLaunchIntentRef = useRef(false);
  useEffect(() => {
    if (!launchScopeIntent || persistedLaunchIntentRef.current) return;
    if (preferencesHydrating || authStatus === "initializing") return;
    if (launchScopeIntent === "favorites" && !canUsePersonalFavorites) return;
    persistedLaunchIntentRef.current = true;
    void updateForCurrentScope({ scope: launchScopeIntent });
  }, [
    authStatus,
    canUsePersonalFavorites,
    launchScopeIntent,
    preferencesHydrating,
    updateForCurrentScope,
  ]);
  
  // Derive initial game settings from persistent prefs
  // NOTE: only used as initialSettings on first engine init; live updates flow via setGameSettings effect below
  const initialGameSettings = useMemo(() => ({
    mode: (initialOrder === "sequential" ? "sequential" : "random") as "sequential" | "random",
    subset: (urlFavoritesOnly ? "favorites" : "all") as "all" | "favorites",
    fastMode: prefs.fastMode,
  }), [initialOrder, urlFavoritesOnly, prefs.fastMode]);
  const sessionContext = useMemo(() => ({
    direction: effectivePreset.direction,
    playTarget: effectivePreset.playTarget,
    writeActivityMode: effectivePreset.writeActivityMode,
    writeRewriteSide: effectivePreset.writeRewriteSide,
    writeCorrectionMode: effectivePreset.writeCorrectionMode,
  }), [effectivePreset.direction, effectivePreset.playTarget, effectivePreset.writeActivityMode, effectivePreset.writeCorrectionMode, effectivePreset.writeRewriteSide]);
  
  // Goal context
  const fromGoalId = searchParams.get("from_goal");
  const fromStepId = searchParams.get("from_step");

  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [deckLoadState, setDeckLoadState] = useState<StudyDeckLoadState>({ phase: "idle" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loadGenerationRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadContextRef = useRef("");
  const loading = isStudyDeckLoading(deckLoadState);
  const confirmedEmpty = deckLoadState.phase === "confirmed-empty";
  const loadFailure = studyDeckRecoveryReason(deckLoadState);
  const [showExitDialog, setShowExitDialog] = useState(false);
  const [showSkipDialog, setShowSkipDialog] = useState(false);
  const [listTitle, setListTitle] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  // userId mirrors authUserId from AuthContext (single source of truth).
  // Keeping the same local name minimizes diff to call sites below.
  const userId = authUserId;
  const [listSettings, setListSettings] = useState<ListSettings>(getDefaultListSettings());
  // The study resource is the authority for Reforço. undefined means its
  // metadata is still loading; null means a personal list.
  const [sourceInstitutionId, setSourceInstitutionId] = useState<string | null | undefined>(undefined);
  /** Mobile: caixa de ferramentas do topo in-game (bottom sheet). */
  const [sessionToolsOpen, setSessionToolsOpen] = useState(false);
  const [doubtOpen, setDoubtOpen] = useState(false);
  /** Mantido no Study para sobreviver a reconstruções de fila/sessão. */
  const [sessionSettingsOpen, setSessionSettingsOpen] = useState(false);
  /**
   * Preferências do Flip que antes viviam como botões na superfície do jogo.
   * Elas são configuração de sessão, não ação de card: ficam na caixa de
   * ferramentas para o card não competir com controles redundantes.
   */
  const personal = isPersonalEdition();
  const [flipEntryAudioLanguage, setFlipEntryAudioLanguage] = useState(() => readFlipEntryAudioPreference("language"));
  const [flipEntryAudioKnowledge, setFlipEntryAudioKnowledge] = useState(() => readFlipEntryAudioPreference("knowledge"));
  const [flipDoomScroll, setFlipDoomScroll] = useState(readFlipDoomScrollPreference);
  const toggleFlipDoomScroll = useCallback((next: boolean) => {
    setFlipDoomScroll(next);
    writeFlipDoomScrollPreference(next);
  }, []);
  const [learningNoteOpen, setLearningNoteOpen] = useState(false);
  const [learningNoteSaving, setLearningNoteSaving] = useState(false);
  const layerAttemptStateRef = useRef<LayerAttemptState>(createLayerAttemptState());
  const currentLayerAttemptRef = useRef<LayerAttemptSnapshot | null>(null);
  const cardTimingRef = useRef<{ key: string | null; startedAt: number; pausedAt: number | null; pausedMs: number }>({
    key: null,
    startedAt: 0,
    pausedAt: null,
    pausedMs: 0,
  });
  const [listSystemKind, setListSystemKind] = useState<"user" | "attention_points" | "reinforcement" | "word_reinforcement">("user");
  // In-game card editor (uses the same EditFlashcardDialog as ListDetail)
  const [editingFlashcard, setEditingFlashcard] = useState<Flashcard | null>(null);
  // Tracks the currently visible layer id (for layered cards). Set up in an
  // effect below; consumed by handleNext / favorites toggles so they target
  // the visible layer rather than the deck entry-point.
  const displayedCardIdRef = useRef<string | null>(null);
  const answeredCardKeyRef = useRef<string | null>(null);
  const skipCardKeyRef = useRef<string | null>(null);
  const exitInFlightRef = useRef(false);
  const { selectedInstitution, loading: institutionLoading } = useInstitution();
  useEffect(() => {
    if (isListRoute) return;
    setSourceInstitutionId(resolveCollectionStudyInstitutionId({
      institutionLoading,
      selectedInstitutionId: selectedInstitution?.id ?? null,
      isPublicRoute: resourceContext.isPublic,
    }));
  }, [institutionLoading, isListRoute, resourceContext.isPublic, selectedInstitution?.id]);
  const [isSavingExit, setIsSavingExit] = useState(false);
  const queryClient = useQueryClient();
  const { data: ruleCounts } = useQuery({
    queryKey: ["study-rule-counts"],
    queryFn: countStudyItemsByList,
    enabled: EDITION_FEATURES.advancedStudy && isListRoute && !!id,
  });
  const ruleCount = id ? ruleCounts?.get(id) ?? 0 : 0;
  const resumeInstitutionId = selectedInstitution?.id ?? null;
  // Sessão pedida pelo banner "Continuar". Só é aceita quando o recurso e o
  // modo do ponteiro coincidem com a rota atual.
  // A URL (`resume_session`) é a fonte durável — sobrevive a refresh, PWA
  // reiniciada, aba descartada e deep link. location.state fica como
  // compatibilidade para navegações internas antigas.
  const requestedResumeSessionId = useMemo(() => {
    const fromUrl = parseRequestedResumeSessionId(searchParams);
    if (fromUrl) return fromUrl;
    const state = location.state as {
      resumeSessionId?: unknown;
      resumeResourceId?: unknown;
      resumeGameMode?: unknown;
    } | null;
    if (!state || typeof state.resumeSessionId !== "string") return null;
    if (state.resumeResourceId && state.resumeResourceId !== resolvedId) return null;
    if (state.resumeGameMode && state.resumeGameMode !== normalizedMode) return null;
    return state.resumeSessionId;
  }, [location.state, normalizedMode, resolvedId, searchParams]);
  
  // Direction state for flip mode selector
  const [flipDirection, setFlipDirection] = useState<Direction>(initialDir);
  
  // Completion modal
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [completionWasRestored, setCompletionWasRestored] = useState(false);

  // Persistent completion key — uses urlFavoritesOnly (the prefs-derived value),
  // which is the SSOT before engine init. After init, gameSettings.subset is the
  // SSOT, but the key intentionally tracks the user-requested filter for stability.
  // Includes userId (or "anon") so completion state of one account does NOT leak
  // to another on the same device.
  const completionKey = useMemo(() => {
    if (!resolvedId) return null;
    const scope = authUserId || "anon";
    return `study-completed:${scope}:${resolvedId}:${normalizedMode}:${initialDir}:${urlFavoritesOnly}`;
  }, [resolvedId, normalizedMode, initialDir, urlFavoritesOnly, authUserId]);

  const settingsRoute = useMemo(() => buildStudySettingsRoute({
    pathname: window.location.pathname,
    resolvedId,
    isListRoute,
    searchParams,
  }), [resolvedId, isListRoute, searchParams]);
  const returnRoute = useMemo(() => EDITION_FEATURES.reinforcement && listSystemKind === "word_reinforcement" ? "/word-reinforcement"
    : EDITION_FEATURES.reinforcement && listSystemKind === "reinforcement" ? "/reinforcement" : buildStudyReturnRoute({
    pathname: window.location.pathname,
    resolvedId,
    isListRoute,
    searchParams,
  }), [resolvedId, isListRoute, searchParams, listSystemKind]);
  // isListRoute is now derived once at the top of the component (from useParams).
  
  // Fetch favorites for filtering (strictly scoped to the current list/collection)
  const favoritesScope = useMemo(() => {
    if (!resolvedId) return undefined;
    return isListRoute ? { listId: resolvedId } : { collectionId: resolvedId };
  }, [resolvedId, isListRoute]);
  const favoritesQuery = useFavorites(userId, 'flashcard', favoritesScope);
  const favorites = favoritesQuery.data ?? [];
  // `toggleFavorite` (per-id, legacy) still used outside the study flow.
  // Study itself now uses the atomic group-aware mutation below.
  const toggleFavorite = useToggleFavorite();
  const setFavoriteGroup = useSetFavoriteGroup();

  // Red List / Foco Vermelho HIBERNADOS: com a flag desligada o runtime nao
  // le nem grava user_red_list. Os dados historicos ficam preservados.
  const redListEnabled = getFlag("red_list_enabled");
  const redListQuery = useRedList(
    redListEnabled ? userId : undefined,
    redListEnabled && isListRoute ? resolvedId : undefined,
  );
  const redListIds = redListQuery.data ?? [];
  const toggleRedList = useToggleRedList();
  const setRedListGroup = useSetRedListGroup();

  // Special cards (independent queue for IA explanation export). Scope-less:
  // the list of special flashcard ids is global per user, but we still pass
  // listId on insert for traceability.
  const { data: specialIds = [] } = useSpecialFlashcards(userId);
  const setSpecialLayer = useSetSpecialLayer(userId);
  const institutionId = selectedInstitution?.id ?? null;
  const reinforcementQuery = useReinforcement(userId, sourceInstitutionId);
  const reinforcementMutation = useReinforcementMutation(userId, sourceInstitutionId);

  const listId = isListRoute ? resolvedId : undefined;
  const imageRule = useImageBeforeAnswer(listId);

  // The glossary of a large library must not compete with the first card: hold it back
  // until a card is on screen, then load it when the browser is idle. While it is held
  // the hook reports "pending", so the UI says the notes are still arriving and never
  // shows "no glossary" for words that simply have not been looked up yet.
  const [glossaryStartReleased, setGlossaryStartReleased] = useState(false);

  // Load list glossary for merged hints (skip fetch when feature disabled)
  const {
    activeGlossary: listGlossary,
    effectiveReady: glossaryEffectiveReady,
    degraded: glossaryDegraded,
    refetch: refetchGlossary,
    status: glossaryStatus,
  } = useListGlossary(FEATURE_FLAGS.glossary_enabled && EDITION_FEATURES.glossary ? listId : undefined, { deferStart: !glossaryStartReleased });

  // The visible deck follows a local session scope immediately. Preferences
  // remain persistence only; they are not used as a delayed live filter.
  const [deckSubset, setDeckSubset] = useState<"all" | "favorites">(initialGameSettings.subset);
  const activeDeckSubset = canUsePersonalFavorites ? deckSubset : "all";
  const [redFocusActiveForDeck, setRedFocusActiveForDeck] = useState(false);
  // Scope data readiness is resolved by the shared policy so that every study
  // mode (including the Write > Rewrite activity) treats loading and failures
  // as non-empty states.
  const favoritesScopeStatus = resolveStudyScopeDataStatus({
    required: activeDeckSubset === "favorites",
    userId,
    query: {
      isSuccess: favoritesQuery.isSuccess,
      isError: favoritesQuery.isError,
      fetchStatus: favoritesQuery.fetchStatus,
      isPlaceholderData: favoritesQuery.isPlaceholderData,
    },
  });
  const redFocusScopeStatus = resolveStudyScopeDataStatus({
    required: redFocusActiveForDeck,
    userId,
    query: {
      isSuccess: redListQuery.isSuccess,
      isError: redListQuery.isError,
      fetchStatus: redListQuery.fetchStatus,
      isPlaceholderData: redListQuery.isPlaceholderData,
    },
  });
  const favoritesScopeReady = isStudyScopeDataUsable(favoritesScopeStatus);
  const redFocusScopeReady = isStudyScopeDataUsable(redFocusScopeStatus);
  const selectedScopeReady = favoritesScopeReady && redFocusScopeReady;
  const scopeDataFailed = favoritesScopeStatus === "error" || redFocusScopeStatus === "error";
  const restoredSessionSettingsRef = useRef<string | null>(null);

  const handleSessionSettingsRestored = useCallback((settings: StudySessionSettingsSnapshot) => {
    const identity = JSON.stringify(settings);
    if (restoredSessionSettingsRef.current === identity) return;
    restoredSessionSettingsRef.current = identity;
    restoredSessionDirectionRef.current = settings.direction;
    const subset = resolvePersonalStudySubset(settings.subset, canUsePersonalFavorites).subset;
    setDeckSubset(subset);
    setRedFocusActiveForDeck(redListEnabled && settings.redFocus);
    setFlipDirection(settings.direction);
    setSessionOverrides({
      direction: settings.direction,
      order: settings.order,
      scope: subset,
      fastMode: settings.fastMode,
      studyFlowMode: settings.studyFlowMode,
      playTarget: legacyPlayToTarget(settings.playMode, settings.playSide, settings.direction),
      ...(settings.writeActivityMode ? { writeActivityMode: settings.writeActivityMode } : {}),
      ...(settings.writeRewriteSide ? { writeRewriteSide: settings.writeRewriteSide } : {}),
      ...(settings.writeCorrectionMode ? { writeCorrectionMode: settings.writeCorrectionMode } : {}),
    });
  }, [canUsePersonalFavorites, setSessionOverrides]);

  useEffect(() => {
    restoredSessionDirectionRef.current = null;
    restoredSessionSettingsRef.current = null;
  }, [authUserId, normalizedMode, resolvedId]);

  const effectiveFlashcards = useMemo(() => {
    const scoped = filterCardsForStudyScope({
      cards: flashcards,
      favoriteIds: favorites,
      redListIds,
      settings: { subset: activeDeckSubset, redFocus: redFocusActiveForDeck },
    });

    return scoped;
  }, [activeDeckSubset, flashcards, favorites, redListIds, redFocusActiveForDeck]);

  // The card payload remains immutable. When legacy metadata contradicts a
  // strong aggregate signal from the deck, only the session's effective side
  // languages/labels are projected here for instructions and TTS.
  const deckOrientation = useMemo(
    () => resolveDeckOrientation({
      langA: listSettings.langA,
      langB: listSettings.langB,
      cards: flashcards,
    }),
    [flashcards, listSettings.langA, listSettings.langB],
  );
  const effectiveSideLabels = useMemo(
    () => resolveEffectiveSideLabels({
      labelA: listSettings.labelsA,
      labelB: listSettings.labelsB,
      inverted: deckOrientation.inverted,
    }),
    [deckOrientation.inverted, listSettings.labelsA, listSettings.labelsB],
  );
  const effectiveStudySettings = useMemo(
    () => ({
      ...listSettings,
      langA: deckOrientation.langA,
      langB: deckOrientation.langB,
      labelsA: effectiveSideLabels.labelA,
      labelsB: effectiveSideLabels.labelB,
    }),
    [deckOrientation.langA, deckOrientation.langB, effectiveSideLabels.labelA, effectiveSideLabels.labelB, listSettings],
  );
  const sideAgnosticStudy = isSideAgnosticStudyType(effectiveStudySettings.studyType);
  const flipEntryAudio = sideAgnosticStudy ? flipEntryAudioKnowledge : flipEntryAudioLanguage;
  const toggleFlipEntryAudio = useCallback((next: boolean) => {
    if (sideAgnosticStudy) setFlipEntryAudioKnowledge(next);
    else setFlipEntryAudioLanguage(next);
    writeFlipEntryAudioPreference(next, sideAgnosticStudy ? "knowledge" : "language");
  }, [sideAgnosticStudy]);
  const emptyStudyScope = deckLoadState.phase === "ready"
    && selectedScopeReady
    && flashcards.length > 0
    && effectiveFlashcards.length === 0
    ? redFocusActiveForDeck
      ? "red-focus" as const
      : activeDeckSubset === "favorites"
        ? "favorites" as const
        : null
    : null;

  // Memoize flashcards to prevent unstable references triggering re-init
  const prevIdsRef = useRef<string>("");
  const stableFlashcards = useMemo(() => {
    const ids = effectiveFlashcards.map(f => f.id).join(",");
    if (ids === prevIdsRef.current) return effectiveFlashcards;
    prevIdsRef.current = ids;
    return effectiveFlashcards;
  }, [effectiveFlashcards]);

  // A session may only receive cards after the complete preset for this exact
  // account/list/mode context has been applied to the engine. This prevents a
  // default preset from winning a race against the saved account preset.
  const presetContextKey = `${authUserId ?? "anon"}:${resolvedId}:${normalizedMode}`;
  const [appliedPresetContext, setAppliedPresetContext] = useState<string | null>(null);
  const sessionPresetReady = !preferencesHydrating && appliedPresetContext === presetContextKey;
  const deckReadyForEngine = (deckLoadState.phase === "ready" || confirmedEmpty)
    && sessionPresetReady
    && selectedScopeReady;
  // A partially read deck is shown, but nothing is written from it (see the loader's complete flag).
  const deckComplete = deckLoadState.phase === "ready" ? deckLoadState.complete !== false : true;
  // Offline snapshot whose verification still matches: progress may stay local until reconnection.
  const deckOfflineProven = deckLoadState.phase === "ready" && deckLoadState.offline === true && deckLoadState.complete === true;
  const engineFlashcards = deckReadyForEngine ? stableFlashcards : [];

  const {
    currentIndex,
    correctCount,
    errorCount,
    skippedCount,
    results,
    isFinished,
    isLoading: studyLoading,
    initializationState,
    initializationError,
    isCompleting,
    isRestarting,
    totalCards,
    recordResult,
    goToNext,
    goToPrevious,
    navigateNext,
    navigatePrevious,
    canGoPrevious,
    canGoNext,
    roundNumber,
    roundCorrect,
    roundErrors,
    roundRecovered,
    hasMoreRounds,
    isGameComplete,
    startNextRound,
    resetSession,
    retryInitialization,
    startFreshSession,
    restartSession,
    gameSettings,
    setGameSettings,
    unseenCardsCount,
    missedCardsCount,
    masteryStatus,
    masteryRoundSummary,
    masteryTotalEligible,
    masteryMasteredCount,
    completeSession,
    discardSession,
    cardsOrder,
    saveProgressNow,
    sessionId: engineSessionId,
    studySnapshotKey,
    restoredSessionLayer,
  } = useStudyEngine(
    listId,
    engineFlashcards,
    normalizedMode,
    false,
    favorites,
    initialGameSettings,
    redListIds,
    authUserId,
    effectivePreset.studyFlowMode,
    sessionContext,
    deckReadyForEngine,
    handleSessionSettingsRestored,
    resolvedId,
    requestedResumeSessionId,
    sessionPresetReady,
    deckComplete,
    deckOfflineProven,
  );

  // A new queue reference represents a new answerable session/round. Resetting
  // this guard prevents a restarted session with the same first card from
  // inheriting the previous click lock.
  useEffect(() => {
    answeredCardKeyRef.current = null;
  }, [cardsOrder]);

  // Derive favoritesOnly from the unified gameSettings (single source of truth for UI display)
  const favoritesOnly = canUsePersonalFavorites && gameSettings.subset === 'favorites';
  const redFocusActive = redListEnabled && !!gameSettings.redFocus;
  // Derive order from unified gameSettings
  const order = gameSettings.mode === 'sequential' ? 'asc' : 'random';
  // Mastery UI (sem setas de navegação) só quando o formato efetivo é mastery_rounds.
  const masteryProgressActive = effectivePreset.studyFlowMode === "mastery_rounds" && masteryStatus !== null;
  const overallTotalCards = masteryProgressActive ? masteryTotalEligible : totalCards;
  const studyProgressMetrics = resolveStudyProgressMetrics({
    mode: masteryProgressActive ? "mastery" : "continuous",
    overallTotal: overallTotalCards,
    masteredTotal: masteryMasteredCount,
    currentIndex,
    currentRoundTotal: totalCards,
  });

  // ── Sync flipDirection only after the preset source has settled ──
  useEffect(() => {
    if (preferencesHydrating) return;
    // Direção EFETIVA: no Modo gamificado é sempre automática (`any`) em todos
    // os modos, sem destruir a preferência base do usuário.
    setFlipDirection(resolveEffectiveStudyDirection(
      restoredSessionDirectionRef.current ?? urlDirection ?? prefs.direction,
      effectivePreset.studyFlowMode,
    ));
  }, [preferencesHydrating, urlDirection, prefs.direction, effectivePreset.studyFlowMode]);

  // Apply one immutable starting preset for each account/list/mode context.
  // Later changes come only through the controlled settings handlers.
  useEffect(() => {
    if (preferencesHydrating || authStatus === "initializing") return;
    if (appliedPresetContext === presetContextKey) return;
    setGameSettings({
      mode: prefs.order === "sequential" ? "sequential" : "random",
      subset: resolvePersonalStudySubset(
        prefs.favoritesOnly ? "favorites" : "all",
        canUsePersonalFavorites,
      ).subset,
      fastMode: prefs.fastMode,
      redFocus: false,
    });
    setDeckSubset(resolvePersonalStudySubset(
      prefs.favoritesOnly ? "favorites" : "all",
      canUsePersonalFavorites,
    ).subset);
    setRedFocusActiveForDeck(false);
    setAppliedPresetContext(presetContextKey);
    if (import.meta.env.DEV) {
      console.debug("[Study] Restored starting preset", {
        context: presetContextKey,
        mode: normalizedMode,
        order: prefs.order,
        favoritesOnly: prefs.favoritesOnly,
        fastMode: prefs.fastMode,
        direction: prefs.direction,
        studyFlowMode: effectivePreset.studyFlowMode,
      });
    }
  }, [
    appliedPresetContext,
    authStatus,
    canUsePersonalFavorites,
    effectivePreset.studyFlowMode,
    normalizedMode,
    preferencesHydrating,
    prefs.direction,
    prefs.fastMode,
    prefs.favoritesOnly,
    prefs.order,
    presetContextKey,
    setGameSettings,
  ]);

  // Direção estável por card
  const decideDirection = (idx: number): Direction => {
    // flipDirection is the SSOT for ALL modes, not just flip
    const dir = flipDirection;
    if (dir !== "any") {
      return dir;
    }
    // For "any": use a STABLE hash on the card id, not the array index.
    // Index-based alternation makes the same card flip direction whenever the
    // session is re-shuffled — which feels random/broken to the user.
    // hashToBool(cardId) guarantees the same card always shows the same side
    // in "any" mode (single source of truth: src/features/study/lib/gameCore).
    const cardId = cardsOrder[idx];
    if (!cardId) return idx % 2 === 0 ? "b-a" : "a-b";
    return hashToBool(cardId) ? "a-b" : "b-a";
  };
  
  // Estudo Geral has no semantic source/target side. Keep a stable
  // front -> back presentation instead of applying language-direction rules.
  const resolvedDirection: Direction = sideAgnosticStudy
    ? "a-b"
    : decideDirection(currentIndex);
  
  // Which exercise is on screen: "mixed" rotates, and knowledge has no pronunciation (the exercise registry decides).
  const effectiveMode = resolveExercise(normalizedMode, currentIndex, sideAgnosticStudy) as Exclude<StudyMode, "mixed">;
  const isPronunciationMode = effectiveMode === "pronunciation";
  // Flip extenso: navegação livre (botão, teclado e swipe), sem avaliação.
  const flipFreeNavigation = effectiveMode === "flip" && !masteryProgressActive;


  // Reload flashcards ONLY when the underlying list/collection changes.
  // Order/direction/favorites are applied locally (in effectiveFlashcards or by
  // shuffling) — they must NOT trigger a fresh DB query, which would reset the
  // session and re-init the engine for free.
  useEffect(() => {
    const access = resolveStudyAccess({
      authStatus,
      isPortalRoute: resourceContext.isPublic,
      userId: authUserId,
    });
    setFlashcards([]);
    setListTitle(null);
    setSourceInstitutionId(undefined);
    setListSystemKind("user");
    setVideoInfo(null);
    if (access === "denied") {
      setDeckLoadState({ phase: "recoverable-error", reason: "auth-required" });
      return;
    }
    if (access === "wait") {
      setDeckLoadState({ phase: "waiting-auth", reason: "auth" });
      const timeoutId = setTimeout(() => {
        setDeckLoadState({ phase: "recoverable-error", reason: "auth-timeout" });
      }, STUDY_RECOVERY_WATCHDOG_MS);
      return () => clearTimeout(timeoutId);
    }
    if (!resourceContext.isPublic && !hasConfirmedAuthSession) {
      setDeckLoadState({ phase: "waiting-auth", reason: "auth" });
      const timeoutId = setTimeout(() => {
        setDeckLoadState({ phase: "recoverable-error", reason: "session-timeout" });
      }, STUDY_RECOVERY_WATCHDOG_MS);
      return () => clearTimeout(timeoutId);
    }
    void loadFlashcards();
    return () => {
      loadAbortRef.current?.abort();
      loadGenerationRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resolvedId,
    hasConfirmedAuthSession,
    authStatus,
    authUserId,
    loadAttempt,
    resourceContext.isPublic,
    resourceContext.resourceKind,
    resourceContext.source,
  ]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Prioridade explícita: overlay superior → overlay secundário →
      // ferramentas → campo de edição → Study → "Salvar e sair". O Study só
      // pode abrir o diálogo de saída quando nenhuma outra superfície estiver
      // ativa; fechar o glossário com Escape não pode pedir para sair da sessão.
      if (shouldBlockSessionEscape(e)) return;
      setShowExitDialog(true);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, []);

  // Uma superfície interativa principal por vez: a Sheet de ferramentas e o
  // Dialog de configurações nunca ficam ativos juntos.
  useEffect(() => {
    if (sessionSettingsOpen) setSessionToolsOpen(false);
  }, [sessionSettingsOpen]);

  // Auto-open completion modal when activity finishes OR on re-entry if already completed
  useEffect(() => {
    if (isFinished && isGameComplete) {
      setCompletionWasRestored(false);
      setShowCompletionModal(true);
      // Persist completion state
      if (completionKey) {
        try { localStorage.setItem(completionKey, Date.now().toString()); } catch {}
      }
      return;
    }
    setShowCompletionModal(false);
    if (completionKey && !isGameComplete) {
      try { localStorage.removeItem(completionKey); } catch {}
    }
  }, [isFinished, isGameComplete, completionKey]);

  // Fase 5: mede uso real de visitante sem conta. Sem PII: so o modo e a
  // identidade publica da lista; nenhum id de usuario sai daqui.
  useEffect(() => {
    if (authUserId || !resolvedId) return;
    void trackProductEventOnce(
      `guest-start:${resolvedId}:${normalizedMode}`,
      "guest_game_start",
      { mode: normalizedMode },
      { surface: "study" },
    );
  }, [authUserId, resolvedId, normalizedMode]);

  useEffect(() => {
    if (authUserId || !isFinished || !isGameComplete) return;
    void trackProductEventOnce(
      `guest-complete:${completionKey ?? resolvedId}`,
      "guest_game_complete",
      { mode: normalizedMode },
      { surface: "study" },
    );
  }, [authUserId, isFinished, isGameComplete, completionKey, resolvedId, normalizedMode]);

  // On mount: check if this session was already completed and show restart prompt
  useEffect(() => {
    if (!completionKey || loading || studyLoading || !sessionPresetReady) return;
    try {
      const saved = localStorage.getItem(completionKey);
      if (saved) {
        setCompletionWasRestored(true);
        setShowCompletionModal(true);
      }
    } catch {}
  }, [completionKey, loading, sessionPresetReady, studyLoading]);

  const loadFlashcards = async () => {
    if (!resolvedId) return;

    loadAbortRef.current?.abort();
    const abortController = new AbortController();
    loadAbortRef.current = abortController;
    const generation = ++loadGenerationRef.current;
    const requestContextKey = buildStudyDeckRequestContextKey({
      ...resourceContext,
      userId: authUserId,
    });
    loadContextRef.current = requestContextKey;
    const isGenerationCurrent = () => loadGenerationRef.current === generation
      && loadContextRef.current === requestContextKey;
    const isCurrent = () => isStudyDeckRequestCurrent({
      activeGeneration: loadGenerationRef.current,
      generation,
      activeContextKey: loadContextRef.current,
      contextKey: requestContextKey,
      signal: abortController.signal,
    });
    const requestId = createStudyDeckRequestId();
    const loadStartedAt = performance.now();
    setDeckLoadState({
      phase: loadAttempt > 0 ? "retrying" : "loading",
      attempt: loadAttempt,
      requestId,
    });

    if (import.meta.env.DEV) {
      console.debug("[Study] Loading flashcards", {
        requestId,
        generation,
        resourceId: resolvedId,
        resourceKind: resourceContext.resourceKind,
        source: resourceContext.source,
        public: resourceContext.isPublic,
        authStatus,
      });
    }
    logStudyRuntime("deck-load-start", {
      requestId,
      generation,
      resourceId: resolvedId,
      resumeRequested: Boolean(requestedResumeSessionId),
      authConfirmed: hasConfirmedAuthSession,
    });

    try {

    // Offline fallback
    if (!isDesktopLocalRuntime() && !navigator.onLine && isListRoute) {
      try {
        const offlineData = await withStudyRuntimeTimeout(
          getOfflineList(resolvedId, userId),
          STUDY_REMOTE_RESTORE_TIMEOUT_MS,
          "offline-list",
        );
        if (!isCurrent()) return;
        if (offlineData) {
          const grouped = prepareLayeredStudyDeck(offlineData.flashcards as any[]);
          const orderedData = initialOrder === "random" ? shuffleArray([...grouped]) : grouped;
          // An offline cache is a recovery source, not authoritative evidence
          // that the list is empty. Older/partial caches can legitimately
          // contain metadata without the deck; never show the destructive
          // empty state or create a session from that ambiguous result.
          if (orderedData.length === 0) {
            setDeckLoadState({
              phase: "empty-unconfirmed",
              reason: "offline-empty",
              requestId,
              source: resourceContext.source,
            });
            return;
          }
          setFlashcards(orderedData as Flashcard[]);
          // An offline snapshot is complete only when its download verification still matches it.
          const proof = proveOfflineDeck({ snapshot: offlineData, listId: resolvedId, userId });
          setDeckLoadState({
            phase: "ready",
            requestId,
            source: resourceContext.source,
            rawCount: offlineData.flashcards.length,
            playableCount: orderedData.length,
            complete: proof.proven,
            offline: true,
          });
          if (!proof.proven) {
            toast.warning("Modo offline sem comprovação de integridade: o progresso desta sessão não será salvo.");
          }
          setListTitle(offlineData.listMeta.title);
          setSourceInstitutionId((offlineData.listMeta as any).institution_id ?? null);
          setListSettings({
            studyType: (offlineData.listMeta.study_type === "general" ? "general" : "language") as "language" | "general",
            langA: offlineData.listMeta.lang_a,
            langB: offlineData.listMeta.lang_b,
            labelsA: offlineData.listMeta.labels_a,
            labelsB: offlineData.listMeta.labels_b,
            ttsEnabled: offlineData.listMeta.tts_enabled,
          });
          toast.info("Usando dados offline");
          return;
        }
      } catch {
        // fall through
      }
      setDeckLoadState({ phase: "recoverable-error", reason: "offline-unavailable", requestId });
      return;
    }
    
    // Clara Master P0 — auth is owned by AuthContext. No local re-fetch here.
    // ── PERF: Fetch flashcards + list metadata in parallel ──
    const deckResult = await withStudyRuntimeTimeout(
      loadStudyDeck<Flashcard>({
        requestId,
        resourceKind: resourceContext.resourceKind,
        resourceId: resolvedId,
        source: resourceContext.source,
        hasConfirmedSession: hasConfirmedAuthSession,
        signal: abortController.signal,
        fetchPage: (from, to) => fetchStudyDeckPage<Flashcard>({
          ...resourceContext,
          signal: abortController.signal,
          from,
          to,
        }),
        verifyCompleteness: async () => {
          const probe = await probeStudyDeckAvailability({ ...resourceContext, signal: abortController.signal });
          return probe.status === "verified" && probe.resourceExists ? probe.rawCount : null;
        },
        verifyAvailability: () => probeStudyDeckAvailability({
          ...resourceContext,
          signal: abortController.signal,
        }),
        prepare: (rawCards) => prepareLayeredStudyDeck(rawCards),
      }),
      STUDY_REQUIRED_LOAD_TIMEOUT_MS,
      resourceContext.isPublic ? "portal-cards" : "study-cards",
      () => abortController.abort(),
    );

    if (!isCurrent()) return;
    if (deckResult.status === "confirmed-empty") {
      setFlashcards([]);
      setDeckLoadState({
        phase: "confirmed-empty",
        requestId: deckResult.requestId,
        source: deckResult.source,
      });
      return;
    }
    if (deckResult.status === "unconfirmed") {
      // A previously downloaded copy is scoped to this exact list and user.
      // It is a recovery source only: it never overwrites the database and is
      // not treated as proof that the remote list still exists.
      if (isListRoute && deckResult.reason === "resource-unavailable") {
        try {
          const offlineData = await withStudyRuntimeTimeout(
            getOfflineList(resolvedId, userId),
            STUDY_REMOTE_RESTORE_TIMEOUT_MS,
            "offline-resource-recovery",
          );
          if (offlineData?.flashcards.length) {
            const grouped = prepareLayeredStudyDeck(offlineData.flashcards as any[]);
            const orderedData = initialOrder === "random" ? shuffleArray([...grouped]) : grouped;
            setFlashcards(orderedData as Flashcard[]);
            const proof = proveOfflineDeck({ snapshot: offlineData, listId: resolvedId, userId });
            setDeckLoadState({
              phase: "ready",
              requestId: deckResult.requestId,
              source: deckResult.source,
              rawCount: offlineData.flashcards.length,
              playableCount: orderedData.length,
              complete: proof.proven,
              offline: true,
            });
            if (!proof.proven) {
              toast.warning("Modo offline sem comprovação de integridade: o progresso desta sessão não será salvo.");
            }
            setListTitle(offlineData.listMeta.title);
            setSourceInstitutionId((offlineData.listMeta as any).institution_id ?? null);
            setListSettings({
              studyType: offlineData.listMeta.study_type === "general" ? "general" : "language",
              langA: offlineData.listMeta.lang_a,
              langB: offlineData.listMeta.lang_b,
              labelsA: offlineData.listMeta.labels_a,
              labelsB: offlineData.listMeta.labels_b,
              ttsEnabled: offlineData.listMeta.tts_enabled,
            });
            toast.info("Usando a última cópia local salva para recuperar esta sessão. O banco não foi alterado.");
            return;
          }
        } catch {
          // Continue with the authoritative recovery screen below.
        }
      }
      setFlashcards([]);
      setDeckLoadState({
        phase: "empty-unconfirmed",
        requestId: deckResult.requestId,
        source: deckResult.source,
        reason: deckResult.reason,
      });
      return;
    }

    const metadataClient = resourceContext.isPublic ? publicSupabase : supabase;
    const listPromise = isListRoute
      ? isDesktopLocalRuntime() && !resourceContext.isPublic
        ? getLocalList("local-admin", resolvedId).then((localList) => ({ data: localList }))
        : metadataClient
            .from("lists")
            .select("title, folder_id, institution_id, study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled, system_kind")
            .eq("id", resolvedId)
            .abortSignal(abortController.signal)
            .maybeSingle()
      : Promise.resolve({ data: null });

    // Layered cards: collapse each [CAMADAS] group into a SINGLE deck entry.
    // The entry-point carries `__layers` with the full ordered group; the
    // view then lets the user navigate "Camada anterior/Próxima camada"
    // INSIDE the same deck position. Principals/aggregators never play.
    const studyableCards = deckResult.playableCards;
    const rawData = initialOrder === "random" ? shuffleArray([...studyableCards]) : studyableCards;
    
    // ── PERF: Pre-parse word_hints at load time (off the render path) ──
    // Also pre-parse hints inside __layers, since the visible card may be
    // a layer and rendering reads preParsedHints from it.
    const preParse = (c: any) => ({
      ...c,
      preParsedHints: c.word_hints ? parseExtendedWordHints(c.word_hints) : undefined,
    });
    const orderedData: Flashcard[] = rawData.map((card: any) => {
      const base = preParse(card);
      if (Array.isArray(card.__layers)) {
        base.__layers = card.__layers.map(preParse);
      }
      return base;
    });

    // Cards are the only required dependency for the first playable render.
    // Metadata may continue loading within its own bounded window.
    setFlashcards(orderedData);
    setDeckLoadState({
      phase: "ready",
      requestId: deckResult.requestId,
      source: deckResult.source,
      rawCount: deckResult.rawCards.length,
      playableCount: deckResult.playableCards.length,
      complete: deckResult.status === "ready" ? deckResult.complete : true,
    });
    logStudyRuntime("deck-ready", {
      requestId,
      generation,
      cards: deckResult.playableCards.length,
      elapsedMs: Math.round(performance.now() - loadStartedAt),
    });

    const listResult = await withStudyRuntimeTimeout(
      listPromise,
      STUDY_REMOTE_RESTORE_TIMEOUT_MS,
      "list-metadata",
      () => abortController.abort(),
    ).catch(() => ({ data: null }));
    if (!isCurrent()) return;
    const listData = listResult.data as any;

    if (isListRoute && listData) {
      setListTitle(listData.title);
      setSourceInstitutionId(resolveStudySourceInstitutionId({
        resourceKind: "list",
        listInstitutionId: listData.institution_id,
        selectedInstitutionId: selectedInstitution?.id ?? null,
      }));
      setListSystemKind(
        listData.system_kind === "reinforcement" || listData.system_kind === "attention_points" || listData.system_kind === "word_reinforcement"
          ? listData.system_kind
          : "user",
      );

      // ── PERF: Fetch folder + video in parallel ──
      const folderPromise = listData.folder_id
        ? isDesktopLocalRuntime() && !resourceContext.isPublic
          ? getLocalFolder("local-admin", listData.folder_id).then((folder) => ({ data: folder }))
          : metadataClient
              .from("folders")
              .select("study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled")
              .eq("id", listData.folder_id)
              .abortSignal(abortController.signal)
              .maybeSingle()
        : Promise.resolve({ data: null });

      const videoPromise = listData.folder_id && !(isDesktopLocalRuntime() && !resourceContext.isPublic)
        ? metadataClient
            .from("videos")
            .select("video_id, title")
            .eq("folder_id", listData.folder_id)
            .eq("is_published", true)
            .order("order_index", { ascending: true })
            .limit(1)
            .abortSignal(abortController.signal)
            .maybeSingle()
        : Promise.resolve({ data: null });

      const [folderResult, videoResult] = await withStudyRuntimeTimeout(
        Promise.all([folderPromise, videoPromise]),
        STUDY_REMOTE_RESTORE_TIMEOUT_MS,
        "study-metadata",
        () => abortController.abort(),
      ).catch(() => [{ data: null }, { data: null }] as const);
      if (!isCurrent()) return;

      const resolved = resolveEffectiveListSettings(listData, folderResult.data);
      
      // ── PERF: Batch state updates together ──
      setListSettings({
        studyType: resolved.studyType as "language" | "general",
        langA: resolved.langA,
        langB: resolved.langB,
        labelsA: resolved.labelsA,
        labelsB: resolved.labelsB,
        ttsEnabled: resolved.ttsEnabled,
      });

      if (videoResult.data) {
        setVideoInfo({
          videoId: (videoResult.data as any).video_id,
          title: (videoResult.data as any).title,
        });
      }
    } else if (!isListRoute) {
      setSourceInstitutionId(resolveCollectionStudyInstitutionId({
        institutionLoading,
        selectedInstitutionId: selectedInstitution?.id ?? null,
        isPublicRoute: resourceContext.isPublic,
      }));
    }

    } catch (err) {
      if (!isGenerationCurrent()) return;
      if (err instanceof Error && err.name === "AbortError") {
        setDeckLoadState({ phase: "cancelled", requestId });
        return;
      }
      const reason = normalizeStudyRuntimeFailureReason(err, "cards-load-failed");
      setDeckLoadState({ phase: "recoverable-error", reason, requestId });
      toast.error(reason.startsWith("study-runtime-timeout-")
        ? "A preparação demorou mais que o esperado. Você pode tentar novamente."
        : "Não foi possível carregar os cards. Você pode tentar novamente.");
    }
  };

  const shuffleArray = <T,>(array: T[]): T[] => {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };

  const handleNext = (correct: boolean, skipped: boolean = false) => {
    const identity = resolveStudyAnswerIdentity(
      displayedCardIdRef.current,
      cardsOrder[currentIndex],
    );
    const expectedEngineCardId = cardsOrder[currentIndex];
    if (!identity || !expectedEngineCardId || identity.engineCardId !== expectedEngineCardId) {
      logStudyRuntime("answer-rejected", {
        reason: "card-identity-mismatch",
        expectedCardId: expectedEngineCardId ?? null,
        submittedCardId: identity?.engineCardId ?? null,
        index: currentIndex,
        round: roundNumber,
      });
      toast.error("A sessão precisou reconciliar o card atual. Tente novamente.");
      return;
    }

    // One answer per rendered queue position. This blocks double Enter/click
    // without preventing a legitimate repeated card at a later index/round.
    const answerKey = `${roundNumber}:${currentIndex}:${identity.engineCardId}`;
    if (answeredCardKeyRef.current === answerKey) return;
    answeredCardKeyRef.current = answerKey;

    logStudyRuntime("answer-start", {
      action: skipped ? "skip-unknown" : correct ? "answer-correct" : "answer-incorrect",
      cardId: identity.engineCardId,
      index: currentIndex,
      round: roundNumber,
    });

    const currentLayer = currentLayerAttemptRef.current;
    let playedLayerSnapshot = currentLayer;
    if (currentLayer) {
      const marked = markLayerPlayed(layerAttemptStateRef.current, {
        layerGroupId: currentLayer.layer_group_id,
        currentLayerId: currentLayer.current_layer_id,
        currentLayerIndex: currentLayer.current_layer_index,
        totalLayers: currentLayer.total_layers,
      });
      layerAttemptStateRef.current = marked.state;
      playedLayerSnapshot = marked.snapshot;
      currentLayerAttemptRef.current = marked.snapshot;
    }

    void recordResult(
      identity.progressCardId,
      correct,
      skipped,
      identity.engineCardId,
      {
        sessionId: engineSessionId,
        studyMode: effectiveMode,
        direction: resolvedDirection,
        responseTimeMs: readCurrentResponseTimeMs(),
        skipped,
        revealed: false,
        flowMode: effectivePreset.studyFlowMode,
        roundNumber,
        sourceContext: "study",
        statusGroupUid: playedLayerSnapshot?.layer_group_id ?? null,
        parentCardId: displayedCard?.parent_card_id ?? null,
        layerIndex: playedLayerSnapshot?.current_layer_index ?? null,
        totalLayers: playedLayerSnapshot?.total_layers ?? 1,
        playableGroupId: playedLayerSnapshot?.layer_group_id ?? identity.engineCardId,
        currentLayerNumber: playedLayerSnapshot ? playedLayerSnapshot.current_layer_index + 1 : 1,
        layerAttemptNumber: playedLayerSnapshot?.played_layers_count ?? 1,
        metadata: playedLayerSnapshot
          ? {
            played_layer_ids: playedLayerSnapshot.played_layer_ids,
            played_layers_count: playedLayerSnapshot.played_layers_count,
            all_layers_played: playedLayerSnapshot.all_layers_played,
          }
          : null,
      },
    ).catch((error) => {
      answeredCardKeyRef.current = null;
      logStudyRuntime("answer-error", {
        action: skipped ? "skip-unknown" : correct ? "answer-correct" : "answer-incorrect",
        cardId: identity.engineCardId,
        index: currentIndex,
        round: roundNumber,
        error: error instanceof Error ? error.name : "unknown",
      });
      toast.error("Não foi possível registrar esta ação. Tente novamente.");
    });
    goToNext();
  };

  const currentAnswerKey = `${roundNumber}:${currentIndex}:${cardsOrder[currentIndex] ?? "none"}`;

  const requestSkip = () => {
    if (!cardsOrder[currentIndex] || showSkipDialog) return;
    skipCardKeyRef.current = currentAnswerKey;
    logStudyRuntime("skip-requested", {
      cardId: cardsOrder[currentIndex],
      index: currentIndex,
      round: roundNumber,
    });
    setShowSkipDialog(true);
  };

  const classifySkip = (classification: "known" | "unknown") => {
    if (!showSkipDialog || skipCardKeyRef.current !== currentAnswerKey) {
      setShowSkipDialog(false);
      skipCardKeyRef.current = null;
      toast.info("O card mudou; nenhum pulo foi registrado.");
      return;
    }
    setShowSkipDialog(false);
    skipCardKeyRef.current = null;
    if (classification === "known") {
      handleNext(true);
      return;
    }
    handleNext(false, true);
  };

  // The phone's Back (or the browser's) during a game asks "Salvar e sair?" instead of leaving without saving.
  const { release: releaseBackGuard } = useBackGuard(
    initializationState === "ready" && !isFinished && !showCompletionModal,
    () => setShowExitDialog(true),
  );

  const handleReviewErrors = () => {
    const errorIds = results.filter((r) => !r.correct && !r.skipped).map((r) => r.flashcardId);
    // Look up error cards from the full flashcards array (not effectiveFlashcards which may be filtered)
    const errorCards = flashcards.filter((card) => errorIds.includes(card.id));
    
    if (errorCards.length > 0) {
      const shuffledErrorCards = shuffleArray(errorCards);
      setFlashcards(shuffledErrorCards);
      setShowCompletionModal(false);
      if (completionKey) {
        try { localStorage.removeItem(completionKey); } catch {}
      }
      resetSession();
    }
  };

  const handleExit = async () => {
    if (exitInFlightRef.current) return;
    exitInFlightRef.current = true;
    setIsSavingExit(true);
    setShowExitDialog(false);
    await releaseBackGuard();
    // A persistência local é síncrona dentro de saveProgressNow; a gravação
    // remota é aguardada com timeout limitado e o resultado é informado ao
    // usuário — nunca fingimos confirmação remota.
    const result = await awaitSaveProgress(() => saveProgressNow());
    publishResumePointer();
    // A Home não pode continuar mostrando o progresso antigo em cache.
    await invalidateStudyResumeCaches(queryClient);
    if (result.status !== "remote-confirmed") {
      toast.info(describeSaveProgressResult(result));
    }
    setIsSavingExit(false);
    // Saved: back to where the practice was opened from (the games hub, the Reforço, the Home resume card...); without
    // history, the hub of this list. Never a jump to the start (lib/navigationPolicy). Public routes keep returnRoute.
    if (resourceContext.isPublic) navigate(returnRoute, { replace: true });
    else leavePractice(navigate, { practicePath: location.pathname, fallback: listSystemKind === "word_reinforcement" || listSystemKind === "reinforcement" ? returnRoute : settingsRoute });
  };

  const finishAndReturn = async () => {
    if (completionWasRestored) {
      await discardSession();
    } else {
      const completed = await completeSession();
      if (!completed) return;
    }
    if (authUserId && engineSessionId) {
      markStudySessionCompleted(authUserId, engineSessionId);
      clearStudyResumePointerForSession(authUserId, engineSessionId);
    }
    // Sessão concluída sai do card imediatamente, sem esperar um novo fetch.
    await invalidateStudyResumeCaches(queryClient);
    await releaseBackGuard();
    setShowCompletionModal(false);
    // The end of a round goes back the same way as Sair: to where the practice was opened from.
    if (resourceContext.isPublic) navigate(returnRoute, { replace: true });
    else leavePractice(navigate, { practicePath: location.pathname, fallback: listSystemKind === "word_reinforcement" || listSystemKind === "reinforcement" ? returnRoute : settingsRoute });
  };

  const handleCompleteAndExit = finishAndReturn;
  const handleFinishedExit = finishAndReturn;

  const handleSettingsChange = (newSettings: GameSettings) => {
    const requestedSubset = newSettings.subset;
    const resolvedSubset = resolvePersonalStudySubset(
      requestedSubset,
      canUsePersonalFavorites,
    ).subset;
    if (requestedSubset === "favorites" && resolvedSubset === "all") {
      toast.info("Favoritos exigem uma conta autenticada. Mostrando todos os cards.");
    }
    const coerced: GameSettings = {
      ...newSettings,
      subset: resolvedSubset,
      mode: newSettings.redFocus ? "sequential" : newSettings.mode,
      redFocus: !!newSettings.redFocus,
    };

    const subsetChanged = coerced.subset !== gameSettings.subset;
    const redFocusChanged = !!coerced.redFocus !== !!gameSettings.redFocus;

    if (subsetChanged || redFocusChanged) {
      void saveProgressNow();
    }

    setDeckSubset(coerced.subset);
    setRedFocusActiveForDeck(!!coerced.redFocus);
    setGameSettings(coerced);
    updatePrefs({
      order: coerced.mode === "sequential" ? "sequential" : "random",
      ...(requestedSubset === "favorites" && resolvedSubset === "all"
        ? {}
        : { favoritesOnly: coerced.subset === "favorites" }),
      fastMode: coerced.fastMode ?? false,
    });
  };

  // ── Fonte única de verdade da janela "Configurações da Sessão" ──
  // O preset efetivo (default → global do modo → preset da lista → overrides da
  // sessão restaurada) é o único valor exibido, e toda alteração passa por
  // applyStudySettingsChange.
  const applyStudyRuntimeSettings = useCallback((
    next: StudySettingsSnapshotV3,
    _patch: StudySettingsPatchV3,
  ) => {
    setGameSettings({
      mode: next.order === "sequential" ? "sequential" : "random",
      subset: next.scope,
      fastMode: next.fastMode,
      redFocus: next.redFocus,
    });
    restoredSessionDirectionRef.current = null;
    setFlipDirection(next.direction);
  }, [setGameSettings]);

  const handleQueueAffectingSettingsChange = useCallback((next: StudySettingsSnapshotV3) => {
    // Política explícita: a sessão anterior é salva antes da fila ser
    // reconciliada. Nunca reiniciamos em silêncio.
    void saveProgressNow();
    setDeckSubset(next.scope);
    setRedFocusActiveForDeck(next.redFocus);
  }, [saveProgressNow]);

  const handleFlowModeChange = useCallback(async (next?: string) => {
    // The flow preset changes the session contract. Close the current durable
    // row first so the old queue cannot be resumed under the new semantics.
    const discarded = await discardSession();
    if (discarded !== true) {
      throw new Error("study-session-discard-unconfirmed");
    }
    // Doom scroll only exists in the extended mode: choosing the gamified one turns it off.
    if (next === "mastery_rounds" && flipDoomScroll) {
      toggleFlipDoomScroll(false);
      toast.info("Doom scroll desligado: ele só funciona no modo extenso.");
    }
  }, [discardSession, flipDoomScroll, toggleFlipDoomScroll]);

  const { settings: studySettings, applyStudySettingsChange } = useStudySettingsController({
    effectivePreset,
    redFocus: !!gameSettings.redFocus,
    canUseFavorites: canUsePersonalFavorites,
    persistPreset: updateForCurrentScope,
    setSessionOverrides,
    applyRuntime: applyStudyRuntimeSettings,
    onQueueAffectingChange: handleQueueAffectingSettingsChange,
    onFavoritesUnavailable: () => {
      toast.info("Favoritos exigem uma conta autenticada. Mostrando todos os cards.");
    },
  });

  // Doom scroll only works in the extended mode (every card once, no rounds): turning it on in the gamified mode
  // switches the session to the extended one, the same way the session settings do.
  const doomScrollInExtendedMode = studySettings.studyFlowMode !== "mastery_rounds";
  const toggleDoomScroll = useCallback(async (next: boolean) => {
    if (!next || doomScrollInExtendedMode) { toggleFlipDoomScroll(next); return; }
    try {
      await handleFlowModeChange("continuous");
      applyStudySettingsChange({ studyFlowMode: "continuous" });
      toggleFlipDoomScroll(true);
      toast.info("Doom scroll ligado no modo extenso: cada card uma vez, sem rodadas.");
    } catch {
      toast.error("Não foi possível trocar para o modo extenso. O Doom scroll não foi ligado.");
    }
  }, [applyStudySettingsChange, doomScrollInExtendedMode, handleFlowModeChange, toggleFlipDoomScroll]);

  // Fonte única das configurações de escrita entregues às views (nenhuma view
  // hidrata preferências por conta própria).
  const writeSessionSettings = useMemo(() => ({
    writeActivityMode: studySettings.writeActivityMode,
    writeRewriteSide: studySettings.writeRewriteSide,
    writeRewritePromptMode: studySettings.writeRewritePromptMode,
    writeCorrectionMode: studySettings.writeCorrectionMode,
    studyFlowMode: studySettings.studyFlowMode,
  }), [
    studySettings.writeActivityMode,
    studySettings.writeRewriteSide,
    studySettings.writeRewritePromptMode,
    studySettings.writeCorrectionMode,
    studySettings.studyFlowMode,
  ]);

  const studyKind = studyKindOf(effectiveStudySettings.studyType);
  const rewriteLanguage = useRewriteLanguage({
    kind: studyKind,
    listId,
    institutionId: selectedInstitution?.id,
    langA: effectiveStudySettings.langA,
    langB: effectiveStudySettings.langB,
    rewriting: writeSessionSettings.writeActivityMode === "rewrite",
  });

  const handleRestartWithSettings = async () => {
    setCompletionWasRestored(false);
    setShowCompletionModal(false);
    if (completionKey) {
      try { localStorage.removeItem(completionKey); } catch {}
    }
    await restartSession(gameSettings);
  };

  // Use engine's cardsOrder to resolve the actual current card
  const engineCurrentCardId = cardsOrder[currentIndex];
  // PERF: O(1) lookup via memoized Map instead of repeated find() across large lists.
  const flashcardById = useMemo(
    () => new Map(flashcards.map((card) => [card.id, card])),
    [flashcards]
  );
  const effectiveFlashcardById = useMemo(
    () => new Map(effectiveFlashcards.map((card) => [card.id, card])),
    [effectiveFlashcards]
  );
  const engineCurrentCard = engineCurrentCardId
    ? (effectiveFlashcardById.get(engineCurrentCardId) || flashcardById.get(engineCurrentCardId))
    : undefined;

  // Status target resolution (currentStatusTargets) is defined further below,
  // after `displayedCard` is established. The handlers and derived flags for
  // favorite / red-list / special live there so the entire button system has
  // a single, predictable source of truth.

  // ── In-game card edit ──
  // Mirrors ListDetail's handleUpdateFlashcard but updates local `flashcards`
  // state (not React Query cache) so the current session sees changes
  // immediately WITHOUT resetting cardsOrder or currentIndex.
  const handleUpdateFlashcardInGame = async (
    flashcardId: string,
    term: string,
    translation: string,
    hint: string,
    imageUrlA?: string,
    imageUrlB?: string,
    wordHints?: unknown,
  ) => {
    try {
      const updateData: Record<string, unknown> = {
        term,
        translation,
        hint: hint || null,
        image_url_a: imageUrlA || null,
        image_url_b: imageUrlB || null,
        word_hints:
          wordHints && Array.isArray(wordHints) && wordHints.length > 0
            ? wordHints
            : null,
      };

      if (isDesktopLocalRuntime()) {
        // Desktop: o card vive no SQLite local; nunca tocar o Supabase.
        await updateLocalFlashcard("local-admin", flashcardId, {
          term,
          translation,
          hint: hint || null,
          image_url_a: imageUrlA || null,
          image_url_b: imageUrlB || null,
          word_hints_json:
            wordHints && Array.isArray(wordHints) && wordHints.length > 0
              ? JSON.stringify(wordHints)
              : null,
        });
      } else {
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
      }

      // In-place update: preserves session order + currentIndex.
      // Recomputes preParsedHints so the lightbulb / glossary react instantly.
      // Apply update to either the top-level deck card OR any layer inside
      // a grouped (__layers) entry. Without the deep walk, editing layer 2/3
      // of a [CAMADAS] group wouldn't refresh the visible content.
      const applyUpdate = (target: any) => ({
        ...target,
        term,
        translation,
        hint: hint || null,
        image_url_a: imageUrlA || null,
        image_url_b: imageUrlB || null,
        word_hints:
          wordHints && Array.isArray(wordHints) && (wordHints as unknown[]).length > 0
            ? wordHints
            : null,
        preParsedHints:
          wordHints && Array.isArray(wordHints) && (wordHints as unknown[]).length > 0
            ? parseExtendedWordHints(wordHints)
            : undefined,
      });
      setFlashcards(prev =>
        prev.map(card => {
          if (card.id === flashcardId) return applyUpdate(card) as Flashcard;
          const layers = (card as any).__layers as Flashcard[] | undefined;
          if (Array.isArray(layers) && layers.some(l => l.id === flashcardId)) {
            return {
              ...card,
              __layers: layers.map(l => (l.id === flashcardId ? applyUpdate(l) : l)),
            } as Flashcard;
          }
          return card;
        })
      );
      invalidateFlashcardDerivedState(queryClient);

      toast.success("Card atualizado!");
    } catch (err: any) {
      toast.error("Erro ao atualizar: " + (err?.message ?? "desconhecido"));
    }
  };

  // Update exactly the currently selected card/layer and face without restarting the study session.
  const handleChangeStudyImage = async (flashcardId: string, side: "A" | "B", value: string | null) => {
    await saveStudyCardImage(flashcardId, side, value);
    setFlashcards((previous) => patchStudyCardImage(previous, flashcardId, side, value));
    invalidateFlashcardDerivedState(queryClient);
  };

  // currentCard is now derived from the engine's cardsOrder (engineCurrentCard above)
  const currentCard = engineCurrentCard;

  // ── Layered cards: cycle through layers within a single deck entry ──
  // Local state only — does NOT advance the engine index. When the engine
  // moves to a new card, layerIdx resets to 0.
  const [layerIdx, setLayerIdx] = useState(0);
  // Track the last card id we synced layerIdx for. The sync effect below
  // depends on favorites/redListIds so it can pick the right starting layer
  // when the deck CARD changes, but it must NOT re-run when those arrays
  // change in isolation — otherwise the user's manual "Próxima camada"
  // navigation gets wiped on every favorite/red-list toggle re-render.
  const lastSyncedCardIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (engineCurrentCardId === lastSyncedCardIdRef.current) return;
    lastSyncedCardIdRef.current = engineCurrentCardId ?? null;

    // Default to layer 0. When the user is in Favorites mode (or Foco Vermelho),
    // try to start on the first layer that is favorited / red-listed so the
    // group opens on the layer the student actually starred.
    const card = engineCurrentCardId ? flashcardById.get(engineCurrentCardId) : undefined;
    const layers = (card as any)?.__layers as Flashcard[] | undefined;
    if (!layers || layers.length === 0) {
      setLayerIdx(0);
      return;
    }
    // CLARA MASTER — Persistência de camada. Antes de cair no default 0,
    // tentamos restaurar a última camada visitada NESTE card, para que ao
    // fechar e reabrir o app o usuário retome exatamente onde parou.
    const persisted = engineCurrentCardId && studySnapshotKey
      ? readStudyLayerSnapshot(studySnapshotKey)
      : null;
    // Fallback autoritativo: em cold start sem localStorage (outro navegador
    // ou dispositivo), a camada vem do snapshot da sessão restaurada.
    const resolvedPersisted = persisted ?? restoredSessionLayer ?? null;
    if (
      resolvedPersisted
      && resolvedPersisted.cardId === engineCurrentCardId
      && resolvedPersisted.layerIdx < layers.length
    ) {
      setLayerIdx(resolvedPersisted.layerIdx);
      return;
    }
    setLayerIdx(0);
    return;
  }, [engineCurrentCardId, flashcardById, urlFavoritesOnly, favorites, redListIds, redFocusActiveForDeck, studySnapshotKey, restoredSessionLayer]);
  const cardLayers = (currentCard as any)?.__layers as Flashcard[] | undefined;
  const hasLayers = Array.isArray(cardLayers) && cardLayers.length > 1;
  const safeLayerIdx = hasLayers ? Math.min(layerIdx, cardLayers!.length - 1) : 0;

  // ── Ponteiro de retomada v2 (camada comum a todas as superfícies) ──
  // Só publicamos quando existe uma sessão válida com deck pronto e ao menos um
  // card jogável. O ponteiro aponta para uma sessionId específica e é
  // atualizado sempre que a sessão avança ou as configurações mudam — não
  // apenas quando a URL muda.
  const { publish: publishResumePointer } = useStudyResumePublisher({
    userId: authUserId,
    sessionId: engineSessionId,
    resourceKind: isListRoute ? "list" : "collection",
    resourceId: resolvedId,
    gameMode: normalizedMode,
    institutionId: resumeInstitutionId,
    path: `${location.pathname}${location.search}`,
    settingsSummary: studySettings,
    currentIndex,
    currentCardId: engineCurrentCardId ?? null,
    layerIndex: hasLayers ? safeLayerIdx : null,
    // Deck vazio = sessão ainda carregando: nunca publica ponteiro sem card.
    deckReady: cardsOrder.length > 0,
    finished: isFinished,
  });

  // O parâmetro técnico só sai da URL depois que o engine confirmou a sessão
  // pedida. Se a sessão não pôde ser restaurada, o ponteiro é limpo e o usuário
  // recebe uma mensagem recuperável — nunca abrimos outra sessão silenciosamente.
  useEffect(() => {
    if (!requestedResumeSessionId) return;
    if (initializationState !== "ready" || !engineSessionId) return;
    if (engineSessionId === requestedResumeSessionId) {
      // Keep the exact identity on reload, even if another device creates a
      // newer session in the meantime. Only explicit start-fresh replaces it.
      return;
    }
    if (authUserId) {
      clearStudyResumePointerForSession(authUserId, requestedResumeSessionId);
    }
    stripResumeSessionParamFromUrl();
    toast.info("A sessão salva não está mais disponível. Uma nova sessão foi iniciada.");
  }, [authUserId, engineSessionId, initializationState, requestedResumeSessionId]);

  // Persiste a camada visível a cada mudança, escopada ao snapshot atual.
  useEffect(() => {
    if (!studySnapshotKey || !engineCurrentCardId) return;
    if (!hasLayers) return;
    writeStudyLayerSnapshot(studySnapshotKey, engineCurrentCardId, safeLayerIdx);
    // The local layer snapshot is a fast fallback; the study engine also
    // mirrors the same position into the authenticated session snapshot so a
    // device/browser change does not reopen the group on layer zero.
    void saveProgressNow({ cardId: engineCurrentCardId, layerIdx: safeLayerIdx });
  }, [studySnapshotKey, engineCurrentCardId, safeLayerIdx, hasLayers, saveProgressNow]);

  // Centralized status-target resolution lives further below (after
  // `displayedCard` is defined) — see `currentStatusTargets`.

  // Stable handlers for layer navigation. These NEVER touch the engine,
  // currentIndex, progress, or session counters — they only flip the
  // visible layer inside the current group.
  const goToNextLayer = useCallback((e?: React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const n = cardLayers?.length ?? 0;
    if (n <= 1) return;
    setLayerIdx((i) => (i + 1) % n);
  }, [cardLayers]);
  const goToPreviousLayer = useCallback((e?: React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const n = cardLayers?.length ?? 0;
    if (n <= 1) return;
    setLayerIdx((i) => (i - 1 + n) % n);
  }, [cardLayers]);

  // Mobile layer swipe sits ABOVE the individual game surfaces.
  // It consumes the gesture only while another layer exists in that direction.
  // At the first/last layer it deliberately delegates the SAME gesture back to
  // the game mode, preserving the mode's existing previous/next-card contract.
  const layerSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  /** The game area, and the card in it that follows the finger while a layer swipe is dragged. */
  const layerSurfaceRef = useRef<HTMLDivElement | null>(null);
  const layerDragNodeRef = useRef<HTMLElement | null>(null);
  const layerCardNode = useCallback(() => {
    const surface = layerSurfaceRef.current;
    return surface?.querySelector<HTMLElement>('[data-doom-card="true"]') ?? surface;
  }, []);

  const handleLayerSwipeStartCapture = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (!hasLayers || event.touches.length !== 1 || !isMobileTouchSurface()) {
      layerSwipeStartRef.current = null;
      return;
    }
    if (isLayerSwipeBlockedTarget(event.target)) {
      layerSwipeStartRef.current = null;
      return;
    }

    const touch = event.touches[0];
    layerSwipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
    };
  }, [hasLayers]);

  // While the finger drags sideways the card follows it, where a layer waits in that direction.
  const handleLayerSwipeMoveCapture = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const start = layerSwipeStartRef.current;
    const touch = event.touches[0];
    if (!start || !touch || !cardLayers || cardLayers.length <= 1) return;
    const offset = layerDragOffset({
      dx: touch.clientX - start.x,
      dy: touch.clientY - start.y,
      canNext: safeLayerIdx < cardLayers.length - 1,
      canPrevious: safeLayerIdx > 0,
    });
    if (offset === null) return;
    const node = layerDragNodeRef.current ?? layerCardNode();
    if (!node) return;
    layerDragNodeRef.current = node;
    const style = layerDragStyle(offset, node.getBoundingClientRect().width);
    node.style.transition = "none";
    node.style.transform = style.transform;
    node.style.opacity = style.opacity;
  }, [cardLayers, layerCardNode, safeLayerIdx]);

  const handleLayerSwipeEndCapture = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const start = layerSwipeStartRef.current;
    layerSwipeStartRef.current = null;
    const dragged = layerDragNodeRef.current;
    layerDragNodeRef.current = null;
    if (!start || !hasLayers || !cardLayers || cardLayers.length <= 1) { settleLayerCard(dragged); return; }

    const touch = event.changedTouches[0];
    if (!touch) { settleLayerCard(dragged); return; }

    const action = resolveHorizontalStudySwipe({
      dx: touch.clientX - start.x,
      dy: touch.clientY - start.y,
      elapsedMs: Date.now() - start.time,
      canGoNext: true,
      canGoPrevious: true,
    });
    if (!action) { settleLayerCard(dragged); return; }

    // Critical contract: only intercept when the swipe can change layers.
    // Otherwise the child mode receives the event and keeps its existing
    // next/previous-card behavior (or its intentional no-op).
    if (!shouldConsumeSwipeForLayer(action, safeLayerIdx, cardLayers.length)) { settleLayerCard(dragged); return; }

    if (event.cancelable) event.preventDefault();
    event.stopPropagation();

    // The card leaves on the side of the swipe and the other layer comes in from the opposite side.
    animateLayerChange(dragged ?? layerCardNode(), action, () => {
      if (action === "next") {
        setLayerIdx((index) => Math.min(index + 1, cardLayers.length - 1));
      } else {
        setLayerIdx((index) => Math.max(index - 1, 0));
      }
    });
  }, [cardLayers, hasLayers, layerCardNode, safeLayerIdx]);

  const handleLayerSwipeCancelCapture = useCallback(() => {
    layerSwipeStartRef.current = null;
    settleLayerCard(layerDragNodeRef.current);
    layerDragNodeRef.current = null;
  }, []);

  // The "displayed" card is the active layer when the deck card is layered.
  // It carries the same shape as a normal flashcard, including its own id —
  // so progress, favorites, edit, etc. naturally target the visible layer.
  const displayedCard: Flashcard | undefined = hasLayers
    ? { ...(cardLayers![safeLayerIdx] as Flashcard), preParsedHints: (cardLayers![safeLayerIdx] as any).preParsedHints }
    : currentCard;
  const listStudyImage = useListStudyImage(displayedCard?.list_id ?? null);
  const isReinforcementList = listSystemKind === "reinforcement" || listSystemKind === "word_reinforcement";
  const nativeOrigin = useNativeReinforcementContext(userId, displayedCard?.id, isReinforcementList);
  // The next card's origin is loaded ahead, so its languages never change after it appears.
  usePrefetchNativeReinforcementOrigins(userId, [cardsOrder[currentIndex + 1]], isReinforcementList);
  const activeGlossary = nativeOrigin.data?.glossary ?? listGlossary;
  // One rule for every Reforço card (reinforcementSideLanguages): words speak the collection's languages,
  // copied sentences the source list's effective ones. Never the source list's raw lang_a/lang_b.
  const { langA: sourceLangA, langB: sourceLangB } = reinforcementSideLanguages({
    systemKind: listSystemKind,
    collection: effectiveStudySettings,
    source: nativeOrigin.data?.sourceLanguages,
  });
  // A knowledge answer too short or too long to put in order is written instead.
  const renderedMode = renderedExercise(effectiveMode, sideAgnosticStudy, displayedCard) as typeof effectiveMode;

  // Keep the current card and one card ahead warm without blocking navigation.
  // The neural module deduplicates concurrent generations by content/config key;
  // aborting this queue on navigation prevents stale cards from consuming work.
  const ttsPreloadAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    ttsPreloadAbortRef.current?.abort();
    ttsPreloadAbortRef.current = null;
    if (!displayedCard || !effectiveStudySettings.ttsEnabled || cardsOrder.length === 0) return;

    const controller = new AbortController();
    ttsPreloadAbortRef.current = controller;
    // The current card is P1 and the next one P4: a click on the speaker (P0) goes ahead of
    // both, and a card the student has already left is cancelled by this effect's cleanup.
    const slots = [
      { id: cardsOrder[currentIndex], priority: 1 as const },
      { id: cardsOrder[currentIndex + 1], priority: 4 as const },
    ].filter((slot) => Boolean(slot.id)) as Array<{ id: string; priority: 1 | 4 }>;
    const jobs = slots.flatMap(({ id, priority }) => {
      const card = effectiveFlashcardById.get(id) ?? flashcardById.get(id);
      if (!card) return [];
      // Same languages the card will be spoken in (the next card's origin may already be cached).
      const sides = id === cardsOrder[currentIndex]
        ? { langA: sourceLangA, langB: sourceLangB }
        : reinforcementSideLanguages({
            systemKind: listSystemKind,
            collection: effectiveStudySettings,
            source: isReinforcementList ? cachedReinforcementSourceLanguages(queryClient, userId, id) : null,
          });
      return [
        { text: card.term, language: sides.langA, priority },
        { text: card.translation, language: sides.langB, priority },
      ];
    });

    const schedule = typeof requestIdleCallback === "function"
      ? (callback: () => void) => requestIdleCallback(() => callback(), { timeout: 1200 })
      : (callback: () => void) => window.setTimeout(callback, 80);
    let cursor = 0;
    const runNext = async () => {
      if (controller.signal.aborted || cursor >= jobs.length) return;
      const job = jobs[cursor++];
      try { await preloadOfflineNeuralTts(job.text, job.language, { signal: controller.signal, priority: job.priority }); } catch { /* best effort */ }
      if (!controller.signal.aborted) schedule(() => { void runNext(); });
    };
    const kickoff = window.setTimeout(() => { void runNext(); }, 40);

    return () => {
      window.clearTimeout(kickoff);
      controller.abort();
      if (ttsPreloadAbortRef.current === controller) ttsPreloadAbortRef.current = null;
    };
  }, [cardsOrder, currentIndex, displayedCard?.id, effectiveFlashcardById, flashcardById, effectiveStudySettings, sourceLangA, sourceLangB, isReinforcementList, listSystemKind, queryClient, userId]);

  // Always looking ahead, so the cards about to appear already have their audio.
  useEffect(() => {
    if (!effectiveStudySettings.ttsEnabled || cardsOrder.length === 0) return;
    const upcoming = cardsOrder
      .slice(currentIndex, currentIndex + STUDY_LOOKAHEAD_CARDS)
      .map((id) => effectiveFlashcardById.get(id) ?? flashcardById.get(id))
      .filter((card): card is NonNullable<typeof card> => Boolean(card));
    setStudyLookahead({
      jobs: upcoming.flatMap((card) => [
        ...audioJobsForText(card.term, effectiveStudySettings.langA),
        ...audioJobsForText(card.translation, effectiveStudySettings.langB),
      ]),
      texts: upcoming.flatMap((card) => [card.term, card.translation]),
      listIds: upcoming.map((card) => card.list_id).filter((id): id is string => Boolean(id)),
    });
    return () => setStudyLookahead(null);
  }, [cardsOrder, currentIndex, effectiveFlashcardById, flashcardById, effectiveStudySettings.langA, effectiveStudySettings.langB, effectiveStudySettings.ttsEnabled]);

  useEffect(() => {
    displayedCardIdRef.current = displayedCard?.id ?? null;
  }, [displayedCard?.id]);

  // Load the neural model and voice while the student reads the first card, so the first
  // phrase does not pay for it. Low priority (P5), cancelled if they leave; it generates and
  // plays nothing. Does nothing on the web build, where no neural model exists.
  const ttsWarmupWanted = Boolean(displayedCard) && effectiveStudySettings.ttsEnabled;
  useEffect(() => {
    if (!ttsWarmupWanted) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void warmOfflineNeuralTts({ signal: controller.signal }); }, 600);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [ttsWarmupWanted]);

  // A new activity starts with the glossary held back; it is released once a card is on
  // screen (see glossaryStartReleased above). Declared in this order so a list change
  // re-arms the hold before the release effect below looks at it.
  useEffect(() => {
    setGlossaryStartReleased(false);
  }, [listId]);
  const hasDisplayedCard = Boolean(displayedCard);
  useEffect(() => {
    if (glossaryStartReleased || !hasDisplayedCard) return;
    const release = () => setGlossaryStartReleased(true);
    if (typeof requestIdleCallback === "function") {
      const handle = requestIdleCallback(release, { timeout: 800 });
      return () => cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(release, 50);
    return () => window.clearTimeout(timer);
  }, [glossaryStartReleased, hasDisplayedCard, listId]);

  // Learning Tracking: a render, preload or layer navigation only establishes
  // the current context. It never marks a layer as played.
  useEffect(() => {
    layerAttemptStateRef.current = createLayerAttemptState();
    currentLayerAttemptRef.current = null;
  }, [engineSessionId, resolvedId, normalizedMode]);

  useEffect(() => {
    if (!displayedCard) {
      currentLayerAttemptRef.current = null;
      return;
    }
    const identity = resolveLayerAttemptIdentity(displayedCard, cardLayers?.length ?? 1);
    currentLayerAttemptRef.current = snapshotLayerAttempt(layerAttemptStateRef.current, identity);
    cardTimingRef.current = {
      key: `${currentIndex}:${displayedCard.id}`,
      startedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
      pausedAt: document.visibilityState === "hidden"
        ? (typeof performance !== "undefined" ? performance.now() : Date.now())
        : null,
      pausedMs: 0,
    };
  }, [cardLayers?.length, currentIndex, displayedCard?.id]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (document.visibilityState === "hidden") {
        if (cardTimingRef.current.pausedAt == null) cardTimingRef.current.pausedAt = now;
        return;
      }
      if (cardTimingRef.current.pausedAt != null) {
        cardTimingRef.current.pausedMs += Math.max(0, now - cardTimingRef.current.pausedAt);
        cardTimingRef.current.pausedAt = null;
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  const readCurrentResponseTimeMs = useCallback(() => {
    const timing = cardTimingRef.current;
    if (!timing.key || !timing.startedAt) return null;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const pausedMs = timing.pausedMs + (timing.pausedAt == null ? 0 : Math.max(0, now - timing.pausedAt));
    return Math.max(0, Math.min(86400000, Math.round(now - timing.startedAt - pausedMs)));
  }, []);

  const openLearningNote = useCallback(() => {
    // The Lite's note is local: no account needed.
    if (EDITION_FEATURES.webSurfaces && !authUserId) {
      toast.error("Entre na sua conta para anotar este card.");
      return;
    }
    if (!displayedCard) {
      toast.error("O card atual ainda não está pronto para anotação.");
      return;
    }
    setLearningNoteOpen(true);
  }, [authUserId, displayedCard]);

  const saveLearningNote = useCallback(async (content: string) => {
    if (!authUserId || !displayedCard) return;
    setLearningNoteSaving(true);
    try {
      await createLearningNote({
        userId: authUserId,
        flashcardId: displayedCard.id,
        listId: isListRoute ? resolvedId : displayedCard.list_id,
        sessionId: engineSessionId,
        content,
        contextType: "study",
        layerSnapshot: currentLayerAttemptRef.current ? { ...currentLayerAttemptRef.current } : null,
        metadata: {
          mode: effectiveMode,
          direction: resolvedDirection,
          source: "in-game-card-tools",
        },
      });
      setLearningNoteOpen(false);
      toast.success("Anotação salva neste card.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a anotação.");
    } finally {
      setLearningNoteSaving(false);
    }
  }, [authUserId, displayedCard, effectiveMode, engineSessionId, isListRoute, resolvedDirection, resolvedId]);

  // ─────────────────────────────────────────────────────────────────────────────
  // Centralized status-target resolution for Favorite / Red List / Special.
  // Backed by `resolveCardStatusIdentity` so every button in the study screen
  // shares the exact same identity contract:
  //   - Favorite + Red List → canonicalGroupId  (parent_card_id when layered)
  //   - Special             → canonicalGroupId  (one reversible point per group)
  // `legacyIds` lets the UI recognise marks left under old per-layer ids
  // during the migration window, and lets the mutation hooks scrub them
  // in a single DELETE.
  // ─────────────────────────────────────────────────────────────────────────────
  const statusIdentity = useMemo(
    () =>
      resolveCardStatusIdentity({
        displayedCard,
        engineCard: engineCurrentCard ?? null,
        layers: cardLayers ?? null,
      }),
    [displayedCard, engineCurrentCard, cardLayers],
  );

  // The stable pipeline is opt-in. When the flag is off (the safe default),
  // this gate is a no-op and the legacy handlers below remain unchanged.
  const stableStatus = useGroupStatusGate({
    statusGroupUid: statusIdentity.stableGroupId,
    legacyIsFavorite: statusIdentity.canonicalGroupId
      ? favorites.includes(statusIdentity.canonicalGroupId)
      : false,
    legacyIsRedList: statusIdentity.canonicalGroupId
      ? redListIds.includes(statusIdentity.canonicalGroupId)
      : false,
  });
  const setStableStatus = useSetFlashcardGroupStatus();

  const isDisplayedGroupFavorite = useMemo(() => {
    if (stableStatus.mode === "new") return stableStatus.effectiveIsFavorite;
    const c = statusIdentity.canonicalGroupId;
    if (c && favorites.includes(c)) return true;
    // Legacy fallback: recognise marks saved against per-layer ids until
    // the canonicalize migration finishes propagating.
    return statusIdentity.legacyIds.some((id) => favorites.includes(id));
  }, [stableStatus, statusIdentity, favorites]);

  const isDisplayedGroupRedListed = useMemo(() => {
    if (stableStatus.mode === "new") return stableStatus.effectiveIsRedList;
    const c = statusIdentity.canonicalGroupId;
    if (c && redListIds.includes(c)) return true;
    return statusIdentity.legacyIds.some((id) => redListIds.includes(id));
  }, [stableStatus, statusIdentity, redListIds]);

  // A layered card is one user-facing point of attention. The source layer
  // still identifies the exact focus/export target, while the toggle is group-wide.
  const isDisplayedSpecial = useMemo(
    () => {
      if (
        statusIdentity.canonicalGroupId
        && specialIds.includes(statusIdentity.canonicalGroupId)
      ) return true;
      return statusIdentity.stableGroupId
        ? specialIds.includes(statusIdentity.stableGroupId)
        : false;
    },
    [statusIdentity.canonicalGroupId, statusIdentity.stableGroupId, specialIds],
  );

  const reinforcementActiveIds = useMemo(
    () => new Set((reinforcementQuery.data?.items ?? []).flatMap((item) => item.active_ids)),
    [reinforcementQuery.data?.items],
  );
  const displayedReinforcementCandidates = useMemo(() => [
    displayedCard?.id,
    statusIdentity.visibleLayerId,
    statusIdentity.canonicalGroupId,
    statusIdentity.stableGroupId,
  ].filter((value): value is string => Boolean(value)), [
    displayedCard?.id,
    statusIdentity.canonicalGroupId,
    statusIdentity.stableGroupId,
    statusIdentity.visibleLayerId,
  ]);
  const [reinforcementOverrides, setReinforcementOverrides] = useState<Map<string, boolean>>(new Map());
  const isDisplayedReinforcement = useMemo(() => {
    return resolveReinforcementDisplayState(
      displayedReinforcementCandidates,
      reinforcementActiveIds,
      reinforcementOverrides,
    );
  }, [displayedReinforcementCandidates, reinforcementActiveIds, reinforcementOverrides]);

  useEffect(() => {
    setReinforcementOverrides((current) => {
      const next = new Map(current);
      let changed = false;
      for (const key of next.keys()) {
        if (!displayedReinforcementCandidates.includes(key)) {
          next.delete(key);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [displayedReinforcementCandidates]);

  const handleToggleFavorite = () => {
    if (!userId) return;
    if (stableStatus.mode === "new" && statusIdentity.stableGroupId) {
      if (setStableStatus.isPending) return;
      const next = !stableStatus.effectiveIsFavorite;
      setStableStatus.mutate({
        statusGroupUid: statusIdentity.stableGroupId,
        isFavorite: next,
        isRedList: next ? stableStatus.effectiveIsRedList : false,
      });
      return;
    }
    const canonical = statusIdentity.canonicalGroupId;
    if (!canonical) return;
    if (setFavoriteGroup.isPending) return; // single-toast guard
    setFavoriteGroup.mutate({
      canonicalId: canonical,
      cleanupIds: statusIdentity.legacyIds,
      enable: !isDisplayedGroupFavorite,
    });
  };

  const handleToggleRedList = () => {
    if (!userId) return;
    if (stableStatus.mode === "new" && statusIdentity.stableGroupId) {
      if (!stableStatus.effectiveIsFavorite) {
        toast.error('Primeiro marque o card como favorito ⭐');
        return;
      }
      if (setStableStatus.isPending) return;
      setStableStatus.mutate({
        statusGroupUid: statusIdentity.stableGroupId,
        isFavorite: true,
        isRedList: !stableStatus.effectiveIsRedList,
      });
      return;
    }
    const canonical = statusIdentity.canonicalGroupId;
    if (!canonical) return;
    if (setRedListGroup.isPending) return;
    // Pre-check: red list requires favorite first.
    if (!isDisplayedGroupRedListed && !isDisplayedGroupFavorite) {
      toast.error('Primeiro marque o card como favorito ⭐');
      return;
    }
    setRedListGroup.mutate({
      canonicalId: canonical,
      cleanupIds: statusIdentity.legacyIds,
      enable: !isDisplayedGroupRedListed,
    });
  };

  const handleToggleSpecial = () => {
    if (!userId) return;
    const layer = statusIdentity.visibleLayerId;
    if (!layer) return;
    if (setSpecialLayer.isPending) return;
    setSpecialLayer.mutate({
      visibleLayerId: layer,
      listId: listId ?? null,
      enable: !isDisplayedSpecial,
      institutionId,
      sourceGroupId: statusIdentity.stableGroupId ?? statusIdentity.canonicalGroupId,
    });
  };

  const handleToggleReinforcement = () => {
    if (!userId || !displayedCard || reinforcementMutation.isPending) return;
    if (listSystemKind === "attention_points") return;
    const nextEnabled = !isDisplayedReinforcement;
    setReinforcementOverrides((current) => {
      const next = new Map(current);
      displayedReinforcementCandidates.forEach((candidate) => next.set(candidate, nextEnabled));
      return next;
    });
    reinforcementMutation.mutate({
      sourceCardId: displayedCard.id,
      sourceGroupId: statusIdentity.stableGroupId ?? statusIdentity.canonicalGroupId,
      enabled: nextEnabled,
      institutionId: sourceInstitutionId ?? null,
    }, {
      onSuccess: (result) => {
        setReinforcementOverrides((current) => {
          const next = new Map(current);
          [result.source_card_id, result.source_group_uid, result.materialization_group_id]
            .filter((value): value is string => Boolean(value))
            .forEach((candidate) => next.set(candidate, result.enabled));
          return next;
        });
      },
      onError: () => {
        setReinforcementOverrides((current) => {
          const next = new Map(current);
          displayedReinforcementCandidates.forEach((candidate) => next.delete(candidate));
          return next;
        });
      },
    });
  };
  const isSystemCollection = listSystemKind !== "user";
  // Windows: the reinforcement area exists only on the cloud account.
  const canToggleReinforcement = EDITION_FEATURES.reinforcement && (!isSystemCollection || listSystemKind === "reinforcement");
  // Words of the card for Reforço de Palavras, and the whole card for Reforço de Frases (see WordSelectionContext).
  const wordSelection = useWordSelection({
    owner: userId,
    card: displayedCard,
    enabled: Boolean(userId) && isDesktopLocalRuntime() && isListRoute && canToggleReinforcement,
    activity: normalizedMode ?? null,
    sentence: {
      available: listSystemKind === "user",
      saved: isDisplayedReinforcement,
      save: () => { if (!isDisplayedReinforcement) handleToggleReinforcement(); },
    },
  });
  // Desktop offline: Pontos de atenção e "Revisar cards" são remotos; sem controles.
  const specialToggleHandler = isSystemCollection || isDesktopLocalRuntime() ? undefined : handleToggleSpecial;

  // “Revisar cards”: QA de conteúdo do CARD EXATO exibido (camada visível),
  // separado de Pontos de atenção. Metadata lateral: não entra na chave da sessão.
  const { flaggedIds: reviewFlaggedIds } = useFlashcardReviewFlags(authUserId);
  const reviewFlagMutation = useFlashcardReviewFlagMutation(authUserId);
  const displayedReviewCardId = displayedCard?.id;
  const isDisplayedReviewFlagged = Boolean(displayedReviewCardId && reviewFlaggedIds.has(displayedReviewCardId));
  const reviewFlagToggleHandler = displayedReviewCardId && !isDesktopLocalRuntime()
    ? () => reviewFlagMutation.mutate({ flashcardId: displayedReviewCardId, enabled: !isDisplayedReviewFlagged })
    : undefined;

  const handleSaveAttentionPoint = useCallback(async (
    targetFlashcardId: string,
    focus: SpecialFocusContext,
  ) => {
    if (!userId) throw new Error("Não autenticado");
    await setSpecialLayer.mutateAsync({
      visibleLayerId: targetFlashcardId,
      listId: listId ?? null,
      enable: true,
      focus,
      institutionId,
      sourceGroupId: statusIdentity.stableGroupId ?? statusIdentity.canonicalGroupId,
    });
  }, [institutionId, listId, setSpecialLayer, statusIdentity.canonicalGroupId, statusIdentity.stableGroupId, userId]);

  // DEV-only diagnostic for layer navigation. Stripped in production builds.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // eslint-disable-next-line no-console
    console.debug("[LayerNav]", {
      engineCurrentCardId,
      groupTitle: (currentCard as any)?.__groupTitle,
      layerIdx,
      safeLayerIdx,
      layerCount: cardLayers?.length,
      displayedCardId: displayedCard?.id,
      displayedTerm: displayedCard?.term,
    });
  }, [engineCurrentCardId, layerIdx, safeLayerIdx, cardLayers?.length, displayedCard?.id]);

  // ── DEV diagnostic: confirm the direction propagated from URL → prefs → engine
  // matches what the user picked in GamesHub. No-op in production builds.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!currentCard) return;
    const resolvedDirection = (() => {
      const dir = flipDirection;
      if (dir !== "any") return dir;
      // Mirror decideDirection's "any" branch (deterministic per-card)
      return currentIndex % 2 === 0 ? "a-b" : "b-a";
    })();
    const promptShown = resolvedDirection === "a-b" ? currentCard.term : currentCard.translation;
    const expectedAnswer = resolvedDirection === "a-b" ? currentCard.translation : currentCard.term;
    console.debug("[DirectionDebug]", {
      urlDir: urlDirection,
      prefsDirection: prefs.direction,
      flipDirection,
      resolvedDirection,
      sideA: currentCard.term,
      sideB: currentCard.translation,
      promptShown,
      expectedAnswer,
      mode: effectiveMode,
    });
  }, [currentCard, currentIndex, flipDirection, urlDirection, prefs.direction, effectiveMode]);

  // ── PERF: Read pre-parsed hints from cards (O(1) lookup, no parsing at render time) ──
  const getParsedHints = useCallback((card: Flashcard) => {
    return card.preParsedHints || [];
  }, []);

  // Merge glossary + per-card manual hints for the currently visible card
  // (which is a layer when the deck entry is layered).
  const currentCardId = displayedCard?.id;
  const currentTerm = displayedCard?.term;
  const currentTranslation = displayedCard?.translation;

  const currentMergedHintsA = useMemo(() => {
    if (!displayedCard || !currentTerm) return undefined;
    const manual = getParsedHints(displayedCard);
    if (activeGlossary.length === 0 && manual.length === 0) return undefined;
    const langCtx = {
      langA: effectiveStudySettings.langA,
      langB: effectiveStudySettings.langB,
      sideAgnostic: sideAgnosticStudy,
    };
    return mergeGlossaryAndManual(currentTerm, "A", activeGlossary, manual, langCtx);
  }, [currentCardId, currentTerm, activeGlossary, getParsedHints, displayedCard, effectiveStudySettings.langA, effectiveStudySettings.langB, sideAgnosticStudy]);

  const currentMergedHintsB = useMemo(() => {
    if (!displayedCard || !currentTranslation) return undefined;
    const manual = getParsedHints(displayedCard);
    if (activeGlossary.length === 0 && manual.length === 0) return undefined;
    const langCtx = {
      langA: effectiveStudySettings.langA,
      langB: effectiveStudySettings.langB,
      sideAgnostic: sideAgnosticStudy,
    };
    return mergeGlossaryAndManual(currentTranslation, "B", activeGlossary, manual, langCtx);
  }, [currentCardId, currentTranslation, activeGlossary, getParsedHints, displayedCard, effectiveStudySettings.langA, effectiveStudySettings.langB, sideAgnosticStudy]);

  // ── Glossário: readiness visível + medição DEV do pipeline ────────────────
  // O card pode aparecer antes do glossário resolver. Nesse intervalo a UI
  // precisa dizer que as anotações ainda estão chegando — senão o usuário lê
  // "só 3 palavras têm glossário" como se fosse o resultado final.
  const glossaryPreparing = FEATURE_FLAGS.glossary_enabled
    && EDITION_FEATURES.glossary
    && Boolean(listId)
    && !glossaryEffectiveReady;

  const deckReadyMarkedRef = useRef(false);
  const firstHintRenderMarkedRef = useRef(false);

  useEffect(() => {
    if (!displayedCard || deckReadyMarkedRef.current) return;
    deckReadyMarkedRef.current = true;
    markGlossaryRuntime("deckReady", { listId: listId ?? undefined });
  }, [displayedCard, listId]);

  useEffect(() => {
    if (!displayedCard || firstHintRenderMarkedRef.current) return;
    if (!glossaryEffectiveReady) return;
    firstHintRenderMarkedRef.current = true;
    markGlossaryRuntime("firstHintRender", {
      listId: listId ?? undefined,
      source: glossaryStatus,
      entries: activeGlossary.length,
    });
  }, [activeGlossary.length, displayedCard, glossaryEffectiveReady, glossaryStatus, listId]);

  // Clara Master P0 — NEVER auto-persist `favoritesOnly: false` just because
  // the favorites query came back empty. Auth races, fetching states, and
  // placeholder data would all wipe the user's preference on cold restart.
  //
  // When the filter genuinely falls back (confirmed-zero favorites for the
  // authenticated user), we surface a one-shot toast and rely on the
  // existing "Estudar todos" button (handleDisableFavoritesFilter) for the
  // explicit user action. Persistent prefs only change on explicit action.
  // Helper to disable favorites filter and restart with all cards
  const handleDisableFavoritesFilter = () => {
    updatePrefs({ favoritesOnly: false });
    handleSettingsChange({ ...gameSettings, subset: 'all' });
    // Restart with all cards
    restartSession({ ...gameSettings, subset: 'all' });
  };

  // ── Global configurable keyboard shortcuts (cross-mode) ───────────────────
  // Mode-specific actions (flip, knew, didn't know, audio in Flip, write submit
  // via Enter) remain owned by each view component. Here we centralize the
  // actions that always make sense regardless of the active mode: navigation,
  // layer cycling, and restarting the session. Disabled while a modal is open
  // so it doesn't fight with dialog focus / Escape handling.
  // Track whether the active Write view is still waiting for a first
  // submission — while true, suppress forward/layer shortcuts so they cannot
  // bypass the Advance Gate. Previous remains available to revisit a card.
  const [writeShortcutsLocked, setWriteShortcutsLocked] = useState<boolean>(() => isWriteAnswerLocked());
  useEffect(() => {
    setWriteShortcutsLocked(isWriteAnswerLocked());
    return subscribeWriteAnswerLock(setWriteShortcutsLocked);
  }, []);

  // Next in free navigation. On the last card there is no next: it finishes, and the completion screen opens even if the
  // person closed it before and came back (the engine is already "finished" then, so nothing else would reopen it).
  const finishOrNext = useCallback(() => {
    const onLastCard = currentIndex >= cardsOrder.length - 1;
    navigateNext();
    if (onLastCard) setShowCompletionModal(true);
  }, [cardsOrder.length, currentIndex, navigateNext]);

  // FONTE ÚNICA de comandos: a UI ("Comandos") e o teclado usam este contexto.
  const studyCommandContext = useMemo<StudyCommandContext>(() => ({
    mode: effectiveMode as StudyCommandContext["mode"],
    flowMode: masteryProgressActive ? "mastery_rounds" : "continuous",
    canGoNext,
    canGoPrevious: currentIndex > 0,
    hasLayers,
    ttsEnabled: effectiveStudySettings.ttsEnabled !== false,
    awaitingTextAnswer: renderedMode === "write",
  }), [canGoNext, currentIndex, effectiveMode, effectiveStudySettings.ttsEnabled, hasLayers, masteryProgressActive]);

  useStudyShortcuts(
    {
      nextCard: () => {
        if (writeShortcutsLocked) return;
        if (!isStudyCommandAvailable("nextCard", studyCommandContext)) return;
        // Flip extenso (`continuous`): navegação LIVRE, sem avaliação e sem
        // Advance Gate. O modo gamificado continua obrigando Sabia/Não Sabia.
        if (flipFreeNavigation) {
          finishOrNext();
          return;
        }
        // A global next is a skip request, not an automatic wrong answer.
        if (currentCard) requestSkip();
      },
      prevCard: () => {
        if (!isStudyCommandAvailable("prevCard", studyCommandContext)) return;
        goToPrevious();
      },
      nextLayer: () => {
        if (writeShortcutsLocked) return;
        if (!isStudyCommandAvailable("nextLayer", studyCommandContext)) return;
        if (hasLayers && cardLayers) {
          setLayerIdx((i) => (i + 1) % cardLayers.length);
        }
      },
      restart: () => {
        handleRestartWithSettings();
      },
    },

    {
      disabled: showExitDialog || showCompletionModal || showSkipDialog || wordSelection.bar.open,
      context: studyCommandContext,
    },
  );

  const [scopeWaitExpired, setScopeWaitExpired] = useState(false);
  useEffect(() => {
    if (selectedScopeReady) {
      setScopeWaitExpired(false);
      return;
    }
    const timeoutId = setTimeout(
      () => setScopeWaitExpired(true),
      STUDY_RECOVERY_WATCHDOG_MS,
    );
    return () => clearTimeout(timeoutId);
  }, [selectedScopeReady]);

  const sessionReadiness = useMemo(() => resolveStudySessionReadiness({
    pageLoading: loading || preferencesHydrating || !sessionPresetReady,
    engineLoading: studyLoading,
    auxiliaryLoading: !selectedScopeReady && !scopeWaitExpired,
    eligibleCardIds: engineFlashcards.map((card) => card.id),
    cardsOrder,
    currentIndex,
    isFinished,
    masteryStatus,
    recoveryFailed: initializationState === "failed",
  }), [
    cardsOrder,
    currentIndex,
    engineFlashcards,
    initializationState,
    isFinished,
    loading,
    masteryStatus,
    preferencesHydrating,
    sessionPresetReady,
    scopeWaitExpired,
    selectedScopeReady,
    studyLoading,
  ]);
  const sessionIsComplete = sessionReadiness.phase === "completed";
  // The settings dialog is intentionally long-lived. While it is open, a
  // queue reconciliation may briefly report "loading", but the already
  // committed game surface remains valid until the replacement queue commits.
  // Keeping it mounted prevents the full-page loading flash and preserves the
  // user's place inside the settings dialog.
  const keepSessionSurfaceMountedForSettings = sessionSettingsOpen
    && Boolean(currentCard)
    && flashcards.length > 0;

  const [automaticRecoveryAttempted, setAutomaticRecoveryAttempted] = useState(false);
  const [showSessionRecovery, setShowSessionRecovery] = useState(false);
  useEffect(() => {
    if (
      sessionReadiness.phase === "ready" ||
      sessionReadiness.phase === "completed" ||
      sessionReadiness.phase === "empty"
    ) {
      if (automaticRecoveryAttempted) setAutomaticRecoveryAttempted(false);
      if (showSessionRecovery) setShowSessionRecovery(false);
      return;
    }
    if (flashcards.length === 0 || loadFailure || preferencesHydrating || !sessionPresetReady
      || !selectedScopeReady || studyLoading) return;

    const timeoutId = setTimeout(() => {
      if (!automaticRecoveryAttempted) {
        setAutomaticRecoveryAttempted(true);
        retryInitialization();
      } else {
        setShowSessionRecovery(true);
      }
    }, STUDY_RECOVERY_WATCHDOG_MS);
    return () => clearTimeout(timeoutId);
  }, [
    automaticRecoveryAttempted,
    flashcards.length,
    loadFailure,
    preferencesHydrating,
    retryInitialization,
    sessionPresetReady,
    sessionReadiness.phase,
    selectedScopeReady,
    studyLoading,
    showSessionRecovery,
  ]);

  const handleRecoveryRetry = () => {
    const shouldReloadCards = Boolean(loadFailure) || flashcards.length === 0;
    setShowSessionRecovery(false);
    setAutomaticRecoveryAttempted(false);
    if (shouldReloadCards) {
      setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
      setLoadAttempt((attempt) => attempt + 1);
      return;
    }
    retryInitialization();
  };

  const handleRecoveryFresh = () => {
    const shouldReloadCards = Boolean(loadFailure) || flashcards.length === 0;
    setShowSessionRecovery(false);
    setAutomaticRecoveryAttempted(false);
    if (shouldReloadCards) {
      setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
      setLoadAttempt((attempt) => attempt + 1);
      return;
    }
    startFreshSession();
  };

  // A failed favorites / red-list read is never an empty deck: it is a
  // recoverable error, surfaced immediately instead of waiting for the
  // watchdog.
  if (!sessionIsComplete && scopeDataFailed) {
    return (
      <StudySessionRecovery
        onRetry={() => {
          if (favoritesScopeStatus === "error") void favoritesQuery.refetch();
          if (redFocusScopeStatus === "error") void redListQuery.refetch();
        }}
        onStartFresh={() => undefined}
        onBack={() => void handleExit()}
        technicalId={favoritesScopeStatus === "error"
          ? "ST-favorites-load-failed"
          : "ST-red-list-load-failed"}
        allowStartFresh={false}
      />
    );
  }

  if (!sessionIsComplete && scopeWaitExpired && !keepSessionSurfaceMountedForSettings) {
    return (
      <StudySessionRecovery
        onRetry={() => {
          setScopeWaitExpired(false);
          if (activeDeckSubset === "favorites") void favoritesQuery.refetch();
          if (redFocusActiveForDeck) void redListQuery.refetch();
        }}
        onStartFresh={() => undefined}
        onBack={() => void handleExit()}
        technicalId="ST-filter-data-timeout"
        allowStartFresh={false}
      />
    );
  }

  if (!sessionIsComplete && (
    loadFailure ||
    deckLoadState.phase === "cancelled" ||
    showSessionRecovery ||
    initializationState === "failed" ||
    sessionReadiness.phase === "failed"
  )) {
    // A failed deck never reaches preset-ready. Readiness is not proof that
    // a retry is still running; otherwise a timeout leaves this button
    // disabled forever with the label "Tentando...".
    return (
      <StudySessionRecovery
        onRetry={handleRecoveryRetry}
        onStartFresh={handleRecoveryFresh}
        onBack={() => void handleExit()}
        isRetrying={loading || studyLoading || preferencesHydrating}
        technicalId={loadFailure || deckLoadState.phase === "cancelled"
          ? studyDeckTechnicalId("ST", deckLoadState)
          : initializationError ?? `ST-${sessionReadiness.reason}`}
        allowStartFresh={!loadFailure && flashcards.length > 0}
        diagnostic={loadFailure === "resource-unavailable" ? {
          title: "A lista salva não está disponível nesta sessão",
          description: "A retomada encontrou a sessão, mas o backend não devolveu a lista para a conta atual.",
          details: [
            `Projeto de dados: ${readPlatformRuntime().projectId ?? "não identificado"}`,
            `Tipo de recurso: ${resourceContext.resourceKind}`,
            "Possíveis causas: sessão antiga, lista arquivada ou acesso da conta/instituição ainda não confirmado.",
          ],
          action: "volte para a lista e abra-a novamente; se ela não aparecer, confirme a conta e a instituição ativa antes de tentar criar outra sessão.",
        } : undefined}
      />
    );
  }

  if (!sessionIsComplete && sessionReadiness.phase === "loading" && !keepSessionSurfaceMountedForSettings) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Carregando...</p>
      </div>
    );
  }

  // Engine still building cardsOrder (window between setFlashcards and engine init).
  // Show a discreet spinner instead of the alarming "Não foi possível iniciar" screen.
  // The real "no cards" case is handled inside loadFlashcards() with a toast + redirect.
  if (!sessionIsComplete && sessionReadiness.phase === "recovering" && !keepSessionSurfaceMountedForSettings) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Preparando sua sessão...</p>
      </div>
    );
  }

  // Only the independent authority probe can produce this business state.
  if (!sessionIsComplete && confirmedEmpty) {
    return (
      <StudyDeckEmptyState
        onRetry={() => {
          setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
          setLoadAttempt((attempt) => attempt + 1);
        }}
        onBack={() => void handleExit()}
        isRetrying={loading}
        resourceLabel={isListRoute ? "lista" : "coleção"}
        rulesCount={EDITION_FEATURES.advancedStudy && isListRoute ? ruleCount : 0}
        onStudyRules={EDITION_FEATURES.advancedStudy && isListRoute && ruleCount > 0 ? () => navigate(`/list/${id}/itens`) : undefined}
      />
    );
  }

  if (!sessionIsComplete && emptyStudyScope && !keepSessionSurfaceMountedForSettings) {
    return (
      <StudyScopeEmptyState
        scope={emptyStudyScope}
        onStudyAll={handleDisableFavoritesFilter}
        onOpenSettings={() => navigate(settingsRoute)}
        onStudyFavorites={emptyStudyScope === "red-focus"
          ? () => applyStudySettingsChange({ redFocus: false, scope: "favorites" })
          : undefined}
        onBack={() => void handleExit()}
      />
    );
  }

  if (!currentCard && !isFinished) {
    return (
      <StudySessionRecovery
        onRetry={handleRecoveryRetry}
        onStartFresh={handleRecoveryFresh}
        onBack={() => void handleExit()}
        isRetrying={loading || studyLoading}
        technicalId="ST-current-card-missing"
        allowStartFresh={false}
      />
    );
  }

  if (sessionIsComplete || isFinished) {
    const isFlipMode = normalizedMode === "flip";
    const showNextRound = hasMoreRounds && !isGameComplete;
    // Free navigation (Flip "extenso") has no right/wrong marks: four zeros say nothing, so the screen just says it is done.
    const hasNoAssessment = !masteryProgressActive && correctCount + errorCount + skippedCount + roundRecovered === 0;

    return (
      <div className="min-h-screen bg-background py-12 px-4 pb-32 md:pb-12">
        <div className="container mx-auto max-w-2xl">
          <Card className="p-8 text-center space-y-6">
            <div className="ape-celebrate mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-amber-300/25 via-yellow-400/10 to-orange-500/20 shadow-[0_18px_45px_-18px_rgba(245,158,11,0.9)] ring-1 ring-amber-300/30">
              <span
                role="img"
                aria-label="Troféu"
                className="select-none text-6xl leading-none drop-shadow-[0_8px_8px_rgba(0,0,0,0.4)] [filter:saturate(1.2)_contrast(1.05)]"
              >
                🏆
              </span>
            </div>

            <h1 className="text-3xl font-bold">
              {showNextRound
                ? `Rodada ${roundNumber} concluída`
                : isGameComplete && errorCount === 0 && skippedCount === 0
                ? "Atividade concluída! 🎉"
                : "Atividade concluída!"}
            </h1>

            {masteryProgressActive && (
              <div className="space-y-2 rounded-xl border bg-muted/30 p-3 text-left">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium">Progresso geral</span>
                  <strong className="tabular-nums">
                    {masteryMasteredCount}/{overallTotalCards} dominados · {Math.round(studyProgressMetrics.overallPercent)}%
                  </strong>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${studyProgressMetrics.overallPercent}%` }}
                  />
                </div>
              </div>
            )}

            {!hasNoAssessment && (
            <div className="ape-celebrate-stats grid grid-cols-2 gap-4 py-6 sm:grid-cols-4">
              <div className="space-y-2">
                <div className="text-3xl font-bold text-green-600">{masteryProgressActive ? roundCorrect : correctCount}</div>
                <div className="text-sm text-muted-foreground">Acertos</div>
              </div>
              <div className="space-y-2">
                <div className="text-3xl font-bold text-destructive">{masteryProgressActive ? roundErrors : errorCount}</div>
                <div className="text-sm text-muted-foreground">Erros</div>
              </div>
              <div className="space-y-2">
                <div className="text-3xl font-bold text-primary">{roundRecovered}</div>
                <div className="text-sm text-muted-foreground">Recuperados</div>
              </div>
              <div className="space-y-2">
                <div className="text-3xl font-bold text-warning">{masteryProgressActive ? (masteryRoundSummary?.skippedCards ?? 0) : skippedCount}</div>
                <div className="text-sm text-muted-foreground">Pulados</div>
              </div>
            </div>
            )}

            {!isFlipMode && !isGameComplete && (
              <div className="text-sm text-muted-foreground space-y-1">
                <p>Ainda inéditos: {unseenCardsCount}</p>
                <p>Para revisar: {missedCardsCount}</p>
              </div>
            )}

            <div className="text-muted-foreground">
              {hasNoAssessment ? `Você completou todos os ${totalCards} cards.` : `Total desta rodada: ${totalCards} cards`}
            </div>

            {showNextRound && (
              <Alert>
                <AlertDescription>
                  {missedCardsCount > 0 
                    ? `Você errou ${missedCardsCount} cards. Eles aparecerão na próxima rodada!`
                    : `Continue para estudar os ${unseenCardsCount} cards restantes.`
                  }
                </AlertDescription>
              </Alert>
            )}

            {/* Desktop buttons */}
            <div className="hidden md:flex flex-wrap gap-4 justify-center pt-4">
              {masteryProgressActive && canGoPrevious && (
                <Button variant="outline" size="lg" onClick={goToPrevious}>
                  <ArrowLeft className="mr-2 h-5 w-5" />
                  Voltar ao último card
                </Button>
              )}
              {!showNextRound && (
                <Button 
                  variant="default" 
                  size="lg" 
                  type="button"
                  onClick={() => void handleCompleteAndExit()}
                  disabled={isCompleting || isRestarting}
                  className="w-full sm:w-auto min-w-[220px] text-lg font-bold shadow-lg bg-green-600 hover:bg-green-700"
                >
                  {isCompleting ? <Loader2 className="mr-2 h-6 w-6 animate-spin" /> : <CheckCircle className="mr-2 h-6 w-6" />}
                  {isCompleting ? "CONCLUINDO..." : "Salvar e voltar"}
                </Button>
              )}

              {showNextRound && (
                <Button variant="secondary" size="lg" onClick={startNextRound}>
                  <RefreshCcw className="mr-2 h-5 w-5" />
                  Próxima Rodada
                </Button>
              )}
              
              {!showNextRound && (
                <Button 
                  variant="secondary" 
                  size="lg" 
                  onClick={() => void handleRestartWithSettings()}
                  disabled={isCompleting || isRestarting}
                >
                  {isRestarting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <RotateCcw className="mr-2 h-5 w-5" />}
                  {isRestarting ? "Reiniciando..." : "Jogar Novamente"}
                </Button>
              )}
              
              {isFlipMode && errorCount > 0 && (
                <Button variant="outline" size="lg" onClick={handleReviewErrors}>
                  <RefreshCcw className="mr-2 h-5 w-5" />
                  Rever errados
                </Button>
              )}
              
              {EDITION_FEATURES.webSurfaces && fromGoalId && (
                <Button 
                  variant="outline" 
                  size="lg" 
                  onClick={() => navigate('/goals')}
                >
                  ← Voltar para Metas
                </Button>
              )}
              
              <Button 
                variant="ghost" 
                size="lg" 
                onClick={() => void (showNextRound ? handleExit() : handleFinishedExit())}
                disabled={isCompleting || isRestarting}
              >
                {showNextRound ? "Encerrar por agora" : "Voltar à Lista"}
              </Button>
            </div>

            {/* Mobile buttons */}
            <div className="flex md:hidden flex-wrap gap-3 justify-center pt-4">
              {masteryProgressActive && canGoPrevious && (
                <Button variant="outline" size="sm" onClick={goToPrevious}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Último card
                </Button>
              )}
              {showNextRound && (
                <Button variant="secondary" size="sm" onClick={startNextRound}>
                  <RefreshCcw className="mr-2 h-4 w-4" />
                  Próxima Rodada
                </Button>
              )}
              {!showNextRound && (
                <Button variant="secondary" size="sm" onClick={() => void handleRestartWithSettings()} disabled={isCompleting || isRestarting}>
                  {isRestarting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
                  {isRestarting ? "Reiniciando..." : "Jogar Novamente"}
                </Button>
              )}
              {isFlipMode && errorCount > 0 && (
                <Button variant="outline" size="sm" onClick={handleReviewErrors}>
                  Rever errados
                </Button>
              )}
              {EDITION_FEATURES.webSurfaces && fromGoalId && (
                <Button variant="outline" size="sm" onClick={() => navigate('/goals')}>
                  ← Metas
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => void (showNextRound ? handleExit() : handleFinishedExit())} disabled={isCompleting || isRestarting}>
                {showNextRound ? "Encerrar por agora" : "Voltar"}
              </Button>
            </div>
          </Card>
        </div>

        {/* Mobile: Sticky bottom button */}
        {!showNextRound && <div className="fixed bottom-0 left-0 right-0 border-t bg-background/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur md:hidden">
          <Button 
            variant="default" 
            size="lg" 
            type="button"
            onClick={() => void handleCompleteAndExit()}
            disabled={isCompleting || isRestarting}
            className="w-full text-lg font-bold shadow-lg bg-green-600 hover:bg-green-700 min-h-[56px]"
          >
            {isCompleting ? <Loader2 className="mr-2 h-6 w-6 animate-spin" /> : <CheckCircle className="mr-2 h-6 w-6" />}
            {isCompleting ? "CONCLUINDO..." : "Salvar e voltar"}
          </Button>
        </div>}
      </div>
    );
  }

  return (
    <WordSelectionContext.Provider value={wordSelection.controller}>
    <div
      data-red-focus={redFocusActive ? "true" : undefined}
      className={`min-h-screen py-2 sm:py-4 px-2.5 sm:px-4 lg:px-8 transition-colors ${
        redFocusActive
          ? "bg-gradient-to-b from-red-950/40 via-background to-background"
          : "bg-background"
      }`}
    >
      {/* On a phone the page already has its side margin: the container adds none, so the card gets the width. */}
      <div className="study-page container mx-auto max-w-6xl max-sm:px-0">
        {redFocusActive && (
          <div className="mb-2 flex items-center justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1 text-sm font-medium text-red-500">
              <Flame className="h-4 w-4" />
              Foco Vermelho
            </div>
          </div>
        )}
        {/* MOBILE: topo curto — Sair · modo atual · Ferramentas (bottom sheet).
            Os controles secundários saem da superfície fixa e vão para a caixa. */}
        <div className={personal ? "mb-3 flex items-center justify-between gap-2" : "mb-3 flex items-center justify-between gap-2 sm:hidden"}>
          <Button variant="ghost" size="sm" className={personal ? "w-auto" : "min-h-11"} onClick={() => setShowExitDialog(true)}>
            <ArrowLeft className="mr-1 h-4 w-4" />
            Sair
          </Button>

          {/* shrink-0 no grupo: o botao Sair herdou `w-full sm:w-auto` da base
              do Button e, sem isso, esticava ate empurrar ferramentas para
              fora da viewport em 320px quando o modo tem rotulo longo. */}
          {/* On a phone the icon buttons are tighter (px-2, gap-1), so the split screen (Android), a problem, a doubt and
              Ajustes fit next to Sair at 360 px (Ajustes used to fall off the edge); under 380 px the mode name gives way. */}
          <div className={personal ? "flex shrink-0 items-center gap-1 sm:gap-2 [&>button]:px-2 sm:[&>button]:px-3" : "flex shrink-0 items-center gap-2"}>
            <span className={`shrink-0 whitespace-nowrap rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground${personal ? " max-[379px]:hidden" : ""}`}>
              {STUDY_MODE_LABELS[normalizedMode] ?? normalizedMode}
            </span>

            {personal && <SplitScreenButton />}
            {personal && <ZoomButton className="max-sm:hidden" />}
            {personal && EDITION_FEATURES.webSurfaces && <BugReportButton />}

            {personal && EDITION_FEATURES.doubts && displayedCard && (
              <Button type="button" variant="ghost" size="sm" className="w-auto shrink-0 text-muted-foreground" aria-label="Anotar uma dúvida sobre este card" title="Anotar uma dúvida sobre este card" onClick={() => setDoubtOpen(true)} data-study-doubt-button="true">
                <Flag className="h-[18px] w-[18px] sm:mr-1.5" />
                <span className="hidden sm:inline">Dúvida</span>
              </Button>
            )}

            <Sheet open={sessionToolsOpen} onOpenChange={setSessionToolsOpen}>
              <SheetTrigger asChild>
                {personal ? (
                  <Button type="button" variant="ghost" size="sm" className="w-auto shrink-0 text-muted-foreground" aria-label="Ajustes da sessão" title="Ajustes da sessão">
                    <Settings className="h-[18px] w-[18px] sm:mr-1.5" />
                    <span className="hidden sm:inline">Ajustes</span>
                  </Button>
                ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  aria-label="Ferramentas da sessão"
                  title="Ferramentas da sessão"
                >
                  <MenuIcon className="h-5 w-5" />
                </Button>
                )}
              </SheetTrigger>
              {/* Handoff determinístico: ao abrir Configurações, o conteúdo da
                  Sheet sai da árvore no mesmo commit, antes de o Dialog assumir.
                  Sem isso o Radix mantém o conteúdo fechado montado durante a
                  animação de saída, com backdrop e focus trap concorrentes. */}
              {!sessionSettingsOpen && (
              <SheetContent side="bottom" className="ape-overlay-scroll max-h-[80dvh] overflow-y-auto">
                <SheetHeader className="text-left">
                  <SheetTitle>Ferramentas da sessão</SheetTitle>
                </SheetHeader>

                <div className="mt-4 grid gap-2">
                  {userId && displayedCard && canToggleReinforcement && (
                    <Button
                      type="button"
                      variant={isDisplayedReinforcement ? "default" : "outline"}
                      className={cn(
                        "min-h-11 justify-start gap-2",
                        isDisplayedReinforcement
                          && "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white",
                      )}
                      disabled={reinforcementMutation.isPending}
                      title={isDisplayedReinforcement
                        ? "Este card já está na sua área de Reforço."
                        : "Este card aparecerá na sua área de Reforço."}
                      aria-label={isDisplayedReinforcement
                        ? "No Reforço. Toque para remover."
                        : "Adicionar ao Reforço."}
                      aria-pressed={isDisplayedReinforcement}
                      data-doom-scroll-drag-through="true"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={handleToggleReinforcement}
                    >
                      {reinforcementMutation.isPending
                        ? <Loader2 className="h-4 w-4 animate-spin" />
                        : isDisplayedReinforcement
                          ? <Check className="h-4 w-4" />
                          : <RefreshCcw className="h-4 w-4" />}
                      <span className="whitespace-nowrap">
                        {isDisplayedReinforcement ? "No Reforço" : "Adicionar ao Reforço"}
                      </span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 justify-start gap-2"
                    onClick={() => {
                      setSessionToolsOpen(false);
                      setSessionSettingsOpen(true);
                    }}
                  >
                    <Settings className="h-4 w-4" />
                    Configurações da sessão
                  </Button>

                  {normalizedMode === "flip" && (
                    <div className="grid gap-2 rounded-lg border p-3" data-flip-preferences="true">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Preferências do Flip
                      </p>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">Áudio ao trocar</p>
                          <p className="text-xs text-muted-foreground">
                            Reproduz o lado visível quando o card muda.
                          </p>
                        </div>
                        <Switch
                          className="shrink-0"
                          checked={flipEntryAudio}
                          onCheckedChange={toggleFlipEntryAudio}
                          aria-label="Áudio ao trocar de card"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">Doom scroll</p>
                          <p className="text-xs text-muted-foreground">
                            Navegação vertical contínua no modo Flip, no celular. Usa o modo extenso.
                          </p>
                        </div>
                        <Switch
                          className="shrink-0"
                          checked={flipDoomScroll && doomScrollInExtendedMode}
                          onCheckedChange={(next) => void toggleDoomScroll(next)}
                          aria-label="Doom scroll"
                        />
                      </div>
                    </div>
                  )}

                  <StudyCommandsPanel context={studyCommandContext} />
                  {personal && EDITION_FEATURES.media && (
                    <StudyVideoButton
                      videoId={videoInfo?.videoId || null}
                      videoTitle={videoInfo?.title}
                      listTitle={listTitle}
                    />
                  )}
                </div>
              </SheetContent>
              )}
            </Sheet>
          </div>
        </div>

        {/* DESKTOP/TABLET: linha única como sempre foi. */}
        <div className={personal ? "mb-3 space-y-2" : "mb-3 hidden space-y-2 sm:block"}>
          {/* Mobile: duas faixas (Sair em cima; ações abaixo, com quebra controlada).
              Desktop: volta a ser uma linha única. Nenhum handler foi alterado. */}
          <div className={personal ? "hidden" : "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"}>
            <Button variant="ghost" size="sm" onClick={() => setShowExitDialog(true)}>
              <ArrowLeft className="mr-1 h-4 w-4" />
              Sair
            </Button>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap sm:gap-4">
              {userId && displayedCard && canToggleReinforcement && (
                <Button
                  type="button"
                  variant={isDisplayedReinforcement ? "default" : "outline"}
                  size="sm"
                  className={cn(
                    "min-h-11 gap-1.5 px-3",
                    isDisplayedReinforcement
                      && "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white",
                  )}
                  disabled={reinforcementMutation.isPending}
                  data-reinforcement-toggle="true"
                  title={isDisplayedReinforcement
                    ? "Este card já está na sua área de Reforço."
                    : "Este card aparecerá na sua área de Reforço."}
                  aria-label={isDisplayedReinforcement
                    ? "No Reforço. Toque para remover."
                    : "Adicionar ao Reforço."}
                  aria-pressed={isDisplayedReinforcement}
                  data-doom-scroll-drag-through="true"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={handleToggleReinforcement}
                >
                  {reinforcementMutation.isPending
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : isDisplayedReinforcement
                      ? <Check className="h-4 w-4" />
                      : <RefreshCcw className="h-4 w-4" />}
                  <span className="whitespace-nowrap text-xs font-semibold">
                    {isDisplayedReinforcement ? "No Reforço" : "Adicionar ao Reforço"}
                  </span>
                </Button>
              )}
              {/* Gatilho das configurações: existe UM único controlador do modal,
                  montado no fim da página e compartilhado entre mobile e desktop. */}
              <Button
                variant="ghost"
                size="icon"
                className="bg-background/50 backdrop-blur-sm hover:bg-background/80"
                onClick={() => setSessionSettingsOpen(true)}
                aria-label="Abrir configurações da sessão"
                title="Configurações da sessão"
              >
                <Settings className="h-5 w-5 text-muted-foreground" />
              </Button>

              {/* Comandos: mesma registry consultada pelo teclado. */}
              <StudyCommandsPanel context={studyCommandContext} />


              {/* Video button */}
              {EDITION_FEATURES.media && (
                <StudyVideoButton
                  videoId={videoInfo?.videoId || null}
                  videoTitle={videoInfo?.title}
                  listTitle={listTitle}
                />
              )}
              
            </div>
          </div>

          {/* Language direction indicator */}
          {effectiveStudySettings.studyType === "language" && !personal && (
            <div className="hidden lg:flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <span className="px-1.5 py-0.5 rounded bg-muted font-medium">A: {effectiveStudySettings.labelsA}</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-muted font-medium">B: {effectiveStudySettings.labelsB}</span>
            </div>
          )}

          <StudyProgressHud
            metrics={studyProgressMetrics}
            overallTotal={overallTotalCards}
            currentRoundTotal={totalCards}
            roundNumber={roundNumber}
            isMasteryMode={masteryProgressActive}
            correctCount={masteryProgressActive ? roundCorrect : correctCount}
            errorCount={masteryProgressActive ? roundErrors : errorCount}
            skippedCount={masteryProgressActive ? (masteryRoundSummary?.skippedCards ?? 0) : skippedCount}
            pendingReview={missedCardsCount}
            unseenRemaining={unseenCardsCount}
          />
        </div>

        {EDITION_FEATURES.layeredCards && hasLayers && cardLayers && (
          <div className="study-layers-notice mb-3 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
            <Layers className="h-4 w-4 text-primary shrink-0" />
            <span className="font-medium">
              {(currentCard as any)?.__groupTitle ? (
                <>
                  Grupo:{" "}
                  <span className="text-foreground">
                    {(currentCard as any).__groupTitle}
                  </span>{" "}— Camada {safeLayerIdx + 1} de {cardLayers.length}
                </>
              ) : (
                <>Camada {safeLayerIdx + 1} de {cardLayers.length}</>
              )}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8"
                onClick={goToPreviousLayer}
              >
                <ChevronLeft className="mr-1 h-4 w-4" />
                Camada anterior
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8"
                onClick={goToNextLayer}
              >
                Próxima camada
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {userId && displayedCard && canToggleReinforcement && (
          <div className={personal ? "mb-3 flex justify-center" : "mb-3 flex justify-center sm:hidden"}>
            <Button
              type="button"
              variant={isDisplayedReinforcement ? "default" : "outline"}
              className={cn(
                "min-h-11 w-full max-w-[22rem] gap-2 rounded-xl px-4",
                isDisplayedReinforcement
                  && "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white",
              )}
              disabled={reinforcementMutation.isPending}
              data-reinforcement-toggle="true"
              data-doom-scroll-drag-through="true"
              aria-label={isDisplayedReinforcement
                ? "No Reforço. Toque para remover."
                : "Adicionar ao Reforço."}
              aria-pressed={isDisplayedReinforcement}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={handleToggleReinforcement}
            >
              {reinforcementMutation.isPending
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : isDisplayedReinforcement
                  ? <Check className="h-4 w-4" />
                  : <RefreshCcw className="h-4 w-4" />}
              <span className="whitespace-nowrap text-sm font-semibold">
                {isDisplayedReinforcement ? "No Reforço" : "Adicionar ao Reforço"}
              </span>
            </Button>
          </div>
        )}

        {/* Playing the vocabulary collection: keep, take out for now, remove or annotate the word on screen. */}
        {EDITION_FEATURES.reinforcement && userId && displayedCard && isLocalAppRuntime()
          && (listSystemKind === "reinforcement" || listSystemKind === "word_reinforcement") && (
          <div className="mb-3 flex items-center justify-center gap-2" data-reinforcement-mastery-control="true">
            <span className="text-xs text-muted-foreground">Domínio</span>
            <ReinforcementMasteryButton ownerId={userId} cardId={displayedCard.id} />
            {listSystemKind === "word_reinforcement" && <WordCollectionControls owner={userId} cardId={displayedCard.id} />}
          </div>
        )}

        {/* A linha existe SEMPRE, com altura reservada. Antes ela era condicional:
            ao aparecer/sumir como primeiro irmão do card, a reconciliação podia
            substituir o wrapper e remontar o modo — resetando flip, áudio e
            swipe. Reservar o espaço elimina o layout shift e a remontagem.
            Sem spinner: um ponto estático é suficiente e não depende de
            prefers-reduced-motion para ser discreto. */}
        {EDITION_FEATURES.glossary && <p
          className="mb-2 flex h-4 items-center justify-center gap-1.5 text-xs text-muted-foreground"
          role="status"
          aria-live="polite"
          data-glossary-readiness={glossaryPreparing ? "loading" : glossaryStatus}
        >
          {glossaryPreparing ? (
            <>
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
              Preparando glossário…
            </>
          ) : glossaryDegraded && FEATURE_FLAGS.glossary_enabled && listId ? (
            <button
              type="button"
              // py/-my expandem a área de toque sem alterar a altura reservada da
              // linha, então o alvo fica confortável no mobile e nada desloca.
              className="-my-2 py-2 underline decoration-dotted underline-offset-2"
              onClick={() => void refetchGlossary()}
            >
              Glossário parcial — recarregar
            </button>
          ) : null}
        </p>}

        <ImagesBeforeAnswerProvider value={imagesBeforeAnswerFor(effectivePreset.studyFlowMode, imageRule.on)}>
        <StudyListImageProvider value={{
          source: FEATURE_FLAGS.study_images_enabled && EDITION_FEATURES.media ? listStudyImage.image : null,
          onSave: FEATURE_FLAGS.study_images_enabled && EDITION_FEATURES.media && isDesktopLocalRuntime() && !isSystemCollection ? listStudyImage.onSave : undefined,
        }}>
        {EDITION_FEATURES.media && <ListStudyPdfPracticeButton listId={isListRoute ? resolvedId : null} />}
        <div
          ref={layerSurfaceRef}
          className="mb-6"
          data-layer-swipe={hasLayers ? "enabled" : undefined}
          onTouchStartCapture={handleLayerSwipeStartCapture}
          onTouchMoveCapture={handleLayerSwipeMoveCapture}
          onTouchEndCapture={handleLayerSwipeEndCapture}
          onTouchCancelCapture={handleLayerSwipeCancelCapture}
        >
          {effectiveMode === "flip" && displayedCard && (
            <FlipStudyView
              key={`${displayedCard.id}-${currentIndex}-${safeLayerIdx}`}
              front={displayedCard.term}
              back={displayedCard.translation}
              hint={displayedCard.hint}
              flashcardId={displayedCard.id}
              imageUrlA={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_a : null}
              imageUrlB={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_b : null}
              onChangeImage={!isSystemCollection ? (side, value) => handleChangeStudyImage(displayedCard.id, side, value) : undefined}
              wordHintsA={FEATURE_FLAGS.word_hints_enabled ? displayedCard.word_hints : null}
              wordHintsB={FEATURE_FLAGS.word_hints_enabled ? displayedCard.word_hints : null}
              mergedHintsA={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsA : undefined}
              mergedHintsB={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsB : undefined}
              direction={resolvedDirection}
              sessionDirectionMixed={flipDirection === "any"}
              playTarget={effectivePreset.playTarget}
              fastMode={gameSettings.fastMode}
              writeSettings={writeSessionSettings}
              ttsEnabled={effectiveStudySettings.ttsEnabled}
              entryAudioPreference={flipEntryAudio}
              doomScrollPreference={flipDoomScroll && doomScrollInExtendedMode}
              labelA={effectiveStudySettings.labelsA}
              labelB={effectiveStudySettings.labelsB}
              langA={sourceLangA}
              langB={sourceLangB}
              studyType={effectiveStudySettings.studyType}
              isFavorite={!isSystemCollection && isDisplayedGroupFavorite}
              isRedListed={!isSystemCollection && isDisplayedGroupRedListed}
              onToggleFavorite={!isSystemCollection ? handleToggleFavorite : undefined}
              onToggleRedList={!isSystemCollection && !isDesktopLocalRuntime() ? handleToggleRedList : undefined}
              isSpecial={isDisplayedSpecial}
              onToggleSpecial={specialToggleHandler}
              onCreateLearningNote={openLearningNote}
              learningNotePending={learningNoteSaving}
              isReviewFlagged={isDisplayedReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
              studyFlowMode={effectivePreset.studyFlowMode === "mastery_rounds" ? "mastery_rounds" : "continuous"}
              onKnew={() => handleNext(true)}
              onDidntKnow={() => handleNext(false)}
              onNext={masteryProgressActive ? undefined : finishOrNext}
              onPrevious={navigatePrevious}
              canGoPrevious={canGoPrevious}
              canGoNext={!masteryProgressActive}
              isLastCard={currentIndex >= cardsOrder.length - 1}
              onDoomNext={masteryProgressActive ? requestSkip : navigateNext}
              canDoomGoNext={masteryProgressActive ? Boolean(engineCurrentCardId) && !showSkipDialog : canGoNext}
              onDoomRestart={handleRestartWithSettings}
              onDoomReachEnd={masteryProgressActive ? undefined : finishOrNext}
              doomRestarting={isRestarting}
              doomPreviousCard={effectiveFlashcardById.get(cardsOrder[currentIndex - 1]) ?? flashcardById.get(cardsOrder[currentIndex - 1])}
              doomNextCard={effectiveFlashcardById.get(cardsOrder[currentIndex + 1]) ?? flashcardById.get(cardsOrder[currentIndex + 1])}
              doomNextDepth={Math.max(0, Math.min(2, cardsOrder.length - 1 - currentIndex))}
              layerCount={cardLayers?.length ?? 1}
              layersVisitedCount={safeLayerIdx + 1}
              onOpenLayers={hasLayers ? goToNextLayer : undefined}
            />
          )}
          {renderedMode === "write" && displayedCard && rewriteLanguage.needsChoice && studyKind === "language" && (
            <RewriteLanguageQuestion
              langA={sourceLangA}
              langB={sourceLangB}
              labelA={effectiveStudySettings.labelsA}
              labelB={effectiveStudySettings.labelsB}
              onChoose={rewriteLanguage.choose}
            />
          )}
          {renderedMode === "write" && displayedCard && !rewriteLanguage.needsChoice && (
            <WriteStudyView
              key={`${displayedCard.id}-${currentIndex}-${safeLayerIdx}`}
              front={displayedCard.term}
              back={displayedCard.translation}
              hint={displayedCard.hint}
              flashcardId={displayedCard.id}
              imageUrlA={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_a : null}
              imageUrlB={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_b : null}
              acceptedAnswersEn={displayedCard.accepted_answers_en || []}
              onChangeImage={!isSystemCollection ? (side, value) => handleChangeStudyImage(displayedCard.id, side, value) : undefined}
              acceptedAnswersPt={displayedCard.accepted_answers_pt || []}
              wordHintsA={FEATURE_FLAGS.word_hints_enabled ? displayedCard.word_hints : null}
              mergedHintsA={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsA : undefined}
              mergedHintsB={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsB : undefined}
              direction={resolvedDirection}
              rewriteLanguage={rewriteLanguage.language}
              writeActivityMode={writeSessionSettings.writeActivityMode}
              writeRewritePromptMode={writeSessionSettings.writeRewritePromptMode}
              writeCorrectionMode={writeSessionSettings.writeCorrectionMode}
              studyFlowMode={writeSessionSettings.studyFlowMode}
              rewriteSnapshotScope={studySnapshotKey}
              ttsEnabled={effectiveStudySettings.ttsEnabled}
              labelA={effectiveStudySettings.labelsA}
              labelB={effectiveStudySettings.labelsB}
              langA={sourceLangA}
              langB={sourceLangB}
              studyType={effectiveStudySettings.studyType}
              isFavorite={!isSystemCollection && isDisplayedGroupFavorite}
              isRedListed={!isSystemCollection && isDisplayedGroupRedListed}
              onToggleFavorite={!isSystemCollection ? handleToggleFavorite : undefined}
              onToggleRedList={!isSystemCollection && !isDesktopLocalRuntime() ? handleToggleRedList : undefined}
              isSpecial={isDisplayedSpecial}
              onToggleSpecial={specialToggleHandler}
              onCreateLearningNote={openLearningNote}
              learningNotePending={learningNoteSaving}
              isReviewFlagged={isDisplayedReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
              isSavingAttentionPoint={isSystemCollection ? false : setSpecialLayer.isPending}
              onSaveAttentionPoint={userId && !isSystemCollection && !isDesktopLocalRuntime() ? handleSaveAttentionPoint : undefined}
              onCorrect={() => handleNext(true)}
              onIncorrect={() => handleNext(false)}
              onSkip={() => handleNext(false, true)}
              onPrevious={navigatePrevious}
              canGoPrevious={canGoPrevious}
              layerCount={cardLayers?.length ?? 1}
              layersVisitedCount={safeLayerIdx + 1}
              onOpenLayers={hasLayers ? goToNextLayer : undefined}
            />
          )}
          {effectiveMode === "multiple-choice" && displayedCard && (
            <MultipleChoiceStudyView
              key={`${displayedCard.id}-${currentIndex}-${safeLayerIdx}`}
              currentCard={displayedCard}
              onChangeImage={!isSystemCollection ? (side, value) => handleChangeStudyImage(displayedCard.id, side, value) : undefined}
              allCards={effectiveFlashcards}
              direction={resolvedDirection}
              writeSettings={writeSessionSettings}
              ttsEnabled={effectiveStudySettings.ttsEnabled}
              labelA={effectiveStudySettings.labelsA}
              labelB={effectiveStudySettings.labelsB}
              langA={sourceLangA}
              langB={sourceLangB}
              studyType={effectiveStudySettings.studyType}
              mergedHintsA={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsA : undefined}
              mergedHintsB={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsB : undefined}
              isFavorite={!isSystemCollection && isDisplayedGroupFavorite}
              isRedListed={!isSystemCollection && isDisplayedGroupRedListed}
              onToggleFavorite={!isSystemCollection ? handleToggleFavorite : undefined}
              onToggleRedList={!isSystemCollection && !isDesktopLocalRuntime() ? handleToggleRedList : undefined}
              isSpecial={isDisplayedSpecial}
              onToggleSpecial={specialToggleHandler}
              onCreateLearningNote={openLearningNote}
              learningNotePending={learningNoteSaving}
              isReviewFlagged={isDisplayedReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
              onCorrect={() => handleNext(true)}
              onIncorrect={() => handleNext(false)}
              onSkip={requestSkip}
              onPrevious={navigatePrevious}
              canGoPrevious={canGoPrevious}
            />
          )}
          {renderedMode === "unscramble" && displayedCard && (
            <UnscrambleStudyView
              key={`${displayedCard.id}-${currentIndex}-${safeLayerIdx}`}
              front={displayedCard.term}
              back={displayedCard.translation}
              hint={displayedCard.hint}
              flashcardId={displayedCard.id}
              imageUrlA={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_a : null}
              imageUrlB={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_b : null}
              wordHintsA={displayedCard.word_hints}
              onChangeImage={!isSystemCollection ? (side, value) => handleChangeStudyImage(displayedCard.id, side, value) : undefined}
              mergedHintsA={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsA : undefined}
              mergedHintsB={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsB : undefined}
              direction={resolvedDirection}
              ttsEnabled={effectiveStudySettings.ttsEnabled}
              labelA={effectiveStudySettings.labelsA}
              labelB={effectiveStudySettings.labelsB}
              langA={sourceLangA}
              langB={sourceLangB}
              studyType={effectiveStudySettings.studyType}
              isFavorite={!isSystemCollection && isDisplayedGroupFavorite}
              isRedListed={!isSystemCollection && isDisplayedGroupRedListed}
              onToggleFavorite={!isSystemCollection ? handleToggleFavorite : undefined}
              onToggleRedList={!isSystemCollection && !isDesktopLocalRuntime() ? handleToggleRedList : undefined}
              isSpecial={isDisplayedSpecial}
              onToggleSpecial={specialToggleHandler}
              onCreateLearningNote={openLearningNote}
              learningNotePending={learningNoteSaving}
              isReviewFlagged={isDisplayedReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
              onCorrect={() => handleNext(true)}
              onIncorrect={() => handleNext(false)}
              onSkip={requestSkip}
              onPrevious={navigatePrevious}
              canGoPrevious={canGoPrevious}
            />
          )}
          {EDITION_FEATURES.pronunciation && effectiveMode === "pronunciation" && displayedCard && (
            <PronunciationStudyView
              key={`${displayedCard.id}-${currentIndex}-${safeLayerIdx}`}
              front={displayedCard.term}
              back={displayedCard.translation}
              direction={resolvedDirection}
              flashcardId={displayedCard.id}
              imageUrlA={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_a : null}
              imageUrlB={FEATURE_FLAGS.study_images_enabled ? displayedCard.image_url_b : null}
              wordHintsA={displayedCard.word_hints}
              onChangeImage={!isSystemCollection ? (side, value) => handleChangeStudyImage(displayedCard.id, side, value) : undefined}
              mergedHintsA={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsA : undefined}
              mergedHintsB={FEATURE_FLAGS.word_hints_enabled ? currentMergedHintsB : undefined}
              langA={effectiveStudySettings.langA || "en"}
              langB={effectiveStudySettings.langB || "pt"}
              labelA={effectiveStudySettings.labelsA || undefined}
              labelB={effectiveStudySettings.labelsB || undefined}
              ttsEnabled={effectiveStudySettings.ttsEnabled}
              isFavorite={!isSystemCollection && isDisplayedGroupFavorite}
              isRedListed={!isSystemCollection && isDisplayedGroupRedListed}
              onToggleFavorite={!isSystemCollection ? handleToggleFavorite : undefined}
              onToggleRedList={!isSystemCollection && !isDesktopLocalRuntime() ? handleToggleRedList : undefined}
              isSpecial={isDisplayedSpecial}
              onToggleSpecial={specialToggleHandler}
              onCreateLearningNote={openLearningNote}
              learningNotePending={learningNoteSaving}
              isReviewFlagged={isDisplayedReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
              onCorrect={() => handleNext(true)}
              onIncorrect={() => handleNext(false)}
              onSkip={requestSkip}
              onPrevious={navigatePrevious}
              canGoPrevious={canGoPrevious}
            />
          )}
        </div>
        </StudyListImageProvider>
        </ImagesBeforeAnswerProvider>

        {EDITION_FEATURES.explanations && displayedCard && (
          <DetailedExplanationPanel
            explanation={displayedCard.detailed_explanation}
            usageNotes={displayedCard.usage_notes}
            commonMistakes={displayedCard.common_mistakes}
          />
        )}

        {/* Previous card button (only for non-flip modes) */}
        {effectiveMode !== "flip" && currentIndex > 0 && (
          <div className="flex justify-center">
            <Button
              variant="ghost"
              onClick={goToPrevious}
              title="Card anterior"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Voltar ao anterior
            </Button>
          </div>
        )}
      </div>

      {/* Controlador único das configurações da sessão (mobile + desktop).
          O gatilho vive na barra do modo; o Dialog fica fora das árvores
          responsivas para sobreviver a reconstruções da fila e para não
          duplicar estado de abertura entre breakpoints. */}
      <GameSettingsModal
        imageBeforeAnswer={imageRule.setting}
        settings={studySettings}
        onSettingsChange={applyStudySettingsChange}
        onFlowModeChange={handleFlowModeChange}
        gameMode={normalizedMode}
        showDirection={isListRoute && !sideAgnosticStudy}
        hideWriteActivity={sideAgnosticStudy}
        rewriteLanguage={rewriteLanguage.applies ? {
          options: [
            { code: getLanguageBaseCode(effectiveStudySettings.langA), label: languageNameInPortuguese(effectiveStudySettings.langA) ?? effectiveStudySettings.labelsA },
            { code: getLanguageBaseCode(effectiveStudySettings.langB), label: languageNameInPortuguese(effectiveStudySettings.langB) ?? effectiveStudySettings.labelsB },
          ],
          value: rewriteLanguage.language,
          onChange: rewriteLanguage.choose,
        } : null}
        directionLabels={{ labelA: effectiveStudySettings.labelsA, labelB: effectiveStudySettings.labelsB }}
        onRestart={handleRestartWithSettings}
        showFastMode={effectiveMode === "flip"}
        onEditCurrentCard={
          displayedCard && !isSystemCollection
            ? () => setEditingFlashcard(displayedCard as Flashcard)
            : undefined
        }
        canEditCurrentCard={!!displayedCard && !isSystemCollection}
        open={sessionSettingsOpen}
        onOpenChange={setSessionSettingsOpen}
        hideTrigger
      />
      {personal && EDITION_FEATURES.doubts && (
        <StudyDoubtDialog
          open={doubtOpen}
          onOpenChange={setDoubtOpen}
          card={displayedCard ? { id: displayedCard.id, term: displayedCard.term, translation: displayedCard.translation } : null}
        />
      )}

      <AlertDialog open={showExitDialog} onOpenChange={setShowExitDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Salvar e sair do estudo?</AlertDialogTitle>
            <AlertDialogDescription>
              Seu progresso será salvo — incluindo o card e a camada em que
              você parou. Ao voltar, você retoma exatamente deste ponto.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSavingExit}>Continuar estudando</AlertDialogCancel>
            <AlertDialogAction 
              disabled={isSavingExit}
              onClick={(e) => {
                e.preventDefault();
                setShowExitDialog(false);
                void handleExit();
              }}
            >
              {isSavingExit ? "Salvando..." : "Salvar e sair"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SkipCardConfirmDialog
        open={showSkipDialog}
        flowMode={effectivePreset.studyFlowMode}
        onCancel={() => {
          skipCardKeyRef.current = null;
          setShowSkipDialog(false);
        }}
        onKnown={() => classifySkip("known")}
        onUnknown={() => classifySkip("unknown")}
      />

      <StudyCompletionModal
        open={showCompletionModal}
        correctCount={correctCount}
        errorCount={errorCount}
        skippedCount={skippedCount}
        totalCards={totalCards}
        onComplete={() => void handleCompleteAndExit()}
        onRestart={() => void handleRestartWithSettings()}
        isCompleting={isCompleting}
        isRestarting={isRestarting}
        onReviewErrors={errorCount > 0 ? handleReviewErrors : undefined}
        onExit={() => void handleFinishedExit()}
        onOpenChange={setShowCompletionModal}
        fromGoalId={EDITION_FEATURES.webSurfaces ? fromGoalId : null}
        onGoToGoals={EDITION_FEATURES.webSurfaces && fromGoalId ? () => navigate('/goals') : undefined}
      />

      {/* In-game card editor — reuses the same dialog as ListDetail.
          Saving via handleUpdateFlashcardInGame updates `flashcards` in place,
          preserving cardsOrder + currentIndex (no session restart). */}
      <EditFlashcardDialog
        flashcard={editingFlashcard}
        isOpen={!!editingFlashcard}
        onClose={() => setEditingFlashcard(null)}
        onSave={handleUpdateFlashcardInGame}
        studyType={effectiveStudySettings.studyType}
        labelA={effectiveStudySettings.labelsA}
        labelB={effectiveStudySettings.labelsB}
      />

      {!EDITION_FEATURES.webSurfaces && (
        <Suspense fallback={null}>
          <LiteCardNoteDialog open={learningNoteOpen} onOpenChange={setLearningNoteOpen} cardId={displayedCard?.id} cardText={displayedCard?.term} />
        </Suspense>
      )}
      {EDITION_FEATURES.webSurfaces && <LearningNoteSheet
        open={learningNoteOpen}
        onOpenChange={setLearningNoteOpen}
        cardText={displayedCard?.term}
        listTitle={listTitle}
        mode={effectiveMode}
        layerSnapshot={currentLayerAttemptRef.current}
        saving={learningNoteSaving}
        onSave={(content) => void saveLearningNote(content)}
      />}
      {EDITION_FEATURES.reinforcement && <WordSelectionBar {...wordSelection.bar} />}
      {EDITION_FEATURES.reinforcement && userId && nativeOrigin.data && <NativeReinforcementNote key={nativeOrigin.data.origin.point_id} owner={userId} pointId={nativeOrigin.data.origin.point_id} />}
      {EDITION_FEATURES.reinforcement && listSystemKind === "word_reinforcement" && displayedCard?.example_text && <ReinforcementExample wordHints={displayedCard.word_hints}
        term={displayedCard.example_text} translation={displayedCard.example_translation} langA={sourceLangA} langB={sourceLangB} ttsEnabled={effectiveStudySettings.ttsEnabled} />}
    </div>
    </WordSelectionContext.Provider>
  );
};

export default Study;
