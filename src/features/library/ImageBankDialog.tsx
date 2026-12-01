import { classifyImageAspect, imageFormat, type ImageFormatClass } from "@/lib/imageFormats";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, ImagePlus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SideImageManager } from "@/features/study/components/SideImageManager";
import { ImageViewer } from "@/features/study/components/GameImageViewer";
import { useStudyImageSource } from "@/features/study/hooks/useStudyImageSource";
import { useListStudyImage } from "@/features/study/hooks/useListStudyImage";
import { countImageReferenceUsages, readImageBank, readImageBankAll, searchImageBankTargets, setImageBankAssociation, unlinkImageAssociation, type ImageAssociation, type ImageAssociationKind, type ImageBankScope, type ImageBankTarget } from "@/local/imageBankRepository";
import { isLocalAppRuntime } from "@/local/runtime";
import { CardImageField } from "@/components/CardImageField";

const PAGE_SIZE = 30;
const labelFor = (entry: ImageAssociation) => entry.kind === "list-global" ? "Global · lista" : entry.kind === "advanced-rule" ? "Estudo Avançado · regra" : `Individual · lado ${entry.slot}${entry.layerIndex === null ? "" : ` · camada ${Number(entry.layerIndex) + 1}`}`;
const simpleEntry = (entry: ImageBankTarget): Pick<ImageAssociation, "kind" | "entityId" | "slot"> => ({ kind: entry.kind === "advanced-rule" ? "advanced-rule" : "card", entityId: entry.id, slot: entry.slot });

function GlobalListControl({ list }: { list: { id: string; title: string; folderTitle: string; studyImageRef: string | null } }) {
  const { image, onSave } = useListStudyImage(list.id);
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3 py-2">
      <div className="min-w-0"><p className="truncate text-sm font-medium">Imagem global · {list.title}</p><p className="text-xs text-muted-foreground">Compartilhada por Flashcards e Estudo Avançado.</p></div>
      <SideImageManager source={image ?? list.studyImageRef} label={`Imagem global da lista ${list.title}`} onSave={onSave} />
    </div>
  );
}

