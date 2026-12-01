import { useEffect, useState } from "react";
import { StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { LayerAttemptSnapshot } from "@/features/study/lib/studyLayerAttemptTracking";

interface LearningNoteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cardText?: string | null;
  listTitle?: string | null;
  mode: string;
  layerSnapshot?: LayerAttemptSnapshot | null;
  saving?: boolean;
  onSave: (content: string) => void;
}

export function LearningNoteSheet({
  open,
  onOpenChange,
  cardText,
  listTitle,
  mode,
  layerSnapshot,
  saving = false,
  onSave,
}: LearningNoteSheetProps) {
  const [content, setContent] = useState("");

  useEffect(() => {
    if (open) setContent("");
  }, [open]);

  const handleSave = () => {
    if (!content.trim() || saving) return;
    onSave(content);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[min(88dvh,720px)] rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-xl sm:rounded-2xl sm:pb-6"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <SheetHeader className="text-left">
          <SheetTitle className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-primary" />
            Anotar este card
          </SheetTitle>
          <SheetDescription>
            Esta anotação fica privada e vinculada ao card atual. Você pode criar várias sem substituir as anteriores.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-4">
          <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <div className="truncate font-medium text-foreground">{cardText || "Card atual"}</div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {listTitle && <span>Lista: {listTitle}</span>}
              <span>Modo: {mode}</span>
              {layerSnapshot && (
                <span>
                  Camada {layerSnapshot.current_layer_index + 1}/{layerSnapshot.total_layers} · jogadas {layerSnapshot.played_layers_count}/{layerSnapshot.total_layers}
                </span>
              )}
            </div>
          </div>

          <Textarea
            autoFocus
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="O que você quer lembrar sobre este card?"
            className="min-h-32 resize-y"
            onKeyDown={(event) => event.stopPropagation()}
          />

          <Button type="button" className="w-full" disabled={!content.trim() || saving} onClick={handleSave}>
            {saving ? "Salvando..." : "Salvar anotação"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
