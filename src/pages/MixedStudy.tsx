import { EDITION_FEATURES } from "@/editions/features";
import { leavePractice } from "@/lib/navigationPolicy";
import { mergeGlossaryAndManual, parseExtendedWordHints } from "@/features/study/lib/glossaryMerge";
import { ReinforcementExample } from "@/features/study/components/ReinforcementExample";
import { NativeReinforcementNote } from "@/features/study/components/NativeReinforcementNote";
import { WordSelectionBar } from "@/features/study/components/WordSelectionBar";
import { WordSelectionContext } from "@/features/study/lib/wordSelection";
import { useNativeReinforcementContext, usePrefetchNativeReinforcementOrigins } from "@/features/study/hooks/useNativeReinforcementContext";
import { reinforcementSideLanguages } from "@/features/study/lib/reinforcementSideLanguages";
import { useWordSelection } from "@/features/study/hooks/useWordSelection";
import { useQuery } from "@tanstack/react-query";
import { useReinforcement, useReinforcementMutation } from "@/hooks/useReinforcement";
import { loadListGlossaryRuntime } from "@/features/study/lib/listGlossaryRuntime";
import type { AccountGlossaryEntry } from "@/features/study/lib/accountGlossaryTypes";

const EMPTY_NATIVE_GLOSSARY: AccountGlossaryEntry[] = [];
import { confirmAction } from "@/lib/confirmAction";
import { useBackGuard } from "@/features/study/hooks/useBackGuard";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { ImagesBeforeAnswerProvider, imagesBeforeAnswerFor } from "@/features/study/components/GameImageViewer";
import { useImageBeforeAnswer } from "@/features/study/hooks/useImageBeforeAnswer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { hasInAppHistory } from "@/lib/safeBackNavigation";
import { ArrowLeft, Heart, RefreshCcw, Sparkles, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { publicSupabase } from "@/integrations/supabase/publicClient";
import { prepareLayeredStudyDeck } from "@/lib/studyDeck";
import { trackProductEventOnce } from "@/lib/productEvents";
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
import { hashToBool, normalizeDirection, type Direction } from "@/features/study/lib/gameCore";
import { resolveEffectiveListSettings } from "@/features/study/lib/resolveStudySides";
import { resolveDeckOrientation, resolveEffectiveSideLabels } from "@/features/study/lib/resolveDeckOrientation";
import { isSideAgnosticStudyType } from "@/features/study/lib/studyTypeConfig";
import { languageNameInPortuguese, studyKindOf } from "@/features/study/lib/cardOrientation";
import { renderedExercise } from "@/features/exercises/exerciseRegistry";
import { useRewriteLanguage } from "@/features/study/hooks/useRewriteLanguage";
import { RewriteLanguageQuestion } from "@/features/study/components/RewriteLanguageQuestion";
import { getLanguageBaseCode } from "@/lib/languageClassifier";
import { scoreCard, type CardProgressLike } from "@/features/study/lib/intelligenceScoring";
import { useAdaptiveMixedSession } from "@/features/study/hooks/useAdaptiveMixedSession";
import { StudySessionRecovery } from "@/features/study/components/StudySessionRecovery";
import { StudyDeckEmptyState } from "@/features/study/components/StudyDeckEmptyState";
import { StudyScopeEmptyState } from "@/features/study/components/StudyScopeEmptyState";
import { SkipCardConfirmDialog } from "@/features/study/components/SkipCardConfirmDialog";
import {
  STUDY_RECOVERY_WATCHDOG_MS,
  STUDY_REMOTE_RESTORE_TIMEOUT_MS,
  STUDY_REQUIRED_LOAD_TIMEOUT_MS,
  resolveStudySessionReadiness,
  withStudyRuntimeTimeout,
  normalizeStudyRuntimeFailureReason,
} from "@/features/study/lib/studySessionRuntime";
import { useAuth } from "@/contexts/AuthContext";
import { hasConfirmedStudyIdentity, resolveStudyAccess } from "@/lib/resolveStudyAccess";
import { useInstitution } from "@/contexts/InstitutionContext";
import { useFavorites } from "@/hooks/useFavorites";
import { useSpecialFlashcards } from "@/hooks/useSpecialFlashcards";
import { useSetSpecialLayer } from "@/hooks/useSetSpecialLayer";
import { useFlashcardReviewFlags, useFlashcardReviewFlagMutation } from "@/hooks/useFlashcardReviewFlags";
import { assertStudySessionWrite } from "@/features/study/lib/restoreStudySession";
import { resolveCardStatusIdentity } from "@/features/cards/lib/cardStatusIdentity";
import {
  filterCardsForStudyScope,
  resolvePersonalStudySubset,
} from "@/features/study/lib/studyScopePolicy";
import { GameSettingsModal, type GameSettings } from "@/features/study/components/GameSettingsModal";
import { useStudyPreferences } from "@/hooks/useStudyPreferences";
import { useStudySettingsController } from "@/features/study/hooks/useStudySettingsController";
import {
  resolveEffectiveStudyDirection,
  type StudySettingsSnapshotV3,
} from "@/features/study/lib/studySettingsSnapshotV3";
import { legacyPlayToTarget } from "@/features/study/preferences/studyPreset";
import {
  buildLegacyStudySessionScopeKey,
  buildStudySessionScopeKey,
  buildStudySessionSettingsSnapshot,
  isPersistedStudySessionCompatible,
  isStudySessionSettingsSnapshot,
  type StudySessionSettingsSnapshot,
} from "@/features/study/lib/studySessionContext";
import { buildStudySnapshotKey } from "@/features/study/lib/studySessionSnapshot";
import { createStudyProgressOperationId, recordStudyProgressAttempt } from "@/features/study/lib/studyProgressRepository";
import { claimStudySession, persistStudySession } from "@/features/study/lib/studySessionRepository";
import { invalidateStudyResumeCaches } from "@/features/study/lib/studyResumeCache";
import { useStudyResumePublisher } from "@/features/study/hooks/useStudyResumePublisher";
import { useQueryClient } from "@tanstack/react-query";
import {
  claimLocalStudySession,
  completeLocalStudySession,
  getLocalFolder,
  getLocalList,
  isDesktopLocalRuntime,
  listLocalStudySessions,
  persistLocalStudySession,
} from "@/local";
import {
  enqueueStudySessionSnapshot,
  listPendingStudySessionSnapshots,
  markStudySessionSnapshotFailed,
  markStudySessionSnapshotSuccess,
  requeueStudyOutbox,
  enqueueStudyProgress,
  listPendingStudyProgress,
  markStudyProgressSuccess,
  markStudyProgressFailed,
} from "@/features/study/lib/studyPersistenceOutbox";
import type { MixedFlowMode } from "@/features/study/lib/adaptiveMixedSession";
import { WriteStudyView } from "@/features/study/components/WriteStudyView";
import { MultipleChoiceStudyView } from "@/features/study/components/MultipleChoiceStudyView";
import { UnscrambleStudyView } from "@/features/study/components/UnscrambleStudyView";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { patchStudyCardImage, saveStudyCardImage } from "@/features/study/lib/saveStudyCardImage";

interface MixedFlashcard {
  id: string;
  term: string;
  translation: string;
  hint?: string | null;
  accepted_answers_en?: string[];
  accepted_answers_pt?: string[];
  word_hints?: unknown;
  image_url_a?: string | null;
  image_url_b?: string | null;
  parent_card_id?: string | null;
  status_group_uid?: string | null;
  created_at?: string;
}

const DEFAULT_LABELS = {
  studyType: "language",
  langA: "en",
  langB: "pt",
  labelA: "English",
  labelB: "Português",
  ttsEnabled: true,
};

function getActivityLabel(mode: string | null): string {
  if (mode === "write") return "Escrever";
  if (mode === "multiple-choice") return "Múltipla Escolha";
  if (mode === "unscramble") return "Organizar Frase";
  return "Prática Mista";
}

export default function MixedStudy() {
  const { id, collectionId } = useParams();
  const location = useLocation();
  const resourceContext = useMemo(
    () => resolveStudyResourceContext({ pathname: location.pathname, id, collectionId }),
    [collectionId, id, location.pathname],
  );
  const resolvedId = resourceContext.resourceId;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { status: authStatus, userId, session } = useAuth();
  const localRuntime = isDesktopLocalRuntime() && !resourceContext.isPublic;
  const hasConfirmedAuthSession = hasConfirmedStudyIdentity({
    authStatus,
    userId,
    session,
    localRuntime,
  });
  const { selectedInstitution } = useInstitution();
  const queryClient = useQueryClient();
  const isListRoute = resourceContext.resourceKind === "list";
  const listId = isListRoute ? resolvedId : undefined;
  const imageRule = useImageBeforeAnswer(listId);

  const [deckCards, setDeckCards] = useState<MixedFlashcard[]>([]);
  const [deckLoadState, setDeckLoadState] = useState<StudyDeckLoadState>({ phase: "idle" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loadGenerationRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadContextRef = useRef("");
  const loading = isStudyDeckLoading(deckLoadState);
  const confirmedEmpty = deckLoadState.phase === "confirmed-empty";
  const loadFailure = studyDeckRecoveryReason(deckLoadState);
  // A partially read deck, or one whose completeness is not proven, never writes progress.
  const mixedDeckCompleteRef = useRef(true);
  mixedDeckCompleteRef.current = deckLoadState.phase === "ready" ? deckLoadState.complete !== false : true;
  const [labels, setLabels] = useState(DEFAULT_LABELS);
  const [weightByCardId, setWeightByCardId] = useState<Record<string, number>>({});
  const [remoteState, setRemoteState] = useState<unknown>(null);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const [remoteRestoreFailure, setRemoteRestoreFailure] = useState(false);
  const [studySessionId, setStudySessionId] = useState<string | null>(null);
  const [showSkipDialog, setShowSkipDialog] = useState(false);
  const skipCardKeyRef = useRef<string | null>(null);
  const answeredCardKeyRef = useRef<string | null>(null);
  const studySessionIdRef = useRef<string | null>(null);
  const sessionCreationRef = useRef<Promise<string | null> | null>(null);
  const progressWritesRef = useRef<Set<Promise<unknown>>>(new Set());
  const sessionRevisionRef = useRef(0);
  useEffect(() => {
    studySessionIdRef.current = studySessionId;
  }, [studySessionId]);

  const directionParam = searchParams.get("dir") || searchParams.get("direction");
  const explicitFavorites = searchParams.get("favorites");
  const isPrivateListRoute = isListRoute && !resourceContext.isPublic;
  const { effectivePreset, updateForCurrentScope, setSessionOverrides } = useStudyPreferences(userId, {
    listId: isPrivateListRoute ? resolvedId : undefined,
    gameMode: "mixed",
    persistScope: isPrivateListRoute ? "list" : "global",
    canPersistList: isPrivateListRoute,
  });
  const canUsePersonalFavorites = authStatus === "authenticated" && Boolean(userId);
  const restoredSessionDirectionRef = useRef<Direction | null>(null);
  const restoredSessionSubsetRef = useRef<"all" | "favorites" | null>(null);
  // Direção EFETIVA — mesma política do Study: no Modo gamificado a direção é
  // sempre automática (`any`), sem sobrescrever a preferência base.
  const baseDirection: Direction = resolveEffectiveStudyDirection(
    restoredSessionDirectionRef.current
      ?? (directionParam ? normalizeDirection(directionParam) : effectivePreset.direction),
    effectivePreset.studyFlowMode,
  );
  const requestedFavoritesOnly = restoredSessionSubsetRef.current
    ? restoredSessionSubsetRef.current === "favorites"
    : explicitFavorites === "true"
      ? true
      : explicitFavorites === "false"
        ? false
        : effectivePreset.scope === "favorites";
  const favoritesOnly = resolvePersonalStudySubset(
    requestedFavoritesOnly ? "favorites" : "all",
    canUsePersonalFavorites,
  ).subset === "favorites";
  const [selectedFlowMode, setSelectedFlowMode] = useState<MixedFlowMode>(effectivePreset.studyFlowMode);
  const [gameSettings, setGameSettings] = useState<GameSettings>({
    mode: effectivePreset.order,
    subset: favoritesOnly ? "favorites" : "all",
    fastMode: effectivePreset.fastMode,
    redFocus: false,
  });
  const restoredSessionSettingsRef = useRef<string | null>(null);
  const handleSessionSettingsRestored = useCallback((settings: StudySessionSettingsSnapshot) => {
    const identity = JSON.stringify(settings);
    if (restoredSessionSettingsRef.current === identity) return;
    restoredSessionSettingsRef.current = identity;
    const subset = resolvePersonalStudySubset(settings.subset, canUsePersonalFavorites).subset;
    restoredSessionDirectionRef.current = settings.direction;
    restoredSessionSubsetRef.current = subset;
    setSelectedFlowMode(settings.studyFlowMode);
    setGameSettings({
      mode: settings.order,
      subset,
      fastMode: settings.fastMode,
      redFocus: settings.redFocus,
    });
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
    restoredSessionSubsetRef.current = null;
    restoredSessionSettingsRef.current = null;
  }, [resolvedId, userId]);
  const lastPresetFlowModeRef = useRef(effectivePreset.studyFlowMode);
  useEffect(() => {
    if (effectivePreset.studyFlowMode === lastPresetFlowModeRef.current) return;
    lastPresetFlowModeRef.current = effectivePreset.studyFlowMode;
    setSelectedFlowMode(effectivePreset.studyFlowMode);
  }, [effectivePreset.studyFlowMode]);
  useEffect(() => {
    if (directionParam || explicitFavorites !== null) return;
    setGameSettings((current) => ({
      ...current,
      mode: effectivePreset.order,
      subset: resolvePersonalStudySubset(
        effectivePreset.scope,
        canUsePersonalFavorites,
      ).subset,
      fastMode: effectivePreset.fastMode,
    }));
  }, [canUsePersonalFavorites, directionParam, effectivePreset.fastMode, effectivePreset.order, effectivePreset.scope, explicitFavorites]);
  useEffect(() => {
    const handleFlowChange = (event: Event) => {
      const next = (event as CustomEvent<MixedFlowMode>).detail;
      if (next === "mastery_rounds" || next === "continuous") setSelectedFlowMode(next);
    };
    window.addEventListener("ape:studyFlowModeChanged", handleFlowChange);
    return () => window.removeEventListener("ape:studyFlowModeChanged", handleFlowChange);
  }, []);
  const favoritesScope = useMemo(
    () => (isListRoute ? { listId: resolvedId } : { collectionId: resolvedId }),
    [isListRoute, resolvedId],
  );
  const favoritesQuery = useFavorites(userId, "flashcard", favoritesScope);
  const favoriteIds = useMemo(() => favoritesQuery.data ?? [], [favoritesQuery.data]);
  const favoritesReady = !favoritesOnly
    || !userId
    || (favoritesQuery.isSuccess && favoritesQuery.fetchStatus !== "fetching" && !favoritesQuery.isPlaceholderData);
  const [scopeWaitExpired, setScopeWaitExpired] = useState(false);
  useEffect(() => {
    if (favoritesReady) {
      setScopeWaitExpired(false);
      return;
    }
    const timeoutId = setTimeout(
      () => setScopeWaitExpired(true),
      STUDY_RECOVERY_WATCHDOG_MS,
    );
    return () => clearTimeout(timeoutId);
  }, [favoritesReady]);
  const cards = useMemo(() => filterCardsForStudyScope({
    cards: deckCards,
    favoriteIds,
    redListIds: [],
    settings: { subset: favoritesOnly ? "favorites" : "all" },
  }), [deckCards, favoriteIds, favoritesOnly]);
  // Keep card identity/text untouched. This projection is the session-only
  // effective language used by labels, instructions and TTS.
  const deckOrientation = useMemo(
    () => resolveDeckOrientation({
      langA: labels.langA,
      langB: labels.langB,
      cards: deckCards,
    }),
    [deckCards, labels.langA, labels.langB],
  );
  const effectiveSideLabels = useMemo(
    () => resolveEffectiveSideLabels({
      labelA: labels.labelA,
      labelB: labels.labelB,
      inverted: deckOrientation.inverted,
    }),
    [deckOrientation.inverted, labels.labelA, labels.labelB],
  );
  const effectiveListSettings = useMemo(
    () => ({
      ...labels,
      langA: deckOrientation.langA,
      langB: deckOrientation.langB,
      labelA: effectiveSideLabels.labelA,
      labelB: effectiveSideLabels.labelB,
    }),
    [deckOrientation.langA, deckOrientation.langB, effectiveSideLabels.labelA, effectiveSideLabels.labelB, labels],
  );
  const sideAgnosticStudy = isSideAgnosticStudyType(effectiveListSettings.studyType);
  const emptyStudyScope = deckLoadState.phase === "ready"
    && favoritesReady
    && deckCards.length > 0
    && cards.length === 0
    && favoritesOnly
    ? "favorites" as const
    : null;
  const scopeKey = buildStudySessionScopeKey({
    mode: "mixed",
    subset: favoritesOnly ? "favorites" : "all",
    order: gameSettings.mode,
    redFocus: gameSettings.redFocus,
    fastMode: gameSettings.fastMode,
    direction: baseDirection,
    studyFlowMode: selectedFlowMode,
  });
  const legacyScopeKey = buildLegacyStudySessionScopeKey({
    mode: "mixed",
    subset: favoritesOnly ? "favorites" : "all",
    order: gameSettings.mode,
    redFocus: gameSettings.redFocus,
    fastMode: gameSettings.fastMode,
    direction: baseDirection,
    studyFlowMode: selectedFlowMode,
  });

  useEffect(() => {
    if (!resolvedId) return;
    const access = resolveStudyAccess({
      authStatus,
      isPortalRoute: resourceContext.isPublic,
      userId,
    });
    setDeckCards([]);
    setRemoteLoaded(false);
    setRemoteRestoreFailure(false);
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

    loadAbortRef.current?.abort();
    const abortController = new AbortController();
    loadAbortRef.current = abortController;
    const generation = ++loadGenerationRef.current;
    const requestId = createStudyDeckRequestId();
    const requestContextKey = buildStudyDeckRequestContextKey({
      ...resourceContext,
      userId,
    });
    loadContextRef.current = requestContextKey;
    const isGenerationCurrent = () => loadGenerationRef.current === generation;
    const isCurrent = () => isStudyDeckRequestCurrent({
      activeGeneration: loadGenerationRef.current,
      generation,
      activeContextKey: loadContextRef.current,
      contextKey: requestContextKey,
      signal: abortController.signal,
    });
    const load = async () => {
      setDeckLoadState({
        phase: loadAttempt > 0 ? "retrying" : "loading",
        attempt: loadAttempt,
        requestId,
      });
      if (import.meta.env.DEV) {
        console.debug("[MixedStudy] Loading flashcards", {
          requestId,
          generation,
          resourceId: resolvedId,
          resourceKind: resourceContext.resourceKind,
          source: resourceContext.source,
          public: resourceContext.isPublic,
          authStatus,
        });
      }
      try {
        const deckResult = await withStudyRuntimeTimeout(
          loadStudyDeck<MixedFlashcard>({
            requestId,
            resourceKind: resourceContext.resourceKind,
            resourceId: resolvedId,
            source: resourceContext.source,
            hasConfirmedSession: hasConfirmedAuthSession,
            signal: abortController.signal,
            fetchPage: (from, to) => fetchStudyDeckPage<MixedFlashcard>({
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
          resourceContext.isPublic ? "mixed-portal-cards" : "mixed-cards",
          () => abortController.abort(),
        );
        if (!isCurrent()) return;
        if (deckResult.status === "confirmed-empty") {
          setDeckCards([]);
          setRemoteLoaded(true);
          setDeckLoadState({
            phase: "confirmed-empty",
            requestId: deckResult.requestId,
            source: deckResult.source,
          });
          return;
        }
        if (deckResult.status === "unconfirmed") {
          setDeckCards([]);
          setRemoteLoaded(true);
          setDeckLoadState({
            phase: "empty-unconfirmed",
            requestId: deckResult.requestId,
            source: deckResult.source,
            reason: deckResult.reason,
          });
          return;
        }

        const prepared = deckResult.playableCards as MixedFlashcard[];
        setDeckCards(prepared);
        setDeckLoadState({
          phase: "ready",
          requestId: deckResult.requestId,
          source: deckResult.source,
          rawCount: deckResult.rawCards.length,
          playableCount: prepared.length,
          complete: deckResult.status === "ready" ? deckResult.complete : true,
        });
        if (deckResult.status === "ready" && !deckResult.complete) {
          toast.warning("O progresso desta sessão não será salvo: o baralho não foi verificado como completo.");
        }

        if (userId && listId && !localRuntime) {
          let remoteRestoreFailed = false;
          const restoreResult = await withStudyRuntimeTimeout(
            Promise.all([
              (supabase as any)
                .from("flashcard_progress")
                .select("flashcard_id, correct_count, incorrect_count, last_reviewed")
                .eq("user_id", userId)
                // Progress is globally keyed by (user_id, flashcard_id) in
                // the existing schema. Filtering by list_id here could hide
                // valid history after the same card is used in another list.
                .abortSignal(abortController.signal),
              (supabase as any)
                .from("study_sessions")
                .select("id, cards_order, session_scope_key, settings_snapshot, session_snapshot, updated_at")
                .eq("user_id", userId)
                .eq("list_id", listId)
                .eq("mode", "mixed-adaptive")
                .eq("completed", false)
                .order("updated_at", { ascending: false })
                .limit(10)
                .abortSignal(abortController.signal),
            ]),
            STUDY_REMOTE_RESTORE_TIMEOUT_MS,
            "mixed-session-restore",
            () => abortController.abort(),
          ).catch(() => {
            remoteRestoreFailed = true;
            return null;
          });
          if (!isCurrent()) return;
          if (
            remoteRestoreFailed
            || !restoreResult
            || restoreResult[0].error
            || restoreResult[1].error
          ) {
            setRemoteRestoreFailure(true);
            return;
          }
          const [progressResult, sessionResult] = restoreResult;

          const weights: Record<string, number> = {};
          (progressResult.data ?? []).forEach((progress: CardProgressLike) => {
            weights[progress.flashcard_id] = 1 + Math.max(0, scoreCard({
              id: progress.flashcard_id,
              progress,
            })) * 10;
          });
          setWeightByCardId(weights);
          // This query intentionally returns a bounded array: older accounts
          // can have more than one open row for the same scope. `maybeSingle()`
          // would turn that valid legacy state into an error and the old code
          // then indexed an object as if it were an array, silently dropping
          // the remote snapshot. Always choose the newest row explicitly.
          const matchingSessions = Array.isArray(sessionResult.data)
            ? sessionResult.data
            : sessionResult.data
              ? [sessionResult.data]
              : [];
          const matchingSession = matchingSessions
            .filter((candidate) => isPersistedStudySessionCompatible({
              expected: {
                mode: "mixed",
                subset: favoritesOnly ? "favorites" : "all",
                redFocus: gameSettings.redFocus,
                studyFlowMode: selectedFlowMode,
              },
              sessionScopeKey: candidate.session_scope_key,
              settingsSnapshot: candidate.settings_snapshot,
            }))
            .sort((left, right) => {
              const leftIsCurrent = left.session_scope_key === scopeKey;
              const rightIsCurrent = right.session_scope_key === scopeKey;
              if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1;
              return Date.parse(String(right.updated_at ?? "")) - Date.parse(String(left.updated_at ?? ""));
            })[0] ?? null;
          if (matchingSession && isStudySessionSettingsSnapshot(matchingSession.settings_snapshot)) {
            handleSessionSettingsRestored(matchingSession.settings_snapshot);
          }
          studySessionIdRef.current = matchingSession?.id ?? null;
          setStudySessionId(studySessionIdRef.current);
          setRemoteState(matchingSession?.session_snapshot ?? matchingSession?.cards_order ?? null);
        }

        if (userId && listId && localRuntime) {
          const localSessions = await listLocalStudySessions(userId, listId, "mixed-adaptive", 10);
          const matchingSession = localSessions
            .filter((candidate) => isPersistedStudySessionCompatible({
              expected: {
                mode: "mixed",
                subset: favoritesOnly ? "favorites" : "all",
                redFocus: gameSettings.redFocus,
                studyFlowMode: selectedFlowMode,
              },
              sessionScopeKey: candidate.session_scope_key,
              settingsSnapshot: candidate.settings_snapshot,
            }))
            .sort((left, right) => {
              const leftIsCurrent = left.session_scope_key === scopeKey;
              const rightIsCurrent = right.session_scope_key === scopeKey;
              if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1;
              return Date.parse(String(right.updated_at ?? "")) - Date.parse(String(left.updated_at ?? ""));
            })[0] ?? null;
          if (matchingSession && isStudySessionSettingsSnapshot(matchingSession.settings_snapshot)) {
            handleSessionSettingsRestored(matchingSession.settings_snapshot);
          }
          studySessionIdRef.current = matchingSession?.id ?? null;
          setStudySessionId(studySessionIdRef.current);
          setRemoteState(matchingSession?.session_snapshot ?? matchingSession?.cards_order ?? null);
        }

        if (!isCurrent()) return;
        setRemoteLoaded(true);

        if (isListRoute) {
          const metadataClient = resourceContext.isPublic ? publicSupabase : supabase;
          const { data: listRow } = await withStudyRuntimeTimeout<{ data: any }>(
            localRuntime
              ? getLocalList("local-admin", resolvedId).then((data) => ({ data }))
              : (metadataClient as any)
                  .from("lists")
                  .select("folder_id, study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled, system_kind")
                  .eq("id", resolvedId)
                  .abortSignal(abortController.signal)
                  .maybeSingle(),
            STUDY_REMOTE_RESTORE_TIMEOUT_MS,
            "mixed-list-metadata",
            () => abortController.abort(),
          ).catch(() => ({ data: null }));
          let folderRow: any = null;
          if (listRow?.folder_id) {
            const folderResult = await withStudyRuntimeTimeout<{ data: any }>(
              localRuntime
                ? getLocalFolder("local-admin", listRow.folder_id).then((data) => ({ data }))
                : (metadataClient as any)
                    .from("folders")
                    .select("study_type, lang_a, lang_b, labels_a, labels_b, tts_enabled")
                    .eq("id", listRow.folder_id)
                    .abortSignal(abortController.signal)
                    .maybeSingle(),
              STUDY_REMOTE_RESTORE_TIMEOUT_MS,
              "mixed-folder-metadata",
              () => abortController.abort(),
            ).catch(() => ({ data: null }));
            folderRow = folderResult.data;
          }
          if (isCurrent() && (listRow || folderRow)) {
            const resolved = resolveEffectiveListSettings(listRow, folderRow);
            setLabels({
              studyType: resolved.studyType,
              langA: resolved.langA,
              langB: resolved.langB,
              labelA: resolved.labelsA,
              labelB: resolved.labelsB,
              ttsEnabled: resolved.ttsEnabled,
            });
          }
        }

      } catch (error) {
        if (!isGenerationCurrent()) return;
        const reason = normalizeStudyRuntimeFailureReason(error, "mixed-load-failed");
        setRemoteLoaded(true);
        setDeckLoadState({ phase: "recoverable-error", reason, requestId });
        toast.error(reason.startsWith("study-runtime-timeout-")
          ? "A preparação demorou mais que o esperado. Você pode tentar novamente."
          : "Não foi possível preparar a Prática Mista.");
      }
    };

    void load();
    return () => {
      if (loadGenerationRef.current === generation) loadGenerationRef.current += 1;
      abortController.abort();
    };
  }, [authStatus, baseDirection, favoritesOnly, gameSettings.redFocus, handleSessionSettingsRestored, hasConfirmedAuthSession, isListRoute, listId, loadAttempt, localRuntime, resolvedId, resourceContext, scopeKey, selectedFlowMode, session, userId]);

  const persistRemoteState = useCallback(async (state: any) => {
    if (!userId || !listId) return;
    const payload = {
      user_id: userId,
      list_id: listId,
      mode: "mixed-adaptive",
      schema_version: 1,
      session_scope_key: scopeKey,
      settings_snapshot: buildStudySessionSettingsSnapshot({
        mode: "mixed",
        subset: favoritesOnly ? "favorites" : "all",
        order: gameSettings.mode,
        redFocus: gameSettings.redFocus,
        fastMode: gameSettings.fastMode,
        direction: baseDirection,
        playTarget: effectivePreset.playTarget,
        studyFlowMode: selectedFlowMode,
      }),
      current_index: state.currentIndex,
      // Keep the legacy column a valid playable order. The rich adaptive
      // state belongs in session_snapshot and is the source of truth.
      cards_order: state.allCardIds,
      session_snapshot: state,
      completed: state.status === "journey-complete",
      client_revision: Math.max(Date.now(), sessionRevisionRef.current + 1),
      updated_at: new Date().toISOString(),
    };
    sessionRevisionRef.current = payload.client_revision;

    // Nothing reaches the local SQLite row, the outbox or the database from a partial deck: it could drop stored cards.
    if (!mixedDeckCompleteRef.current) return;
    const existingSessionId = studySessionIdRef.current;
    assertStudySessionWrite(payload);
    if (localRuntime) {
      if (existingSessionId) {
        await persistLocalStudySession({
          sessionId: existingSessionId,
          userId,
          listId,
          mode: "mixed-adaptive",
          revision: Number(payload.client_revision),
          payload,
        });
        return;
      }
      if (!sessionCreationRef.current) {
        sessionCreationRef.current = claimLocalStudySession({
          userId,
          listId,
          mode: "mixed-adaptive",
          currentIndex: state.currentIndex,
          cardsOrder: state.allCardIds,
          sessionScopeKey: scopeKey,
          settingsSnapshot: payload.settings_snapshot,
          sessionSnapshot: state,
          schemaVersion: 1,
        }).then(({ id }) => id)
          .catch(() => null)
          .finally(() => {
            sessionCreationRef.current = null;
          });
      }
      const createdSessionId = await sessionCreationRef.current;
      if (createdSessionId) {
        studySessionIdRef.current = createdSessionId;
        setStudySessionId(createdSessionId);
      }
      return;
    }
    if (existingSessionId) {
      const revision = Number(payload.client_revision);
      const key = `${userId}:${existingSessionId}`;
      let queued = false;
      try {
        queued = await enqueueStudySessionSnapshot({
          key,
          userId,
          sessionId: existingSessionId,
          listId,
          mode: "mixed-adaptive",
          sessionScopeKey: scopeKey,
          revision,
          payload,
          updatedAt: Date.now(),
        });
      } catch {
        // The local adaptive snapshot remains usable if IndexedDB is blocked.
      }
      try {
        await persistStudySession({
          sessionId: existingSessionId,
          userId,
          listId,
          mode: "mixed-adaptive",
          revision,
          payload,
          stage: "mixed-session-persist",
        });
        if (queued) await markStudySessionSnapshotSuccess(key, revision);
        return;
      } catch (error) {
        if (queued) await markStudySessionSnapshotFailed(key, revision, error).catch(() => undefined);
        throw error;
      }
    }

    if (!sessionCreationRef.current) {
      const controller = new AbortController();
      sessionCreationRef.current = claimStudySession({
        userId,
        listId,
        mode: "mixed-adaptive",
        currentIndex: state.currentIndex,
        cardsOrder: state.allCardIds,
        sessionScopeKey: scopeKey,
        settingsSnapshot: payload.settings_snapshot,
        sessionSnapshot: state,
        signal: controller.signal,
        stage: "mixed-session-create",
      }).then(({ id }) => id)
        .catch(() => null)
        .finally(() => {
          sessionCreationRef.current = null;
        });
    }

    const createdSessionId = await sessionCreationRef.current;
    if (createdSessionId) {
      studySessionIdRef.current = createdSessionId;
      setStudySessionId(createdSessionId);
    }
  }, [baseDirection, effectivePreset.playTarget, favoritesOnly, gameSettings.fastMode, gameSettings.mode, gameSettings.redFocus, listId, localRuntime, scopeKey, selectedFlowMode, userId]);

  const flushMixedStudyOutbox = useCallback(async () => {
    if (!userId) return;
    await requeueStudyOutbox(userId).catch(() => undefined);
    const progress = await listPendingStudyProgress(userId).catch(() => []);
    for (const record of progress) {
      try {
        await recordStudyProgressAttempt(record);
        await markStudyProgressSuccess(record.operationId);
      } catch (error) {
        await markStudyProgressFailed(record.operationId, error).catch(() => undefined);
      }
    }
    const pending = await listPendingStudySessionSnapshots(userId).catch(() => []);
    for (const record of pending) {
      try {
        await persistStudySession({
          sessionId: record.sessionId,
          userId: record.userId,
          listId: record.listId,
          mode: record.mode,
          revision: record.revision,
          payload: record.payload,
          stage: "mixed-outbox-session-replay",
        });
        await markStudySessionSnapshotSuccess(record.key, record.revision);
      } catch (error) {
        await markStudySessionSnapshotFailed(record.key, record.revision, error).catch(() => undefined);
      }
    }
  }, [userId]);

  useEffect(() => {
    void flushMixedStudyOutbox();
    const retry = () => { void flushMixedStudyOutbox(); };
    window.addEventListener("online", retry);
    const visible = () => { if (document.visibilityState === "visible") retry(); };
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [flushMixedStudyOutbox]);

  const cardIds = useMemo(() => cards.map((card) => card.id), [cards]);
  const mixedSnapshotKey = buildStudySnapshotKey({
    userScope: userId,
    listId: resolvedId,
    mode: "mixed",
    sessionScopeKey: scopeKey,
    cardsSignature: cardIds.join("|"),
  });
  const mixed = useAdaptiveMixedSession({
    cardIds,
    // Never reuse a mixed session between users/lists. The old key contained
    // only settings and could make a second list inherit the first list's
    // local journey on the same browser.
    storageKey: mixedSnapshotKey,
    legacyStorageKey: buildStudySnapshotKey({
      userScope: userId,
      listId: resolvedId,
      mode: "mixed",
      sessionScopeKey: legacyScopeKey,
      cardsSignature: cardIds.join("|"),
    }),
    flowMode: selectedFlowMode,
    remoteState,
    remoteLoaded,
    weightByCardId,
    onPersist: persistRemoteState,
  });

  const closeMixedSession = useCallback(async (stage: string) => {
    await mixed.persistNow();
    if (!studySessionIdRef.current && sessionCreationRef.current) {
      await sessionCreationRef.current.catch(() => null);
    }
    const currentSessionId = studySessionIdRef.current;
    if (!currentSessionId || !userId || !listId) {
      studySessionIdRef.current = null;
      setStudySessionId(null);
      return;
    }

    if (localRuntime) {
      const completed = await completeLocalStudySession({
        sessionId: currentSessionId,
        userId,
        listId,
        mode: "mixed-adaptive",
      });
      if (!completed) throw new Error(`${stage}-unconfirmed`);
      studySessionIdRef.current = null;
      setStudySessionId(null);
      return;
    }

    const controller = new AbortController();
    const { data: closedSession, error } = (await withStudyRuntimeTimeout(
      (supabase as any)
        .from("study_sessions")
        .update({ completed: true, updated_at: new Date().toISOString() })
        .eq("id", currentSessionId)
        .eq("user_id", userId)
        .eq("list_id", listId)
        .eq("mode", "mixed-adaptive")
        .select("id")
        .abortSignal(controller.signal)
        .maybeSingle(),
      STUDY_REMOTE_RESTORE_TIMEOUT_MS,
      stage,
      () => controller.abort(),
    )) as { data: { id?: string } | null; error: unknown };

    if (error || !closedSession?.id) {
      throw error ?? new Error(`${stage}-unconfirmed`);
    }
    studySessionIdRef.current = null;
    setStudySessionId(null);
  }, [listId, localRuntime, mixed, userId]);

  const handleFlowModeChange = useCallback(async () => {
    // The mixed engine has its own durable snapshot. Close that exact remote
    // row before changing the flow contract so the old adaptive state cannot
    // be resumed as a different format.
    await closeMixedSession("mixed-flow-close-session");
  }, [closeMixedSession]);

  const [isRestartingJourney, setIsRestartingJourney] = useState(false);
  const closeMixedSessionAndStartFresh = useCallback(async () => {
    if (isRestartingJourney) return;
    setIsRestartingJourney(true);
    try {
      await closeMixedSession("mixed-restart-close-session");
      // This also replaces the local snapshot. Because the remote session id
      // was cleared first, the new state is claimed as a new session instead
      // of resurrecting the completed row.
      mixed.clearPersistedJourney();
      toast.success("Nova sessão iniciada!");
    } catch (error) {
      console.error("[MixedStudy] Falha ao reiniciar a sessão:", error);
      toast.error("Não foi possível iniciar uma nova sessão. Tente novamente.");
    } finally {
      setIsRestartingJourney(false);
    }
  }, [closeMixedSession, isRestartingJourney, mixed]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    const requestedSubset = next.subset;
    const resolvedSubset = resolvePersonalStudySubset(
      requestedSubset,
      canUsePersonalFavorites,
    ).subset;
    if (requestedSubset === "favorites" && resolvedSubset === "all") {
      toast.info("Favoritos exigem uma conta autenticada. Mostrando todos os cards.");
    }
    const resolvedSettings = { ...next, subset: resolvedSubset };
    setGameSettings(resolvedSettings);
    updateForCurrentScope({
      order: resolvedSettings.mode,
      ...(requestedSubset === "favorites" && resolvedSubset === "all"
        ? {}
        : { scope: resolvedSettings.subset }),
      fastMode: resolvedSettings.fastMode ?? false,
    });
    const nextFavorites = resolvedSettings.subset === "favorites";
    if (nextFavorites !== favoritesOnly) {
      const params = new URLSearchParams(searchParams);
      params.set("favorites", String(nextFavorites));
      navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    }
  }, [canUsePersonalFavorites, favoritesOnly, location.pathname, navigate, searchParams, updateForCurrentScope]);

  // Fonte única de verdade da janela de configurações nesta tela.
  const applyMixedRuntimeSettings = useCallback((next: StudySettingsSnapshotV3) => {
    restoredSessionDirectionRef.current = null;
    restoredSessionSubsetRef.current = next.scope;
    setSelectedFlowMode(next.studyFlowMode);
    setGameSettings({
      mode: next.order,
      subset: next.scope,
      fastMode: next.fastMode,
      redFocus: next.redFocus,
    });
    const nextFavorites = next.scope === "favorites";
    if (nextFavorites !== favoritesOnly) {
      const params = new URLSearchParams(searchParams);
      params.set("favorites", String(nextFavorites));
      navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    }
  }, [favoritesOnly, location.pathname, navigate, searchParams]);

  const { settings: studySettings, applyStudySettingsChange } = useStudySettingsController({
    effectivePreset,
    redFocus: !!gameSettings.redFocus,
    canUseFavorites: canUsePersonalFavorites,
    persistPreset: updateForCurrentScope,
    setSessionOverrides,
    applyRuntime: applyMixedRuntimeSettings,
    onFavoritesUnavailable: () => {
      toast.info("Favoritos exigem uma conta autenticada. Mostrando todos os cards.");
    },
  });
  const currentAnswerKey = `${mixed.state?.roundNumber ?? 0}:${mixed.state?.currentIndex ?? 0}:${mixed.currentCardId ?? "none"}`;
  // Fonte única das configurações de escrita entregues às views.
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

  // ── Ponteiro de retomada v2 (camada comum a todas as superfícies) ──
  // A Prática Mista já grava a mesma sessão durável do resto do app; sem
  // publicar o ponteiro, o card "Voltar para onde parou" da Home continuava
  // mostrando a lista anterior, mesmo com a sessão nova aberta.
  const mixedJourneyComplete = mixed.state?.status === "journey-complete";
  const { publish: publishResumePointer } = useStudyResumePublisher({
    userId,
    sessionId: studySessionId,
    resourceKind: isListRoute ? "list" : "collection",
    resourceId: resolvedId,
    // Modo durável da linha em study_sessions (a superfície é /mixed-study).
    gameMode: "mixed-adaptive",
    institutionId: selectedInstitution?.id ?? null,
    path: `${location.pathname}${location.search}`,
    settingsSummary: studySettings,
    currentIndex: mixed.state?.currentIndex ?? 0,
    currentCardId: mixed.currentCardId ?? null,
    layerIndex: null,
    // Mesma guarda do Study: deck vazio (sessão ainda carregando) não publica.
    deckReady: (mixed.state?.allCardIds.length ?? 0) > 0,
    finished: mixedJourneyComplete,
  });

  useEffect(() => {
    if (!mixedJourneyComplete) return;
    // Sessão concluída precisa sair do card da Home sem novo login/reload.
    void invalidateStudyResumeCaches(queryClient);
  }, [mixedJourneyComplete, queryClient]);
  useEffect(() => {
    answeredCardKeyRef.current = null;
  }, [currentAnswerKey]);
  const [showRuntimeRecovery, setShowRuntimeRecovery] = useState(false);
  useEffect(() => {
    if (mixed.state || loading || cards.length === 0 || !remoteLoaded || remoteRestoreFailure) {
      if (mixed.state && showRuntimeRecovery) setShowRuntimeRecovery(false);
      return;
    }
    const timeoutId = setTimeout(
      () => setShowRuntimeRecovery(true),
      STUDY_RECOVERY_WATCHDOG_MS,
    );
    return () => clearTimeout(timeoutId);
  }, [cards.length, loading, mixed.state, remoteLoaded, remoteRestoreFailure, showRuntimeRecovery]);

  // Mixed has its own activity scheduler, but it must expose the same
  // readiness contract as every other study surface. In particular, an
  // empty adaptive state while the deck/session is still hydrating is not a
  // legitimate empty list, and a retry must be visible as its own phase.
  const sessionReadiness = useMemo(() => {
    const mixedStatus = mixed.state?.status ?? null;
    return resolveStudySessionReadiness({
      pageLoading: loading || !remoteLoaded || (favoritesOnly && !favoritesReady && !scopeWaitExpired),
      engineLoading: !mixed.state || !mixed.progress,
      retrying: loadAttempt > 0 && loading,
      eligibleCardIds: cards.map((card) => card.id),
      cardsOrder: mixed.state?.currentRoundCardIds ?? [],
      currentIndex: mixed.state?.currentIndex ?? 0,
      isFinished: mixedStatus === "journey-complete",
      masteryStatus: mixedStatus === "round-complete" || mixedStatus === "journey-complete"
        ? mixedStatus
        : null,
      recoveryFailed: Boolean(loadFailure || showRuntimeRecovery || remoteRestoreFailure),
    });
  }, [cards, favoritesOnly, favoritesReady, loadAttempt, loading, loadFailure, mixed.progress, mixed.state, remoteLoaded, remoteRestoreFailure, scopeWaitExpired, showRuntimeRecovery]);
  const sessionIsComplete = sessionReadiness.phase === "completed";

  const cardById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const mixedStatusValue = mixed.state?.status ?? null;

  // Fase 5: mede uso real de visitante sem conta no modo misto gamificado.
  useEffect(() => {
    if (userId || !resolvedId) return;
    void trackProductEventOnce(
      `guest-start:${resolvedId}:mixed`,
      "guest_game_start",
      { mode: "mixed" },
      { surface: "mixed-study" },
    );
  }, [userId, resolvedId]);

  useEffect(() => {
    if (userId || mixedStatusValue !== "journey-complete") return;
    void trackProductEventOnce(
      `guest-complete:${resolvedId}:mixed`,
      "guest_game_complete",
      { mode: "mixed" },
      { surface: "mixed-study" },
    );
  }, [userId, mixedStatusValue, resolvedId]);
  const currentCard = mixed.currentCardId ? cardById.get(mixed.currentCardId) as (MixedFlashcard & { example_text?: string; example_translation?: string }) | undefined : undefined;
  const nativeList = useQuery({
    queryKey: ["native-reinforcement-list", userId, listId],
    enabled: isDesktopLocalRuntime() && !!userId && !!listId,
    queryFn: () => getLocalList(userId!, listId!),
  });
  const systemKind = nativeList.data?.system_kind ?? "user";
  const isReinforcementList = systemKind === "reinforcement" || systemKind === "word_reinforcement";
  const nativeOrigin = useNativeReinforcementContext(userId, currentCard?.id, isReinforcementList);
  // The next card's origin is loaded ahead, so its languages never change after it appears.
  usePrefetchNativeReinforcementOrigins(userId, [mixed.state?.currentRoundCardIds?.[(mixed.state?.currentIndex ?? 0) + 1]], isReinforcementList);
  const ordinaryGlossary = useQuery({
    queryKey: ["native-reinforcement-list-glossary", userId, listId],
    enabled: EDITION_FEATURES.glossary && isDesktopLocalRuntime() && !!listId && !!userId && !!nativeList.data && systemKind === "user",
    queryFn: async () => (await loadListGlossaryRuntime(listId!)).glossary,
  });
  const nativeGlossary = nativeOrigin.data?.glossary ?? ordinaryGlossary.data ?? EMPTY_NATIVE_GLOSSARY;
  const nativeScope = nativeList.data ? nativeList.data.institution_id ?? null : undefined;
  const reinforcement = useReinforcement(isDesktopLocalRuntime() ? userId : undefined, nativeScope);
  const reinforceCard = useReinforcementMutation(userId, nativeScope);
  const markedCard = Boolean(currentCard && reinforcement.data?.items.some((item) => item.active_ids.includes(currentCard.id) || item.source_group_uid === currentCard.status_group_uid));
  const canMark = EDITION_FEATURES.reinforcement && isDesktopLocalRuntime() && !!userId && !!nativeList.data && (systemKind === "user" || systemKind === "reinforcement");
  // Words of the card for Reforço de Palavras, and the whole card for Reforço de Frases (see WordSelectionContext).
  const wordSelection = useWordSelection({
    owner: userId,
    card: currentCard,
    enabled: canMark,
    activity: "mixed",
    sentence: {
      available: systemKind === "user",
      saved: markedCard,
      save: () => { if (currentCard && !markedCard) reinforceCard.mutate({ sourceCardId: currentCard.id, enabled: true }); },
    },
  });
  // One rule for every Reforço card (reinforcementSideLanguages): words speak the collection's languages,
  // copied sentences the source list's effective ones. Never the source list's raw lang_a/lang_b.
  const { langA: sourceLangA, langB: sourceLangB } = reinforcementSideLanguages({
    systemKind,
    collection: effectiveListSettings,
    source: nativeOrigin.data?.sourceLanguages,
  });
  const currentCardLayers = (currentCard as (MixedFlashcard & { __layers?: MixedFlashcard[] }) | undefined)?.__layers;
  const statusIdentity = useMemo(
    () => resolveCardStatusIdentity({
      displayedCard: currentCard,
      engineCard: currentCard,
      layers: currentCardLayers,
    }),
    [currentCard, currentCardLayers],
  );
  const { data: specialIds = [] } = useSpecialFlashcards(userId);
  const setSpecialLayer = useSetSpecialLayer(userId);
  const institutionId = selectedInstitution?.id ?? null;
  const isCurrentCardSpecial = useMemo(() => {
    const candidates = [
      statusIdentity.canonicalGroupId,
      statusIdentity.stableGroupId,
    ].filter((value): value is string => Boolean(value));
    return candidates.some((value) => specialIds.includes(value));
  }, [specialIds, statusIdentity.canonicalGroupId, statusIdentity.stableGroupId]);
  const handleToggleSpecial = useCallback(() => {
    if (!userId || !currentCard || setSpecialLayer.isPending) return;
    const visibleLayerId = statusIdentity.visibleLayerId;
    if (!visibleLayerId) return;
    setSpecialLayer.mutate({
      visibleLayerId,
      listId: listId ?? null,
      enable: !isCurrentCardSpecial,
      institutionId,
      sourceGroupId: statusIdentity.stableGroupId ?? statusIdentity.canonicalGroupId,
    });
  }, [currentCard, institutionId, isCurrentCardSpecial, listId, setSpecialLayer, statusIdentity.canonicalGroupId, statusIdentity.stableGroupId, statusIdentity.visibleLayerId, userId]);
  const { flaggedIds: reviewFlaggedIds } = useFlashcardReviewFlags(userId);
  const reviewFlagMutation = useFlashcardReviewFlagMutation(userId);
  const currentReviewCardId = statusIdentity.visibleLayerId ?? currentCard?.id ?? null;
  const isCurrentReviewFlagged = Boolean(
    currentReviewCardId && reviewFlaggedIds.has(currentReviewCardId),
  );
  const handleToggleReviewFlag = useCallback(() => {
    if (!userId || !currentReviewCardId || reviewFlagMutation.isPending) return;
    reviewFlagMutation.mutate({
      flashcardId: currentReviewCardId,
      enabled: !isCurrentReviewFlagged,
      institutionId,
    });
  }, [
    currentReviewCardId,
    institutionId,
    isCurrentReviewFlagged,
    reviewFlagMutation,
    userId,
  ]);
  // Desktop offline: Pontos de atenção e "Revisar cards" são remotos; sem controles.
  const specialToggleHandler = isDesktopLocalRuntime() ? undefined : handleToggleSpecial;
  const reviewFlagToggleHandler = isDesktopLocalRuntime() ? undefined : handleToggleReviewFlag;

  const rewriteLanguage = useRewriteLanguage({
    kind: studyKindOf(effectiveListSettings.studyType),
    listId: isListRoute ? resolvedId : null,
    institutionId: selectedInstitution?.id,
    langA: sourceLangA,
    langB: sourceLangB,
    rewriting: writeSessionSettings.writeActivityMode === "rewrite",
  });
  // A knowledge answer too short or too long to put in order is written instead.
  const renderedActivity = renderedExercise(mixed.activityMode, sideAgnosticStudy, currentCard) as typeof mixed.activityMode;

  const resolvedDirection: Direction = sideAgnosticStudy
    ? "a-b"
    : baseDirection === "any"
      ? (mixed.currentCardId && hashToBool(mixed.currentCardId) ? "a-b" : "b-a")
      : baseDirection;

  const recordAttempt = useCallback(async (cardId: string, correct: boolean, skipped: boolean) => {
    if (!userId || !listId || skipped) return;
    const attempt = {
      userId,
      flashcardId: cardId,
      listId,
      correct,
      operationId: createStudyProgressOperationId(),
    };
    const write = (async () => {
      await enqueueStudyProgress(attempt);
      try {
        await recordStudyProgressAttempt(attempt);
        await markStudyProgressSuccess(attempt.operationId);
      } catch (error) {
        await markStudyProgressFailed(attempt.operationId, error).catch(() => undefined);
        throw error;
      }
    })();
    progressWritesRef.current.add(write);
    try {
      await write;
    } finally {
      progressWritesRef.current.delete(write);
    }
  }, [listId, userId]);

  const handleAnswer = useCallback((correct: boolean, skipped = false) => {
    if (!mixed.currentCardId) return;
    if (answeredCardKeyRef.current === currentAnswerKey) return;
    answeredCardKeyRef.current = currentAnswerKey;
    void recordAttempt(mixed.currentCardId, correct, skipped).catch((error) => {
      console.warn("[MixedStudy] Progresso do card pendente:", error);
    });
    mixed.answer(correct, skipped);
  }, [currentAnswerKey, mixed, recordAttempt]);

  const requestSkip = useCallback(() => {
    if (!mixed.currentCardId || showSkipDialog) return;
    skipCardKeyRef.current = currentAnswerKey;
    setShowSkipDialog(true);
  }, [currentAnswerKey, mixed.currentCardId, showSkipDialog]);

  const classifySkip = useCallback((classification: "known" | "unknown") => {
    if (!showSkipDialog || skipCardKeyRef.current !== currentAnswerKey) {
      skipCardKeyRef.current = null;
      setShowSkipDialog(false);
      toast.info("O card mudou; nenhum pulo foi registrado.");
      return;
    }
    skipCardKeyRef.current = null;
    setShowSkipDialog(false);
    handleAnswer(classification === "known", classification === "unknown");
  }, [currentAnswerKey, handleAnswer, showSkipDialog]);

  // "Sair" and the phone's Back ask first, then save and leave (exit saves before navigating).
  const askingExitRef = useRef(false);
  const askExit = async () => {
    if (askingExitRef.current) return;
    askingExitRef.current = true;
    try {
      if (await confirmAction("Salvar o progresso e sair? Ao voltar, você continua exatamente deste ponto.")) await exit();
    } finally {
      askingExitRef.current = false;
    }
  };
  const { release: releaseBackGuard } = useBackGuard(
    mixedStatusValue !== null && mixedStatusValue !== "journey-complete" && !sessionIsComplete,
    () => void askExit(),
  );

  const exit = async () => {
    await releaseBackGuard();
    const pendingProgressWrites = Array.from(progressWritesRef.current);
    if (pendingProgressWrites.length > 0) {
      await withStudyRuntimeTimeout(
        Promise.allSettled(pendingProgressWrites),
        STUDY_REMOTE_RESTORE_TIMEOUT_MS,
        "mixed-progress-before-exit",
      ).catch((error) => {
        console.warn("[MixedStudy] Saída com progresso remoto pendente:", error);
      });
    }
    await mixed.persistNow().catch((error) => {
      // The local snapshot is already durable; navigation must remain
      // available when the optional remote confirmation is unavailable.
      console.warn("[MixedStudy] Saída com sincronização remota pendente:", error);
    });
    publishResumePointer();
    // A Home não pode reabrir o card antigo do cache depois de abandonar.
    await invalidateStudyResumeCaches(queryClient);
    // Back to where the practice was opened from, skipping the practice's own steps (lib/navigationPolicy).
    if (hasInAppHistory() && !location.pathname.startsWith("/portal/")) {
      leavePractice(navigate, { practicePath: location.pathname, fallback: isListRoute ? `/list/${resolvedId}/games` : `/collection/${resolvedId}/games` });
      return;
    }

    const contextParams = new URLSearchParams();
    for (const key of ["guest", "turma", "atribuicao"]) {
      const value = searchParams.get(key);
      if (value) contextParams.set(key, value);
    }
    const query = contextParams.toString();

    if (location.pathname.startsWith("/portal/list/")) {
      navigate(`/portal/list/${resolvedId}/games${query ? `?${query}` : ""}`);
    } else if (location.pathname.startsWith("/portal/collection/")) {
      navigate(`/portal/collection/${resolvedId}`);
    } else {
      navigate(isListRoute ? `/list/${resolvedId}/games` : `/collection/${resolvedId}/games`);
    }
  };

  const restartRoundManually = async () => {
    if (await confirmAction("Reiniciar somente esta rodada? O percurso completo será preservado.")) {
      mixed.restartRound();
    }
  };

  const restartJourneyManually = async () => {
    if (await confirmAction("Reiniciar todo o percurso da Prática Mista desde o começo?")) {
      void closeMixedSessionAndStartFresh();
    }
  };

  if (!sessionIsComplete && scopeWaitExpired) {
    return (
      <StudySessionRecovery
        onRetry={() => {
          setScopeWaitExpired(false);
          void favoritesQuery.refetch();
        }}
        onStartFresh={() => undefined}
        onBack={exit}
        technicalId="MX-filter-data-timeout"
        allowStartFresh={false}
      />
    );
  }

  if (!sessionIsComplete && (loadFailure || remoteRestoreFailure || showRuntimeRecovery || sessionReadiness.phase === "failed")) {
    return (
      <StudySessionRecovery
        onRetry={() => {
          setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
          setShowRuntimeRecovery(false);
          setRemoteRestoreFailure(false);
          setLoadAttempt((attempt) => attempt + 1);
        }}
        onStartFresh={() => {
          const shouldReloadCards = Boolean(loadFailure) || cards.length === 0;
          setShowRuntimeRecovery(false);
          setRemoteRestoreFailure(false);
          if (shouldReloadCards) {
            setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
            setLoadAttempt((attempt) => attempt + 1);
          } else {
            setRemoteLoaded(true);
            mixed.clearPersistedJourney();
          }
        }}
        onBack={exit}
        isRetrying={loading}
        technicalId={loadFailure
          ? studyDeckTechnicalId("MX", deckLoadState)
          : `MX-${sessionReadiness.reason}`}
        allowStartFresh={!loadFailure && cards.length > 0}
      />
    );
  }

  if (!sessionIsComplete && confirmedEmpty) {
    return (
      <StudyDeckEmptyState
        onRetry={() => {
          setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
          setLoadAttempt((attempt) => attempt + 1);
        }}
        onBack={exit}
        isRetrying={loading}
        resourceLabel={isListRoute ? "lista" : "coleção"}
      />
    );
  }

  if (!sessionIsComplete && emptyStudyScope) {
    return (
      <StudyScopeEmptyState
        scope={emptyStudyScope}
        onStudyAll={() => applyStudySettingsChange({ scope: "all" })}
        onBack={exit}
      />
    );
  }

  if (!sessionIsComplete && sessionReadiness.phase === "empty") {
    return (
      <StudySessionRecovery
        onRetry={() => {
          setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
          setLoadAttempt((attempt) => attempt + 1);
        }}
        onStartFresh={() => undefined}
        onBack={exit}
        isRetrying={loading}
        technicalId="MX-empty-unclassified"
        allowStartFresh={false}
      />
    );
  }

  if (!sessionIsComplete && sessionReadiness.phase === "retrying") {
    return <div className="grid min-h-[70vh] place-items-center text-muted-foreground">Tentando preparar sua sessão novamente...</div>;
  }

  if (!sessionIsComplete && sessionReadiness.phase === "loading") {
    return <div className="grid min-h-[70vh] place-items-center text-muted-foreground">Preparando Prática Mista...</div>;
  }

  if (!sessionIsComplete && sessionReadiness.phase === "recovering") {
    return <div className="grid min-h-[70vh] place-items-center text-muted-foreground">Preparando Prática Mista...</div>;
  }

  const { state, progress } = mixed;

  if (state.status === "round-failed") {
    return (
      <div className="min-h-screen bg-background px-4 py-10">
        <Card className="mx-auto max-w-xl space-y-6 p-6 text-center sm:p-10">
          <div className="flex justify-center gap-2" aria-label="Sem corações restantes">
            {Array.from({ length: state.maxHearts }).map((_, index) => (
              <Heart key={index} className="h-10 w-10 text-muted-foreground/35" />
            ))}
          </div>
          <div>
            <h1 className="text-2xl font-bold">Vamos tentar esta rodada novamente</h1>
            <p className="mt-2 text-muted-foreground">
              Você não voltou ao começo da lista. Os mesmos {state.currentRoundCardIds.length} cards serão reorganizados.
            </p>
          </div>
          <Button size="lg" className="w-full" onClick={mixed.restartRound}>
            <RefreshCcw className="mr-2 h-5 w-5" /> Recuperar corações e continuar
          </Button>
          <Button variant="ghost" onClick={exit}>Sair e continuar depois</Button>
        </Card>
      </div>
    );
  }

  if (state.status === "round-complete") {
    const roundErrors = state.currentRoundErrors.length;
    const roundCorrect = Math.max(0, state.currentRoundAnswered.length - roundErrors);
    const recovered = state.currentRoundAnswered.filter((cardId) =>
      state.currentRoundOrigins[cardId] === "pending" && !state.currentRoundErrors.includes(cardId)).length;
    return (
      <div className="min-h-screen bg-background px-4 py-10">
        <Card className="mx-auto max-w-xl space-y-6 p-6 text-center sm:p-10">
          <div className="ape-celebrate mx-auto w-fit"><Sparkles className="h-14 w-14 text-primary" aria-hidden="true" /></div>
          <div>
            <h1 className="text-2xl font-bold">Rodada {state.roundNumber} concluída</h1>
            <p className="mt-2 text-muted-foreground">
              {state.currentRoundErrors.length === 0
                ? "Você dominou todos os cards desta rodada."
                : `${state.currentRoundErrors.length} card(s) voltarão na próxima rodada com novos exercícios.`}
            </p>
          </div>
          <div className="ape-celebrate-stats grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-xl border p-3"><strong className="block text-xl">{state.currentRoundAnswered.length}</strong>praticados</div>
            <div className="rounded-xl border p-3"><strong className="block text-xl text-green-600">{roundCorrect}</strong>acertos</div>
            <div className="rounded-xl border p-3"><strong className="block text-xl text-destructive">{roundErrors}</strong>erros</div>
            <div className="rounded-xl border p-3"><strong className="block text-xl text-primary">{recovered}</strong>recuperados</div>
            <div className="rounded-xl border p-3"><strong className="block text-xl">{progress.pendingCards}</strong>para revisar</div>
            <div className="rounded-xl border p-3"><strong className="block text-xl">{progress.unseenCards}</strong>novos</div>
          </div>
          <Button size="lg" className="w-full" onClick={mixed.nextRound}>Começar próxima rodada</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={restartRoundManually}>
              <RefreshCcw className="mr-2 h-4 w-4" /> Refazer rodada
            </Button>
            <Button variant="ghost" onClick={restartJourneyManually}>Reiniciar percurso</Button>
          </div>
          <Button variant="ghost" onClick={exit}>Sair e continuar depois</Button>
        </Card>
      </div>
    );
  }

  if (state.status === "journey-complete") {
    return (
      <div className="min-h-screen bg-background px-4 py-10">
        <Card className="mx-auto max-w-xl space-y-6 p-6 text-center sm:p-10">
          <div className="ape-celebrate mx-auto w-fit"><Trophy className="h-16 w-16 text-amber-500" aria-hidden="true" /></div>
          <div>
            <h1 className="text-3xl font-bold">Atividade concluída!</h1>
            <p className="mt-2 text-muted-foreground">Você dominou os {progress.totalCards} cards desta lista.</p>
          </div>
          <Button size="lg" className="w-full" onClick={() => void closeMixedSessionAndStartFresh()} disabled={isRestartingJourney}>
            {isRestartingJourney ? "Iniciando..." : "Jogar novamente"}
          </Button>
          <Button variant="outline" className="w-full" onClick={exit} disabled={isRestartingJourney}>Salvar e voltar</Button>
        </Card>
      </div>
    );
  }

  if (!currentCard) {
    return (
      <StudySessionRecovery
        onRetry={() => {
          setDeckLoadState({ phase: "retrying", attempt: loadAttempt + 1 });
          setLoadAttempt((attempt) => attempt + 1);
        }}
        onStartFresh={() => undefined}
        onBack={exit}
        isRetrying={loading}
        technicalId="MX-current-card-missing"
        allowStartFresh={false}
      />
    );
  }

  const hints = parseExtendedWordHints(currentCard.word_hints);
  const mergedHintsA = mergeGlossaryAndManual(currentCard.term, "A", nativeGlossary, hints);
  const mergedHintsB = mergeGlossaryAndManual(currentCard.translation, "B", nativeGlossary, hints);
  const sharedProps = {
    front: currentCard.term,
    back: currentCard.translation,
    hint: currentCard.hint,
    flashcardId: currentCard.id,
    imageUrlA: FEATURE_FLAGS.study_images_enabled ? currentCard.image_url_a ?? null : null,
    imageUrlB: FEATURE_FLAGS.study_images_enabled ? currentCard.image_url_b ?? null : null,
    onChangeImage: !resourceContext.isPublic && (!localRuntime || (!!nativeList.data && systemKind === "user")) ? async (side: "A" | "B", value: string | null) => {
      await saveStudyCardImage(currentCard.id, side, value);
      setDeckCards((previous) => patchStudyCardImage(previous, currentCard.id, side, value));
    } : undefined,
    wordHintsA: currentCard.word_hints,
    mergedHintsA,
    mergedHintsB,
    direction: resolvedDirection,
    langA: effectiveListSettings.langA,
    langB: effectiveListSettings.langB,
    labelA: effectiveListSettings.labelA,
    labelB: effectiveListSettings.labelB,
    ttsEnabled: effectiveListSettings.ttsEnabled,
    studyType: effectiveListSettings.studyType,
    onCorrect: () => handleAnswer(true),
    onIncorrect: () => handleAnswer(false),
    onSkip: requestSkip,
    onRestartRound: restartRoundManually,
    onRestartJourney: restartJourneyManually,
    isSpecial: isCurrentCardSpecial,
    onToggleSpecial: specialToggleHandler,
    isReviewFlagged: isCurrentReviewFlagged,
    reviewFlagPending: reviewFlagMutation.isPending,
    onToggleReviewFlag: reviewFlagToggleHandler,
    rewriteSnapshotScope: mixedSnapshotKey,
  };

  return (
    <WordSelectionContext.Provider value={wordSelection.controller}>
    <div className="min-h-screen bg-background px-2 py-2 sm:px-6 sm:py-6">
      <div className="mixed-study-page mx-auto max-w-5xl space-y-2 sm:space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => void askExit()}>
            <ArrowLeft className="mr-1 h-4 w-4" />Sair
          </Button>
          <div className="flex items-center gap-2">
            {canMark && <Button size="sm" variant="outline" aria-pressed={markedCard} disabled={reinforceCard.isPending || reinforcement.isPending}
              onClick={() => reinforceCard.mutate({ sourceCardId: currentCard.id, enabled: !markedCard })}>{markedCard ? "Retirar do reforço" : "Reforçar card"}</Button>}
            <GameSettingsModal
              imageBeforeAnswer={imageRule.setting}
              settings={studySettings}
              onSettingsChange={applyStudySettingsChange}
              onFlowModeChange={handleFlowModeChange}
              gameMode="mixed"
              showDirection={isListRoute && !sideAgnosticStudy}
              hideWriteActivity={sideAgnosticStudy}
              rewriteLanguage={rewriteLanguage.applies ? {
                options: [
                  { code: getLanguageBaseCode(effectiveListSettings.langA), label: languageNameInPortuguese(effectiveListSettings.langA) ?? effectiveListSettings.labelA },
                  { code: getLanguageBaseCode(effectiveListSettings.langB), label: languageNameInPortuguese(effectiveListSettings.langB) ?? effectiveListSettings.labelB },
                ],
                value: rewriteLanguage.language,
                onChange: rewriteLanguage.choose,
              } : null}
              directionLabels={{ labelA: effectiveListSettings.labelA, labelB: effectiveListSettings.labelB }}
              onRestart={restartJourneyManually}
              showFastMode={false}
            />
            {selectedFlowMode === "mastery_rounds" && (
              <div className="rounded-full border border-primary/30 bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary sm:px-3 sm:text-xs">
                ⭐ Gamificado
              </div>
            )}
          </div>
        </div>

        <Card className="space-y-2 p-2.5 sm:space-y-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">
                {selectedFlowMode === "continuous" ? "Modo extenso" : `Rodada ${state.roundNumber} · Tentativa ${state.attemptNumber}`}
              </p>
              <p className="text-xs text-muted-foreground">{getActivityLabel(mixed.activityMode)} · Card {progress.roundPosition} de {progress.roundTotal}</p>
            </div>
            {selectedFlowMode === "mastery_rounds" && (
              <div className="flex gap-1" aria-label={`${state.hearts} de ${state.maxHearts} corações`}>
                {Array.from({ length: state.maxHearts }).map((_, index) => (
                  <Heart
                    key={index}
                    className={index < state.hearts ? "h-6 w-6 fill-red-500 text-red-500 sm:h-7 sm:w-7" : "h-6 w-6 text-muted-foreground/30 sm:h-7 sm:w-7"}
                  />
                ))}
              </div>
            )}
          </div>
          <Progress value={progress.overallPercent} />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{progress.masteredCards} de {progress.totalCards} dominados</span>
            <span>{selectedFlowMode === "continuous" ? "Sem interrupções até o fim" : `${progress.pendingCards} revisões pendentes`}</span>
          </div>

        </Card>

        <ImagesBeforeAnswerProvider value={imagesBeforeAnswerFor(selectedFlowMode, imageRule.on)}>
        <div key={`${state.roundNumber}:${state.attemptNumber}:${currentCard.id}:${mixed.activityMode}`}>
          {mixed.activityMode === "multiple-choice" && (
            <MultipleChoiceStudyView
              currentCard={currentCard}
              onChangeImage={sharedProps.onChangeImage}
              allCards={cards}
              mergedHintsA={mergedHintsA}
              mergedHintsB={mergedHintsB}
              direction={resolvedDirection}
              writeSettings={writeSessionSettings}
              langA={sourceLangA}
              langB={sourceLangB}
              labelA={effectiveListSettings.labelA}
              labelB={effectiveListSettings.labelB}
              ttsEnabled={effectiveListSettings.ttsEnabled}
              studyType={effectiveListSettings.studyType}
              onCorrect={() => handleAnswer(true)}
              onIncorrect={() => handleAnswer(false)}
              onSkip={requestSkip}
              onRestartRound={restartRoundManually}
              onRestartJourney={restartJourneyManually}
              isSpecial={isCurrentCardSpecial}
              onToggleSpecial={specialToggleHandler}
              isReviewFlagged={isCurrentReviewFlagged}
              reviewFlagPending={reviewFlagMutation.isPending}
              onToggleReviewFlag={reviewFlagToggleHandler}
            />
          )}
          {renderedActivity === "unscramble" && <UnscrambleStudyView {...sharedProps} />}
          {(renderedActivity === "write" || !renderedActivity) && rewriteLanguage.needsChoice && (
            <RewriteLanguageQuestion
              langA={sourceLangA}
              langB={sourceLangB}
              labelA={effectiveListSettings.labelA}
              labelB={effectiveListSettings.labelB}
              onChoose={rewriteLanguage.choose}
            />
          )}
          {(renderedActivity === "write" || !renderedActivity) && !rewriteLanguage.needsChoice && (
            <WriteStudyView
              {...sharedProps}
              rewriteLanguage={rewriteLanguage.language}
              writeActivityMode={writeSessionSettings.writeActivityMode}
              writeRewritePromptMode={writeSessionSettings.writeRewritePromptMode}
              writeCorrectionMode={writeSessionSettings.writeCorrectionMode}
              studyFlowMode={writeSessionSettings.studyFlowMode}
              rewriteSnapshotScope={mixedSnapshotKey}
              onSkip={() => handleAnswer(false, true)}
              acceptedAnswersEn={currentCard.accepted_answers_en}
              acceptedAnswersPt={currentCard.accepted_answers_pt}
            />
          )}
        </div>
        </ImagesBeforeAnswerProvider>
      </div>
      {EDITION_FEATURES.reinforcement && <WordSelectionBar {...wordSelection.bar} />}
      {EDITION_FEATURES.reinforcement && userId && nativeOrigin.data && <NativeReinforcementNote key={nativeOrigin.data.origin.point_id} owner={userId} pointId={nativeOrigin.data.origin.point_id} />}
      {EDITION_FEATURES.reinforcement && systemKind === "word_reinforcement" && currentCard.example_text && <ReinforcementExample wordHints={currentCard.word_hints}
        term={currentCard.example_text} translation={currentCard.example_translation} langA={sourceLangA} langB={sourceLangB} ttsEnabled={effectiveListSettings.ttsEnabled} />}
      <SkipCardConfirmDialog
        open={showSkipDialog}
        flowMode={selectedFlowMode}
        onCancel={() => {
          skipCardKeyRef.current = null;
          setShowSkipDialog(false);
        }}
        onKnown={() => classifySkip("known")}
        onUnknown={() => classifySkip("unknown")}
      />
    </div>
    </WordSelectionContext.Provider>
  );
}
