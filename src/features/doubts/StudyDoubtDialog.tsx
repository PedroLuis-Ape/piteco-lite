import { useEffect, useRef, useState } from "react";
import { stripSemanticMarkup } from "@/lib/semanticText";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { createCardDoubt, DOUBT_KIND_LABEL, DOUBT_KINDS, MAX_DOUBT_NOTE_LENGTH, type DoubtKind } from "@/local/doubtRepository";

interface StudyDoubtDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card: { id: string; term: string; translation: string } | null;
}

/**
 * "I am not sure about this card." Quick on purpose: one tap on the kind is enough, and the note is optional.
 * It is a note ABOUT the card; it never changes it. Win+H dictates into the note, so it can be spoken instead of typed.
 */
export function StudyDoubtDialog({ open, onOpenChange, card }: StudyDoubtDialogProps) {
  const [kind, setKind] = useState<DoubtKind | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) { setKind(null); setNote(""); }
  }, [open, card?.id]);

  const save = async (chosen: DoubtKind | null = kind) => {
    if (!card || saving) return;
    const finalKind = chosen ?? "other";
    setSaving(true);
    try {
      await createCardDoubt({ flashcardId: card.id, kind: finalKind, note });
      toast.success("Dúvida anotada. Você a vê na aba Dúvidas.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui anotar a dúvida.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" onKeyDown={(event) => event.stopPropagation()} data-doubt-dialog="true">
        <DialogHeader>
          <DialogTitle>Anotar uma dúvida</DialogTitle>
          <DialogDescription className="truncate">
            {card ? `${stripSemanticMarkup(card.term)} → ${stripSemanticMarkup(card.translation)}` : "Este card"}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo da dúvida">
          {DOUBT_KINDS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={kind === option}
              onClick={() => { setKind(option); noteRef.current?.focus(); }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors",
                kind === option ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-muted/40 text-foreground hover:bg-muted",
              )}
            >
              {DOUBT_KIND_LABEL[option]}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <Textarea
            ref={noteRef}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); }
            }}
            maxLength={MAX_DOUBT_NOTE_LENGTH}
            rows={3}
            placeholder="O que te deixou em dúvida? (opcional)"
            aria-label="Anotação da dúvida"
          />
          <p className="text-xs text-muted-foreground">Para falar em vez de escrever: clique aqui e use Win + H. Ctrl + Enter salva.</p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !card} data-doubt-save="true">
            {saving ? "Salvando…" : "Anotar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