function LazyImage({ entry, onOpen }: { entry: ImageAssociation; onOpen: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([observed]) => {
      if (observed.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "120px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const preview = useStudyImageSource(visible ? entry.reference : null);
  const [format, setFormat] = useState<ImageFormatClass | null>(null);
  // The official format of each picture at a glance (shared/image-formats.json); other proportions stay accepted.
  const badge = format === null ? null : format === "other" ? "outra" : imageFormat(format).ratio;
  return <div ref={host} className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg bg-muted/50">
    {preview.url ? <button type="button" className="h-full w-full" onClick={onOpen} aria-label={`Ampliar ${entry.label}`}><img src={preview.url} alt="" className="h-full w-full object-contain" loading="lazy" onLoad={(event) => setFormat(classifyImageAspect(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight))} /></button>
      : <div className="flex flex-col items-center gap-1 text-muted-foreground"><ImageIcon className="h-7 w-7" /><span className="text-xs">{preview.failed ? "Arquivo indisponível" : "Carregando prévia"}</span></div>}
    {badge ? <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-md bg-background/85 px-1.5 py-0.5 text-[0.7rem] font-semibold tabular-nums text-foreground shadow-sm" data-image-format-badge={format}>{badge}</span> : null}
  </div>;
}

function AddAssociation({ scope, includeSubfolders, onDone }: { scope: ImageBankScope; includeSubfolders: boolean; onDone: () => void }) {
  const [search, setSearch] = useState("");
  const [targetKey, setTargetKey] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["image-bank-targets", scope, includeSubfolders, search],
    queryFn: () => searchImageBankTargets(scope, { includeSubfolders, search, limit: 60 }),
  });
  const targets = query.data ?? [];
  const selected = targets.find((entry) => `${entry.kind}:${entry.id}:${entry.slot}` === targetKey);
  const save = async () => {
    if (!selected || !value.trim()) return;
    setBusy(true); setError(null);
    try {
      await setImageBankAssociation(simpleEntry(selected), value.trim());
      toast.success("Imagem associada ao conteúdo.");
      onDone();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Não consegui associar a imagem."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-3 rounded-xl border p-3">
    <div><p className="text-sm font-semibold">Adicionar imagem individual</p><p className="text-xs text-muted-foreground">Escolha um card, uma camada ou uma regra deste escopo.</p></div>
    <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar conteúdo" aria-label="Buscar card ou regra" />
    <select className="min-h-10 w-full rounded-md border bg-background px-3 text-sm" value={targetKey} onChange={(event) => { setTargetKey(event.target.value); setValue(""); }} aria-label="Conteúdo que receberá a imagem">
      <option value="">Selecione um conteúdo e lado</option>
      {targets.map((target) => <option key={`${target.kind}:${target.id}:${target.slot}`} value={`${target.kind}:${target.id}:${target.slot}`}>{target.label} · {target.slot === "rule" ? "regra" : `lado ${target.slot}`}</option>)}
    </select>
    {selected && <>
      <CardImageField id="image-bank-add-file" label="Arquivo, URL HTTPS, área de transferência ou arraste uma imagem" value={value} onChange={setValue} onBusyChange={setBusy} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" size="sm" onClick={() => void save()} disabled={busy || !value.trim()}><ImagePlus className="mr-2 h-4 w-4" />Associar imagem</Button>
    </>}
  </div>;
}

export function ImageBankDialog({ open, onOpenChange, scope, title }: { open: boolean; onOpenChange: (open: boolean) => void; scope: ImageBankScope; title: string }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "global" | "individual">("all");
  const [includeSubfolders, setIncludeSubfolders] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [removeRows, setRemoveRows] = useState<ImageAssociation[] | null>(null);
  const [removeInfo, setRemoveInfo] = useState<{ files: number; outside: number } | null>(null);
  const [viewing, setViewing] = useState<ImageAssociation | null>(null);
  const [adding, setAdding] = useState(false);
  const [globalListId, setGlobalListId] = useState("");
  const enabled = isLocalAppRuntime() && open;
  const key = ["image-bank", scope, includeSubfolders, search, filter, offset] as const;
  const query = useQuery({ queryKey: key, queryFn: () => readImageBank(scope, { includeSubfolders, search, kind: filter, offset, limit: PAGE_SIZE }), enabled });
  const snapshot = query.data;
  const visibleRows = snapshot?.associations ?? [];
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every((entry) => selected.has(entry.key));
  const listChoices = snapshot?.lists ?? [];
  const globalList = listChoices.find((list) => list.id === globalListId) ?? listChoices[0];
  const pageCount = Math.max(1, Math.ceil((snapshot?.total ?? 0) / PAGE_SIZE));
  const page = Math.floor(offset / PAGE_SIZE) + 1;

  useEffect(() => { setOffset(0); setSelected(new Set()); }, [scope.kind, scope.id, includeSubfolders, search, filter]);
  useEffect(() => { if (listChoices.length && !listChoices.some((list) => list.id === globalListId)) setGlobalListId(listChoices[0].id); }, [listChoices, globalListId]);

  const prepareRemoval = async (rows: ImageAssociation[]) => {
    if (!rows.length) return;
    const usage = await countImageReferenceUsages(rows.map((row) => row.reference));
    const selectedUses = new Map<string, number>();
    rows.forEach((row) => selectedUses.set(row.reference, (selectedUses.get(row.reference) ?? 0) + 1));
    const outside = [...selectedUses].reduce((sum, [reference, count]) => sum + Math.max(0, (usage.get(reference) ?? count) - count), 0);
    setRemoveInfo({ files: new Set(rows.map((row) => row.sha256 ?? row.reference)).size, outside });
    setRemoveRows(rows);
  };

  const remove = async () => {
    if (!removeRows) return;
    try {
      for (const row of removeRows) await unlinkImageAssociation(row);
      toast.success(`${removeRows.length} associação(ões) removida(s). Os arquivos permanecem protegidos enquanto houver referência.`);
      setSelected(new Set());
      await queryClient.invalidateQueries({ queryKey: ["image-bank"] });
    } catch (failure) { toast.error(failure instanceof Error ? failure.message : "Não consegui remover as associações."); }
    finally { setRemoveRows(null); setRemoveInfo(null); }
  };

  const reload = () => { void queryClient.invalidateQueries({ queryKey: ["image-bank"] }); setAdding(false); };

  return <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(92dvh,calc(100svh-1rem))] min-h-0 max-w-5xl flex-col overflow-hidden p-0" aria-label={`Banco de imagens ${title}`}>
        <div className="border-b px-5 py-4 pr-12 sm:px-6">
          <DialogHeader><DialogTitle>Banco de imagens · {title}</DialogTitle><DialogDescription>Associações globais e individuais desta biblioteca, usando os arquivos locais já sincronizados.</DialogDescription></DialogHeader>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {scope.kind === "folder" && <label className="flex items-center gap-2 text-sm"><Checkbox checked={includeSubfolders} onCheckedChange={(value) => setIncludeSubfolders(value === true)} />Incluir subpastas</label>}
          {listChoices.length > 0 && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            {scope.kind === "folder" && <select className="min-h-10 rounded-md border bg-background px-3 text-sm" value={globalList?.id ?? ""} onChange={(event) => setGlobalListId(event.target.value)} aria-label="Lista para imagem global">
              {listChoices.map((list) => <option value={list.id} key={list.id}>{list.title}</option>)}
            </select>}
            {globalList && <GlobalListControl list={globalList} />}
          </div>}
          <AddAssociation scope={scope} includeSubfolders={includeSubfolders} onDone={reload} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar imagem ou conteúdo" aria-label="Buscar no banco de imagens" /></div>
            <select className="min-h-10 rounded-md border bg-background px-3 text-sm" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} aria-label="Filtrar tipo de imagem">
              <option value="all">Todas</option><option value="global">Globais</option><option value="individual">Individuais</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSelected(allVisibleSelected ? new Set() : new Set(visibleRows.map((row) => row.key)))} disabled={!visibleRows.length}>{allVisibleSelected ? "Desmarcar página" : "Selecionar página"}</Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => void prepareRemoval(visibleRows.filter((row) => selected.has(row.key)))} disabled={!selected.size}><Trash2 className="mr-2 h-4 w-4" />Remover selecionadas ({selected.size})</Button>
            <Button type="button" size="sm" variant="ghost" onClick={async () => { const all = await readImageBankAll(scope, includeSubfolders); const filtered = all.filter((row) => (filter === "all" || (filter === "global" ? row.kind === "list-global" : row.kind !== "list-global")) && (!search.trim() || `${row.label} ${row.listTitle} ${row.folderTitle}`.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")))); await prepareRemoval(filtered); }} disabled={!snapshot?.total}>Limpar escopo atual</Button>
          </div>
          {query.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Carregando imagens…</p> : null}
          {visibleRows.length === 0 && !query.isLoading ? <div className="rounded-xl border border-dashed px-4 py-10 text-center"><ImageIcon className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-2 font-medium">Nenhuma imagem associada neste escopo</p><p className="text-sm text-muted-foreground">A imagem global pertence à lista; individuais ficam ligadas aos lados, camadas e regras.</p></div> : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleRows.map((entry) => <article key={entry.key} className="min-w-0 rounded-xl border bg-card p-3">
              <div className="flex items-start gap-2"><Checkbox checked={selected.has(entry.key)} onCheckedChange={(checked) => setSelected((current) => { const next = new Set(current); if (checked) next.add(entry.key); else next.delete(entry.key); return next; })} aria-label={`Selecionar ${entry.label}`} />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold" title={entry.label}>{entry.label}</p><p className="truncate text-xs text-muted-foreground">{labelFor(entry)} · {entry.listTitle}</p></div>
              </div>
              <div className="mt-3"><LazyImage entry={entry} onOpen={() => setViewing(entry)} /></div>
              <div className="mt-2 flex items-center justify-between gap-2"><span className="truncate text-xs text-muted-foreground">{entry.transferState === "done" ? "Sincronizada" : entry.transferState === "pending" || entry.transferState === "running" ? "Na fila de sincronização" : entry.transferState === "external" ? "URL externa" : "Arquivo local"}</span>
                <SideImageManager source={entry.reference} label={labelFor(entry)} onSave={async (value) => { await setImageBankAssociation(entry, value); await queryClient.invalidateQueries({ queryKey: ["image-bank"] }); }} />
              </div>
            </article>)}
          </div>
          {snapshot && snapshot.total > PAGE_SIZE && <div className="flex items-center justify-center gap-3 py-2"><Button type="button" variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Anterior</Button><span className="text-sm text-muted-foreground">Página {page} de {pageCount} · {snapshot.total} associações</span><Button type="button" variant="outline" size="sm" disabled={offset + PAGE_SIZE >= snapshot.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Próxima</Button></div>}
        </div>
        <div className="flex items-center justify-end border-t px-5 py-3 sm:px-6"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}><X className="mr-2 h-4 w-4" />Fechar</Button></div>
      </DialogContent>
    </Dialog>
    {viewing && <ImageViewer images={[{ src: viewing.reference, label: labelFor(viewing) }]} onClose={() => setViewing(null)} onManage={() => { setViewing(null); }} />}
    <Dialog open={Boolean(removeRows)} onOpenChange={(value) => { if (!value) { setRemoveRows(null); setRemoveInfo(null); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Remover associações de imagem?</DialogTitle><DialogDescription>Serão removidas {removeRows?.length ?? 0} associação(ões), usando {removeInfo?.files ?? 0} arquivo(s) único(s). {removeInfo?.outside ? `${removeInfo.outside} referência(s) continuam em outros conteúdos.` : "Nenhuma referência fora do escopo foi encontrada."} Os arquivos físicos só poderão ser limpos depois de provar que não há referências compartilhadas.</DialogDescription></DialogHeader>
        <DialogFooter><Button type="button" variant="outline" onClick={() => setRemoveRows(null)}>Cancelar</Button><Button type="button" variant="destructive" onClick={() => void remove()}>Remover associações</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
