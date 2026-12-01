/**
 * Piteco Lite importer: paste or choose a file, check a preview, confirm.
 * Route: /import (optionally /import?list=<listId> to preselect the destination).
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowLeftRight, Check, CheckCircle2, Copy, FileUp, Loader2, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useOptionalInstitution } from "@/contexts/InstitutionContext";
import { invalidateFlashcardDerivedState } from "@/features/cards/lib/derivedStateInvalidation";
import { createLocalFolder, createLocalList, updateLocalList } from "@/local/libraryRepository";
import { ensureDefaultFolder } from "../defaultFolder";
import { AiPromptGenerator } from "./AiPromptGenerator";
import { buildExampleLines } from "./buildAiPrompt";
import { findDuplicates, toStoredCard } from "./duplicates";
import { ImportRunError, runImport } from "./importRunner";
import { listExistingPairs, listImportDestinations, type ImportFolderOption, type ImportListOption } from "./importQueries";
import { LITE_LANGUAGES, languageLabel, languageName, languagePlainName, sameLanguage } from "./languageOptions";
import { countEntries, parseSimpleCards, reparseEntry, type ParsedEntry } from "./parseSimpleCards";

const PAGE_STEP = 100;
const FIRST_PAGE = 30;
const DEFAULT_LANG_A = "en";
const DEFAULT_LANG_B = "pt";
const NO_FOLDER = "none";
const MAX_FILE_BYTES = 20 * 1024 * 1024;

type DestinationMode = "existing" | "new";

interface ImportResultView {
  listId: string;
  imported: number;
  skippedDuplicates: number;
  notImported: number;
}

function newUuid(): string {
  return typeof crypto?.randomUUID === "function"
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });
}

function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function LanguagePicker({ id, value, onChange }: { id: string; value: string; onChange: (code: string) => void }) {
  const known = LITE_LANGUAGES.some((l) => l.code === value);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="min-h-11 w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!known && <SelectItem value={value}>{languageLabel(value)}</SelectItem>}
        {LITE_LANGUAGES.map((l) => (
          <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function LiteImportPage() {
  const { userId } = useAuth();
  const institution = useOptionalInstitution();
  const institutionId = institution?.selectedInstitution?.id ?? null;
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const wantedListId = searchParams.get("list");

  // destination
  const [lists, setLists] = useState<ImportListOption[]>([]);
  const [folders, setFolders] = useState<ImportFolderOption[]>([]);
  const [loadingDestinations, setLoadingDestinations] = useState(true);
  const [mode, setMode] = useState<DestinationMode>("existing");
  const [listId, setListId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newFolderId, setNewFolderId] = useState(NO_FOLDER);
  const [newFolderName, setNewFolderName] = useState("");

  // languages and orientation
  const [langA, setLangA] = useState(DEFAULT_LANG_A);
  const [langB, setLangB] = useState(DEFAULT_LANG_B);
  const [swapped, setSwapped] = useState(false);
  const [confirmLangChange, setConfirmLangChange] = useState(false);
  const langsTouched = useRef(false);

  // input
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const deferredText = useDeferredValue(text);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [existingPairs, setExistingPairs] = useState<Array<{ term: string; translation: string }>>([]);
  const [shownCards, setShownCards] = useState(FIRST_PAGE);
  const [shownInvalid, setShownInvalid] = useState(FIRST_PAGE);

  // run
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResultView | null>(null);
  // Início › "Criar com IA" opens the importer with the prompt generator already open (?ia=1).
  const [aiOpen, setAiOpen] = useState(() => searchParams.get("ia") === "1");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attempt = useRef<{ signature: string; id: string } | null>(null);
  const createdListId = useRef<string | null>(null);

  const selectedList = useMemo(() => lists.find((l) => l.id === listId) ?? null, [lists, listId]);

  // --- load destinations
  const reloadDestinations = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await listImportDestinations(userId);
      setLists(data.lists);
      setFolders(data.folders);
      return data;
    } catch (error) {
      console.error("[lite-import] could not read the library:", error);
      toast.error("Não consegui abrir a sua biblioteca.");
    } finally {
      setLoadingDestinations(false);
    }
  }, [userId]);

  useEffect(() => {
    void reloadDestinations().then((data) => {
      if (!data) return;
      const wanted = wantedListId ? data.lists.find((l) => l.id === wantedListId) : undefined;
      if (wanted) {
        setMode("existing");
        setListId(wanted.id);
      } else if (data.lists.length === 0) {
        setMode("new");
      }
    });
  }, [reloadDestinations, wantedListId]);

  // --- a chosen list sets the sides; nothing changes silently afterwards
  useEffect(() => {
    if (mode !== "existing" || !selectedList) return;
    setLangA(selectedList.langA?.trim() || DEFAULT_LANG_A);
    setLangB(selectedList.langB?.trim() || DEFAULT_LANG_B);
    setConfirmLangChange(false);
    langsTouched.current = false;
  }, [mode, selectedList]);

  useEffect(() => {
    if (mode !== "existing" || !listId || !userId) {
      setExistingPairs([]);
      return;
    }
    let cancelled = false;
    listExistingPairs(userId, listId)
      .then((rows) => { if (!cancelled) setExistingPairs(rows); })
      .catch(() => { if (!cancelled) setExistingPairs([]); });
    return () => { cancelled = true; };
  }, [mode, listId, userId, result]);

  // --- parse
  const parsed = useMemo(
    () => parseSimpleCards(deferredText, fileName ? { fileName } : {}),
    [deferredText, fileName],
  );

  // A new text starts a new review: edits, removals and the last result belong to the old one.
  useEffect(() => {
    setOverrides({});
    setRemoved(new Set());
    setShownCards(FIRST_PAGE);
    setShownInvalid(FIRST_PAGE);
    setFailure(null);
  }, [parsed]);

  // A file may bring the list name and languages. It only suggests, and only for a new list the student has not touched.
  useEffect(() => {
    const s = parsed.suggestedList;
    if (!s || mode !== "new" || langsTouched.current) return;
    if (s.langA) setLangA(s.langA);
    if (s.langB) setLangB(s.langB);
    if (s.title) setNewTitle((current) => current || s.title!);
  }, [parsed, mode]);

  const entries: ParsedEntry[] = useMemo(
    () => parsed.entries.filter((e) => !removed.has(e.id)).map((e) => (overrides[e.id] !== undefined ? reparseEntry(e, overrides[e.id]) : e)),
    [parsed, overrides, removed],
  );
  const { valid, invalid } = useMemo(() => countEntries(entries), [entries]);
  const stored = useMemo(() => entries.filter((e) => !e.error).map((e) => toStoredCard(e, swapped)), [entries, swapped]);
  const dupReport = useMemo(() => findDuplicates(stored, existingPairs), [stored, existingPairs]);
  const dupInInput = useMemo(() => [...dupReport.duplicates.values()].filter((k) => k === "input").length, [dupReport]);
  const dupInList = dupReport.duplicates.size - dupInInput;
  const toImport = useMemo(
    () => (skipDuplicates ? stored.filter((c) => !dupReport.duplicates.has(c.id)) : stored),
    [stored, dupReport, skipDuplicates],
  );
  const skippedDuplicates = stored.length - toImport.length;
  const notImported = invalid + removed.size;

  // --- orientation texts
  const beforeLang = swapped ? langB : langA;
  const afterLang = swapped ? langA : langB;
  const beforeSide = swapped ? "o verso" : "a frente";
  const afterSide = swapped ? "a frente" : "o verso";
  const example = useMemo(() => buildExampleLines(beforeLang, afterLang), [beforeLang, afterLang]);

  const listLangChanged =
    mode === "existing" && !!selectedList &&
    ((!!selectedList.langA?.trim() && !sameLanguage(langA, selectedList.langA)) ||
      (!!selectedList.langB?.trim() && !sameLanguage(langB, selectedList.langB)));
  const listHasNoLangs = mode === "existing" && !!selectedList && (!selectedList.langA?.trim() || !selectedList.langB?.trim());
  const sameLangs = sameLanguage(langA, langB);

  const destinationReady = mode === "existing" ? !!selectedList : newTitle.trim().length > 0;
  const canImport =
    !importing && !result && !!userId && destinationReady && toImport.length > 0 && (!listLangChanged || confirmLangChange) &&
    (mode === "existing" || !!institutionId);

  const setLang = (side: "a" | "b", code: string) => {
    langsTouched.current = true;
    if (side === "a") setLangA(code);
    else setLangB(code);
    setConfirmLangChange(false);
  };

  // --- file and clipboard
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error("Este arquivo é grande demais. Use um arquivo de até 20 MB.");
      return;
    }
    try {
      const content = await file.text();
      setFileName(file.name);
      setText(content);
      setResult(null);
      attempt.current = null;
    } catch {
      toast.error("Não consegui ler este arquivo.");
    }
  };

  const copyExample = async () => {
    try {
      await navigator.clipboard.writeText(example.lines.join("\n"));
      toast.success("Modelo copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o modelo e use Ctrl+C.");
    }
  };

  const focusPasteBox = () => {
    window.setTimeout(() => {
      textareaRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      textareaRef.current?.focus();
    }, 50);
    toast("Cole a resposta da IA na caixa de texto (Ctrl+V).");
  };

  // --- import
  const confirmImport = async () => {
    if (!canImport || !userId) return;
    setImporting(true);
    setFailure(null);
    setProgress({ done: 0, total: toImport.length });
    let savedSoFar = 0;
    try {
      // 1. destination (kept between retries)
      let targetId: string;
      if (mode === "existing") {
        targetId = listId;
        if (selectedList && (listLangChanged || listHasNoLangs)) {
          const keepA = selectedList.langA?.trim() && !listLangChanged ? selectedList.langA : langA;
          const keepB = selectedList.langB?.trim() && !listLangChanged ? selectedList.langB : langB;
          await updateLocalList(userId, listId, { lang_a: listLangChanged ? langA : keepA, lang_b: listLangChanged ? langB : keepB });
        }
      } else if (createdListId.current) {
        targetId = createdListId.current;
      } else {
        // No folder chosen: "Minhas listas" (a list outside every folder would not show in the Biblioteca).
        let folderId: string | null = newFolderId === NO_FOLDER ? null : newFolderId;
        if (!folderId && !newFolderName.trim()) folderId = await ensureDefaultFolder(userId, institutionId ?? null);
        if (newFolderName.trim()) {
          folderId = await createLocalFolder({ owner_id: userId, title: newFolderName.trim(), institution_id: institutionId });
        }
        const list = await createLocalList({
          owner_id: userId,
          title: newTitle.trim(),
          folder_id: folderId,
          institution_id: institutionId,
          lang_a: langA,
          lang_b: langB,
        });
        createdListId.current = list.id;
        targetId = list.id;
      }

      // 2. the attempt id lives as long as the same cards go to the same list, so a retry only writes what is missing
      const signature = `${targetId}|${toImport.length}|${fingerprint(toImport.map((c) => `${c.id}\u0001${c.front}\u0001${c.back}`).join("\u0002"))}`;
      if (attempt.current?.signature !== signature) attempt.current = { signature, id: newUuid() };

      const run = await runImport({
        ownerId: userId,
        listId: targetId,
        attemptId: attempt.current.id,
        cards: toImport.map((c) => ({ key: c.id, front: c.front, back: c.back })),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      savedSoFar = run.imported;
      invalidateFlashcardDerivedState(queryClient);
      void reloadDestinations();
      setResult({ listId: targetId, imported: run.imported, skippedDuplicates, notImported });
      attempt.current = null;
      createdListId.current = null;
      toast.success(`${run.imported} flashcard(s) adicionados.`);
    } catch (error) {
      if (error instanceof ImportRunError) savedSoFar = error.saved;
      if (savedSoFar > 0) invalidateFlashcardDerivedState(queryClient);
      console.error("[lite-import] import failed:", error);
      setFailure(
        savedSoFar > 0
          ? `Algo deu errado. ${savedSoFar} flashcard(s) já foram salvos e não serão repetidos. Toque em "Tentar de novo" para salvar o resto.`
          : "Algo deu errado e nada foi salvo. Toque em \"Tentar de novo\".",
      );
    } finally {
      setImporting(false);
    }
  };

  const startAgain = () => {
    setText("");
    setFileName(null);
    setResult(null);
    setFailure(null);
    setProgress(null);
    attempt.current = null;
    createdListId.current = null;
    setOverrides({});
    setRemoved(new Set());
  };

  // --- derived lists for the screen
  const fixList = useMemo(
    () => entries.filter((e) => e.error || overrides[e.id] !== undefined),
    [entries, overrides],
  );
  const previewCards = stored;
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <main className="container mx-auto max-w-4xl space-y-5 px-4 py-4 md:p-8">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label="Voltar" className="min-h-11 min-w-11 shrink-0">
          <Link to="/dashboard"><ArrowLeft className="h-5 w-5" /></Link>
        </Button>
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">MINHA BIBLIOTECA</p>
          <h1 className="text-2xl font-bold tracking-tight">Importar flashcards</h1>
        </div>
      </div>

      {/* 1. Destination */}
      <Card data-tour="import-dest">
        <CardHeader><CardTitle className="text-lg">1. Para onde vão os flashcards?</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Destino">
            <Button type="button" className="min-h-11" variant={mode === "existing" ? "default" : "outline"} disabled={importing || lists.length === 0} onClick={() => setMode("existing")}>
              Lista que já tenho
            </Button>
            <Button type="button" className="min-h-11" variant={mode === "new" ? "default" : "outline"} disabled={importing} onClick={() => setMode("new")}>
              Lista nova
            </Button>
          </div>

          {mode === "existing" ? (
            <div className="space-y-1.5">
              <Label htmlFor="lite-import-list">Lista</Label>
              <Select value={listId} onValueChange={(v) => { setListId(v); setResult(null); attempt.current = null; }} disabled={importing || loadingDestinations}>
                <SelectTrigger id="lite-import-list" className="min-h-11 w-full">
                  <SelectValue placeholder={loadingDestinations ? "Carregando..." : "Escolha uma lista"} />
                </SelectTrigger>
                <SelectContent>
                  {lists.map((l) => (
                    <SelectItem key={l.id} value={l.id}>{l.folderTitle ? `${l.folderTitle} › ${l.title}` : l.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="lite-import-title">Nome da lista</Label>
                <Input id="lite-import-title" className="min-h-11" value={newTitle} maxLength={160} disabled={importing} onChange={(e) => setNewTitle(e.target.value)} placeholder="Ex.: Viagens" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lite-import-folder">Pasta</Label>
                <Select value={newFolderId} onValueChange={setNewFolderId} disabled={importing || !!newFolderName.trim()}>
                  <SelectTrigger id="lite-import-folder" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_FOLDER}>Minhas listas (padrão)</SelectItem>
                    {folders.map((f) => (<SelectItem key={f.id} value={f.id}>{f.title}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lite-import-newfolder">ou criar uma pasta</Label>
                <Input id="lite-import-newfolder" className="min-h-11" value={newFolderName} maxLength={160} disabled={importing} onChange={(e) => setNewFolderName(e.target.value)} placeholder="Nome da pasta nova" />
              </div>
              {!institutionId && (
                <p className="text-sm text-muted-foreground sm:col-span-2">Sua biblioteca ainda está abrindo. Aguarde um instante para criar a lista.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Languages and sides */}
      <Card data-tour="import-langs">
        <CardHeader><CardTitle className="text-lg">2. Idiomas e lados</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5 rounded-lg border p-3" data-tour="import-lang-a">
              <p className="break-words text-sm font-semibold">Frente (lado A): {languageLabel(langA)}</p>
              <Label htmlFor="lite-lang-a" className="sr-only">Idioma da frente</Label>
              <LanguagePicker id="lite-lang-a" value={langA} onChange={(c) => setLang("a", c)} />
            </div>
            <div className="min-w-0 space-y-1.5 rounded-lg border p-3" data-tour="import-lang-b">
              <p className="break-words text-sm font-semibold">Verso (lado B): {languageLabel(langB)}</p>
              <Label htmlFor="lite-lang-b" className="sr-only">Idioma do verso</Label>
              <LanguagePicker id="lite-lang-b" value={langB} onChange={(c) => setLang("b", c)} />
            </div>
          </div>

          {sameLangs && (
            <p className="text-sm text-muted-foreground">Os dois lados estão no mesmo idioma. Confira se é isso mesmo.</p>
          )}

          {listHasNoLangs && (
            <p className="text-sm text-muted-foreground">Esta lista ainda não tinha idiomas. Vamos guardar os que você escolheu aqui.</p>
          )}

          {listLangChanged && selectedList && (
            <Alert>
              <TriangleAlert className="h-4 w-4" />
              <AlertTitle>Você escolheu idiomas diferentes dos da lista</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>
                  A lista "{selectedList.title}" está como frente em {languagePlainName(selectedList.langA)} e verso em {languagePlainName(selectedList.langB)}.
                  Se continuar, ela passa a ser frente em {languagePlainName(langA)} e verso em {languagePlainName(langB)}, e a voz dos cards acompanha essa mudança.
                </p>
                <div className="flex items-start gap-3">
                  <Checkbox id="lite-lang-confirm" className="mt-0.5" checked={confirmLangChange} onCheckedChange={(v) => setConfirmLangChange(v === true)} />
                  <Label htmlFor="lite-lang-confirm" className="min-h-6 cursor-pointer text-sm leading-snug">Sim, mudar os idiomas desta lista</Label>
                </div>
                <Button
                  type="button" variant="outline" className="min-h-11"
                  onClick={() => { setLangA(selectedList.langA?.trim() || DEFAULT_LANG_A); setLangB(selectedList.langB?.trim() || DEFAULT_LANG_B); setConfirmLangChange(false); }}
                >
                  Voltar aos idiomas da lista
                </Button>
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" disabled={importing} onClick={() => setSwapped((s) => !s)}>
              <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" />
              Inverter lados
            </Button>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {swapped
                ? "Invertido: o texto antes da barra vai para o verso (lado B) e o texto depois da barra vai para a frente (lado A)."
                : "Agora: o texto antes da barra vai para a frente (lado A) e o texto depois da barra vai para o verso (lado B)."}
              {" "}Isto só diz onde cada texto será guardado. O sentido do estudo você escolhe depois, na hora de estudar.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 3. Text */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg">3. Cole ou escolha um arquivo</CardTitle>
            <Button type="button" variant="ghost" size="sm" className="min-h-11 text-muted-foreground" onClick={() => setAiOpen(true)} data-tour="import-ai">
              <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
              Criar flashcards com IA
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert data-tour="import-howto">
            <AlertTitle>Como escrever</AlertTitle>
            <AlertDescription className="space-y-3">
              <p className="break-words">
                Escreva uma palavra ou frase de um lado, coloque uma barra (/) e escreva a tradução do outro. Cada linha cria um flashcard.
                Nesta lista, o texto antes da barra será {beforeSide} em {languagePlainName(beforeLang)} e o texto depois da barra será {afterSide} em {languagePlainName(afterLang)}.
                Você pode alterar essa orientação antes de importar.
              </p>
              <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/50 p-3 text-sm" aria-label="Exemplo">{example.lines.join("\n")}</pre>
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={copyExample}>
                <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                Copiar modelo
              </Button>
            </AlertDescription>
          </Alert>

          <div className="space-y-1.5" data-tour="import-text">
            <Label htmlFor="lite-import-text">Seus flashcards</Label>
            <Textarea
              id="lite-import-text" ref={textareaRef} rows={8} value={text} disabled={importing}
              className="min-w-0 font-mono text-sm"
              placeholder={example.lines.join("\n")}
              onChange={(e) => { setText(e.target.value); setResult(null); attempt.current = null; if (fileName) setFileName(null); }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" className="min-h-11" disabled={importing} data-tour="import-file">
              <label className="cursor-pointer">
                <FileUp className="mr-2 h-4 w-4" aria-hidden="true" />
                Escolher arquivo
                <input
                  type="file" className="sr-only" accept=".csv,.tsv,.txt,.json,text/plain,text/csv"
                  onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }}
                />
              </label>
            </Button>
            <span className="text-sm text-muted-foreground">Arquivos .csv ou .txt</span>
            {fileName && <Badge variant="secondary" className="max-w-full truncate">{fileName}</Badge>}
          </div>
        </CardContent>
      </Card>

      {/* 4-6. Check */}
      {entries.length > 0 || parsed.warnings.length > 0 ? (
        <Card data-tour="import-check">
          <CardHeader><CardTitle className="text-lg">4. Confira antes de importar</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
              <div className="rounded-lg border p-3"><p className="text-2xl font-bold">{valid}</p><p className="text-sm text-muted-foreground">prontos</p></div>
              <div className="rounded-lg border p-3"><p className={`text-2xl font-bold ${invalid ? "text-destructive" : ""}`}>{invalid}</p><p className="text-sm text-muted-foreground">com problema</p></div>
              <div className="rounded-lg border p-3"><p className="text-2xl font-bold">{dupReport.duplicates.size}</p><p className="text-sm text-muted-foreground">repetidos</p></div>
              <div className="rounded-lg border p-3"><p className="text-2xl font-bold">{toImport.length}</p><p className="text-sm text-muted-foreground">vão entrar</p></div>
            </div>
            {dupReport.duplicates.size > 0 && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm">
                  {dupInInput > 0 && <>{dupInInput} repetido(s) dentro do que você colou. </>}
                  {dupInList > 0 && <>{dupInList} já existe(m) nesta lista.</>}
                </p>
                <div className="flex items-start gap-3">
                  <Checkbox id="lite-skip-dups" className="mt-0.5" checked={skipDuplicates} disabled={importing} onCheckedChange={(v) => setSkipDuplicates(v === true)} />
                  <Label htmlFor="lite-skip-dups" className="min-h-6 cursor-pointer text-sm leading-snug">Pular os repetidos</Label>
                </div>
              </div>
            )}
            {dupReport.sameFront.size > 0 && (
              <p className="text-sm text-muted-foreground">{dupReport.sameFront.size} flashcard(s) têm a mesma frente de outro, mas com outro verso. Eles entram normalmente.</p>
            )}
            {parsed.warnings.map((w) => (
              <Alert key={w}><TriangleAlert className="h-4 w-4" /><AlertDescription>{w}</AlertDescription></Alert>
            ))}

            {fixList.length > 0 && (
              <section className="space-y-3" aria-label="Linhas para corrigir">
                <h2 className="text-base font-semibold">Linhas para corrigir</h2>
                <p className="text-sm text-muted-foreground">Corrija o texto ou remova a linha. O que ficar com problema não será importado.</p>
                <ul className="space-y-3">
                  {fixList.slice(0, shownInvalid).map((e) => (
                    <li key={e.id} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">Linha {e.line}</span>
                        {e.error ? <Badge variant="destructive">Com problema</Badge> : <Badge variant="secondary"><Check className="mr-1 h-3 w-3" aria-hidden="true" />Corrigida</Badge>}
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          className="min-h-11 min-w-0 flex-1" aria-label={`Corrigir a linha ${e.line}`}
                          value={overrides[e.id] ?? e.raw} disabled={importing}
                          onChange={(ev) => setOverrides((o) => ({ ...o, [e.id]: ev.target.value }))}
                        />
                        <Button
                          type="button" variant="outline" className="min-h-11" disabled={importing}
                          onClick={() => setRemoved((r) => new Set(r).add(e.id))}
                        >
                          <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remover linha
                        </Button>
                      </div>
                      {e.error && <p className="break-words text-sm text-destructive">{e.error}</p>}
                    </li>
                  ))}
                </ul>
                {fixList.length > shownInvalid && (
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => setShownInvalid((n) => n + PAGE_STEP)}>
                    Mostrar mais ({fixList.length - shownInvalid} restantes)
                  </Button>
                )}
              </section>
            )}

            {previewCards.length > 0 && (
              <section className="space-y-3" aria-label="Prévia">
                <h2 className="text-base font-semibold">Prévia</h2>
                <div className="hidden grid-cols-2 gap-2 px-3 text-xs font-semibold uppercase text-muted-foreground sm:grid">
                  <span className="break-words">Frente (lado A) · {languageName(langA)}</span>
                  <span className="break-words">Verso (lado B) · {languageName(langB)}</span>
                </div>
                <ul className="space-y-2">
                  {previewCards.slice(0, shownCards).map((c) => {
                    const dup = dupReport.duplicates.get(c.id);
                    const skipped = !!dup && skipDuplicates;
                    return (
                      <li key={c.id} className={`grid gap-1 rounded-lg border p-3 sm:grid-cols-2 sm:gap-3 ${skipped ? "opacity-60" : ""}`}>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase text-muted-foreground sm:hidden">Frente (lado A) · {languageName(langA)}</p>
                          <p className="break-words">{c.front}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase text-muted-foreground sm:hidden">Verso (lado B) · {languageName(langB)}</p>
                          <p className="break-words">{c.back}</p>
                        </div>
                        {dup && (
                          <div className="sm:col-span-2">
                            <Badge variant="secondary">{dup === "list" ? "Já existe na lista" : "Repetido no texto colado"}{skipped ? " · será pulado" : ""}</Badge>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {previewCards.length > shownCards && (
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => setShownCards((n) => n + PAGE_STEP)}>
                    Mostrar mais ({previewCards.length - shownCards} restantes)
                  </Button>
                )}
              </section>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* 7. Confirm and result */}
      {result ? (
        <Card role="status">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
              Importação concluída
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-1 text-sm">
              <li><strong>{result.imported}</strong> flashcard(s) importados</li>
              <li><strong>{result.skippedDuplicates}</strong> pulados por serem repetidos</li>
              <li><strong>{result.notImported}</strong> não importados (linhas com problema ou removidas)</li>
            </ul>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild className="min-h-11"><Link to={`/list/${result.listId}`}>Ver a lista</Link></Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={startAgain}>Importar mais</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {failure && (
            <Alert variant="destructive">
              <TriangleAlert className="h-4 w-4" />
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          )}
          {importing && progress && (
            <div className="space-y-1" role="status" aria-live="polite">
              <Progress value={percent} />
              <p className="text-sm text-muted-foreground">Salvando {progress.done} de {progress.total}...</p>
            </div>
          )}
          {notImported > 0 && toImport.length > 0 && (
            <p className="text-sm text-muted-foreground">{notImported} linha(s) vão ficar de fora porque estão com problema ou foram removidas.</p>
          )}
          <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={!canImport} onClick={() => void confirmImport()}>
            {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : failure ? <X className="mr-2 h-4 w-4" aria-hidden="true" /> : <Check className="mr-2 h-4 w-4" aria-hidden="true" />}
            {importing ? "Importando..." : failure ? "Tentar de novo" : `Importar ${toImport.length} flashcard(s)`}
          </Button>
        </div>
      )}

      <AiPromptGenerator
        open={aiOpen}
        onOpenChange={setAiOpen}
        frontLang={beforeLang}
        backLang={afterLang}
        onPasteResponse={focusPasteBox}
      />
    </main>
  );
}
