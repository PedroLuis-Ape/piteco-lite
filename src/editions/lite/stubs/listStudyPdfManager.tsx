/**
 * Lite replacement for src/features/library/ListStudyPdfManager.tsx: the Lite has no PDFs attached to lists
 * (spec 3.3), so the PDF reader and pdf.js never enter its package. Same exports; each renders nothing.
 */
export function ListStudyPdfManager(_props: { listId: string; listTitle: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return null;
}

export function ListStudyPdfLinks(_props: { listId: string | null | undefined; className?: string }) {
  return null;
}

export function ListStudyPdfPracticeButton(_props: { listId: string | null | undefined }) {
  return null;
}
