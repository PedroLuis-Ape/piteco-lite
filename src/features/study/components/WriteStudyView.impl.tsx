import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Lightbulb, SkipForward, Volume2 } from "lucide-react";
import { getHint } from "@/lib/textMatch";
import { useTTS } from "@/features/study/hooks/useTTS";
import { resolveStudySides, toBCP47, getLangLabel } from "@/features/study/lib/resolveStudySides";
import { autoSpeakPreferred, useAutoSpeakOnCard } from "@/features/study/hooks/useAutoSpeakOnCard";
import { InteractiveText } from "./InteractiveText";
import { SemanticText } from "./SemanticText";
import { stripSemanticMarkup } from "@/lib/semanticText";
import { FitText } from "./FitText";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import { getRedListCardClass } from "./RedListIndicator";
import { getSpeechRate, SpeechRateControl } from "./SpeechRateControl";
import { StudyToolsMenu } from "./StudyToolsMenu";
import { StudyFeedbackPanel } from "./StudyFeedbackPanel";
import { StudyActionBar, StudyActionButton } from "./StudyActionBar";
import { AttentionPointSheet } from "./AttentionPointSheet";
import { cn } from "@/lib/utils";
import { ListenButton } from "@/features/study/components/ListenButton";
import { isPersonalEdition } from "@/local/personalEdition";
import { playCorrect, playWrong } from "@/lib/sfx";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { shouldBlockSessionShortcut } from "@/features/study/lib/keyboardCommandRouter";
import { isListenWhileTyping, resolveShortcutAction } from "@/features/study/lib/keyboardDispatch";
import { clearShortcutScope, setShortcutScope } from "@/features/study/lib/keyboardCommandRouter";
import { useTypeToAnswer } from "@/features/study/hooks/useTypeToAnswer";
import {
  evaluateWriteAnswer,
  summarizeDifferences,
  type WriteAnswerEvaluation,
} from "@/features/study/lib/writeAnswerEvaluation";
import type { WriteCorrectionMode } from "@/features/study/lib/writeCorrectionMode";
import {
  buildLegacyRewriteCardIdentity,
  buildRewriteCardIdentity,
  DEFAULT_WRITE_REWRITE_PROMPT_MODE,
  directionToRewriteSide,
  resolveRewriteSideForCard,
  type WriteActivityMode,
  type WriteRewritePromptMode,
} from "@/features/study/lib/writeActivityMode";
import { evaluateRewriteAnswer } from "@/features/study/lib/writeRewriteEvaluation";
import { WriteAnswerDiff } from "./WriteAnswerDiff";
import { useAdvanceController } from "@/features/study/hooks/useAdvanceController";
import { SkipCardConfirmDialog } from "./SkipCardConfirmDialog";
import { LayeredCardHintButton } from "./LayeredCardHintButton";
import { setWriteAnswerLocked } from "@/features/study/lib/writeAnswerLock";
import type { StudyFlowModePreset } from "@/features/study/preferences/studyPreset";
import {
  beginRewriteAttempt,
  buildRewriteHint,
  createRewriteFlowState,
  retryRewriteAttempt,
  revealNextRewriteHint,
  submitRewriteAnswer,
  updateRewriteDraft,
  type RewriteFlowState,
} from "@/features/study/lib/writeRewriteFlow";
import {
  clearRewriteCardSnapshot,
  readRewriteSnapshot,
  writeRewriteSnapshot,
} from "@/features/study/lib/writeRewriteSnapshot";
import type { SpecialFocusContext } from "@/hooks/useSpecialFlashcards";
import { StudyReviewFlagButton } from "./StudyReviewFlagButton";
import { GAME_PROMPT_CARD_CLASS, GameBadge, GameCardHeader, GameTask } from "./GameCard";
import { useImagesBeforeAnswer } from "./GameImageViewer";
import { PracticeImageControls } from "./PracticeImageControls";
import { resolveCardOrientation, rewriteSideOfLanguage, studyKindOf } from "@/features/study/lib/cardOrientation";

