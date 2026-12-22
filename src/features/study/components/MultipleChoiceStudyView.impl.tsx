import { autoSpeakPreferred, useAutoSpeakOnCard } from "@/features/study/hooks/useAutoSpeakOnCard";
import { stripSemanticMarkup } from "@/lib/semanticText";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SkipForward, Volume2 } from "lucide-react";
import { useTTS } from "@/features/study/hooks/useTTS";
import { resolveStudySides, toBCP47, getLangLabel } from "@/features/study/lib/resolveStudySides";
import { choiceTask, studyKindOf } from "@/features/study/lib/cardOrientation";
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
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { pickSmartDistractors } from "@/features/study/lib/smartDistractors";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { normalizeKey, isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { shouldBlockSessionShortcut } from "@/features/study/lib/keyboardCommandRouter";
import { resolveShortcutAction } from "@/features/study/lib/keyboardDispatch";
import { StudyReviewFlagButton } from "./StudyReviewFlagButton";
import { useImagesBeforeAnswer } from "./GameImageViewer";
import { PracticeImageControls } from "./PracticeImageControls";
import { GAME_OPTION_LETTERS, GAME_PROMPT_CARD_CLASS, GameBadge, GameCardHeader, GameOptionCard, GameTask, gameOptionsGridClass, type GameOptionState } from "./GameCard";

interface MultipleChoiceStudyViewProps {
  currentCard: {
    id?: string;
    term: string;
    translation: string;
    hint?: string | null;
    word_hints?: unknown;
    image_url_a?: string | null;
    image_url_b?: string | null;
  };
  allCards: {
    term: string;
    translation: string;
  }[];
  direction: string;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
  studyType?: string;
  langA?: string;
  langB?: string;
  labelA?: string;
  labelB?: string;
  ttsEnabled?: boolean;
  mergedHintsA?: MergedHint[];
  mergedHintsB?: MergedHint[];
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
  rewriteSnapshotScope?: string;
  onRestartRound?: () => void;
  onRestartJourney?: () => void;
  onCorrect: () => void;
  onIncorrect: () => void;
  onSkip?: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
}

export const MultipleChoiceStudyView = ({
  currentCard,
  allCards,
  direction,
  onChangeImage,
  studyType,
  langA = "en",
  langB = "pt",
  labelA,
  labelB,
  ttsEnabled = true,
  mergedHintsA,
  mergedHintsB,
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
}: MultipleChoiceStudyViewProps) => {
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [correctIndex, setCorrectIndex] = useState(0);
  const { speak } = useTTS();
  const shortcuts = useShortcutMap();

  const sideA = { text: currentCard.term, lang: langA, label: labelA || getLangLabel(langA) };
  const sideB = { text: currentCard.translation, lang: langB, label: labelB || getLangLabel(langB) };
  const { promptSide, answerSide, isAFirst } = resolveStudySides(sideA, sideB, direction, currentCard.id || currentCard.term);

  const promptWordHints = currentCard.word_hints;
  const promptMergedHints = isAFirst ? mergedHintsA : mergedHintsB;
  const prompt = promptSide.text;
  const correctAnswer = answerSide.text;
  const promptLabel = promptSide.label;
  const answerLabel = answerSide.label;
  const promptLang = toBCP47(promptSide.lang);
  useAutoSpeakOnCard({
    cardKey: currentCard.id || currentCard.term,
    enabled: Boolean(ttsEnabled) && autoSpeakPreferred(),
    speakNow: () => speak(prompt, { langOverride: promptLang, rate: getSpeechRate() }),
  });

  useEffect(() => {
    const wrongOptions = allCards
      .filter((card) => isAFirst ? card.translation !== currentCard.translation : card.term !== currentCard.term)
      // Options are compared and shown as clean text, like the correct answer: no [color=…] markers in a button.
      .map((card) => stripSemanticMarkup(isAFirst ? card.translation : card.term));

    let shuffledWrong: string[];
    if (FEATURE_FLAGS.intelligent_study_engine) {
      shuffledWrong = pickSmartDistractors(correctAnswer, wrongOptions, 3);
      if (shuffledWrong.length < 3) {
        const used = new Set(shuffledWrong);
        const fillers = wrongOptions.filter((option) => !used.has(option)).sort(() => Math.random() - 0.5);
        shuffledWrong = [...shuffledWrong, ...fillers].slice(0, 3);
      }
    } else {
      shuffledWrong = wrongOptions.sort(() => Math.random() - 0.5).slice(0, 3);
    }

    const shuffled = [...shuffledWrong, correctAnswer].sort(() => Math.random() - 0.5);
    setOptions(shuffled);
    setCorrectIndex(shuffled.indexOf(correctAnswer));
    setSelectedOption(null);
    setShowFeedback(false);
  }, [currentCard, allCards, isAFirst, correctAnswer]);

  const handleOptionClick = useCallback((index: number) => {
    if (showFeedback) return;
    setSelectedOption(index);
    setShowFeedback(true);
    if (index === correctIndex) playCorrect();
    else playWrong();
  }, [showFeedback, correctIndex]);

  const advanceSelected = useCallback(() => {
    if (!showFeedback || selectedOption === null) return;
    if (selectedOption === correctIndex) onCorrect();
    else onIncorrect();
  }, [showFeedback, selectedOption, correctIndex, onCorrect, onIncorrect]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target) || shouldBlockSessionShortcut(event)) return;
      const key = normalizeKey(event.key);
      const action = resolveShortcutAction(
        event,
        shortcuts,
        { mode: "multiple-choice", flowMode: "continuous", hasFeedback: showFeedback, ttsEnabled },
        { typing: false },
      );

      if (showFeedback) {
        if (action === "nextCard") {
          event.preventDefault();
          advanceSelected();
        } else if (action === "playAudio") {
          event.preventDefault();
          void speak(prompt, { langOverride: promptLang, rate: getSpeechRate() });
        }
        return;
      }

      if (onSkip && action === "skip") {
        event.preventDefault();
        onSkip();
        return;
      }

      let index: number | null = null;
      if (key === "1" || key === "A") index = 0;
      else if (key === "2" || key === "B") index = 1;
      else if (key === "3" || key === "C") index = 2;
      else if (key === "4" || key === "D") index = 3;

      if (index !== null && index < options.length) {
        event.preventDefault();
        handleOptionClick(index);
      } else if (action === "playAudio") {
        event.preventDefault();
        void speak(prompt, { langOverride: promptLang, rate: getSpeechRate() });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showFeedback, options.length, shortcuts, handleOptionClick, advanceSelected, onSkip, ttsEnabled, speak, prompt, promptLang]);

  const optionState = (index: number): GameOptionState => {
    if (!showFeedback) return "idle";
    if (index === correctIndex) return "right";
    if (index === selectedOption) return "wrong";
    return "dim";
  };
  const playPrompt = () => {
    const rate = getSpeechRate();
    speak(prompt, { langOverride: promptLang, rate });
  };

  const imagesBeforeAnswer = useImagesBeforeAnswer();

  const selectedAnswer = selectedOption === null ? null : options[selectedOption];
  const isCorrect = showFeedback && selectedOption === correctIndex;

  return (
    <div
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 sm:gap-6"
      data-study-tools-host="true"
    >
      <Card className={cn("relative px-3 pb-5 pt-2.5 sm:px-6 sm:pb-8 sm:pt-3", GAME_PROMPT_CARD_CLASS, getRedListCardClass(isRedListed))}>
        <div className="absolute right-3 top-3 flex items-center gap-1 sm:right-4 sm:top-4 sm:gap-2">
          <StudyToolsMenu
            hint={currentCard.hint}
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
          badge={<GameBadge>{promptLabel}</GameBadge>}
          actions={(
            <>
              <PracticeImageControls beforeAnswer={imagesBeforeAnswer} promptSrc={isAFirst ? currentCard.image_url_a : currentCard.image_url_b} promptLabel={promptLabel} answerSrc={isAFirst ? currentCard.image_url_b : currentCard.image_url_a} answerLabel={answerLabel} promptSide={isAFirst ? "A" : "B"} answered={showFeedback} onChangeImage={onChangeImage} />
              {isPersonalEdition() && ttsEnabled ? <ListenButton onClick={playPrompt} /> : !isPersonalEdition() ? (
                <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 p-0" title="Ouvir" aria-label="Ouvir" disabled={!ttsEnabled} onClick={playPrompt}>
                  <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />
                </Button>
              ) : null}
            </>
          )}
        />
        <div className="mt-3 text-center sm:mt-4">
          {/* As large as the room above the options allows; a long prompt wraps smaller or scrolls, never cut. */}
          <FitText measureKey={prompt} range="prompt" maxHeight="32dvh" dataAttributes={{ "data-study-prompt": "true" }}
            textClassName="mx-auto max-w-full text-balance px-1 text-center font-semibold leading-snug">
            <InteractiveText
              text={promptSide.display ?? prompt}
              wordHints={promptWordHints}
              mergedHints={promptMergedHints}
              side={isAFirst ? "A" : "B"}
              speakOnHintClick={ttsEnabled}
              speakLang={promptLang}
              pendingAnswer={showFeedback ? undefined : correctAnswer}
            />
          </FitText>
          <GameTask className="mt-3 sm:mt-4">{choiceTask(studyKindOf(studyType), answerSide).instruction}</GameTask>
        </div>
      </Card>

      <div className={gameOptionsGridClass(options)} role="group" aria-label="Opções">
        {options.map((option, index) => (
          <GameOptionCard
            key={`${option}-${index}`}
            letter={GAME_OPTION_LETTERS[index] ?? String(index + 1)}
            state={optionState(index)}
            onClick={() => handleOptionClick(index)}
          >
            {option}
          </GameOptionCard>
        ))}
      </div>

      {onSkip && !showFeedback && (
        <Button type="button" variant="outline" className="h-11 min-h-11 w-full rounded-xl font-semibold" onClick={onSkip}>
          <SkipForward className="mr-2 h-4 w-4 shrink-0" />
          <span className="whitespace-nowrap">Pular card</span>
        </Button>
      )}

      {showFeedback && (
        <StudyFeedbackPanel
          status={isCorrect ? "correct" : "incorrect"}
          title={isCorrect ? "Muito bem!" : undefined}
          message={isCorrect ? choiceTask(studyKindOf(studyType), answerSide).correct : "Compare sua escolha com a resposta correta."}
          userAnswer={isCorrect ? null : selectedAnswer}
          correctAnswer={correctAnswer}
          correctAnswerDisplay={answerSide.display}
          actionLabel="Próximo card"
          onAction={advanceSelected}
        />
      )}
    </div>
  );
};
