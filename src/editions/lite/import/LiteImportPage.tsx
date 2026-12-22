/**
 * Piteco Lite importer: choose a file or paste, check what will happen, confirm.
 * Route: /import. `?list=<id>` opens it for one list, `?ia=1` with the AI request open, `?concluido=1` shows the last import.
 *
 * The reading (parseSimpleCards), the decisions (importPlan) and the writing (importRunner) are elsewhere; this file
 * keeps the student's choices and puts the parts on the screen.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowLeftRight, Loader2, Play, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useOptionalInstitution } from "@/contexts/InstitutionContext";
import { invalidateFlashcardDerivedState } from "@/features/cards/lib/derivedStateInvalidation";
import { goBack } from "@/lib/navigationPolicy";
import { DEFAULT_FOLDER_TITLE } from "../defaultFolder";
import { firstStudyPath } from "@/features/study/lib/studyLaunchParams";
import { AiPromptGenerator } from "./AiPromptGenerator";
import { buildExampleLines } from "./buildAiPrompt";
import { ImportQuestions, openQuestions } from "./ImportQuestions";
import { ImportResult, lastOutcome, outcomeSentence, rememberOutcome, type ImportOutcome } from "./ImportResult";
import { Corrections, countText, DestinationDetails, ImportSummary, RepeatOptions } from "./ImportReview";
import { ImportSource } from "./ImportSource";
import {
  buildImportPlan, checkGlossary, CREATE_NEW, NO_CHOICES, resolveGroups, singleGroup, SINGLE_GROUP,
  type ExistingCard, type ImportPlan, type Library, type PairFixes, type PlanChoices,
} from "./importPlan";
import { ImportRunError, runImport, type ListOutcome } from "./importRunner";
import { listExistingCards, listImportDestinations } from "./importQueries";
import { LanguagePicker } from "./LanguagePicker";
import { languagePlainName, sameLanguage } from "./languageOptions";
import { parseSimpleCards, reparseEntry, type EntryFix } from "./parseSimpleCards";
import { ImportFileError, readImportFile } from "./readImportFile";

const DEFAULT_LANGUAGES = { langA: "en", langB: "pt" };
const DEFAULT_FOLDER = "default";
const NEW_FOLDER = "create";
const NEW_LIST = "create";
const PASTED_TITLE = "Lista importada";

const newUuid = () => crypto.randomUUID();

function titleFromFile(name: string | null): string {
  return (name ?? "").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_\s]+/g, " ").trim().slice(0, 160);
}

export default function LiteImportPage() {
  const { userId } = useAuth();
  const institutionId = useOptionalInstitution()?.selectedInstitution?.id ?? null;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const wantedListId = searchParams.get("list");

  // --- the library
  const [library, setLibrary] = useState<Library | null>(null);
  const [libraryError, setLibraryError] = useState(false);
  const [cardsByList, setCardsByList] = useState<ReadonlyMap<string, ExistingCard[]>>(new Map());

  const reloadLibrary = useCallback(async () => {
    if (!userId) return;
    try {
      setLibrary(await listImportDestinations(userId));
      setCardsByList(new Map());
      setLibraryError(false);
    } catch (error) {
      console.error("[lite-import] could not read the library:", error);
      setLibraryError(true);
    }
  }, [userId]);
  useEffect(() => void reloadLibrary(), [reloadLibrary]);

  // --- what the student brought
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [guessedEncoding, setGuessedEncoding] = useState(false);
  const deferredText = useDeferredValue(text);
  const parsed = useMemo(() => parseSimpleCards(deferredText, fileName ? { fileName } : {}), [deferredText, fileName]);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [aiOpen, setAiOpen] = useState(() => searchParams.get("ia") === "1");

  // --- corrections
  const [entryFixes, setEntryFixes] = useState<Record<number, EntryFix>>({});
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [pairFixes, setPairFixes] = useState<PairFixes>({});
  const [acceptedLeftOut, setAcceptedLeftOut] = useState("");

  // --- where it goes
  const [choices, setChoices] = useState<PlanChoices>(NO_CHOICES);
  const [joinInOne, setJoinInOne] = useState(false);
  const [listId, setListId] = useState(NEW_LIST);
  const [title, setTitle] = useState<string | null>(null);
  const [folderId, setFolderId] = useState(DEFAULT_FOLDER);
  const [newFolderTitle, setNewFolderTitle] = useState("");
  const [swapped, setSwapped] = useState(false);
  const [confirmedLanguages, setConfirmedLanguages] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [completeGlossary, setCompleteGlossary] = useState(true);

  // --- the run
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<{ saved: number; lists: ListOutcome[] } | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(() => (searchParams.get("concluido") === "1" ? lastOutcome() : null));
  /** The plan being written. A retry writes the same plan, so what is already saved is recognised. */
  const attempt = useRef<{ id: string; plan: ImportPlan } | null>(null);

  const wantedList = useMemo(() => library?.lists.find((l) => l.id === wantedListId) ?? null, [library, wantedListId]);
  useEffect(() => {
    if (wantedList) setListId(wantedList.id);
  }, [wantedList]);

  /** After a failure, any change makes another plan: the library is read again so what was saved counts as existing. */
  const planChanged = useCallback(() => {
    if (!attempt.current) return;
    attempt.current = null;
    setFailure(null);
    void reloadLibrary();
  }, [reloadLibrary]);

  // Another text is another import: nothing decided for the last one applies, the destination included.
  const resetFor = useCallback((nextText: string, nextFile: string | null) => {
    setText(nextText);
    setFileName(nextFile);
    setFileError(null);
    setGuessedEncoding(false);
    setEntryFixes({});
    setRemoved(new Set());
    setPairFixes({});
    setAcceptedLeftOut("");
    setProgress(null);
    planChanged();
  }, [planChanged]);

  const resetDestination = useCallback(() => {
    setChoices(NO_CHOICES);
    setJoinInOne(false);
    setListId(wantedList?.id ?? NEW_LIST);
    setTitle(null);
    setFolderId(DEFAULT_FOLDER);
    setNewFolderTitle("");
    setSwapped(false);
    setConfirmedLanguages(false);
  }, [wantedList]);

  const onFile = async (file: File) => {
    try {
      const read = await readImportFile(file);
      resetFor(read.text, file.name);
      resetDestination();
      setGuessedEncoding(read.guessedEncoding);
    } catch (error) {
      setFileError(error instanceof ImportFileError ? error.message : "Não consegui ler este arquivo.");
    }
  };

  const startAgain = () => {
    resetFor("", null);
    resetDestination();
    setOutcome(null);
    if (searchParams.get("concluido")) navigate("/import", { replace: true });
  };

  // --- from the text to the plan
  const entries = useMemo(
    () => parsed.entries.filter((e) => !removed.has(e.id)).map((e) => (e.id in entryFixes ? reparseEntry(e, entryFixes[e.id]) : e)),
    [parsed, entryFixes, removed],
  );
  const glossary = useMemo(() => checkGlossary(entries, pairFixes), [entries, pairFixes]);
  const isLesson = parsed.structured && !joinInOne;

  const selectedList = library?.lists.find((l) => l.id === listId) ?? null;
  const defaultFolder = library?.folders.find((f) => !f.parentTitle && f.title.trim().toLocaleLowerCase("pt-BR") === DEFAULT_FOLDER_TITLE.toLocaleLowerCase("pt-BR")) ?? null;
  const suggestedTitle = parsed.suggestedList?.title || titleFromFile(fileName) || PASTED_TITLE;
  const listTitle = title ?? suggestedTitle;

  const groups = useMemo(() => {
    if (!library) return [];
    const options = { library, defaultLanguages: DEFAULT_LANGUAGES, swapped, choices };
    if (isLesson) {
      return resolveGroups(entries, {
        ...options,
        fallback: wantedList?.folderId
          ? { folderId: wantedList.folderId, folderTitle: wantedList.folderTitle ?? DEFAULT_FOLDER_TITLE, listId: wantedList.id, listTitle: wantedList.title }
          : { folderId: defaultFolder?.id ?? null, folderTitle: DEFAULT_FOLDER_TITLE, listTitle: suggestedTitle },
      });
    }
    const folder = folderId === DEFAULT_FOLDER ? defaultFolder : library.folders.find((f) => f.id === folderId) ?? null;
    const folderTitle = folderId === NEW_FOLDER ? newFolderTitle.trim() : folder?.title ?? DEFAULT_FOLDER_TITLE;
    return [singleGroup(entries, {
      list: selectedList,
      folderId: selectedList?.folderId ?? folder?.id ?? null,
      folderTitle: selectedList ? selectedList.folderTitle ?? "" : folderTitle,
      listTitle: listTitle.trim(),
    }, options)];
  }, [library, isLesson, entries, swapped, choices, wantedList, defaultFolder, suggestedTitle, folderId, newFolderTitle, selectedList, listTitle]);

  // The cards of the lists found, to know what repeats. Read once for each list.
  const missingLists = groups.flatMap((g) => (g.listId && !cardsByList.has(g.listId) ? [g.listId] : [])).join(" ");
  useEffect(() => {
    if (!missingLists || !userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const read = await Promise.all(missingLists.split(" ").map(async (id) => [id, await listExistingCards(userId, id)] as const));
        if (!cancelled) setCardsByList((known) => new Map([...known, ...read]));
      } catch (error) {
        console.error("[lite-import] could not read the cards of a list:", error);
        if (!cancelled) setLibraryError(true);
      }
    })();
    return () => { cancelled = true; };
  }, [missingLists, userId, library]);

  const plan = useMemo(
    () => buildImportPlan(groups, glossary.pairs, (id) => cardsByList.get(id) ?? [], { skipDuplicates, completeGlossary }),
    [groups, glossary, cardsByList, skipDuplicates, completeGlossary],
  );

  // --- what is still pending
  const invalid = entries.filter((e) => e.error).length;
  const questions = openQuestions(groups);
  const leftOut = invalid + glossary.unresolved;
  const leftOutKey = `${invalid}|${glossary.unresolved}`;
  const single = isLesson ? null : groups[0] ?? null;
  const changesListLanguages = !!single && !!selectedList && single.setLanguages && !!selectedList.langA?.trim() && !!selectedList.langB?.trim()
    && choices.langs[SINGLE_GROUP]?.kind === "set";
  const hasWork = plan.totals.cards + plan.totals.completedLinks > 0;
  const hasText = parsed.entries.length > 0;
  const firstList = plan.destinations[0];

  let blocked: string | null = null;
  if (!hasText) blocked = "Escolha um arquivo ou cole o texto para continuar.";
  else if (libraryError) blocked = "Não consegui ler a sua biblioteca.";
  else if (!library || !userId || !institutionId || missingLists || text !== deferredText) blocked = "Conferindo a sua biblioteca…";
  else if (questions.length > 0) blocked = `Falta a sua escolha em ${countText(questions.length, "pergunta", "perguntas")} acima.`;
  else if (single && !selectedList && !listTitle.trim()) blocked = "Escreva o nome da lista.";
  else if (single && !selectedList && folderId === NEW_FOLDER && !newFolderTitle.trim()) blocked = "Escreva o nome da pasta nova.";
  else if (changesListLanguages && !confirmedLanguages) blocked = "Confirme a mudança de idiomas da lista.";
  else if (leftOut > 0 && acceptedLeftOut !== leftOutKey) blocked = "Corrija o que está com problema ou marque que pode ficar de fora.";
  else if (!hasWork) blocked = firstList ? "Nada novo para importar: estes cards já estão na sua biblioteca." : "Nenhuma linha pode ser importada.";
  const nothingNew = !!firstList?.listId && !hasWork && questions.length === 0 && leftOut === 0 && !missingLists;

  // --- the import
  const reviewRef = useRef<HTMLDivElement>(null);
  const run = async (study: boolean) => {
    if (importing || !userId) return;
    if (blocked) {
      // The first thing to solve, so the button explains itself with the keyboard and with a screen reader too.
      const target = reviewRef.current?.querySelector<HTMLElement>("[role=group] button, [aria-invalid=true], [data-left-out] button")
        ?? (hasText ? document.getElementById("lite-import-title") : textRef.current);
      target?.focus();
      return;
    }
    const current = attempt.current ?? { id: newUuid(), plan };
    attempt.current = current;
    setImporting(true);
    setFailure(null);
    try {
      const result = await runImport({
        ownerId: userId, institutionId, attemptId: current.id, destinations: current.plan.destinations,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const written = new Map(result.lists.map((list) => [list.key, list]));
      const done: ImportOutcome = {
        lists: current.plan.destinations.flatMap((d) => {
          const saved = written.get(d.key);
          const id = d.listId ?? saved?.listId;
          return id ? [{ id, title: d.listTitle, folderTitle: d.folderTitle, newCards: saved?.saved ?? 0 }] : [];
        }),
        imported: result.imported,
        glossaryLinks: result.glossaryLinks,
        duplicates: skipDuplicates ? current.plan.totals.duplicates : 0,
        leftOutLines: invalid + removed.size,
        leftOutPairs: glossary.unresolved + glossary.excluded,
      };
      attempt.current = null;
      rememberOutcome(done);
      invalidateFlashcardDerivedState(queryClient);
      if (study && done.lists.length > 0) {
        const others = done.lists.length - 1;
        toast.success(`${outcomeSentence(done)}.`, {
          description: others > 0 ? `Você começa por “${done.lists[0].title}”.` : undefined,
          action: others > 0 ? { label: "Ver as listas", onClick: () => navigate("/import?concluido=1") } : undefined,
          duration: 8000,
        });
        navigate("/import?concluido=1", { replace: true });
        navigate(firstStudyPath(done.lists[0].id));
        return;
      }
      setOutcome(done);
      void reloadLibrary();
    } catch (error) {
      console.error("[lite-import] import failed:", error);
      const lists = error instanceof ImportRunError ? error.lists : [];
      const saved = error instanceof ImportRunError ? error.saved : 0;
      if (saved > 0) invalidateFlashcardDerivedState(queryClient);
      setFailure({ saved, lists });
    } finally {
      setImporting(false);
    }
  };

  // --- words that follow the sides
  const languages = single ?? groups[0] ?? DEFAULT_LANGUAGES;
  const [beforeLang, afterLang] = swapped ? [languages.langB, languages.langA] : [languages.langA, languages.langB];
  const example = buildExampleLines(beforeLang, afterLang).lines;
  const howTo = `Uma linha por card: ${swapped ? "o verso" : "a frente"} em ${languagePlainName(beforeLang)}, uma barra com espaço dos dois lados e ${swapped ? "a frente" : "o verso"} em ${languagePlainName(afterLang)}.`;
  const setLanguage = (side: "langA" | "langB", code: string) => {
    if (!single) return;
    planChanged();
    setConfirmedLanguages(false);
    setChoices((c) => ({ ...c, langs: { ...c.langs, [SINGLE_GROUP]: { kind: "set", langA: single.langA, langB: single.langB, [side]: code } } }));
  };
  const change = <T,>(set: (value: T) => void) => (value: T) => { planChanged(); set(value); };

  const corrections = entries.filter((e) => e.error || e.id in entryFixes);
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <main className="container mx-auto max-w-4xl space-y-5 px-4 py-4 pb-28 md:p-8 md:pb-28">
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" aria-label="Voltar" className="min-h-11 min-w-11 shrink-0" onClick={() => goBack(navigate, { fallback: "/dashboard" })}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Importar material</h1>
          {wantedList && !outcome && <p className="break-words text-sm text-muted-foreground">Para a lista “{wantedList.title}”</p>}
        </div>
      </div>

      {outcome ? <ImportResult outcome={outcome} onAgain={startAgain} /> : (
        <>
          <ImportSource
            text={text} fileName={fileName} disabled={importing} error={fileError} example={example} howTo={howTo} textRef={textRef}
            onText={(value) => resetFor(value, fileName)}
            onFile={(file) => void onFile(file)}
            onClear={() => { resetFor("", null); resetDestination(); }}
            onOpenAi={() => setAiOpen(true)}
          />

          {libraryError && (
            <Alert variant="destructive">
              <TriangleAlert className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Não consegui abrir a sua biblioteca</AlertTitle>
              <AlertDescription><Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => void reloadLibrary()}>Tentar de novo</Button></AlertDescription>
            </Alert>
          )}

          {hasText && (
            <>
              {/* Where it goes */}
              <Card data-tour="import-dest">
                <CardHeader><CardTitle className="text-lg">Para onde vai</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  {parsed.structured && (
                    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Organização">
                      <Button type="button" className="h-auto min-h-11 whitespace-normal py-2" variant={joinInOne ? "outline" : "default"} aria-pressed={!joinInOne} disabled={importing} onClick={() => change(setJoinInOne)(false)}>
                        Manter as pastas e listas do arquivo
                      </Button>
                      <Button type="button" className="h-auto min-h-11 whitespace-normal py-2" variant={joinInOne ? "default" : "outline"} aria-pressed={joinInOne} disabled={importing} onClick={() => change(setJoinInOne)(true)}>
                        {wantedList ? `Juntar tudo em “${wantedList.title}”` : "Juntar tudo em uma lista"}
                      </Button>
                    </div>
                  )}

                  {single && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="lite-import-list">Lista</Label>
                        <Select value={listId} disabled={importing || !library} onValueChange={(id) => { change(setListId)(id); setChoices(NO_CHOICES); setConfirmedLanguages(false); }}>
                          <SelectTrigger id="lite-import-list" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NEW_LIST}>Criar uma lista nova</SelectItem>
                            {library?.lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.folderTitle ? `${l.folderTitle} › ${l.title}` : l.title}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      {!selectedList && (
                        <>
                          <div className="space-y-1.5">
                            <Label htmlFor="lite-import-title">Nome da lista</Label>
                            <Input id="lite-import-title" className="min-h-11" value={listTitle} maxLength={160} disabled={importing} onChange={(event) => { change(setTitle)(event.target.value); setChoices((c) => ({ ...c, lists: {} })); }} />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="lite-import-folder">Pasta</Label>
                            <Select value={folderId} disabled={importing} onValueChange={change(setFolderId)}>
                              <SelectTrigger id="lite-import-folder" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value={DEFAULT_FOLDER}>{DEFAULT_FOLDER_TITLE}</SelectItem>
                                {library?.folders.filter((f) => f.id !== defaultFolder?.id).map((f) => <SelectItem key={f.id} value={f.id}>{f.parentTitle ? `${f.parentTitle} › ${f.title}` : f.title}</SelectItem>)}
                                <SelectItem value={NEW_FOLDER}>Criar uma pasta…</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {folderId === NEW_FOLDER && (
                            <div className="space-y-1.5 sm:col-span-2">
                              <Label htmlFor="lite-import-newfolder">Nome da pasta nova</Label>
                              <Input id="lite-import-newfolder" className="min-h-11" value={newFolderTitle} maxLength={160} disabled={importing} onChange={(event) => change(setNewFolderTitle)(event.target.value)} />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {single && (
                    <div className="grid gap-3 sm:grid-cols-2" data-tour="import-langs">
                      <div className="min-w-0 space-y-1.5" data-tour="import-lang-a">
                        <Label htmlFor="lite-lang-a">Idioma da frente</Label>
                        <LanguagePicker id="lite-lang-a" value={single.langA} disabled={importing} onChange={(code) => setLanguage("langA", code)} />
                      </div>
                      <div className="min-w-0 space-y-1.5" data-tour="import-lang-b">
                        <Label htmlFor="lite-lang-b">Idioma do verso</Label>
                        <LanguagePicker id="lite-lang-b" value={single.langB} disabled={importing} onChange={(code) => setLanguage("langB", code)} />
                      </div>
                      {sameLanguage(single.langA, single.langB) && (
                        <p className="text-sm text-muted-foreground sm:col-span-2">Os dois lados estão no mesmo idioma. Confira se é isso mesmo.</p>
                      )}
                    </div>
                  )}

                  {changesListLanguages && selectedList && (
                    <div className="space-y-2 rounded-lg border border-primary/60 p-3">
                      <p className="break-words text-sm">
                        A lista “{selectedList.title}” está com frente em {languagePlainName(selectedList.langA)} e verso em {languagePlainName(selectedList.langB)}.
                        A mudança vale para a lista toda e a voz dos cards acompanha.
                      </p>
                      <div className="flex min-h-11 items-center gap-3">
                        <Checkbox id="lite-lang-confirm" checked={confirmedLanguages} disabled={importing} onCheckedChange={(value) => setConfirmedLanguages(value === true)} />
                        <Label htmlFor="lite-lang-confirm" className="flex min-h-11 flex-1 cursor-pointer items-center text-sm leading-snug">Sim, mudar os idiomas desta lista</Label>
                      </div>
                      <Button type="button" variant="outline" className="min-h-11" disabled={importing} onClick={() => { planChanged(); setChoices((c) => ({ ...c, langs: {} })); }}>Voltar aos idiomas da lista</Button>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" aria-pressed={swapped} disabled={importing} onClick={() => change(setSwapped)(!swapped)}>
                      <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" />
                      Inverter lados
                    </Button>
                    <p className="text-sm text-muted-foreground" role="status">
                      {swapped ? "Invertido: a primeira parte de cada linha vai para o verso." : "A primeira parte de cada linha vai para a frente."}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* What will happen */}
              <Card data-tour="import-check" ref={reviewRef}>
                <CardHeader><CardTitle className="text-lg">Confira antes de importar</CardTitle></CardHeader>
                <CardContent className="space-y-5">
                  <ImportSummary plan={plan} pending={leftOut + questions.length} checking={!library || !!missingLists} />
                  {guessedEncoding && (
                    <Alert role="note"><TriangleAlert className="h-4 w-4" aria-hidden="true" /><AlertDescription>Este arquivo não está em UTF-8. Li como arquivo do Windows: confira se os acentos estão certos na prévia.</AlertDescription></Alert>
                  )}
                  {parsed.warnings.map((warning) => (
                    <Alert key={warning} role="note"><TriangleAlert className="h-4 w-4" aria-hidden="true" /><AlertDescription>{warning}</AlertDescription></Alert>
                  ))}
                  <ImportQuestions
                    groups={groups} disabled={importing}
                    onChoose={(update) => {
                      planChanged();
                      const next = update(choices);
                      const existing = next.lists[SINGLE_GROUP];
                      // "Use the list that exists" is the same as picking it above.
                      if (existing && existing !== CREATE_NEW) {
                        setListId(existing);
                        setChoices(NO_CHOICES);
                      } else {
                        setChoices(next);
                      }
                    }}
                  />
                  <Corrections
                    entries={corrections} fixes={entryFixes} issues={glossary.issues} disabled={importing}
                    onFixEntry={(id, fix) => { planChanged(); setEntryFixes((f) => ({ ...f, [id]: fix })); }}
                    onRemoveEntry={(id) => { planChanged(); setRemoved((r) => new Set(r).add(id)); }}
                    onFixPair={(key, value) => { planChanged(); setPairFixes((f) => ({ ...f, [key]: value })); }}
                  />
                  <RepeatOptions
                    plan={plan} skipDuplicates={skipDuplicates} completeGlossary={completeGlossary} disabled={importing}
                    onSkipDuplicates={change(setSkipDuplicates)} onCompleteGlossary={change(setCompleteGlossary)}
                  />
                  <DestinationDetails plan={plan} skipDuplicates={skipDuplicates} />
                  {leftOut > 0 && (
                    <div className="flex min-h-11 items-center gap-3 rounded-lg border p-3" data-left-out>
                      <Checkbox id="lite-left-out" checked={acceptedLeftOut === leftOutKey} disabled={importing} onCheckedChange={(value) => setAcceptedLeftOut(value === true ? leftOutKey : "")} />
                      <Label htmlFor="lite-left-out" className="flex min-h-11 flex-1 cursor-pointer items-center text-sm leading-snug">
                        Importar o resto e deixar de fora {[
                          invalid > 0 ? countText(invalid, "linha com problema", "linhas com problema") : "",
                          glossary.unresolved > 0 ? countText(glossary.unresolved, "vínculo com problema", "vínculos com problema") : "",
                        ].filter(Boolean).join(" e ")}
                      </Label>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          {/* Confirm */}
          <div className="space-y-3">
            {failure && (
              <Alert variant="destructive">
                <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>A importação parou</AlertTitle>
                <AlertDescription className="space-y-2">
                  {failure.saved > 0 ? (
                    <>
                      <p>{countText(failure.saved, "card já está salvo", "cards já estão salvos")}. Tentar de novo salva só o que falta, sem repetir.</p>
                      <ul className="list-disc pl-5">{failure.lists.map((l) => <li key={l.listId} className="break-words">{l.folderTitle} › {l.listTitle}: {l.saved} de {l.total}</li>)}</ul>
                    </>
                  ) : <p>Nada foi salvo. Seu texto continua aqui: tente de novo.</p>}
                </AlertDescription>
              </Alert>
            )}
            {importing && progress && (
              <div className="space-y-1">
                <Progress value={percent} aria-label="Progresso da importação" aria-valuetext={`${progress.done} de ${progress.total}`} />
                <p className="text-sm text-muted-foreground">Salvando {progress.done} de {progress.total}…</p>
              </div>
            )}
            <p className="sr-only" role="status">{importing ? "Importando." : ""}</p>
            {blocked && !importing && <p id="import-blocked" className="text-sm text-muted-foreground">{blocked}</p>}
            {nothingNew && firstList?.listId ? (
              <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={() => navigate(firstStudyPath(firstList.listId!))}>
                <Play className="mr-2 h-4 w-4" aria-hidden="true" />Estudar “{firstList.listTitle}”
              </Button>
            ) : hasText && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button" className={`min-h-11 ${blocked ? "opacity-60" : ""}`} disabled={importing} aria-disabled={!!blocked} aria-describedby={blocked ? "import-blocked" : undefined}
                  onClick={() => void run(true)}
                >
                  {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Play className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {importing ? "Importando…" : failure ? "Tentar de novo e estudar" : "Importar e estudar"}
                </Button>
                <Button
                  type="button" variant="outline" className={`min-h-11 ${blocked ? "opacity-60" : ""}`} disabled={importing} aria-disabled={!!blocked} aria-describedby={blocked ? "import-blocked" : undefined}
                  onClick={() => void run(false)}
                >
                  {failure ? "Tentar de novo" : "Só importar"}
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      <AiPromptGenerator
        open={aiOpen}
        onOpenChange={setAiOpen}
        frontLang={beforeLang}
        backLang={afterLang}
        onPasteResponse={() => { if (outcome) startAgain(); }}
        onClosed={(reason) => {
          if (reason === "paste") {
            textRef.current?.scrollIntoView({ block: "center" });
            textRef.current?.focus();
          } else {
            document.querySelector<HTMLElement>('[data-tour="import-ai"]')?.focus();
          }
        }}
      />
    </main>
  );
}