/** Normaliza aspas/espaços/case apenas para comparação (nunca para exibição). */
function normalizeRewriteComparison(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

/**
 * Restaura a tentativa de reescrita daquele card.
 *
 * Reescrita visual ("visible") e ditado ("listening") são atividades irmãs com
 * snapshots PRÓPRIOS. Snapshots gravados antes da separação pertenciam ao
 * ditado, então só podem alimentar "listening" — nunca a reescrita visual, que
 * não tem (nem pode herdar) a fase LISTENING.
 */
function restoreRewriteFlowState(options: {
  isRewriteActivity: boolean;
  isListeningRewrite: boolean;
  promptMode: WriteRewritePromptMode;
  snapshotScope?: string;
  cardIdentity: string;
  legacyCardIdentity: string;
}): RewriteFlowState {
  if (!options.isRewriteActivity) return createRewriteFlowState(options.promptMode);
  const stored = readRewriteSnapshot(options.snapshotScope, options.cardIdentity);
  if (stored) return stored;
  if (options.isListeningRewrite) {
    const legacy = readRewriteSnapshot(options.snapshotScope, options.legacyCardIdentity);
    if (legacy) return legacy;
  }
  return createRewriteFlowState(options.promptMode);
}

interface WriteStudyViewProps {
  front: string;
  back: string;
  /** The card's pictures; the game offers the prompt's before the answer and both after it. */
  imageUrlA?: string | null;
  imageUrlB?: string | null;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  hint?: string | null;
  flashcardId?: string;
  acceptedAnswersEn?: string[];
  acceptedAnswersPt?: string[];
  wordHintsA?: unknown;
  mergedHintsA?: MergedHint[];
  mergedHintsB?: MergedHint[];
  direction: string;
  studyType?: string;
  /** The language this person rewrites in. Rewriting stays on it, even where translating alternates. */
  rewriteLanguage?: string | null;
  /** Configurações controladas pelo dono da sessão (Study/MixedStudy). */
  writeActivityMode: WriteActivityMode;
  /** Reescrever vendo o texto ("visible") x escrever o que ouviu ("listening"). */
  writeRewritePromptMode: WriteRewritePromptMode;
  writeCorrectionMode: WriteCorrectionMode;
  studyFlowMode: StudyFlowModePreset;
  langA?: string;
  langB?: string;
  labelA?: string;
  labelB?: string;
  ttsEnabled?: boolean;
  isFavorite?: boolean;
  isRedListed?: boolean;
  onToggleFavorite?: () => void;
  onToggleRedList?: () => void;
  isSpecial?: boolean;
  /** Revisar cards (QA de conteúdo) — separado do Ponto de atenção. */
  isReviewFlagged?: boolean;
  reviewFlagPending?: boolean;
  onToggleReviewFlag?: () => void;
  onToggleSpecial?: () => void;
  onCreateLearningNote?: () => void;
  learningNotePending?: boolean;
  isSavingAttentionPoint?: boolean;
  onSaveAttentionPoint?: (flashcardId: string, focus: SpecialFocusContext) => Promise<void> | void;
  onRestartRound?: () => void;
  onRestartJourney?: () => void;
  onCorrect: () => void;
  onIncorrect: () => void;
  onSkip: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
  layerCount?: number;
  layersVisitedCount?: number;
  onOpenLayers?: () => void;
  /** Existing study-session scope used by the Rewrite satellite snapshot. */
  rewriteSnapshotScope?: string;
}

export const WriteStudyView = ({
  front,
  back,
  imageUrlA,
  imageUrlB,
  onChangeImage,
  hint,
  flashcardId,
  acceptedAnswersEn = [],
  acceptedAnswersPt = [],
  wordHintsA,
  mergedHintsA,
  mergedHintsB,
  direction,
  studyType,
  rewriteLanguage,
  writeActivityMode,
  writeRewritePromptMode = DEFAULT_WRITE_REWRITE_PROMPT_MODE,
  writeCorrectionMode,
  studyFlowMode,
  langA = "en",
  langB = "pt",
  labelA,
  labelB,
  ttsEnabled = true,
  isFavorite = false,
  isRedListed = false,
  onToggleFavorite,
  onToggleRedList,
  isSpecial = false,
  isReviewFlagged = false,
  reviewFlagPending = false,
  onToggleReviewFlag,
  onToggleSpecial,
  onCreateLearningNote,
  learningNotePending,
  isSavingAttentionPoint = false,
  onSaveAttentionPoint,
  onRestartRound,
  onRestartJourney,
  onCorrect,
  onIncorrect,
  onSkip,
  layerCount = 1,
  layersVisitedCount = 0,
  onOpenLayers,
  rewriteSnapshotScope,
}: WriteStudyViewProps) => {
  const cardIdentity = flashcardId ?? `${front}|${back}`;
  // AUTORIDADE ÚNICA: o lado da reescrita vem da direção do Study, não de uma
  // preferência paralela. `directionToRewriteSide` respeita a semântica do
  // resolver canônico (b-a => responder no lado A, a-b => lado B, any => alterna).
  const studyKind = studyKindOf(studyType);
  const resolvedRewriteSide = rewriteSideOfLanguage(rewriteLanguage, langA, langB) ?? resolveRewriteSideForCard(cardIdentity, directionToRewriteSide(direction));
  const isRewriteActivity = studyKind === "language" && writeActivityMode === "rewrite";
  const isListeningRewrite = isRewriteActivity && writeRewritePromptMode === "listening";
  const isVisibleRewrite = isRewriteActivity && writeRewritePromptMode === "visible";
  // Cada modalidade tem identidade própria: um rascunho de ditado nunca
  // reaparece na reescrita visual, nem o estado LISTENING vaza entre elas.
  const rewriteCardIdentity = buildRewriteCardIdentity(cardIdentity, writeRewritePromptMode, resolvedRewriteSide);
  const legacyRewriteCardIdentity = buildLegacyRewriteCardIdentity(cardIdentity, resolvedRewriteSide);
  const [rewriteState, setRewriteState] = useState<RewriteFlowState>(() => restoreRewriteFlowState({
    isRewriteActivity,
    isListeningRewrite,
    promptMode: writeRewritePromptMode,
    snapshotScope: rewriteSnapshotScope,
    cardIdentity: rewriteCardIdentity,
    legacyCardIdentity: legacyRewriteCardIdentity,
  }));
  const [answer, setAnswer] = useState(() =>
    writeActivityMode === "rewrite" ? rewriteState.draft : "",
  );
  const [evaluation, setEvaluation] = useState<WriteAnswerEvaluation | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [currentHint, setCurrentHint] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [shake, setShake] = useState(false);
  const correctionMode = writeCorrectionMode;

  // Lock global "next / skip / next-layer" shortcuts while this Write view
  // has no evaluation yet — the user must submit first. Once feedback is
  // shown (right/wrong screen), shortcuts unlock automatically.
  useEffect(() => {
    setWriteAnswerLocked(!evaluation);
    return () => setWriteAnswerLocked(false);
  }, [evaluation]);
  const [attentionPointOpen, setAttentionPointOpen] = useState(false);

  const sideA = { text: front, lang: langA, label: labelA || getLangLabel(langA), acceptedAnswers: acceptedAnswersEn };
  const sideB = { text: back, lang: langB, label: labelB || getLangLabel(langB), acceptedAnswers: acceptedAnswersPt };
  const orientation = resolveCardOrientation({
    kind: studyKind,
    sideA,
    sideB,
    direction,
    cardKey: flashcardId || front,
    activity: writeActivityMode,
    rewritePromptMode: writeRewritePromptMode,
    listening: rewriteState.phase === "LISTENING",
    rewriteLanguage,
  });
  const { promptSide, answerSide, isAFirst, task } = orientation;

  const promptWordHints = isAFirst ? wordHintsA : undefined;
  const promptMergedHints = isAFirst ? mergedHintsA : mergedHintsB;
  const prompt = promptSide.text;
  const correctAnswer = answerSide.text;
  const promptLabel = promptSide.label;
  const answerLabel = answerSide.label;
  const promptLang = toBCP47(promptSide.lang);
  const effectiveCorrectionMode: WriteCorrectionMode = isRewriteActivity ? "hard" : correctionMode;
  const attemptCardId = `${cardIdentity}:${isRewriteActivity ? `rewrite-${writeRewritePromptMode}-${resolvedRewriteSide}` : "translate"}`;
  const rewriteTargetRevealed = isRewriteActivity && rewriteState.phase !== "LISTENING";

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const { speak } = useTTS();
  // Som ao trocar de card (preference): speaks the side shown. Not when the audio IS the exercise (rewrite by listening).
  useAutoSpeakOnCard({
    cardKey: flashcardId || front,
    enabled: Boolean(ttsEnabled) && autoSpeakPreferred() && !(isRewriteActivity && rewriteState.phase === "LISTENING"),
    speakNow: () => speak(promptSide.text, { langOverride: promptLang, rate: getSpeechRate() }),
  });
  const shortcuts = useShortcutMap();

  // Dono do teclado no modo escrever: enquanto o aluno está digitando, NENHUM
  // atalho de sessão pode rodar (nem Q/A/W/D do preset gamer). Depois de enviar,
  // o escopo vira "feedback" e os atalhos voltam a valer. O estado é explícito,
  // então não depende de onde o foco está no momento do keydown.
  useEffect(() => {
    setShortcutScope("write-answer", evaluation ? "feedback" : "text-entry");
    return () => clearShortcutScope("write-answer");
  }, [evaluation]);

  // Foco por digitação (não autofocus): a primeira tecla imprimível cai no
  // campo de resposta, uma única vez, sem exigir clique e sem abrir o teclado
  // virtual sozinho no celular.
  useTypeToAnswer({
    enabled: evaluation === null,
    inputRef,
    onCapture: (character) => {
      setAnswer((current) => {
        const next = `${current}${character}`;
        if (isRewriteActivity) setRewriteState((state) => updateRewriteDraft(state, next));
        return next;
      });
    },
  });



  // Central advance gate — every "next"/"skip" path goes through this
  // controller so we can (a) demand a finalized status before advancing and
  // (b) prevent duplicate onAdvance calls for the same attempt.
  const advance = useAdvanceController({
    cardId: attemptCardId,
    mode: "write",
    flowMode: studyFlowMode,
    onAdvance: (final) => {
      if (final === "correct" || final === "accepted_with_corrections") onCorrect();
      else if (final === "incorrect") onIncorrect();
      else onSkip(); // "skipped" and "revealed"
    },
    onCancelSkip: () => window.setTimeout(() => inputRef.current?.focus(), 30),
  });

  const acceptedAnswers = isRewriteActivity
    ? [correctAnswer]
    : [correctAnswer, ...(answerSide.acceptedAnswers || [])];
  const alternativeAnswers = acceptedAnswers.slice(1).filter((item, index, values) => values.indexOf(item) === index);

  useEffect(() => {
    const restoredRewriteState = restoreRewriteFlowState({
      isRewriteActivity,
      isListeningRewrite,
      promptMode: writeRewritePromptMode,
      snapshotScope: rewriteSnapshotScope,
      cardIdentity: rewriteCardIdentity,
      legacyCardIdentity: legacyRewriteCardIdentity,
    });
    setRewriteState(restoredRewriteState);
    setAnswer(isRewriteActivity ? restoredRewriteState.draft : "");
    setEvaluation(
      isRewriteActivity && restoredRewriteState.submittedAnswer
        ? evaluateRewriteAnswer({
            userAnswer: restoredRewriteState.submittedAnswer,
            correctAnswer,
          })
        : null,
    );
    setHintLevel(0);
    setCurrentHint("");
    setRevealed(false);
    setShake(false);
    setAttentionPointOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 100);
  }, [
    correctAnswer,
    front,
    back,
    isRewriteActivity,
    isListeningRewrite,
    legacyRewriteCardIdentity,
    resolvedRewriteSide,
    rewriteCardIdentity,
    rewriteSnapshotScope,
    writeRewritePromptMode,
  ]);

  useEffect(() => {
    if (!isRewriteActivity) return;
    if (rewriteState.phase === "COMPLETED") {
      clearRewriteCardSnapshot(rewriteSnapshotScope, rewriteCardIdentity);
      return;
    }
    writeRewriteSnapshot(rewriteSnapshotScope, rewriteCardIdentity, rewriteState);
  }, [isRewriteActivity, rewriteCardIdentity, rewriteSnapshotScope, rewriteState]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    input.style.height = "auto";
    const nextHeight = Math.min(Math.max(input.scrollHeight, 80), 168);
    input.style.height = `${nextHeight}px`;
  }, [answer]);

  const handleSubmit = () => {
    const userOriginalAnswer = answer.trim();

    if (!userOriginalAnswer) {
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }

    const result = isRewriteActivity
      ? evaluateRewriteAnswer({ userAnswer: userOriginalAnswer, correctAnswer })
      : evaluateWriteAnswer({
          userAnswer: userOriginalAnswer,
          correctAnswer,
          alternatives: alternativeAnswers,
          mode: correctionMode,
          // Só numa lista de idioma, no flexível, o acento errado é aceito (e mostrado). No resto, é erro.
          accents: studyKind === "language" && correctionMode === "flexible" ? "forgive" : "strict",
        });
    if (isRewriteActivity) {
      if (rewriteState.phase !== "LISTENING" && rewriteState.phase !== "REWRITE") return;
      const nextRewriteState = submitRewriteAnswer(rewriteState, userOriginalAnswer, result);
      setRewriteState(nextRewriteState);
      setEvaluation(result);
      if (result.accepted) {
        advance.setStatus(nextRewriteState.hadInitialError ? "incorrect" : "correct");
      }
      if (result.accepted) playCorrect();
      else playWrong();
      return;
    }
    setEvaluation(result);
    if (result.accepted) playCorrect();
    else playWrong();
    advance.setStatus(
      result.status === "exact"
        ? "correct"
        : result.status === "accepted_with_corrections"
          ? "accepted_with_corrections"
          : "incorrect",
    );
  };

  const handleHint = () => {
    if (isRewriteActivity) {
      if (rewriteState.phase !== "LISTENING") return;
      setRewriteState((current) => revealNextRewriteHint(current));
      return;
    }
    if (hintLevel < 2) {
      const newLevel = hintLevel + 1;
      setHintLevel(newLevel);
      setCurrentHint(getHint(correctAnswer, newLevel));
    } else {
      setRevealed(true);
      setCurrentHint(correctAnswer);
      advance.setStatus("revealed");
    }
  };

  const handleKeyPress = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && event.shiftKey) return;

    if (ttsEnabled && isListenWhileTyping(event.nativeEvent, shortcuts)) {
      event.preventDefault();
      void speak(prompt, { langOverride: promptLang, rate: getSpeechRate() });
      return;
    }

    const action = resolveShortcutAction(
      event.nativeEvent,
      shortcuts,
      { mode: "write", flowMode: "continuous", hasFeedback: Boolean(evaluation), ttsEnabled },
      { typing: true },
    );

    if (action === "confirm") {
      event.preventDefault();
      if (!evaluation) handleSubmit();
      else if (isRewriteActivity && rewriteState.phase === "REVIEW") handleRewriteStart();
      else if (isRewriteActivity && rewriteState.phase === "REWRITE" && !evaluation.accepted) handleRetry();
      else if (evaluation.accepted) advance.requestAdvance({ source: "keyboard" });
      else if (effectiveCorrectionMode === "hard") handleRetry();
      else advance.requestAdvance({ source: "keyboard" });
      return;
    }

    if (action === "skip" && !evaluation) {
      event.preventDefault();
      advance.requestAdvance({ source: "keyboard" });
    }
  };

  // Outside the answer box the listen key plays the sentence, in the same key map as every other mode.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target) || shouldBlockSessionShortcut(event)) return;
      const action = resolveShortcutAction(
        event,
        shortcuts,
        { mode: "write", flowMode: "continuous", hasFeedback: Boolean(evaluation), ttsEnabled },
        { typing: false },
      );
      if (action !== "playAudio") return;
      event.preventDefault();
      void speak(prompt, { langOverride: promptLang, rate: getSpeechRate() });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts, evaluation, ttsEnabled, speak, prompt, promptLang]);

  const feedbackStatus: "correct" | "almost" | "incorrect" | null = evaluation
    ? evaluation.status === "exact"
      ? "correct"
      : evaluation.status === "accepted_with_corrections"
        ? "almost"
        : "incorrect"
    : null;
  const accuracyPercent = evaluation ? Math.round(evaluation.accuracy * 100) : undefined;
  const { messages: correctionMessages, hiddenCount: hiddenCorrectionCount } = evaluation
    ? summarizeDifferences(evaluation.differences, evaluation.status === "incorrect" ? 5 : 6)
    : { messages: [] as string[], hiddenCount: 0 };
  const referenceAnswer = evaluation?.matchedAnswer ?? correctAnswer;

  const handleRetry = () => {
    if (isRewriteActivity && rewriteState.phase === "REWRITE") {
      // Reescrita visual: o rascunho é preservado, o aluno corrige o que já
      // escreveu. Ditado: depois da revelação a tentativa recomeça limpa.
      const nextState = isVisibleRewrite
        ? { ...rewriteState, submittedAnswer: null }
        : retryRewriteAttempt(rewriteState);
      setRewriteState(nextState);
      setAnswer(nextState.draft);
    }
    setEvaluation(null);
    advance.setStatus("unanswered");
    window.setTimeout(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      const length = input.value.length;
      try { input.setSelectionRange(length, length); } catch { /* noop */ }
    }, 50);
  };

  const handleRewriteStart = () => {
    const nextState = beginRewriteAttempt(rewriteState);
    setRewriteState(nextState);
    setAnswer(nextState.draft);
    setEvaluation(null);
    advance.setStatus("unanswered");
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  useEffect(() => {
    if (!evaluation) return;
    const node = feedbackRef.current;
    if (!node) return;
    const timer = window.setTimeout(() => {
      try {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {
        node.scrollIntoView();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [evaluation]);

  const hasFeedback = evaluation !== null;

  // Tradução do lado oposto (modo Reescrever): determinística, sem DOM.
  // The stored text keeps its markers: it is drawn through SemanticText; compared and spoken as clean text.
  const rewriteOppositeRaw = resolvedRewriteSide === "a" ? back : front;
  const rewriteOppositeText = stripSemanticMarkup(rewriteOppositeRaw);
  const rewriteTranslationText = normalizeRewriteComparison(rewriteOppositeText)
    && normalizeRewriteComparison(rewriteOppositeText) !== normalizeRewriteComparison(prompt)
      ? rewriteOppositeText
      : "";
  const rewriteTranslationDisplay = rewriteTranslationText ? rewriteOppositeRaw : "";
  const showRewriteTranslation = isRewriteActivity && rewriteTranslationText.length > 0;
  // O outro lado real do card/camada, com o mesmo label semântico do idioma
  // usado no resto da sessão. Nada é hardcoded para EN/PT.
  const rewriteOtherSide = isRewriteActivity
    ? (resolvedRewriteSide === "a" ? sideB : sideA)
    : undefined;
  const rewriteOtherSideProps = rewriteOtherSide && showRewriteTranslation
    ? {
        otherSideAnswer: rewriteTranslationDisplay,
        otherSideLabel: rewriteOtherSide.label,
        onPlayOtherSideAnswer: ttsEnabled
          ? () => {
              void speak(rewriteTranslationText, {
                langOverride: toBCP47(rewriteOtherSide.lang),
                rate: getSpeechRate(),
              });
            }
          : undefined,
        playOtherSideAriaLabel: `Ouvir o outro lado em ${rewriteOtherSide.label}`,
      }
    : {};
  const rewriteHint = isRewriteActivity ? buildRewriteHint(correctAnswer, rewriteState.hintLevel) : "";

  const handleSaveAttentionPoint = async (focus: SpecialFocusContext) => {
    if (!flashcardId || !onSaveAttentionPoint) return;
    await onSaveAttentionPoint(flashcardId, focus);
  };
  const playPrompt = () => {
    const rate = getSpeechRate();
    speak(prompt, { langOverride: promptLang, rate });
  };
  const imagesBeforeAnswer = useImagesBeforeAnswer();

  return (
    <div
      className="mx-auto flex w-full max-w-2xl flex-col gap-5 sm:gap-6"
      data-study-tools-host="true"
    >
      <Card className={cn(
        "relative transition-all duration-200",
        GAME_PROMPT_CARD_CLASS,
        hasFeedback ? "min-h-0 px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4" : "px-3 pb-5 pt-2.5 sm:px-6 sm:pb-8 sm:pt-3",
        getRedListCardClass(isRedListed),
      )}>
        <div className="absolute right-3 top-3 flex items-center gap-1 sm:right-4 sm:top-4 sm:gap-2">
          <StudyToolsMenu
            hint={hint}
            isFavorite={isFavorite}
            onToggleFavorite={onToggleFavorite}
            isRedListed={isRedListed}
            onToggleRedList={onToggleRedList}
            isSpecial={isSpecial}
            onToggleSpecial={onToggleSpecial}
            onCreateLearningNote={onCreateLearningNote}
            learningNotePending={learningNotePending}
            onRestartRound={onRestartRound}
            onRestartJourney={onRestartJourney}
          />
            {onToggleReviewFlag && (
              <StudyReviewFlagButton
                isFlagged={isReviewFlagged}
                isPending={reviewFlagPending}
                onToggle={onToggleReviewFlag}
                className="right-3 top-3"
              />
            )}
        </div>

        <GameCardHeader
          badge={<GameBadge>{isListeningRewrite && rewriteState.phase === "LISTENING" ? `Ouça em ${promptLabel}` : promptLabel}</GameBadge>}
          actions={(
            <>
            <PracticeImageControls beforeAnswer={imagesBeforeAnswer} promptSrc={isAFirst ? imageUrlA : imageUrlB} promptLabel={promptLabel} answerSrc={isAFirst ? imageUrlB : imageUrlA} answerLabel={answerLabel} promptSide={isAFirst ? "A" : "B"} answered={hasFeedback} onChangeImage={onChangeImage} />
            {isPersonalEdition() && ttsEnabled ? (
            <ListenButton label={isRewriteActivity ? "Ouvir frase para reconstruir" : "Ouvir frase"} onClick={playPrompt} />
          ) : !isPersonalEdition() ? (
            <Button
              variant="ghost"
              size="sm"
              className={cn("shrink-0 p-0", hasFeedback ? "h-8 w-8" : "h-9 w-9")}
              disabled={!ttsEnabled}
              onClick={playPrompt}
              aria-label={isRewriteActivity ? "Ouvir frase para reconstruir" : "Ouvir frase"}
              title={isRewriteActivity ? "Ouvir novamente" : "Ouvir frase"}
            >
              <Volume2 className={cn(hasFeedback ? "h-4 w-4" : "h-5 w-5")} />
            </Button>
          ) : null}
            </>
          )}
        />
        <div className={cn(
          "flex flex-col items-center justify-center text-center",
          hasFeedback ? "mt-1 min-h-0 gap-1" : "mt-2",
        )}>
          <div className="flex w-full flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
            {(!isRewriteActivity || rewriteTargetRevealed) && (
              // Large while answering; smaller once the feedback needs the room. Never cut: a long prompt scrolls.
              <FitText measureKey={`${prompt}|${hasFeedback ? "feedback" : "answer"}`}
                range={hasFeedback ? { min: 0.95, max: 1.25 } : "prompt"} maxHeight={hasFeedback ? "18dvh" : "30dvh"}
                dataAttributes={{ "data-study-prompt": "true" }}
                textClassName="mx-auto max-w-full text-balance px-1 text-center font-semibold leading-snug">
                <InteractiveText
                  text={promptSide.display ?? prompt}
                  wordHints={promptWordHints}
                  mergedHints={promptMergedHints}
                  side={isAFirst ? "A" : "B"}
                  speakOnHintClick={ttsEnabled}
                  speakLang={promptLang}
                  pendingAnswer={hasFeedback ? undefined : correctAnswer}
                />
              </FitText>
            )}
            {isRewriteActivity && rewriteState.phase === "LISTENING" && <SpeechRateControl />}
          </div>
          {!hasFeedback && (
            <>
            {showRewriteTranslation && (
              <p
                data-write-rewrite-translation="true"
                dir="auto"
                aria-label="Tradução do texto para reescrita"
                className="mx-auto mb-3 mt-2 max-w-[92%] break-words px-2 text-xs italic leading-relaxed text-muted-foreground/60 sm:mb-4 sm:mt-3 sm:text-sm"
              >
                “<SemanticText text={rewriteTranslationDisplay} />”
              </p>
            )}
            <GameTask className="mt-3 sm:mt-4">{task.instruction}</GameTask>
            </>
          )}
        </div>
      </Card>

      {(currentHint || rewriteHint) && (
        <Alert>
          <Lightbulb className="h-4 w-4" />
          <AlertDescription className="font-mono text-lg">{isRewriteActivity ? rewriteHint : currentHint}</AlertDescription>
        </Alert>
      )}

      <div className="min-w-0 space-y-4" tabIndex={-1}>
        {!hasFeedback && (
        <Textarea
          ref={inputRef}
          rows={2}
          value={answer}
          onChange={(event) => {
            setAnswer(event.target.value);
            if (isRewriteActivity) setRewriteState((current) => updateRewriteDraft(current, event.target.value));
          }}
          onKeyDown={handleKeyPress}
          placeholder={task.placeholder}
          disabled={evaluation !== null}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-label={task.ariaLabel}
          data-study-answer-input="true"
          className={cn(
            "w-full min-w-0 min-h-[80px] max-h-[168px] resize-none overflow-y-auto rounded-xl px-4 py-3.5 text-[1.0625rem] leading-6 transition-all duration-300 sm:min-h-[68px] sm:rounded-md sm:px-4 sm:py-3 sm:text-lg",
            shake && "animate-[shake_0.5s_ease-in-out]",
            feedbackStatus === "correct" && "border-2 border-emerald-500 bg-emerald-500/8",
            feedbackStatus === "almost" && "border-2 border-amber-500 bg-amber-500/8",
            feedbackStatus === "incorrect" && "border-2 border-destructive bg-destructive/6",
          )}
        />
        )}

        <div ref={feedbackRef}>
        {feedbackStatus === "correct" && (
          <StudyFeedbackPanel
            status="correct"
            title={isRewriteActivity ? "Reescrita correta!" : "Muito bem!"}
            message={isRewriteActivity
              ? isVisibleRewrite
                ? "Você reescreveu a frase exatamente como ela aparece."
                : rewriteState.hadInitialError
                  ? "Você corrigiu e reescreveu a frase corretamente."
                  : "Você reconstruiu a frase corretamente na primeira tentativa."
              : "Sua resposta está correta."}
            correctAnswer={referenceAnswer}
            correctAnswerDisplay={referenceAnswer === correctAnswer ? answerSide.display : undefined}
            acceptedAnswers={alternativeAnswers}
            actionLabel="Próximo card"
            onAction={() => advance.requestAdvance({ source: "next_button" })}
            onPlayAnswer={ttsEnabled ? () => { void speak(referenceAnswer, { langOverride: answerSide.lang, rate: getSpeechRate() }); } : undefined}
            playAnswerAriaLabel={`Ouvir resposta em ${answerLabel}`}
            {...rewriteOtherSideProps}
          />
        )}

        {feedbackStatus === "almost" && evaluation && (
          <StudyFeedbackPanel
            status="almost"
            title="Quase lá! Sua resposta foi aceita."
            message={evaluation.summary}
            accuracyPercent={accuracyPercent}
            userAnswer={answer.trim()}
            correctAnswer={referenceAnswer}
            correctAnswerDisplay={referenceAnswer === correctAnswer ? answerSide.display : undefined}
            acceptedAnswers={alternativeAnswers}
            extraContent={<WriteAnswerDiff differences={evaluation.differences} />}
            correctionMessages={correctionMessages}
            hiddenCorrectionCount={hiddenCorrectionCount}
            actionLabel="Continuar"
            onAction={() => advance.requestAdvance({ source: "next_button" })}
            secondaryActionLabel="Tentar corrigir"
            onSecondaryAction={handleRetry}
            onPlayAnswer={ttsEnabled ? () => { void speak(referenceAnswer, { langOverride: answerSide.lang, rate: getSpeechRate() }); } : undefined}
            playAnswerAriaLabel={`Ouvir resposta em ${answerLabel}`}
            {...rewriteOtherSideProps}
          />
        )}

        {feedbackStatus === "incorrect" && evaluation && (
          <StudyFeedbackPanel
            status="incorrect"
            title={isRewriteActivity && rewriteState.phase === "REVIEW" ? "Revise antes de reescrever." : effectiveCorrectionMode === "hard" ? "Corrija para continuar." : "Vamos corrigir."}
            message={evaluation.summary}
            accuracyPercent={accuracyPercent}
            userAnswer={answer.trim()}
            correctAnswer={referenceAnswer}
            correctAnswerDisplay={referenceAnswer === correctAnswer ? answerSide.display : undefined}
            extraContent={<WriteAnswerDiff differences={evaluation.differences} />}
            correctionMessages={correctionMessages}
            hiddenCorrectionCount={hiddenCorrectionCount}
            actionLabel={isRewriteActivity && rewriteState.phase === "REVIEW" ? "Reescrever agora" : effectiveCorrectionMode === "hard" ? "Tentar corrigir" : "Continuar"}
            onAction={
              isRewriteActivity && rewriteState.phase === "REVIEW"
                ? handleRewriteStart
                : effectiveCorrectionMode === "hard"
                ? handleRetry
                : () => advance.requestAdvance({ source: "next_button" })
            }
            secondaryActionLabel={effectiveCorrectionMode === "hard" ? undefined : "Tentar corrigir"}
            onSecondaryAction={effectiveCorrectionMode === "hard" ? undefined : handleRetry}
            onPlayAnswer={ttsEnabled ? () => { void speak(referenceAnswer, { langOverride: answerSide.lang, rate: getSpeechRate() }); } : undefined}
            playAnswerAriaLabel={`Ouvir resposta em ${answerLabel}`}
            {...rewriteOtherSideProps}
            tertiaryActionLabel="Marcar dificuldade"
            tertiaryActionHint="Guarde uma palavra sem sair do estudo."
            tertiaryActionDisabled={isSavingAttentionPoint}
            onTertiaryAction={() => setAttentionPointOpen(true)}
          />
        )}

        {evaluation !== null && onOpenLayers && layerCount >= 2 && (
          <div className="mt-3 flex justify-center">
            <LayeredCardHintButton
              layerCount={layerCount}
              visitedCount={layersVisitedCount}
              onOpen={onOpenLayers}
            />
          </div>
        )}
        </div>
      </div>

      {flashcardId && onSaveAttentionPoint && (
        <AttentionPointSheet
          open={attentionPointOpen}
          onOpenChange={setAttentionPointOpen}
          expectedText={correctAnswer}
          typedText={answer.trim()}
          focusSide={isAFirst ? "b" : "a"}
          isSaving={isSavingAttentionPoint}
          onSave={handleSaveAttentionPoint}
        />
      )}

      {evaluation === null && (
        <div className="sticky bottom-4 z-10 rounded-lg bg-background/95 p-2 shadow-lg backdrop-blur-sm">
          <StudyActionBar
            secondary={
              <>
                <StudyActionButton
                  tone="ghost"
                  icon={<SkipForward className="h-4 w-4" />}
                  label="Pular"
                  onClick={() => advance.requestAdvance({ source: "next_button" })}
                />
                {onOpenLayers && (
                  <LayeredCardHintButton
                    layerCount={layerCount}
                    visitedCount={layersVisitedCount}
                    onOpen={onOpenLayers}
                  />
                )}
                <StudyActionButton
                  tone="ghost"
                  icon={<Lightbulb className="h-4 w-4" />}
                  label={isRewriteActivity ? "Mostrar dica gradual" : "Dica"}
                  compactLabel="Dica"
                  onClick={handleHint}
                  disabled={revealed || (isRewriteActivity && (rewriteState.phase !== "LISTENING" || rewriteState.hintLevel >= 2))}
                />
              </>
            }
            primary={
              <StudyActionButton
                tone="primary"
                label="Corrigir"
                onClick={handleSubmit}
                className="w-full text-base shadow-md"
              />
            }
          />
        </div>
      )}
      <SkipCardConfirmDialog
        open={advance.dialog.open}
        flowMode={advance.dialog.flowMode}
        onCancel={advance.dialog.cancel}
        onKnown={() => advance.dialog.classify("known")}
        onUnknown={() => advance.dialog.classify("unknown")}
      />
    </div>
  );
};
