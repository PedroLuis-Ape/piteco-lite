import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { WordSelectionContext } from "../lib/wordSelection";
import { Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FitText } from "./FitText";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { cn } from "@/lib/utils";
import { ListenButton } from "@/features/study/components/ListenButton";
import { isPersonalEdition } from "@/local/personalEdition";
import { playCorrect, playWrong } from "@/lib/sfx";
import { isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { shouldBlockSessionShortcut } from "@/features/study/lib/keyboardCommandRouter";
import { resolveShortcutAction } from "@/features/study/lib/keyboardDispatch";
import { useTTS } from "@/features/study/hooks/useTTS";
import { resolveStudySides, toBCP47 } from "@/features/study/lib/resolveStudySides";
import { useAutoSpeakOnCard } from "@/features/study/hooks/useAutoSpeakOnCard";
import {
  getNextFlipAutoPlayStep,
  readFlipAutoPlayState,
  writeFlipAutoPlayState,
  type FlipAutoPlaySide,
} from "@/features/study/lib/flipAutoPlayState";
import { setPlayPresetRuntime } from "@/features/study/lib/playPresetRuntime";
import type { StudyPlayTargetPreset } from "@/features/study/preferences/studyPreset";
import { getSpeechRate } from "./SpeechRateControl";
import { getOfflineNeuralTtsPreparation, subscribeOfflineNeuralTtsPreparation } from "@/features/study/lib/offlineNeuralTts";
import { StudyToolsMenu } from "./StudyToolsMenu";
import { ImageCard } from "./ImageCard";
import { isLiteEdition } from "@/editions/edition";
import { InteractiveText } from "./InteractiveText";
import { PointWrite, type PointWriteProps } from "./PointWrite";
import { getRedListCardClass } from "./RedListIndicator";
import { StudyReviewFlagButton } from "./StudyReviewFlagButton";
import { GameBadge, GameCardHeader } from "./GameCard";
import { GameImageButton, useImagesBeforeAnswer } from "./GameImageViewer";
import { SideImageManager } from "./SideImageManager";
import { ListStudyImageControl } from "./ListStudyImageControl";
import { useStudyListImage } from "./StudyListImageContext";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import "./flipStudyMobileCompact.css";

/**
 * Autoplay é EVENT-DRIVEN: a duração da fala vem do `onend` real do TTS
 * (`useTTS` resolve a promessa com geração/token própria). Estes valores são
 * apenas pausa de UI entre passos e o tempo de leitura quando NÃO há fala
 * (TTS desligado, sem suporte ou texto vazio). Nunca são relógio da fala.
 */
const AUTO_PLAY_SIDE_GAP_MS = 700;
const AUTO_PLAY_CARD_GAP_MS = 1400;
const AUTO_PLAY_SILENT_READ_MS = 3000;
/** Failsafe: só usado se a promessa de fala nunca resolver. */
const AUTO_PLAY_FAILSAFE_MS = 20000;

const MOUSE_DRAG_THRESHOLD_PX = 6;
/** Right after the word selection closes, a stray click from the same gesture must not turn the card. */
const SELECTION_CLICK_GUARD_MS = 400;

type ManualFlipAnswer = "knew" | "didntKnow" | null;

/**
 * Lite: the face turned away stays out of the Tab order and of the screen reader, so the answer is not read or reached
 * before the card is turned. React 18 has no `inert` property, so it goes as a plain attribute.
 */
function hiddenFace(hidden: boolean): Record<string, string> {
  return isLiteEdition() && hidden ? { inert: "" } : {};
}

function hasActiveTextSelection(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.getSelection()?.toString().trim());
}

type ResolvedSide = { text: string; lang: string; label: string };
type RenderedSide = "first" | "second";

interface SidePanelProps {
  side: ResolvedSide;
  glossarySide: "A" | "B";
  imageUrl?: string | null;
  wordHints?: unknown;
  mergedHints?: MergedHint[];
  speakLang: string;
  /** The other face while it is still hidden (see InteractiveText). */
  pendingAnswer?: string;
  ttsEnabled: boolean;
  onPlay: () => void;
  accent?: boolean;
  compact?: boolean;
  showRevealHint?: boolean;
  /** Lite: turns the card with a real button, for Tab and screen readers (the card itself is only a click area). */
  onTurn?: (byKeyboard: boolean) => void;
  /** Escrita pontual: the pencil of this face (PointWrite). Absent where a face is only shown. */
  pointWrite?: Omit<PointWriteProps, "expected" | "label">;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  imageEnabled?: boolean;
  inlineImage?: boolean;
  listImageUrl?: string | null;
  listImageEnabled?: boolean;
  onChangeListImage?: (value: string | null) => Promise<void>;
}

