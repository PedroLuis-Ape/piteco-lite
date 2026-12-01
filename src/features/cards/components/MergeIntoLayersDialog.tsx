import { useEffect, useMemo, useRef, useState } from "react";
import { SemanticText } from "@/features/study/components/SemanticText";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Layers, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { useQueryClient } from "@tanstack/react-query";
import {
  mergeIntoLayers,
} from "@/features/cards/lib/layeredCards";
import { suggestMainTitle } from "@/features/cards/lib/layeredImport";

export interface MergeCandidate {
  id: string;
  term: string;
  translation: string;
}

const MAX_MERGE_LAYERS = 50;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  candidates: MergeCandidate[];
  onMerged?: () => void;
}

/**
 * Modal that takes N selected cards and merges them as internal layers of a
 * new principal card. Pure UI — all DB work goes through `mergeIntoLayers`.
 */
export const MergeIntoLayersDialog = ({
  open,
  onOpenChange,
  listId,
  candidates,
  onMerged,
}: Props) => {
  const qc = useQueryClient();
  const [order, setOrder] = useState<MergeCandidate[]>([]);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const suggested = useMemo(
    () => suggestMainTitle(candidates.slice(0, MAX_MERGE_LAYERS).map((c) => c.term)),
    [candidates]
  );

  const trimmedCandidates = useMemo(
    () => candidates.slice(0, MAX_MERGE_LAYERS),
    [candidates]
  );
  const omittedCount = Math.max(0, candidates.length - trimmedCandidates.length);

  useEffect(() => {
    if (open) {
      setOrder(trimmedCandidates);
      setTitle(suggested);
    }
  }, [open, trimmedCandidates, suggested]);

  const move = (idx: number, delta: number) => {
    setOrder((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleConfirm = async () => {
    if (savingRef.current) return;
    if (order.length < 2) {
      toast.error("Selecione pelo menos 2 cards");
      return;
    }
    if (!title.trim()) {
      toast.error("Defina um título para o card principal");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const user = isDesktopLocalRuntime() ? { id: "local-admin" } : (await supabase.auth.getUser()).data.user;
      if (!user) {
        toast.error("Você precisa estar logado");
        return;
      }
      await mergeIntoLayers({
        listId,
        userId: user.id,
        cardIds: order.map((c) => c.id),
        title: title.trim(),
      });
      toast.success(`✅ ${order.length} cards mesclados em camadas`);
      qc.invalidateQueries({ queryKey: ["flashcards", listId] });
      qc.invalidateQueries({ queryKey: ["gameshub-list", listId] });
      qc.invalidateQueries({ queryKey: ["study-flashcards", listId] });
      try {
        const { removeOfflineList } = await import("@/lib/offlineStore");
        await removeOfflineList(listId, user.id).catch(() => {});
      } catch {
        // Offline cache is best-effort only.
      }
      onMerged?.();
      onOpenChange(false);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Erro ao mesclar cards");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90dvh,calc(100svh-1rem))] min-h-0 flex flex-col overflow-hidden ape-overlay-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            Mesclar em camadas
          </DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain py-2 ape-overlay-scroll">
          <div className="space-y-2">
            <Label htmlFor="merge-title">Título do card principal</Label>
            <Input
              id="merge-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: get"
            />
            {suggested && suggested !== title && (
              <button
                type="button"
                className="text-xs text-primary underline"
                onClick={() => setTitle(suggested)}
              >
                Usar sugestão: {suggested}
              </button>
            )}
          </div>

          <div className="space-y-2">
            <Label>Ordem das camadas ({order.length})</Label>
            {omittedCount > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Para estabilidade, mescle no máximo {MAX_MERGE_LAYERS} cards por vez.
                {" "}{omittedCount} card(s) foram omitidos.
              </p>
            )}
            <ul className="space-y-1.5">
              {order.map((c, idx) => (
                <li
                  key={c.id}
                  className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-2"
                >
                  <span className="text-xs text-muted-foreground w-8 shrink-0">
                    Cam. {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate"><SemanticText text={c.term} /></p>
                    <p className="text-xs text-muted-foreground truncate">
                      <SemanticText text={c.translation} />
                    </p>
                  </div>
                  <div className="flex flex-col">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11 touch-manipulation"
                      onClick={() => move(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Mover camada para cima"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11 touch-manipulation"
                      onClick={() => move(idx, 1)}
                      disabled={idx === order.length - 1}
                      aria-label="Mover camada para baixo"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Cada card selecionado vira uma camada interna. Você pode separar
              novamente depois.
            </p>
          </div>
        </div>

        <DialogFooter className="sticky bottom-0 border-t bg-background pt-2 pb-[max(.75rem,env(safe-area-inset-bottom,0px))]">
          <Button variant="outline" className="min-h-11 touch-manipulation" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button className="min-h-11 touch-manipulation" onClick={handleConfirm} disabled={saving || order.length < 2}>
            {saving ? "Mesclando..." : `Mesclar ${order.length} cards`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
