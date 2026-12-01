import { EDITION_FEATURES } from "@/editions/features";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import {
  DEFAULT_WRITE_SESSION_SETTINGS,
  type WriteSessionSettings,
} from "@/features/study/lib/writeActivityMode";
import { WriteStudyView } from "./WriteStudyView";
import { PronunciationStudyView } from "./PronunciationStudyView";
import { studyKindOf } from "@/features/study/lib/cardOrientation";

interface MixedSlotActivityProps {
  mode: "write" | "pronunciation";
  front: string;
  back: string;
  hint?: string | null;
  direction: string;
  /** Configurações de escrita vindas do controlador único da sessão. */
  writeSettings?: WriteSessionSettings;
  flashcardId?: string;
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
  onToggleSpecial?: () => void;
  onCreateLearningNote?: () => void;
  learningNotePending?: boolean;
  rewriteSnapshotScope?: string;
  onCorrect: () => void;
  onIncorrect: () => void;
  onSkip?: () => void;
  onPrevious?: () => void;
  canGoPrevious?: boolean;
  layerCount?: number;
  layersVisitedCount?: number;
  onOpenLayers?: () => void;
  studyType?: string;
}

export function MixedSlotActivity(props: MixedSlotActivityProps) {
  // Knowledge has no pronunciation to practise: that slot becomes writing.
  if (EDITION_FEATURES.pronunciation && props.mode === "pronunciation" && studyKindOf(props.studyType) === "language") {
    return (
      <PronunciationStudyView
        front={props.front}
        back={props.back}
        imageUrlA={props.imageUrlA}
        imageUrlB={props.imageUrlB}
        onChangeImage={props.onChangeImage}
        wordHintsA={props.wordHintsA}
        mergedHintsA={props.mergedHintsA}
        mergedHintsB={props.mergedHintsB}
        langA={props.langA}
        langB={props.langB}
        labelA={props.labelA}
        labelB={props.labelB}
        isFavorite={props.isFavorite}
        isRedListed={props.isRedListed}
        onToggleFavorite={props.onToggleFavorite}
        onToggleRedList={props.onToggleRedList}
        isSpecial={props.isSpecial}
        onToggleSpecial={props.onToggleSpecial}
        onCreateLearningNote={props.onCreateLearningNote}
        learningNotePending={props.learningNotePending}
        onNext={props.onCorrect}
        onCorrect={props.onCorrect}
        onIncorrect={props.onIncorrect}
        onSkip={props.onSkip}
        onPrevious={props.onPrevious}
        canGoPrevious={props.canGoPrevious}
      />
    );
  }

  return (
    <WriteStudyView
      front={props.front}
      back={props.back}
      hint={props.hint}
      flashcardId={props.flashcardId}
      imageUrlA={props.imageUrlA}
      imageUrlB={props.imageUrlB}
      onChangeImage={props.onChangeImage}
      wordHintsA={props.wordHintsA}
      mergedHintsA={props.mergedHintsA}
      mergedHintsB={props.mergedHintsB}
      direction={props.direction}
      {...(props.writeSettings ?? DEFAULT_WRITE_SESSION_SETTINGS)}
      studyType={props.studyType}
      langA={props.langA}
      langB={props.langB}
      isFavorite={props.isFavorite}
      isRedListed={props.isRedListed}
      onToggleFavorite={props.onToggleFavorite}
      onToggleRedList={props.onToggleRedList}
      isSpecial={props.isSpecial}
      onToggleSpecial={props.onToggleSpecial}
      onCreateLearningNote={props.onCreateLearningNote}
      learningNotePending={props.learningNotePending}
      rewriteSnapshotScope={props.rewriteSnapshotScope}
      onCorrect={props.onCorrect}
      onIncorrect={props.onIncorrect}
      onSkip={props.onSkip ?? props.onIncorrect}
      onPrevious={props.onPrevious}
      canGoPrevious={props.canGoPrevious}
      layerCount={props.layerCount}
      layersVisitedCount={props.layersVisitedCount}
      onOpenLayers={props.onOpenLayers}
    />
  );
}
