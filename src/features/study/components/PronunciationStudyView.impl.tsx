import { useEffect, useMemo, useRef } from "react";
import { autoSpeakPreferred, useAutoSpeakOnCard } from "@/features/study/hooks/useAutoSpeakOnCard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mic, Volume2, ArrowRight, RotateCcw, AlertTriangle, Square, Loader2 } from "lucide-react";
import { usePronunciation } from "@/features/study/hooks/usePronunciation";
import { useTTS } from "@/features/study/hooks/useTTS";
import { cn } from "@/lib/utils";
import { resolveStudySides, toBCP47 } from "@/features/study/lib/resolveStudySides";
import { InteractiveText } from "./InteractiveText";
import { FitText } from "./FitText";
import { StudyFeedbackPanel } from "./StudyFeedbackPanel";
import { playCorrect, playWrong } from "@/lib/sfx";
import { evaluatePronunciation } from "@/lib/levenshtein";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import { getRedListCardClass } from "./RedListIndicator";
import { StudyToolsMenu } from "./StudyToolsMenu";
import { getSpeechRate } from "./SpeechRateControl";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { normalizeKey, isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { StudyReviewFlagButton } from "./StudyReviewFlagButton";
import { GAME_PROMPT_CARD_CLASS, GameBadge, GameCardHeader } from "./GameCard";
import { useImagesBeforeAnswer } from "./GameImageViewer";
import { PracticeImageControls } from "./PracticeImageControls";

interface PronunciationStudyViewProps {
  front: string;
  back: string;
  /** The card's pictures; the game offers the prompt's before the answer and both after it. */
  imageUrlA?: string | null;
  imageUrlB?: string | null;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  wordHintsA?: unknown;
  mergedHintsA?: MergedHint[];
  mergedHintsB?: MergedHint[];
  langA?: string;
  langB?: string;
  labelA?: string;
  labelB?: string;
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
  onNext?: () => void;
  onCorrect?: () => void;
  onIncorrect?: () => void;
  onSkip?: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
  /** Quando a lista desliga o TTS, nada aqui pode falar. */
  ttsEnabled?: boolean;
  /** Direção canônica da sessão. Resolve pergunta/resposta como nos outros modos. */
  direction?: string;
  flashcardId?: string;
}

export function PronunciationStudyView({
  front,
  back,
  imageUrlA,
  imageUrlB,
  onChangeImage,
  wordHintsA,
  mergedHintsA,
  mergedHintsB,
  langA = "en",
  langB = "pt",
  labelA,
  labelB,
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
  onNext,
  onCorrect,
  onIncorrect,
  onSkip,
  ttsEnabled = true,
  direction = "a-b",
  flashcardId,
}: PronunciationStudyViewProps) {
  const imagesBeforeAnswer = useImagesBeforeAnswer();
  const sideA = { text: front, lang: langA, label: labelA || "Termo" };
  const sideB = { text: back, lang: langB, label: labelB || "Definição" };
  // CONTRATO CANÔNICO: nenhum modo escolhe sideA/sideB por conta própria. O
  // aluno pronuncia a RESPOSTA e a PERGUNTA é a dica exibida.
  const { promptSide, answerSide, isAFirst } = resolveStudySides(
    sideA,
    sideB,
    direction,
    flashcardId || front,
  );
  const speakSide = answerSide;
  const hintSide = promptSide;
  const speakLang = toBCP47(speakSide.lang);
  const hintLang = toBCP47(hintSide.lang);

  const {
    isListening,
    isProcessing,
    transcript,
    alternatives,
    error,
    isSupported,
    provider,
    startListening,
    stopListening,
    resetTranscript,
  } = usePronunciation({ lang: speakLang, expectedText: speakSide.text });

  const { speak, stop: stopTTS } = useTTS();
  // Som ao trocar de card: speaks the side shown (the hint). The text to pronounce is the exercise and stays silent.
  useAutoSpeakOnCard({
    cardKey: flashcardId || front,
    enabled: Boolean(ttsEnabled) && autoSpeakPreferred(),
    speakNow: () => speak(hintSide.text, { langOverride: hintLang, rate: getSpeechRate() }),
  });
  const shortcuts = useShortcutMap();
  const lastSoundPlayedForRef = useRef("");

  const handleNext = () => {
    stopListening();
    stopTTS();
    if (!evaluation || !transcript) {
      onSkip?.();
      if (!onSkip) onNext?.();
      return;
    }
    if (evaluation.result === "correct") {
      onCorrect?.();
      if (!onCorrect) onNext?.();
      return;
    }
    onIncorrect?.();
    if (!onIncorrect) onNext?.();
  };

  useEffect(() => {
    resetTranscript();
    stopTTS();
    lastSoundPlayedForRef.current = "";
  }, [speakSide.text, resetTranscript, stopTTS]);

  const handlePlayPronunciation = () => {
    if (!ttsEnabled) return;
    stopTTS();
    const rate = getSpeechRate();
    speak(speakSide.text, {
      langOverride: speakLang,
      rate,
      mode: rate === 0.5 ? "word-by-word" : "natural",
    });
  };

  const handleMicToggle = () => {
    if (isProcessing) return;
    if (isListening) stopListening();
    else void startListening();
  };

  const evaluation = useMemo(() => {
    if (!transcript || alternatives.length === 0) return null;
    return evaluatePronunciation(alternatives, speakSide.text);
  }, [speakSide.text, transcript, alternatives]);

  useEffect(() => {
    if (!evaluation || !transcript || lastSoundPlayedForRef.current === transcript) return;
    lastSoundPlayedForRef.current = transcript;

    if (evaluation.result === "correct") playCorrect();
    else if (evaluation.result === "incorrect") playWrong();
  }, [evaluation, transcript]);

  if (!isSupported) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center sm:p-8">
        <AlertTriangle className="mb-3 h-10 w-10 text-amber-500 sm:mb-4 sm:h-12 sm:w-12" />
        <h3 className="text-lg font-bold sm:text-xl">Gravação não suportada</h3>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          Este navegador não oferece acesso compatível ao microfone nem reconhecimento de voz.
        </p>
        <Button onClick={onSkip ?? onNext} className="mt-4 h-11 min-h-11 rounded-xl px-4 font-semibold sm:mt-6">
          <span className="whitespace-nowrap">Pular exercício</span>
        </Button>
      </div>
    );
  }

  const microphoneStatus = isProcessing
    ? "Analisando sua fala..."
    : isListening
      ? provider === "cloud"
        ? "Gravando... toque para concluir"
        : "Ouvindo... fale agora"
      : "Toque para falar";

  const percentage = evaluation ? Math.round(evaluation.bestScore * 100) : 0;
  const feedbackTitle = evaluation?.result === "correct"
    ? `Pronúncia correta! (${percentage}%)`
    : evaluation?.result === "almost"
      ? `Quase lá! (${percentage}%)`
      : `Vamos ajustar (${percentage}%)`;
  const feedbackMessage = evaluation?.result === "correct"
    ? "A frase reconhecida ficou muito próxima da pronúncia esperada."
    : evaluation?.result === "almost"
      ? "Está quase lá. Ouça novamente e ajuste a pronúncia com calma."
      : "Ouça a frase original e tente novamente antes de seguir.";

  return (
    <div
      className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3 animate-fade-in sm:gap-6"
      data-study-tools-host="true"
    >
      <Card className={cn("relative flex w-full flex-col overflow-hidden px-3 pb-5 pt-2.5 text-center sm:px-6 sm:pb-8 sm:pt-3", GAME_PROMPT_CARD_CLASS, getRedListCardClass(isRedListed))}>
        <div className="absolute right-2 top-2 sm:right-3 sm:top-3">
          <StudyToolsMenu
            isFavorite={isFavorite}
            onToggleFavorite={onToggleFavorite}
            isRedListed={isRedListed}
            onToggleRedList={onToggleRedList}
            isSpecial={isSpecial}
            onToggleSpecial={onToggleSpecial}
            onCreateLearningNote={onCreateLearningNote}
            learningNotePending={learningNotePending}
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
          className="w-full"
          badge={<GameBadge>Fale em {speakSide.label}</GameBadge>}
          actions={(
            <>
              <PracticeImageControls promptSrc={isAFirst ? imageUrlB : imageUrlA} promptLabel={speakSide.label || "Frase"} answerSrc={isAFirst ? imageUrlA : imageUrlB} answerLabel={hintSide.label || "Tradução"} promptSide={isAFirst ? "B" : "A"} answered={Boolean(evaluation && transcript)} beforeAnswer={imagesBeforeAnswer} onChangeImage={onChangeImage} />
              <Button variant="outline" size="sm" onClick={handlePlayPronunciation} disabled={!ttsEnabled} className="h-10 w-10 shrink-0 gap-1.5 rounded-xl px-0 sm:w-auto sm:px-3" aria-label="Ouvir original" title="Ouvir original">
                <Volume2 className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Ouvir original</span>
              </Button>
            </>
          )}
        />
        <FitText as="h2" measureKey={speakSide.text} range={{ min: 1.25, max: 3.2 }} maxHeight="28dvh" className="mb-1 mt-3 sm:mb-2 sm:mt-4"
          dataAttributes={{ "data-study-prompt": "true" }} textClassName="text-balance text-center font-bold leading-tight tracking-tight text-primary">
          <InteractiveText text={speakSide.display ?? speakSide.text} wordHints={wordHintsA} mergedHints={mergedHintsB} side={isAFirst ? "B" : "A"} speakOnHintClick={ttsEnabled} speakLang={speakLang} />
        </FitText>
        <p className="text-pretty text-xs italic text-muted-foreground/60 sm:text-sm">
          “<InteractiveText text={hintSide.display ?? hintSide.text} wordHints={wordHintsA} mergedHints={mergedHintsA} side={isAFirst ? "A" : "B"} speakOnHintClick={ttsEnabled} speakLang={hintLang} />”
        </p>
      </Card>

      <div className="flex flex-col items-center gap-2 py-0 sm:gap-4 sm:py-2">
        <Button
          size="lg"
          variant={isListening ? "destructive" : "default"}
          disabled={isProcessing}
          className={cn(
            "flex h-16 w-16 items-center justify-center rounded-full border-[3px] shadow-2xl transition-all duration-300 sm:h-20 sm:w-20 sm:border-4",
            isListening ? "scale-110 animate-pulse border-red-200 ring-4 ring-red-100" : "border-primary/20 hover:scale-105",
            isProcessing && "cursor-wait opacity-80",
          )}
          onClick={handleMicToggle}
        >
          {isProcessing ? <Loader2 className="h-6 w-6 animate-spin sm:h-8 sm:w-8" /> : isListening ? <Square className="h-6 w-6 fill-current sm:h-8 sm:w-8" /> : <Mic className="h-6 w-6 sm:h-8 sm:w-8" />}
        </Button>
        <span className={cn(
          "h-5 text-xs font-medium transition-all duration-300 sm:h-6 sm:text-sm",
          isListening && "animate-pulse text-red-500",
          isProcessing && "text-primary",
          !isListening && !isProcessing && "text-muted-foreground",
        )}>
          {microphoneStatus}
        </span>
      </div>

      {error ? (
        <div className="flex min-h-[88px] w-full items-center justify-center gap-2 rounded-xl border-2 border-destructive/40 bg-destructive/8 p-4 text-sm text-destructive sm:min-h-[120px] sm:p-6 sm:text-base">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      ) : isProcessing ? (
        <div className="flex min-h-[88px] w-full items-center justify-center gap-2 rounded-xl border-2 border-primary/30 bg-primary/5 p-4 text-sm text-primary sm:min-h-[120px] sm:p-6 sm:text-base">
          <Loader2 className="h-4 w-4 animate-spin" />
          <p>Transcrevendo o áudio...</p>
        </div>
      ) : evaluation && transcript ? (
        <StudyFeedbackPanel
          status={evaluation.result}
          title={feedbackTitle}
          message={feedbackMessage}
          userAnswer={transcript}
          userAnswerLabel="Reconhecido"
          correctAnswer={speakSide.text}
          correctAnswerLabel="Frase esperada"
          actionLabel="Próximo card"
          onAction={handleNext}
        />
      ) : transcript ? (
        <div className="flex min-h-[88px] w-full flex-col items-center justify-center rounded-xl border-2 border-muted bg-muted/20 p-4 text-center sm:min-h-[120px] sm:p-6">
          <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:text-xs">Reconhecido</p>
          <p className="text-xl font-medium italic text-foreground sm:text-2xl">“{transcript}”</p>
        </div>
      ) : (
        <div className="flex min-h-[88px] w-full items-center justify-center rounded-xl border-2 border-dashed border-muted bg-muted/20 p-4 text-center sm:min-h-[120px] sm:p-6">
          <p className="text-sm italic text-muted-foreground/50 sm:text-base">O texto falado aparecerá aqui...</p>
        </div>
      )}

      <div className="flex w-full items-center justify-between pt-0 sm:pt-2">
        <Button
          variant="ghost"
          onClick={resetTranscript}
          disabled={isProcessing || (!transcript && !error)}
          className="h-10 px-2 text-sm text-muted-foreground hover:text-foreground sm:px-4"
        >
          <RotateCcw className="mr-2 h-4 w-4" />
          {evaluation ? "Tentar novamente" : "Limpar"}
        </Button>

        {!evaluation && (
          <Button onClick={handleNext} disabled={isProcessing} className="h-11 px-6 sm:h-12 sm:px-8" size="lg">
            Próximo
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
