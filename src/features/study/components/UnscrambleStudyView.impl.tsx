import { useEffect, useState } from "react";
import { autoSpeakPreferred, useAutoSpeakOnCard } from "@/features/study/hooks/useAutoSpeakOnCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Volume2, RotateCcw, Check } from "lucide-react";
import { useTTS } from "@/features/study/hooks/useTTS";
import { resolveStudySides, toBCP47 } from "@/features/study/lib/resolveStudySides";
import { InteractiveText } from "./InteractiveText";
import { FitText } from "./FitText";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import { getRedListCardClass } from "./RedListIndicator";
import { getSpeechRate } from "./SpeechRateControl";
import { StudyToolsMenu } from "./StudyToolsMenu";
import { StudyFeedbackPanel } from "./StudyFeedbackPanel";
import { cn } from "@/lib/utils";
import { ListenButton } from "@/features/study/components/ListenButton";
import { isPersonalEdition } from "@/local/personalEdition";
import { playCorrect, playWrong } from "@/lib/sfx";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { shouldBlockSessionShortcut } from "@/features/study/lib/keyboardCommandRouter";
import { resolveShortcutAction } from "@/features/study/lib/keyboardDispatch";
import { StudyReviewFlagButton } from "./StudyReviewFlagButton";
import { GAME_PROMPT_CARD_CLASS, GameBadge, GameCardHeader } from "./GameCard";
import { useImagesBeforeAnswer } from "./GameImageViewer";
import { PracticeImageControls } from "./PracticeImageControls";

interface UnscrambleStudyViewProps {
  front: string;
  back: string;
  /** The card's pictures; the game offers the prompt's before the answer and both after it. */
  imageUrlA?: string | null;
  imageUrlB?: string | null;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  hint?: string | null;
  flashcardId?: string;
  wordHintsA?: unknown;
  mergedHintsA?: MergedHint[];
  mergedHintsB?: MergedHint[];
  direction: string;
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
  onRestartRound?: () => void;
  onRestartJourney?: () => void;
  onCorrect: () => void;
  onIncorrect: () => void;
  onSkip: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
}

interface WordItem {
  word: string;
  id: string;
}

const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
};

const cleanSentence = (sentence: string) => sentence
  .split(/\s+/)
  .filter((word) => !word.includes("(") && !word.includes(")"))
  .join(" ");

const createWordItems = (sentence: string): WordItem[] => cleanSentence(sentence)
  .split(/\s+/)
  .map((word, index) => ({ word, id: `${word}-${index}-${Math.random()}` }));

