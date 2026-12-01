/**
 * While playing the Reforço de Vocabulário collection: what to do with the word of the card on screen. The owner
 * decides when a word has been studied enough (the owner, 26/11/2026); nothing leaves the practice by itself.
 * Removing from the reinforcement never touches the card the word came from, nor the glossary.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eye, EyeOff, Layers, NotebookPen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import {
  readLocalReinforcementNote, readLocalReinforcementOrigin, removeLocalReinforcement, restoreLocalReinforcement,
  saveLocalReinforcementNote, setLocalWordStatus,
} from "@/local/reinforcementRepository";

export function WordCollectionControls({ owner, cardId }: { owner: string; cardId: string }) {
  const cache = useQueryClient();
  const [noteOpen, setNoteOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [note, setNote] = useState("");
  // The word taken out in this session: its cards stay on screen until the session ends, so it can come straight back.
  const [outPoint, setOutPoint] = useState<string | null>(null);
  const origin = useQuery({
    queryKey: ["word-collection-origin", owner, cardId],
    queryFn: () => readLocalReinforcementOrigin(owner, cardId),
  });
  const pointId = origin.data?.point_id ?? null;
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["reinforcement-words"] });
    void cache.invalidateQueries({ queryKey: ["word-collection"] });
    void cache.invalidateQueries({ queryKey: ["home-data"] });
  };
  const fail = (error: unknown) => toast.error(error instanceof Error ? error.message : "Não consegui fazer isso agora.");

  if (!pointId) return null;
  const out = outPoint === pointId;
  const backToPractice = async () => {
    try {
      await setLocalWordStatus(owner, pointId, "active");
      setOutPoint(null);
      refresh();
      toast.success("De volta à prática");
    } catch (error) { fail(error); }
  };
  const leavePractice = async () => {
    try {
      await setLocalWordStatus(owner, pointId, "inactive");
      setOutPoint(pointId);
      refresh();
      toast.success("Fora da prática a partir da próxima sessão. Volta por aqui ou pela Central de Reforço, em Inativos.", {
        duration: 7000,
        action: { label: "Desfazer", onClick: () => void backToPractice() },
      });
    } catch (error) { fail(error); }
  };
  const remove = async () => {
    setConfirmRemove(false);
    try {
      await removeLocalReinforcement(owner, pointId, "word_reinforcement");
      refresh();
      toast.success("Excluída do reforço. O card de onde a palavra veio continua igual.", {
        duration: 7000,
        action: { label: "Desfazer", onClick: () => void restoreLocalReinforcement(owner, pointId, "word_reinforcement").then(refresh) },
      });
    } catch (error) { fail(error); }
  };
  const openNote = async () => {
    setNote(await readLocalReinforcementNote(owner, pointId));
    setNoteOpen(true);
  };
  const saveNote = async () => {
    try {
      await saveLocalReinforcementNote(owner, pointId, note);
      refresh();
      setNoteOpen(false);
      toast.success("Anotação salva");
    } catch (error) { fail(error); }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" className="min-h-11 w-full max-w-[22rem] gap-2 rounded-xl px-4" data-word-collection-controls="true"
            data-doom-scroll-drag-through="true" onPointerDown={(event) => event.stopPropagation()}>
            <Layers className="h-4 w-4" />Esta palavra no reforço
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-64">
          <DropdownMenuItem className="min-h-11" onSelect={() => toast.success("Continua na prática")}><Check className="mr-2 h-4 w-4" />Manter no reforço</DropdownMenuItem>
          {out ? (
            <DropdownMenuItem className="min-h-11" onSelect={() => void backToPractice()}><Eye className="mr-2 h-4 w-4" />Voltar para a prática</DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="min-h-11" onSelect={() => void leavePractice()}><EyeOff className="mr-2 h-4 w-4" />Retirar da prática por enquanto</DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-11" onSelect={() => void openNote()}><NotebookPen className="mr-2 h-4 w-4" />Anotação</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={() => setConfirmRemove(true)}><Trash2 className="mr-2 h-4 w-4" />Excluir do reforço</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir esta palavra do reforço?</DialogTitle>
            <DialogDescription>Os cards dela saem da coleção de reforço. O card de onde ela veio, o glossário e as suas listas não mudam.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => setConfirmRemove(false)}>Manter</Button>
            <Button variant="destructive" className="min-h-11" onClick={() => void remove()}>Excluir do reforço</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anotação da palavra</DialogTitle>
            <DialogDescription>Só para você. Vazio apaga.</DialogDescription>
          </DialogHeader>
          <Textarea value={note} rows={4} maxLength={4000} onChange={(event) => setNote(event.target.value)} />
          <DialogFooter><Button className="min-h-11" onClick={() => void saveNote()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