function SidePanel({
  side,
  glossarySide,
  imageUrl,
  wordHints,
  mergedHints,
  speakLang,
  pendingAnswer,
  ttsEnabled,
  onPlay,
  accent = false,
  compact = false,
  showRevealHint = false,
  onTurn,
  pointWrite,
  onChangeImage,
  imageEnabled = true,
  inlineImage = false,
  listImageUrl,
  listImageEnabled = true,
  onChangeListImage,
}: SidePanelProps) {
  const personal = isPersonalEdition();
  return (
    <div
      className={cn(
        "relative flex h-full flex-col overflow-auto px-3 pb-3 pt-2.5 sm:px-6 sm:pb-6 sm:pt-3",
        accent ? "bg-gradient-to-br from-primary/10 to-accent/10" : "bg-gradient-to-br from-card to-primary/10",
      )}
    >
      {/* The header row every game shares: the language on the left, Ouvir on the right, never over the text. */}
      <GameCardHeader
        className="w-full shrink-0"
        badge={<GameBadge tone={accent ? "primary" : "muted"}>{side.label}</GameBadge>}
        actions={(
          <>
          {onChangeImage ? <SideImageManager source={imageUrl} label={side.label} enabled={imageEnabled} onOpenChange={pointWrite?.onOpenChange} onSave={(value) => onChangeImage(glossarySide, value)} /> : <GameImageButton images={imageUrl ? [{ src: imageUrl, label: side.label }] : []} />}
          {onChangeListImage ? <ListStudyImageControl source={listImageUrl} enabled={listImageEnabled} onSave={onChangeListImage} /> : <ListStudyImageControl source={listImageUrl} enabled={listImageEnabled} />}
          {ttsEnabled ? (personal ? <ListenButton onClick={onPlay} /> : (
          <Button
            variant="ghost"
            size="icon"
            onClick={(event) => {
              event.stopPropagation();
              onPlay();
            }}
            className="h-7 w-7"
            title="Ouvir áudio"
          >
            <Volume2 className="h-4 w-4" />
          </Button>
        )) : null}
          </>
        )}
      />
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center pt-2">

      {/* Visual study needs the picture in the card even on a phone. */}
      {imageUrl && (
        <ImageCard src={imageUrl} alt={side.text} className={inlineImage ? "mb-2 flex sm:mb-3" : "mb-2 hidden sm:mb-3 sm:flex"} maxHeight={inlineImage ? "min(28vh, 200px)" : compact ? "80px" : "100px"} />
      )}
      {listImageUrl && inlineImage && (
        <div className="mb-2 flex w-full flex-col items-center sm:mb-3" data-list-study-image="inline">
          <span className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Referência da lista</span>
          <ImageCard src={listImageUrl} alt="Imagem de referência da lista" className="flex" maxHeight="min(20vh, 140px)" />
        </div>
      )}

      {/* The sentence takes the largest readable size the card leaves it; a long one wraps smaller or scrolls, never cut. */}
      {/* A compact face grows with its text, so its height is capped; a full face fills its card. */}
      <FitText
        measureKey={`${side.text}|${compact ? "compact" : "full"}`}
        range="card"
        maxHeight={compact ? "22svh" : undefined}
        className="flex-1"
        dataAttributes={{ "data-flip-sentence": side.text.length > 120 ? "long" : "regular" }}
        textClassName={cn(
          "text-balance px-1 text-center font-semibold leading-snug sm:px-4",
          accent && "text-primary",
        )}
      >
        <InteractiveText
          text={side.text}
          wordHints={wordHints}
          mergedHints={mergedHints}
          side={glossarySide}
          speakOnHintClick={ttsEnabled}
          speakLang={speakLang}
          pendingAnswer={pendingAnswer}
        />
      </FitText>

      {onTurn ? (
        <button
          type="button"
          data-flip-turn
          className="mt-1 min-h-11 shrink-0 rounded-md px-4 text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(event) => onTurn(event.detail === 0)}
        >
          {showRevealHint ? "Virar o card" : "Ver a frente de novo"}
        </button>
      ) : showRevealHint && <p className="mt-3 text-[10px] text-muted-foreground/70 sm:mt-4 sm:text-xs">Clique para revelar</p>}
      </div>
      {pointWrite && <PointWrite expected={side.text} label={side.label} {...pointWrite} />}
    </div>
  );
}

interface FlipStudyViewProps {
  front: string;
  back: string;
  hint?: string | null;
  flashcardId?: string;
  imageUrlA?: string | null;
  imageUrlB?: string | null;
  studyType?: string;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  wordHintsA?: unknown;
  wordHintsB?: unknown;
  mergedHintsA?: MergedHint[];
  mergedHintsB?: MergedHint[];
  onKnew: () => void;
  onDidntKnow: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
  /** O card atual é o último: a seta para frente vira "Concluir", que abre a tela de conclusão. */
  isLastCard?: boolean;
  /** Doom Scroll ativo: o gesto vertical substitui as setas de navegacao. */
  hideNavigationControls?: boolean;
  direction: string;
  /**
   * CONTRATO DE AVALIAÇÃO DO FLIP (P1 2026-09-15):
   * - `mastery_rounds` (Gamificado): Sabia/Não Sabia existem e governam o avanço;
   * - `continuous` (Extenso): NÃO existe julgamento. Nada de Sabia/Não Sabia na
   *   tela nem no teclado; navegação livre para frente e para trás.
   */
  studyFlowMode?: "continuous" | "mastery_rounds";
  /** Alvo semântico do Play: both | prompt | answer (nunca lado físico). */
  playTarget?: StudyPlayTargetPreset;
  /** Fala o lado visível ao trocar de card (sem clique no DOM, sem delay). */
  autoSpeakOnCardChange?: boolean;
  fastMode?: boolean;
  ttsEnabled?: boolean;
  labelA?: string;
  labelB?: string;
  langA?: string;
  langB?: string;
  isFavorite?: boolean;
  isRedListed?: boolean;
  onToggleFavorite?: () => void;
  onToggleRedList?: () => void;
  isSpecial?: boolean;
  onToggleSpecial?: () => void;
  onCreateLearningNote?: () => void;
  learningNotePending?: boolean;
  /** “Revisar cards”: QA de conteúdo do flashcard — domínio separado do Ponto de atenção. */
  isReviewFlagged?: boolean;
  reviewFlagPending?: boolean;
  onToggleReviewFlag?: () => void;
  layerCount?: number;
  layersVisitedCount?: number;
  onOpenLayers?: () => void;
}

