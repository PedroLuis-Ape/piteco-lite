import { useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { Download, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cardImageFromFile, isEmbeddedImage } from "@/lib/cardImage";
import { isLocalAppRuntime } from "@/local/runtime";
import { putStudyImage } from "@/local/imageFileStore";
import { formatStudyImageReference, parseStudyImageReference } from "@/local/studyImageReference";
import { useStudyImageSource } from "@/features/study/hooks/useStudyImageSource";
import { invoke } from "@tauri-apps/api/core";
import type { StoredStudyImage } from "@/local/imageFileStore";

interface CardImageFieldProps {
  id: string;
  label: string;
  /** A link, or a picture kept inside the card (data URL). Empty for none. */
  value: string;
  onChange: (value: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

/** Sends a picture from the computer (button, drag or paste) or takes a link. The result goes in the card as it is. */
export function CardImageField({ id, label, value, onChange, onBusyChange }: CardImageFieldProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const taking = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nativeReference = parseStudyImageReference(value);
  const preview = useStudyImageSource(value);
  const embedded = isEmbeddedImage(value) || !!nativeReference;

  const take = async (file: File | null | undefined) => {
    if (!file || taking.current) return;
    taking.current = true;
    onBusyChange?.(true);
    setBusy(true);
    setError(null);
    try {
      const result = isLocalAppRuntime()
        ? formatStudyImageReference(await putStudyImage(file))
        : await cardImageFromFile(file);
      onChange(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não consegui usar essa imagem.");
    } finally {
      taking.current = false;
      setBusy(false);
      onBusyChange?.(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const importUrl = async () => {
    if (!value.trim() || busy || taking.current) return;
    taking.current = true;
    onBusyChange?.(true);
    setBusy(true);
    setError(null);
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Use uma URL HTTPS pública.");
      const stored = await invoke<StoredStudyImage>("image_import_url", { url: url.toString() });
      onChange(formatStudyImageReference(stored));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não consegui importar essa imagem.");
    } finally {
      taking.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(event.clipboardData.files);
    const file = files.find((item) => item.type.startsWith("image/")) ?? files.find((item) => !item.type);
    if (!file) return;
    event.preventDefault();
    void take(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    const files = Array.from(event.dataTransfer.files);
    const file = files.find((item) => item.type.startsWith("image/")) ?? files.find((item) => !item.type);
    if (!file) return;
    event.preventDefault();
    void take(file);
  };

  return (
    <div className="space-y-1" onPaste={onPaste} onDrop={onDrop} onDragOver={(event) => event.preventDefault()} data-card-image-field={id}>
      <Label htmlFor={id} className="text-xs">{label}</Label>
      {value ? (
        <div className="flex items-center gap-3 rounded-md border bg-background p-2">
          {preview.url ? <img src={preview.url} alt="" className="h-16 w-16 shrink-0 rounded object-cover" referrerPolicy="no-referrer" /> : <div className="h-16 w-16 shrink-0 rounded bg-muted" aria-label={preview.failed ? "Imagem indisponível" : "Carregando imagem"} />}
          <div className="min-w-0 flex-1 text-xs text-muted-foreground">
            {embedded ? "Imagem do computador" : <span className="block truncate">{value}</span>}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={busy}>Trocar</Button>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => onChange("")} disabled={busy} aria-label={`Remover ${label}`}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Button type="button" variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => fileInput.current?.click()} disabled={busy}>
            <ImagePlus className="h-4 w-4" />
            {busy ? "Preparando a imagem…" : "Enviar imagem do computador"}
          </Button>
        </div>
      )}
      {!embedded && <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="ou cole um link (https://…) ou uma imagem copiada"
        className="bg-background text-sm"
        type="url"
        disabled={busy}
      />}
      {!embedded && isLocalAppRuntime() && value.trim() ? (
        <Button type="button" variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => void importUrl()} disabled={busy || value.trim().length > 4096}>
          <Download className="h-4 w-4" />{busy ? "Importando para a biblioteca…" : "Importar para a biblioteca (offline)"}
        </Button>
      ) : null}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
        className="hidden"
        onChange={(event) => void take(event.target.files?.[0])}
        data-testid={`${id}-file`}
      />
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}
