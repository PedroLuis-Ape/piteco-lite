/**
 * The Lite's simple personal note on a card (spec 3.3): view, create, edit and delete, saved in the local database
 * (flashcards.note_text). No account, no cloud, no APE Note. Opening or closing it never touches the practice.
 */
import { useEffect, useState } from "react";
import { StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { openLocalDatabase } from "@/local/database";
import { updateLocalFlashcard } from "@/local/libraryRepository";
import { LITE_OWNER_ID } from "../liteLibrary";

const MAX_NOTE = 4000;

export interface LiteCardNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cardId: string | null | undefined;
  cardText?: string | null;
  onSaved?: (note: string | null) => void;
}

export default function LiteCardNoteDialog({ open, onOpenChange, cardId, cardText, onSaved }: LiteCardNoteDialogProps) {
  const [text, setText] = useState("");
  const [original, setOriginal] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !cardId) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const rows = await (await openLocalDatabase()).select<{ note_text: string | null }[]>(
          "SELECT note_text FROM flashcards WHERE id = $1 AND owner_id = $2 LIMIT 1",
          [cardId, LITE_OWNER_ID],
        );
        const value = rows[0]?.note_text ?? "";
        if (!cancelled) {
          setText(value);
          setOriginal(value);
        }
      } catch {
        if (!cancelled) toast.error("Não deu para abrir a anotação deste card.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cardId, open]);

  const save = async (value: string) => {
    if (!cardId) return;
    setSaving(true);
    try {
      const clean = value.trim().slice(0, MAX_NOTE);
      await updateLocalFlashcard(LITE_OWNER_ID, cardId, { note_text: clean || null });
      onSaved?.(clean || null);
      toast.success(clean ? "Anotação salva neste card." : "Anotação apagada.");
      onOpenChange(false);
    } catch {
      toast.error("Não deu para salvar a anotação. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <StickyNote className="h-5 w-5 text-primary" aria-hidden="true" />
            Minha anotação
          </DialogTitle>
          <DialogDescription className="line-clamp-2 break-words">
            {cardText ? `Card: ${cardText}` : "Uma anotação sua, só neste aparelho."}
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={loading ? "Carregando…" : "Escreva uma dica, um exemplo ou o que quiser lembrar."}
          disabled={loading || saving}
          maxLength={MAX_NOTE}
          rows={5}
          aria-label="Texto da anotação"
          onKeyDown={(event) => event.stopPropagation()}
        />
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {original ? (
            <Button variant="ghost" className="min-h-[44px] text-destructive" disabled={saving} onClick={() => void save("")}>
              Apagar anotação
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-[44px]" onClick={() => onOpenChange(false)} disabled={saving}>
              Fechar
            </Button>
            <Button className="min-h-[44px]" onClick={() => void save(text)} disabled={saving || loading || text.trim() === original.trim()}>
              Salvar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