export const UnscrambleStudyView = ({
  front,
  back,
  imageUrlA,
  imageUrlB,
  onChangeImage,
  hint,
  flashcardId,
  wordHintsA,
  mergedHintsA,
  mergedHintsB,
  direction,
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
  onRestartRound,
  onRestartJourney,
  onCorrect,
  onIncorrect,
  onSkip,
}: UnscrambleStudyViewProps) => {
  const imagesBeforeAnswer = useImagesBeforeAnswer();
  const [selectedWords, setSelectedWords] = useState<WordItem[]>([]);
  const [availableWords, setAvailableWords] = useState<WordItem[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const { speak } = useTTS();
  const shortcuts = useShortcutMap();

  const sideA = { text: front, lang: langA, label: labelA || "" };
  const sideB = { text: back, lang: langB, label: labelB || "" };
  const { promptSide, answerSide, isAFirst } = resolveStudySides(sideA, sideB, direction, flashcardId || front);
  const promptWordHints = wordHintsA;
  const promptMergedHints = isAFirst ? mergedHintsA : mergedHintsB;
  const question = promptSide.text;
  const correctSentence = answerSide.text;
  const normalizedCorrectSentence = cleanSentence(correctSentence);
  const questionLang = toBCP47(promptSide.lang);
  useAutoSpeakOnCard({
    cardKey: flashcardId || front,
    enabled: Boolean(ttsEnabled) && autoSpeakPreferred(),
    speakNow: () => speak(question, { langOverride: questionLang, rate: getSpeechRate() }),
  });
  const userSentence = selectedWords.map((item) => item.word).join(" ");
  const sentenceWordCount = normalizedCorrectSentence.split(/\s+/).filter(Boolean).length;
  const chipSizeClass = sentenceWordCount > 10
    ? "px-2.5 py-1.5 text-[0.8125rem]"
    : "px-3.5 py-2 text-sm";

  const resetExercise = () => {
    setAvailableWords(shuffleArray(createWordItems(correctSentence)));
    setSelectedWords([]);
    setSubmitted(false);
    setIsCorrect(false);
  };

  useEffect(() => {
    resetExercise();
  }, [front, back, correctSentence]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target) || shouldBlockSessionShortcut(event)) return;
      const action = resolveShortcutAction(
        event,
        shortcuts,
        { mode: "unscramble", flowMode: "continuous", hasFeedback: submitted, ttsEnabled },
        { typing: false },
      );

      if (submitted && action === "nextCard") {
        event.preventDefault();
        if (isCorrect) onCorrect();
        else onIncorrect();
        return;
      }
      if (action === "confirm" && !submitted && selectedWords.length > 0) {
        event.preventDefault();
        handleSubmit();
        return;
      }
      if (action === "skip" && !submitted) {
        event.preventDefault();
        onSkip();
        return;
      }
      if (action === "playAudio") {
        event.preventDefault();
        speak(question, { langOverride: questionLang, rate: getSpeechRate() });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shortcuts, submitted, selectedWords.length, isCorrect, onCorrect, onIncorrect, onSkip, ttsEnabled, speak, question, questionLang]);

  const handleWordClick = (item: WordItem, fromAvailable: boolean) => {
    if (submitted) return;
    if (fromAvailable) {
      setAvailableWords((previous) => previous.filter((word) => word.id !== item.id));
      setSelectedWords((previous) => [...previous, item]);
    } else {
      setSelectedWords((previous) => previous.filter((word) => word.id !== item.id));
      setAvailableWords((previous) => [...previous, item]);
    }
  };

  const handleSubmit = () => {
    const correct = userSentence.toLowerCase().trim() === normalizedCorrectSentence.toLowerCase().trim();
    setIsCorrect(correct);
    setSubmitted(true);
    if (correct) playCorrect();
    else playWrong();
  };

  const handleNext = () => {
    if (isCorrect) onCorrect();
    else onIncorrect();
  };

  const handlePlayAudio = () => {
    const rate = getSpeechRate();
    speak(question, { langOverride: questionLang, rate });
  };

  return (
    <div
      className="mx-auto flex w-full max-w-2xl flex-col items-center gap-5 px-1 sm:gap-6 sm:p-4"
      data-study-tools-host="true"
    >
      <Card className={cn("relative flex w-full flex-col px-3 pb-5 pt-2.5 sm:px-6 sm:pb-6 sm:pt-3", GAME_PROMPT_CARD_CLASS, getRedListCardClass(isRedListed))}>
        <div className="absolute right-2 top-2 z-10" onClick={(event) => event.stopPropagation()}>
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
          badge={<GameBadge>Organize as palavras</GameBadge>}
          actions={(
            <>
              <PracticeImageControls promptSrc={isAFirst ? imageUrlA : imageUrlB} promptLabel={promptSide.label || "Pergunta"} answerSrc={isAFirst ? imageUrlB : imageUrlA} answerLabel={answerSide.label || "Resposta"} promptSide={isAFirst ? "A" : "B"} answered={submitted} beforeAnswer={imagesBeforeAnswer} onChangeImage={onChangeImage} />
              {isPersonalEdition() && ttsEnabled ? <ListenButton label="Ouvir frase" onClick={handlePlayAudio} /> : !isPersonalEdition() ? (
                <Button variant="ghost" size="icon" onClick={handlePlayAudio} disabled={!ttsEnabled} className="h-10 w-10 shrink-0 text-primary hover:text-primary/80" title="Ouvir frase">
                  <Volume2 className="h-5 w-5" />
                </Button>
              ) : null}
            </>
          )}
        />
        <FitText measureKey={question} range="prompt" maxHeight="26dvh" className="mt-3 sm:mt-4" dataAttributes={{ "data-study-prompt": "true" }}
          textClassName="text-balance px-1 text-center font-bold leading-snug">
          <InteractiveText text={promptSide.display ?? question} wordHints={promptWordHints} mergedHints={promptMergedHints} side={isAFirst ? "A" : "B"} speakOnHintClick={ttsEnabled} speakLang={questionLang} pendingAnswer={submitted ? undefined : correctSentence} />
        </FitText>
      </Card>

      <Card className="flex min-h-[96px] w-full items-center justify-center border-2 border-dashed border-primary/20 bg-primary/5 p-4 sm:min-h-[88px] sm:p-4">
        <div className="flex w-full flex-wrap items-center justify-center gap-2">
          {selectedWords.length === 0 ? (
            <p className="w-full text-balance px-4 text-center text-sm leading-relaxed text-muted-foreground">Toque nas palavras abaixo para montar a frase</p>
          ) : selectedWords.map((item) => (
            <button
              key={item.id}
              onClick={() => handleWordClick(item, false)}
              disabled={submitted}
              className={cn(
                "inline-flex min-h-11 max-w-full items-center justify-center whitespace-normal break-words rounded-full bg-primary text-center font-medium leading-tight text-primary-foreground shadow-sm transition-colors sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-sm",
                chipSizeClass,
                !submitted && "cursor-pointer hover:bg-primary/80 active:scale-95",
                submitted && "cursor-default opacity-70",
              )}
            >
              {item.word}
            </button>
          ))}
        </div>
      </Card>

      <div className="flex min-h-[56px] w-full flex-wrap items-center justify-center gap-2 px-1">
        {availableWords.map((item) => (
          <button
            key={item.id}
            onClick={() => handleWordClick(item, true)}
            disabled={submitted}
            className={cn(
              "inline-flex min-h-11 max-w-full items-center justify-center whitespace-normal break-words rounded-full border border-border bg-muted text-center font-medium leading-tight text-foreground shadow-sm transition-colors sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-sm",
              chipSizeClass,
              !submitted && "cursor-pointer hover:bg-accent hover:text-accent-foreground active:scale-95",
              submitted && "cursor-default opacity-50",
            )}
          >
            {item.word}
          </button>
        ))}
      </div>

      {!submitted && (
        <div className="flex w-full gap-3">
          <Button variant="outline" onClick={resetExercise} className="h-12 min-h-12 flex-1 rounded-xl text-sm font-semibold">
            <RotateCcw className="mr-2 h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">Reiniciar</span>
          </Button>
          <Button onClick={handleSubmit} disabled={selectedWords.length === 0} className="h-12 min-h-12 flex-1 rounded-xl text-sm font-semibold">
            <Check className="mr-2 h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">Verificar</span>
          </Button>
        </div>
      )}

      {submitted && (
        <StudyFeedbackPanel
          status={isCorrect ? "correct" : "incorrect"}
          title={isCorrect ? "Muito bem!" : undefined}
          message={isCorrect ? "Você colocou todas as palavras na ordem correta." : "Confira a ordem da frase antes de continuar."}
          userAnswer={isCorrect ? null : userSentence}
          correctAnswer={normalizedCorrectSentence}
          actionLabel={isCorrect ? "Próximo card" : "Continuar"}
          onAction={handleNext}
        />
      )}
    </div>
  );
};
