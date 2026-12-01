import { cardImages, GameImageButton } from "./GameImageViewer";
import { EDITION_FEATURES } from "@/editions/features";
import { SideImageManager } from "./SideImageManager";
import { ListStudyImageControl } from "./ListStudyImageControl";
import { useStudyListImage } from "./StudyListImageContext";

export interface PracticeImageControlsProps {
  promptSrc?: string | null;
  answerSrc?: string | null;
  promptLabel: string;
  answerLabel: string;
  promptSide: "A" | "B";
  answered: boolean;
  beforeAnswer: boolean;
  onChangeImage?: (side: "A" | "B", value: string | null) => Promise<void>;
}

/** The answer-side manager does not exist in the tree before the learner answers. */
function PracticeImageControlsImpl(props: PracticeImageControlsProps) {
  const { onChangeImage, promptSide, answered, beforeAnswer } = props;
  const visible = answered || beforeAnswer;
  const listImage = useStudyListImage();
  const listImageControl = listImage ? <ListStudyImageControl
    source={visible ? listImage.source : null}
    enabled={visible || !listImage.source}
    onSave={listImage.onSave}
  /> : null;
  if (!onChangeImage) return <><GameImageButton images={cardImages(props)} />{listImageControl}</>;
  return <>
    <SideImageManager source={visible ? props.promptSrc : null} enabled={visible || !props.promptSrc} label={props.promptLabel} onSave={(value) => onChangeImage(promptSide, value)} />
    {answered && <SideImageManager source={props.answerSrc} label={props.answerLabel} onSave={(value) => onChangeImage(promptSide === "A" ? "B" : "A", value)} />}
    {listImageControl}
  </>;
}

/** Card and list images are not part of the Lite edition. */
export function PracticeImageControls(props: PracticeImageControlsProps) {
  return EDITION_FEATURES.media ? <PracticeImageControlsImpl {...props} /> : null;
}
