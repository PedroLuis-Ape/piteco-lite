import { EDITION_FEATURES } from "@/editions/features";
import { GameImageButton } from "./GameImageViewer";
import { SideImageManager } from "./SideImageManager";

/** Shared list-level image control; the parent decides whether the reference is safe to expose now. */
export function ListStudyImageControl({ source, enabled = true, onSave }: {
  source?: string | null;
  enabled?: boolean;
  onSave?: (value: string | null) => Promise<void>;
}) {
  if (!EDITION_FEATURES.media) return null;
  if (onSave) return <SideImageManager source={source} enabled={enabled} label="Imagem da lista" onSave={onSave} />;
  return <GameImageButton images={enabled && source ? [{ src: source, label: "Imagem da lista" }] : []} />;
}