export const FlipStudyView = ({
  front,
  back,
  hint,
  flashcardId,
  imageUrlA,
  imageUrlB,
  studyType,
  onChangeImage,
  wordHintsA,
  wordHintsB,
  mergedHintsA,
  mergedHintsB,
  onKnew,
  onDidntKnow,
  onNext,
  onPrevious,
  canGoPrevious = true,
  canGoNext = true,
  isLastCard = false,
  hideNavigationControls = false,
  direction,
  studyFlowMode = "mastery_rounds",
  playTarget = "both",
  autoSpeakOnCardChange = false,
  fastMode = false,
  ttsEnabled = true,
  labelA,
  labelB,
  langA = "en",
  langB = "pt",
  isFavorite = false,
  isRedListed = false,
  onToggleFavorite,
  onToggleRedList,
  isSpecial = false,
  onToggleSpecial,
  onCreateLearningNote,
  learningNotePending,
  isReviewFlagged = false,
  reviewFlagPending = false,
  onToggleReviewFlag,
}: FlipStudyViewProps) => {
  // Único dono da decisão "existe avaliação neste Flip?".
  const assessmentEnabled = studyFlowMode === "mastery_rounds";
  const restoredAutoPlay = useRef(readFlipAutoPlayState());
  const [isFlipped, setIsFlipped] = useState(false);
  // In the gamified mode the front's picture waits for the card to be turned (see useImagesBeforeAnswer).
  const imagesBeforeAnswer = useImagesBeforeAnswer();
  const listStudyImage = useStudyListImage();
  const [manualAnswer, setManualAnswer] = useState<ManualFlipAnswer>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(restoredAutoPlay.current.enabled);
  const [autoPlayCurrentSide, setAutoPlayCurrentSide] = useState<FlipAutoPlaySide>(restoredAutoPlay.current.side);
  const autoPlayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const swipeConsumedRef = useRef(false);
  const mouseDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextCardClickRef = useRef(false);
  const { speak, stop } = useTTS();
  const wordSelection = useContext(WordSelectionContext);
  const selectionEndedAtRef = useRef(0);
  const selectionActive = Boolean(wordSelection?.active);
  const wasSelectingRef = useRef(false);
  useEffect(() => {
    if (wasSelectingRef.current && !selectionActive) selectionEndedAtRef.current = Date.now();
    wasSelectingRef.current = selectionActive;
  }, [selectionActive]);
  const [voicePreparation, setVoicePreparation] = useState(getOfflineNeuralTtsPreparation);

  useEffect(() => subscribeOfflineNeuralTtsPreparation(() => setVoicePreparation(getOfflineNeuralTtsPreparation())), []);

  const sideA = { text: front, lang: langA, label: labelA || "Termo" };
  const sideB = { text: back, lang: langB, label: labelB || "Definição" };
  const { promptSide: firstSide, answerSide: secondSide, isAFirst } = resolveStudySides(sideA, sideB, direction, flashcardId || front);

  const firstSideImage = isAFirst ? imageUrlA : imageUrlB;
  const secondSideImage = isAFirst ? imageUrlB : imageUrlA;
  const firstSideHints = isAFirst ? wordHintsA : wordHintsB;
  const secondSideHints = isAFirst ? wordHintsB : wordHintsA;
  const firstSideMergedHints = isAFirst ? mergedHintsA : mergedHintsB;
  const secondSideMergedHints = isAFirst ? mergedHintsB : mergedHintsA;
  const firstSideLang = toBCP47(firstSide.lang);
  const secondSideLang = toBCP47(secondSide.lang);

  // O Play é SEMÂNTICO: `prompt`/`answer` seguem o que o resolver canônico
  // decidiu para este card. Nada aqui escolhe lado físico A/B por conta própria.
  const playModeEffective: "both" | "single" = playTarget === "both" ? "both" : "single";
  const playFixedSide: FlipAutoPlaySide = playTarget === "answer"
    ? (isAFirst ? "b" : "a")
    : (isAFirst ? "a" : "b");

  const fixedSideToRenderedSide = useCallback((side: FlipAutoPlaySide): RenderedSide => {
    if (side === "a") return isAFirst ? "first" : "second";
    return isAFirst ? "second" : "first";
  }, [isAFirst]);

  const clearAutoPlayTimeout = useCallback(() => {
    if (!autoPlayTimeoutRef.current) return;
    clearTimeout(autoPlayTimeoutRef.current);
    autoPlayTimeoutRef.current = null;
  }, []);

  const pauseAutoPlay = useCallback(() => {
    if (!isAutoPlaying) return;
    setIsAutoPlaying(false);
    writeFlipAutoPlayState(false, playFixedSide);
    clearAutoPlayTimeout();
    stop();
  }, [clearAutoPlayTimeout, isAutoPlaying, playFixedSide, stop]);

  const speakSide = useCallback((side: FlipAutoPlaySide) => {
    const rate = getSpeechRate();
    const fixedText = side === "a" ? sideA.text : sideB.text;
    const fixedLang = side === "a" ? sideA.lang : sideB.lang;
    if (!fastMode && isAutoPlaying && playModeEffective === "both") {
      setIsFlipped(fixedSideToRenderedSide(side) === "second");
    }
    if (!ttsEnabled) {
      stop();
      return Promise.resolve(null);
    }
    return speak(fixedText, { langOverride: toBCP47(fixedLang), rate });
  }, [fastMode, fixedSideToRenderedSide, isAutoPlaying, playModeEffective, sideA.text, sideA.lang, sideB.text, sideB.lang, speak, stop, ttsEnabled]);


  const handlePlayTop = () => {
    pauseAutoPlay();
    speakSide(isAFirst ? "a" : "b");
  };

  const handlePlayBottom = () => {
    pauseAutoPlay();
    speakSide(isAFirst ? "b" : "a");
  };

  const handleFlip = () => {
    pauseAutoPlay();
    if (fastMode) return;
    setIsFlipped((value) => !value);
  };

  // The face with the button that was used is now hidden (inert), so the focus goes to the same button of the other one.
  const turnedByKeyboard = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const handleTurn = isLiteEdition() ? (byKeyboard: boolean) => {
    turnedByKeyboard.current = byKeyboard;
    handleFlip();
  } : undefined;
  useEffect(() => {
    if (!turnedByKeyboard.current) return;
    turnedByKeyboard.current = false;
    cardRef.current?.querySelector<HTMLElement>(`${isFlipped ? ".flip-card-back" : ".flip-card-front"} [data-flip-turn]`)?.focus();
  }, [isFlipped]);

  const handleCardMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    mouseDragStartRef.current = { x: event.clientX, y: event.clientY };
    suppressNextCardClickRef.current = false;
  };

  const handleCardMouseUp = (event: React.MouseEvent<HTMLDivElement>) => {
    const start = mouseDragStartRef.current;
    mouseDragStartRef.current = null;
    if (!start) return;

    const dx = Math.abs(event.clientX - start.x);
    const dy = Math.abs(event.clientY - start.y);
    if (dx > MOUSE_DRAG_THRESHOLD_PX || dy > MOUSE_DRAG_THRESHOLD_PX || hasActiveTextSelection()) {
      suppressNextCardClickRef.current = true;
    }
  };

  const handleCardMouseLeave = () => {
    if (mouseDragStartRef.current) suppressNextCardClickRef.current = true;
    mouseDragStartRef.current = null;
  };

  const handleCardClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement | null)?.closest("button, a, input, textarea, select, [role='button'], [contenteditable='true']")) return;
    // Picking words for Reforço de Palavras never turns the card: the click that ends the long press (its target can be
    // the card itself, because the words are redrawn as marks under the finger) and the taps while marking.
    if (wordSelection?.active || Date.now() - selectionEndedAtRef.current < SELECTION_CLICK_GUARD_MS) return;

    if (swipeConsumedRef.current) {
      swipeConsumedRef.current = false;
      return;
    }

    if (suppressNextCardClickRef.current || hasActiveTextSelection()) {
      suppressNextCardClickRef.current = false;
      return;
    }

    handleFlip();
  };

  const handleKnew = () => {
    if (!assessmentEnabled) return;
    pauseAutoPlay();
    playCorrect();
    setManualAnswer("knew");
    onKnew();
  };

  const handleDidntKnow = () => {
    if (!assessmentEnabled) return;
    pauseAutoPlay();
    playWrong();
    setManualAnswer("didntKnow");
    onDidntKnow();
  };

  // Escrita pontual does not score each auxiliary repetition. Explicitly finishing routes through the existing card
  // result once: in gamified Flip it records "Sabia" only if the card has not already been answered; otherwise it navigates.
  const handleWriteFinalize = () => {
    if (assessmentEnabled && manualAnswer === null) { handleKnew(); return; }
    handleNextCard();
  };
  const pointWriteProps = {
    cardKey: flashcardId || `${front}:${back}`,
    onOpenChange: (open: boolean) => { if (open) pauseAutoPlay(); },
    onFinalize: handleWriteFinalize,
  };

  const handleToggleAutoPlay = () => {
    const next = !isAutoPlaying;
    setIsAutoPlaying(next);
    writeFlipAutoPlayState(next, playFixedSide);
    if (next) {
      setAutoPlayCurrentSide(playFixedSide);
      if (playModeEffective === "both") {
        setIsFlipped(fixedSideToRenderedSide(playFixedSide) === "second");
      }
    } else {
      clearAutoPlayTimeout();
      stop();
    }
  };

  const handleNextCard = () => {
    pauseAutoPlay();
    if (onNext && canGoNext) onNext();
  };

  const handlePreviousCard = () => {
    pauseAutoPlay();
    if (onPrevious && canGoPrevious) onPrevious();
  };

  const handleToolInteraction = (action?: () => void) => {
    pauseAutoPlay();
    action?.();
  };

  const onCardTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
    swipeConsumedRef.current = false;
  };

  const onCardTouchEnd = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.t;
    if (Math.abs(dx) < 60 || Math.abs(dy) > 80 || elapsed > 800) return;
    // DONO ÚNICO DE SWIPE: a navegação por gesto pertence ao StudyCardDeck.
    // Aqui apenas evitamos que o gesto vire o card e pausamos o áudio, para
    // que um único swipe nunca produza duas navegações.
    swipeConsumedRef.current = true;
    pauseAutoPlay();
  };

  useEffect(() => {
    setPlayPresetRuntime({ labelA: sideA.label, labelB: sideB.label });
  }, [sideA.label, sideB.label]);

  useEffect(() => {
    setAutoPlayCurrentSide(playFixedSide);
    if (playModeEffective === "both") {
      setIsFlipped(isAutoPlaying && fixedSideToRenderedSide(playFixedSide) === "second");
    }
    setManualAnswer(null);
  }, [front, back, flashcardId, isAutoPlaying, playModeEffective, playFixedSide, fixedSideToRenderedSide]);

  useEffect(() => {
    writeFlipAutoPlayState(isAutoPlaying, playFixedSide);
  }, [isAutoPlaying, playFixedSide]);

  // Áudio ao trocar de card: chamada direta ao contrato de TTS, sem procurar
  // botão no DOM e sem espera artificial. O autoplay contínuo tem prioridade.
  useAutoSpeakOnCard({
    cardKey: flashcardId || `${front}:${back}`,
    enabled: autoSpeakOnCardChange && ttsEnabled && !isAutoPlaying,
    speakNow: () => speakSide(isAFirst ? "a" : "b"),
  });

  // Passo do autoplay: fala -> onend REAL -> pausa curta de UI -> próximo passo.
  // Uma geração por passo garante que uma fala antiga não avance nem cancele
  // um passo iniciado depois.
  const autoPlayGenerationRef = useRef(0);
  useEffect(() => {
    autoPlayGenerationRef.current += 1;
    const generation = autoPlayGenerationRef.current;
    clearAutoPlayTimeout();
    if (!isAutoPlaying) return;

    const advance = () => {
      if (autoPlayGenerationRef.current !== generation) return;
      const step = getNextFlipAutoPlayStep({
        mode: playModeEffective,
        configuredSide: playFixedSide,
        currentSide: autoPlayCurrentSide,
      });

      if (step.action === "switch") {
        setAutoPlayCurrentSide(step.side);
        return;
      }

      writeFlipAutoPlayState(true, playFixedSide);
      if (onNext && canGoNext) {
        onNext();
        return;
      }
      setIsAutoPlaying(false);
      writeFlipAutoPlayState(false, playFixedSide);
      stop();
    };

    const scheduleAdvance = (delay: number) => {
      if (autoPlayGenerationRef.current !== generation) return;
      clearAutoPlayTimeout();
      autoPlayTimeoutRef.current = setTimeout(advance, delay);
    };

    // Failsafe: nunca é o relógio da fala, só protege contra promessa pendente.
    autoPlayTimeoutRef.current = setTimeout(advance, AUTO_PLAY_FAILSAFE_MS);

    void Promise.resolve(speakSide(autoPlayCurrentSide)).then((result) => {
      if (autoPlayGenerationRef.current !== generation) return;
      // Fala cancelada por troca de card/pausa: quem cancelou decide o próximo
      // passo, este passo apenas encerra.
      if (result && result.reason === "cancelled") return;
      const spoke = Boolean(result && result.reason === "completed" && result.startedAt !== null);
      const nextStep = getNextFlipAutoPlayStep({
        mode: playModeEffective,
        configuredSide: playFixedSide,
        currentSide: autoPlayCurrentSide,
      });
      const spokenGap = nextStep.action === "switch"
        ? AUTO_PLAY_SIDE_GAP_MS
        : AUTO_PLAY_CARD_GAP_MS;
      scheduleAdvance(spoke ? spokenGap : AUTO_PLAY_SILENT_READ_MS);
    });

    return () => {
      autoPlayGenerationRef.current += 1;
      clearAutoPlayTimeout();
    };
  }, [autoPlayCurrentSide, canGoNext, clearAutoPlayTimeout, flashcardId, front, back, isAutoPlaying, onNext, playModeEffective, playFixedSide, speakSide, stop]);


  useEffect(() => () => clearAutoPlayTimeout(), [clearAutoPlayTimeout]);

  const shortcuts = useShortcutMap();
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target) || shouldBlockSessionShortcut(e)) return;
      const action = resolveShortcutAction(
        e,
        shortcuts,
        { mode: "flip", flowMode: assessmentEnabled ? "mastery_rounds" : "continuous", ttsEnabled },
        { typing: false },
      );

      if (action === "flip") {
        e.preventDefault();
        // Extenso: virar o card NUNCA marca "sabia".
        if (!assessmentEnabled) {
          handleFlip();
          return;
        }
        if (fastMode) handleKnew();
        else if (!isFlipped) handleFlip();
        else handleKnew();
        return;
      }
      if (action === "knew") {
        if (!assessmentEnabled) return;
        e.preventDefault();
        handleKnew();
        return;
      }
      if (action === "didntKnow") {
        if (!assessmentEnabled) return;
        e.preventDefault();
        handleDidntKnow();
        return;
      }
      if (action === "playAudio") {
        e.preventDefault();
        if (fastMode || !isFlipped) handlePlayTop();
        else handlePlayBottom();
      }
      // DONO ÚNICO DE next/prev: o roteador global de teclado em Study.tsx.
      // Um segundo dono aqui produzia duas navegações pela mesma seta.
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcuts, isFlipped, fastMode, assessmentEnabled, ttsEnabled]);

  const autoPlayControls = (
    <div className="flip-autoplay-controls w-full rounded-xl border bg-card/80 p-2 shadow-sm sm:rounded-2xl sm:p-3" data-no-card-swipe="true">
      <Button
        type="button"
        variant={isAutoPlaying ? "secondary" : "default"}
        size="sm"
        onClick={handleToggleAutoPlay}
        className="h-10 w-full font-semibold sm:h-11 sm:w-auto sm:min-w-[132px]"
        aria-pressed={isAutoPlaying}
      >
        {isAutoPlaying ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
        {isAutoPlaying ? "Pausar" : "Play"}
      </Button>
    </div>
  );

  const personal = isPersonalEdition();
  const sequenceButton = (
    <Button type="button" variant="ghost" size="sm" className="w-auto shrink-0 whitespace-nowrap px-2 text-muted-foreground sm:px-3" onClick={handleToggleAutoPlay} aria-pressed={isAutoPlaying} aria-label={isAutoPlaying ? "Pausar" : "Tocar em sequência"}>
      {isAutoPlaying ? <Pause className="mr-1.5 h-4 w-4 shrink-0" /> : <Play className="mr-1.5 h-4 w-4 shrink-0" />}
      {isAutoPlaying ? "Pausar" : (
        <>
          {/* On a phone the full label and "Concluir" did not fit side by side. */}
          <span className="sm:hidden">Em sequência</span>
          <span className="hidden sm:inline">Tocar em sequência</span>
        </>
      )}
    </Button>
  );

  const toolsButton = (
    <StudyToolsMenu
      hint={hint}
      isFavorite={isFavorite}
      onToggleFavorite={onToggleFavorite ? () => handleToolInteraction(onToggleFavorite) : undefined}
      isRedListed={isRedListed}
      onToggleRedList={onToggleRedList ? () => handleToolInteraction(onToggleRedList) : undefined}
      isSpecial={isSpecial}
      onToggleSpecial={onToggleSpecial ? () => handleToolInteraction(onToggleSpecial) : undefined}
      onCreateLearningNote={onCreateLearningNote ? () => handleToolInteraction(onCreateLearningNote) : undefined}
      learningNotePending={learningNotePending}
    />
  );

  const actionButtons = !assessmentEnabled ? null : (
    <div className={personal ? "flip-action-buttons grid w-full grid-cols-2 gap-3" : "flip-action-buttons grid w-full grid-cols-2 gap-2 sm:flex sm:flex-row sm:justify-center sm:gap-3"}>
      <Button
        variant={personal ? "outline" : "destructive"}
        onClick={handleDidntKnow}
        className={cn(
          personal ? "w-full gap-1.5" : "h-12 min-h-12 w-full gap-1.5 rounded-xl px-2 text-sm font-semibold sm:w-auto sm:min-w-[160px] sm:px-5 sm:text-base",
          manualAnswer === "didntKnow" && "ring-2 ring-destructive/70 ring-offset-2 ring-offset-background",
        )}
        aria-pressed={manualAnswer === "didntKnow"}
      >
        <RotateCcw className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
        <span className="whitespace-nowrap">{personal ? "Não sabia" : "Não Sabia"}</span>
      </Button>
      <Button
        variant="default"
        onClick={handleKnew}
        className={cn(
          personal ? "w-full gap-1.5" : "h-12 min-h-12 w-full gap-1.5 rounded-xl px-2 text-sm font-semibold sm:w-auto sm:min-w-[160px] sm:px-5 sm:text-base",
          manualAnswer === "knew" && "ring-2 ring-primary/70 ring-offset-2 ring-offset-background",
        )}
        aria-pressed={manualAnswer === "knew"}
      >
        <Check className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
        <span className="whitespace-nowrap">Sabia</span>
      </Button>
    </div>
  );

  const navigationButtons = hideNavigationControls ? (personal ? sequenceButton : null) : (
    <div className={personal ? "flip-navigation-buttons flex flex-wrap items-center justify-center gap-1" : "flip-navigation-buttons flex items-center justify-center gap-5 sm:gap-8"}>
      <Button variant="ghost" size="icon" onClick={handlePreviousCard} disabled={!canGoPrevious} className="flip-nav-arrow h-10 w-10 sm:h-12 sm:w-12" title="Card anterior (←)">
        <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
      </Button>
      {personal && sequenceButton}
      {isLastCard && canGoNext ? (
        <Button variant="default" onClick={handleNextCard} className="h-10 w-auto shrink-0 gap-1.5 px-3 sm:h-12 sm:px-4" title="Último card: concluir (→)" aria-label="Concluir">
          <Check className="h-5 w-5" />
          Concluir
        </Button>
      ) : (
        <Button variant="ghost" size="icon" onClick={handleNextCard} disabled={!canGoNext} className="flip-nav-arrow h-10 w-10 sm:h-12 sm:w-12" title="Próximo card (→)">
          <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
        </Button>
      )}
    </div>
  );

  const singleSidePlay = isAutoPlaying && playModeEffective === "single";
  const selectedSide = playFixedSide === "a" ? sideA : sideB;
  const selectedImage = playFixedSide === "a" ? imageUrlA : imageUrlB;
  const selectedHints = playFixedSide === "a" ? wordHintsA : wordHintsB;
  const selectedMergedHints = playFixedSide === "a" ? mergedHintsA : mergedHintsB;
  const selectedLang = toBCP47(selectedSide.lang);
  const selectedIsPrompt = (playFixedSide === "a") === isAFirst;
  const selectedCanSeeListImage = !assessmentEnabled || (selectedIsPrompt && imagesBeforeAnswer);
  const listImageOnSave = listStudyImage?.onSave;

  if (fastMode) {

    return (
      <div
        className="flip-study-mobile-compact mx-auto flex w-full max-w-2xl flex-col items-center gap-3 sm:gap-4"
        data-study-tools-host="true"
      >
        {!personal && autoPlayControls}
        {voicePreparation.state === "preparing" && (
          <p className="w-full text-center text-xs text-muted-foreground" role="status" aria-live="polite">
            Preparando a voz neural… você pode continuar estudando.
          </p>
        )}
        <Card
          data-doom-card="true"
          className={cn("relative w-full overflow-hidden", getRedListCardClass(isRedListed))}
        >
          {onToggleReviewFlag && (
            <StudyReviewFlagButton
              isFlagged={isReviewFlagged}
              isPending={reviewFlagPending}
              onToggle={onToggleReviewFlag}
              className="right-14 top-2"
            />
          )}
          <div className="absolute right-2 top-2 z-10">{toolsButton}</div>
          {singleSidePlay ? (
            <SidePanel pointWrite={pointWriteProps}
              inlineImage={studyType === "visual"}
              onChangeImage={onChangeImage}
              listImageUrl={selectedCanSeeListImage ? listStudyImage?.source : null}
              listImageEnabled={selectedCanSeeListImage || !listStudyImage?.source}
              onChangeListImage={listImageOnSave}
              side={selectedSide}
              glossarySide={playFixedSide === "a" ? "A" : "B"}
              imageUrl={selectedImage}
              wordHints={selectedHints}
              mergedHints={selectedMergedHints}
              speakLang={selectedLang}
              ttsEnabled={ttsEnabled}
              onPlay={() => speakSide(playFixedSide)}
              compact
            />
          ) : (
            <>
              <div className="border-b border-border">
                <SidePanel pointWrite={pointWriteProps} inlineImage={studyType === "visual"} onChangeImage={onChangeImage} listImageUrl={listStudyImage?.source} onChangeListImage={listImageOnSave} side={firstSide} glossarySide={isAFirst ? "A" : "B"} imageUrl={firstSideImage} wordHints={firstSideHints} mergedHints={firstSideMergedHints} speakLang={firstSideLang} ttsEnabled={ttsEnabled} onPlay={handlePlayTop} compact />
              </div>
                <SidePanel pointWrite={pointWriteProps} inlineImage={studyType === "visual"} onChangeImage={onChangeImage} listImageUrl={listStudyImage?.source} onChangeListImage={listImageOnSave} side={secondSide} glossarySide={isAFirst ? "B" : "A"} imageUrl={secondSideImage} wordHints={secondSideHints} mergedHints={secondSideMergedHints} speakLang={secondSideLang} ttsEnabled={ttsEnabled} onPlay={handlePlayBottom} compact accent />
            </>
          )}
        </Card>
        {navigationButtons}
        {actionButtons}
        <p className="hidden text-center text-xs text-muted-foreground sm:block">
          {assessmentEnabled ? "← → navegar • Espaço marcar como sabia • Enter ouvir áudio" : "← → navegar • Enter ouvir áudio"}
        </p>
      </div>
    );
  }

  return (
    <div
      className="flip-study-mobile-compact mx-auto flex w-full max-w-2xl flex-col items-center gap-3 sm:gap-6"
      data-study-tools-host="true"
    >
      {!personal && autoPlayControls}
      {voicePreparation.state === "preparing" && (
        <p className="w-full text-center text-xs text-muted-foreground" role="status" aria-live="polite">
          Preparando a voz neural… você pode continuar estudando.
        </p>
      )}
      {singleSidePlay ? (
        <Card
          data-doom-card="true"
          data-flip-autoplay-single-side="true"
          className={cn("relative h-[clamp(14rem,40svh,24rem)] w-full overflow-hidden sm:h-80", getRedListCardClass(isRedListed))}
        >
          <div className="absolute right-2 top-2 z-20">{toolsButton}</div>
          <SidePanel pointWrite={pointWriteProps}
            inlineImage={studyType === "visual"}
            onChangeImage={onChangeImage}
            listImageUrl={selectedCanSeeListImage ? listStudyImage?.source : null}
            listImageEnabled={selectedCanSeeListImage || !listStudyImage?.source}
            onChangeListImage={listImageOnSave}
            side={selectedSide}
            glossarySide={playFixedSide === "a" ? "A" : "B"}
            imageUrl={selectedImage}
            wordHints={selectedHints}
            mergedHints={selectedMergedHints}
            speakLang={selectedLang}
            ttsEnabled={ttsEnabled}
            onPlay={() => speakSide(playFixedSide)}
            accent={fixedSideToRenderedSide(playFixedSide) === "second"}
          />
        </Card>
      ) : (
        <div
          ref={cardRef}
          data-doom-card="true"
          className={cn("flip-card relative h-[clamp(14rem,40svh,24rem)] w-full cursor-pointer sm:h-80", getRedListCardClass(isRedListed) && "rounded-xl " + getRedListCardClass(isRedListed))}
          onClick={handleCardClick}
          onMouseDown={handleCardMouseDown}
          onMouseUp={handleCardMouseUp}
          onMouseLeave={handleCardMouseLeave}
          onTouchStart={onCardTouchStart}
          onTouchEnd={onCardTouchEnd}
          // Doom Scroll ativo: o deck e o dono do eixo Y, entao o card nao pode
          // declarar pan-y — a declaracao vencia o pan-x da superficie e deixava
          // o compositor iniciar a rolagem da pagina no meio do gesto.
          style={{ touchAction: hideNavigationControls ? "none" : "pan-y" }}
        >
          <div className="absolute right-2 top-2 z-20" onClick={(e) => e.stopPropagation()}>{toolsButton}</div>
          <div className={`flip-card-inner ${isFlipped ? "flipped" : ""}`}>
            <div className="flip-card-front" {...hiddenFace(isFlipped)}>
              <Card className="h-full w-full overflow-hidden">
                <SidePanel pointWrite={pointWriteProps} inlineImage={studyType === "visual"} onChangeImage={onChangeImage} imageEnabled={!isFlipped && (imagesBeforeAnswer || !firstSideImage)} listImageUrl={!isFlipped && imagesBeforeAnswer ? listStudyImage?.source : null} listImageEnabled={!isFlipped ? (imagesBeforeAnswer || !listStudyImage?.source) : false} onChangeListImage={listImageOnSave} side={firstSide} glossarySide={isAFirst ? "A" : "B"} imageUrl={!isFlipped && imagesBeforeAnswer ? firstSideImage : null} wordHints={firstSideHints} mergedHints={firstSideMergedHints} speakLang={firstSideLang} pendingAnswer={isFlipped ? undefined : secondSide.text} ttsEnabled={ttsEnabled} onPlay={handlePlayTop} showRevealHint onTurn={handleTurn} />
              </Card>
            </div>
            <div className="flip-card-back" {...hiddenFace(!isFlipped)}>
              <Card className="h-full w-full overflow-hidden">
                <SidePanel pointWrite={pointWriteProps} inlineImage={studyType === "visual"} onChangeImage={onChangeImage} imageEnabled={isFlipped} listImageUrl={isFlipped ? listStudyImage?.source : null} listImageEnabled={isFlipped} onChangeListImage={listImageOnSave} side={secondSide} glossarySide={isAFirst ? "B" : "A"} imageUrl={isFlipped ? secondSideImage : null} wordHints={secondSideHints} mergedHints={secondSideMergedHints} speakLang={secondSideLang} ttsEnabled={ttsEnabled} onPlay={handlePlayBottom} accent onTurn={handleTurn} />
              </Card>
            </div>
          </div>
        </div>
      )}
      {navigationButtons}
      {actionButtons && <div className="w-full animate-fade-in">{actionButtons}</div>}
      <p className="hidden text-center text-xs text-muted-foreground sm:block">
        {assessmentEnabled ? "← → navegar • Espaço virar/marcar • Enter ouvir áudio" : "← → navegar • Espaço virar o card • Enter ouvir áudio"}
      </p>
    </div>
  );
};
