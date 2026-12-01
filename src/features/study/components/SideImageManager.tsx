import { EDITION_FEATURES } from "@/editions/features";
import { useId, useState } from "react";
import { Image as ImageIcon, ImagePlus } from "lucide-react";
import { CardImageField } from "@/components/CardImageField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImageViewer } from "./GameImageViewer";

/** One side only: opening this control cannot expose the other face or another layer. */
function SideImageManagerImpl({ source, label, enabled = true, onSave, onOpenChange }: {
  source?: string | null;
  label: string;
  enabled?: boolean;
  onSave: (value: string | null) => Promise<void>;
  onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const [viewing, setViewing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edit = () => { onOpenChange?.(true); setViewing(false); setValue(source ?? ""); setError(null); setEditing(true); };
  const save = async () => {
    if (imageBusy) return;
    setSaving(true);
    try { await onSave(value.trim() || null); setEditing(false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não consegui salvar a imagem."); }
    finally { setSaving(false); }
  };

  return <>
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9" disabled={!enabled}
      aria-label={!enabled ? "Imagem disponível após revelar" : source ? "Ver imagem" : "Adicionar imagem"}
      title={!enabled ? "Imagem disponível após revelar" : source ? `Ver ${label}` : `Adicionar ${label}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); if (source) { onOpenChange?.(true); setViewing(true); } else edit(); }}>
      {source ? <ImageIcon className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />}
    </Button>
    {viewing && source && <ImageViewer images={[{ src: source, label }]} onClose={() => setViewing(false)} onManage={edit} />}
    <Dialog open={editing} onOpenChange={(open) => { if (!saving && !imageBusy) setEditing(open); }}>
      <DialogContent onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <DialogHeader><DialogTitle>Imagem: {label}</DialogTitle></DialogHeader>
        <CardImageField id={`study-image-${id}`} label={label} value={value} onChange={setValue} onBusyChange={setImageBusy} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" onClick={() => void save()} disabled={saving || imageBusy}>{saving ? "Salvando…" : "Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

export function SideImageManager(props: Parameters<typeof SideImageManagerImpl>[0]) {
  return EDITION_FEATURES.media ? <SideImageManagerImpl {...props} /> : null;
}
