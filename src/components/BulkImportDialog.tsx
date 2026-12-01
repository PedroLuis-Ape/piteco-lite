import { ContentIngestDialog } from "@/features/smart-import/ContentIngestDialog";

interface BulkImportDialogProps {
  collectionId: string;
  existingCards: { term: string; translation: string }[];
  existingGlossary?: { original_text: string; translated_text: string }[];
  onImported: () => void;
  labelA?: string;
  labelB?: string;
  langA?: string;
  langB?: string;
  /** Opened by a menu instead of its own button: each new value opens it. Null keeps the button. */
  openFromMenu?: number | null;
}

export const BulkImportDialog = ({
  collectionId,
  existingCards,
  onImported,
  labelA,
  labelB,
  langA,
  langB,
  openFromMenu = null,
}: BulkImportDialogProps) => (
  <ContentIngestDialog
    listId={collectionId}
    existingCards={existingCards}
    onImported={onImported}
    labelA={labelA}
    labelB={labelB}
    langA={langA}
    langB={langB}
    openFromMenu={openFromMenu}
  />
);
