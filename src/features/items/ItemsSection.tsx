import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, ImagePlus, ListChecks, Pencil, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CardImageField } from "@/components/CardImageField";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLibraryChangeRevision } from "@/hooks/useLibraryChangeRevision";
import { itemReviewStats, listStudyItems, restoreStudyItem, setStudyItemImage, trashStudyItem, type StoredItem } from "@/local/itemRepository";
import { ItemsImportDialog } from "./ItemsImportDialog";
import { RuleEditorDialog } from "./RuleEditorDialog";

/**
 * The study items (rules with many sentences) of a list. Shown when the list has any, or when the person asks for it:
 * most lists are flashcards and need none of this.
 */
export function ItemsSection({ listId, requested, canEdit }: { listId: string; requested: boolean; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const revision = useLibraryChangeRevision();
  const [importing, setImporting] = useState(false);
  const [showTrashed, setShowTrashed] = useState(false);
  const [picturing, setPicturing] = useState<StoredItem | null>(null);
  const [picture, setPicture] = useState("");
  const [savingPicture, setSavingPicture] = useState(false);
  // The rule open in the editor: "new" for a rule being written, an item to edit, or null when closed.
  const [editing, setEditing] = useState<StoredItem | "new" | null>(null);

  const { data } = useQuery({
    queryKey: ["study-items", listId, showTrashed, revision],
    queryFn: async () => {
      const items = await listStudyItems(listId, { includeDeleted: showTrashed });
      return { items, stats: await itemReviewStats(items.map((item) => item.id)) };
    },
  });
  const items = data?.items ?? [];
  const live = items.filter((item) => !item.deletedAt);
  const trashed = items.filter((item) => item.deletedAt);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["study-items", listId] });

  if (live.length === 0 && trashed.length === 0 && !requested && !importing && !editing) return null;

  const change = async (work: () => Promise<void>, message: string) => {
    try { await work(); toast.success(message); await refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : "Não consegui fazer isso."); }
  };

  const openPicture = (item: StoredItem) => { setPicturing(item); setPicture(item.imagem ?? ""); };
  const savePicture = async () => {
    if (!picturing) return;
    setSavingPicture(true);
    try {
      await setStudyItemImage(picturing.id, picture || null);
      toast.success(picture ? "Imagem salva na regra." : "Imagem tirada da regra.");
      setPicturing(null);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui salvar a imagem.");
    } finally {
      setSavingPicture(false);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Itens de estudo" data-items-section="true">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span data-chip="leaf" className="flex h-5 w-5 items-center justify-center" aria-hidden="true"><ListChecks className="h-4 w-4" /></span>
          <h2 className="font-bold">Regras desta lista</h2>
          <span className="text-sm text-muted-foreground">{live.length} {live.length === 1 ? "regra" : "regras"}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit ? <Button type="button" size="sm" className="min-h-11 w-auto gap-1.5" onClick={() => setEditing("new")} data-new-rule="true"><Plus className="h-4 w-4" />Nova regra</Button> : null}
          {canEdit ? <Button type="button" variant="outline" size="sm" className="min-h-11 w-auto gap-1.5" onClick={() => setImporting(true)}><Upload className="h-4 w-4" />Importar regras</Button> : null}
        </div>
      </div>
      {live.length > 0 ? (
        <p className="text-sm text-muted-foreground">Para estudar, use “Estudar” no alto da página: você escolhe entre ler as regras, praticar com frases ou revisar os cards.</p>
      ) : null}

      {live.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma regra ainda. Escreva uma em “Nova regra”, ou importe um arquivo feito pela sua IA: ela escreve a regra, a ficha e várias frases para treinar.</p> : (
        <ul className="divide-y">
          {live.map((item) => {
            const lacuna = item.variations.filter((variation) => variation.exercise === "lacuna").length;
            const stats = data?.stats.get(item.id);
            return (
              <li key={item.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold leading-snug">{item.regra}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.variations.length} {item.variations.length === 1 ? "frase" : "frases"} ({lacuna} de lacuna, {item.variations.length - lacuna} de correção)
                    {stats ? ` · acertou ${stats.correct} de ${stats.answers}` : ""}
                  </p>
                </div>
                {canEdit ? (
                  <div className="-ml-3 flex shrink-0 items-center gap-1 sm:ml-0">
                    <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label={`Editar a regra ${item.regra}`} title="Editar a regra, a ficha e as frases" onClick={() => setEditing(item)} data-edit-rule="true"><Pencil className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className={item.imagem ? "h-11 w-11 text-sky-700 dark:text-sky-400" : "h-11 w-11 text-muted-foreground"} aria-label={item.imagem ? `Trocar a imagem da regra ${item.regra}` : `Pôr imagem na regra ${item.regra}`} title={item.imagem ? "Trocar a imagem" : "Pôr imagem"} onClick={() => openPicture(item)} data-item-image={item.imagem ? "yes" : "no"}>
                      {item.imagem ? <ImageIcon className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />}
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-destructive" aria-label={`Apagar o item ${item.regra}`} title="Mandar para a lixeira" onClick={() => void change(() => trashStudyItem(item.id), "Item na lixeira.")}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {trashed.length > 0 || showTrashed ? (
        <div className="space-y-1 border-t pt-2">
          <button type="button" className="min-h-11 text-sm text-muted-foreground underline" onClick={() => setShowTrashed((value) => !value)}>{showTrashed ? "Esconder itens apagados" : "Ver itens apagados"}</button>
          {showTrashed ? trashed.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="truncate">{item.regra}</span>
              <Button type="button" variant="ghost" size="sm" className="min-h-11 w-auto gap-1" onClick={() => void change(() => restoreStudyItem(item.id), "Item restaurado.")}><RotateCcw className="h-3.5 w-3.5" />Restaurar</Button>
            </div>
          )) : null}
        </div>
      ) : null}

      <Dialog open={picturing !== null} onOpenChange={(open) => { if (!open) setPicturing(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Imagem da regra</DialogTitle>
            <DialogDescription className="break-words">{picturing?.regra}</DialogDescription>
          </DialogHeader>
          <CardImageField id="item-image" label="Imagem (aparece no botão “Imagem” dos exercícios e da leitura)" value={picture} onChange={setPicture} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setPicturing(null)} disabled={savingPicture}>Cancelar</Button>
            <Button type="button" onClick={() => void savePicture()} disabled={savingPicture || picture === (picturing?.imagem ?? "")}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RuleEditorDialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }} listId={listId} item={editing === "new" ? null : editing} onSaved={() => { void refresh(); void queryClient.invalidateQueries({ queryKey: ["flashcards", listId] }); }} />

      <ItemsImportDialog open={importing} onOpenChange={setImporting} listId={listId} onImported={() => void refresh()} />
    </section>
  );
}
