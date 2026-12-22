/** Início › "Criar flashcards": the form at once, with where the card goes in one line that can be changed. Route: /create. */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { CreateFlashcardForm } from "@/components/CreateFlashcardForm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useOptionalInstitution } from "@/contexts/InstitutionContext";
import { invalidateFlashcardDerivedState } from "@/features/cards/lib/derivedStateInvalidation";
import { firstStudyPath } from "@/features/study/lib/studyLaunchParams";
import { goBack } from "@/lib/navigationPolicy";
import { DEFAULT_FOLDER_TITLE } from "../defaultFolder";
import { buildExampleLines } from "../import/buildAiPrompt";
import { listImportDestinations, type ImportFolderOption, type ImportListOption } from "../import/importQueries";
import { LanguagePicker } from "../import/LanguagePicker";
import { languageName } from "../import/languageOptions";
import { destinationOfList, initialDestination, NEXT_LIST_TITLE, rememberedListId, rememberList, saveQuickCard, type QuickDestination } from "./quickList";

const NEW_LIST = "create";
const DEFAULT_FOLDER = "default";

interface Library {
  lists: ImportListOption[];
  folders: ImportFolderOption[];
}

function DestinationEditor({ id, library, destination, onChange, onDone }: {
  id: string;
  library: Library;
  destination: QuickDestination;
  onChange: (destination: QuickDestination) => void;
  onDone: () => void;
}) {
  const firstField = useRef<HTMLButtonElement>(null);
  useEffect(() => firstField.current?.focus(), []);
  const { listId, langA, langB } = destination;
  const defaultFolder = library.folders.find((f) => !f.parentTitle && f.title === DEFAULT_FOLDER_TITLE);

  return (
    <div id={id} className="space-y-3 border-t pt-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-list`}>Lista</Label>
        <Select
          value={listId ?? NEW_LIST}
          onValueChange={(value) => {
            const list = library.lists.find((l) => l.id === value);
            onChange(list ? destinationOfList(list) : {
              ...destination, listId: null, cardCount: 0,
              listTitle: listId ? NEXT_LIST_TITLE : destination.listTitle,
              folderId: defaultFolder?.id ?? null, folderTitle: DEFAULT_FOLDER_TITLE,
            });
          }}
        >
          <SelectTrigger ref={firstField} id={`${id}-list`} className="min-h-11 w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NEW_LIST}>Criar uma lista nova</SelectItem>
            {library.lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.folderTitle ? `${l.folderTitle} › ${l.title}` : l.title}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {listId ? (
        <p className="text-sm text-muted-foreground">Os idiomas são os desta lista: {languageName(langA)} → {languageName(langB)}. Para mudá-los, abra a lista e use Configurações.</p>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-title`}>Nome da lista</Label>
            <Input id={`${id}-title`} className="min-h-11" maxLength={160} value={destination.listTitle} onChange={(event) => onChange({ ...destination, listTitle: event.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-a`}>Idioma da frente</Label>
              <LanguagePicker id={`${id}-a`} value={langA} onChange={(code) => onChange({ ...destination, langA: code })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-b`}>Idioma do verso</Label>
              <LanguagePicker id={`${id}-b`} value={langB} onChange={(code) => onChange({ ...destination, langB: code })} />
            </div>
          </div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange({ ...destination, langA: langB, langB: langA })}>
            <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" />
            Inverter idiomas
          </Button>
          {library.folders.length > (defaultFolder ? 1 : 0) && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-folder`}>Pasta</Label>
              <Select
                value={destination.folderId && destination.folderId !== defaultFolder?.id ? destination.folderId : DEFAULT_FOLDER}
                onValueChange={(value) => {
                  const folder = library.folders.find((f) => f.id === value) ?? defaultFolder;
                  onChange({ ...destination, folderId: folder?.id ?? null, folderTitle: folder?.title ?? DEFAULT_FOLDER_TITLE });
                }}
              >
                <SelectTrigger id={`${id}-folder`} className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_FOLDER}>{DEFAULT_FOLDER_TITLE}</SelectItem>
                  {library.folders.filter((f) => f.id !== defaultFolder?.id).map((f) => <SelectItem key={f.id} value={f.id}>{f.parentTitle ? `${f.parentTitle} › ${f.title}` : f.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </>
      )}
      <Button type="button" className="min-h-11" onClick={onDone}>Pronto</Button>
    </div>
  );
}

export default function LiteCreatePage() {
  const { userId } = useAuth();
  const institutionId = useOptionalInstitution()?.selectedInstitution?.id ?? null;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [library, setLibrary] = useState<Library | null>(null);
  const [failed, setFailed] = useState(false);
  const [destination, setDestination] = useState<QuickDestination | null>(null);
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  const changeButton = useRef<HTMLButtonElement>(null);
  // "Salvar e estudar" runs right after the save, before React renders the new destination.
  const savedListId = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await listImportDestinations(userId);
      setLibrary(data);
      setDestination((current) => current ?? initialDestination(data, rememberedListId()));
      setFailed(false);
    } catch (error) {
      console.error("[lite-create] could not read the library:", error);
      setFailed(true);
    }
  }, [userId]);
  useEffect(() => void load(), [load]);

  const add = async (term: string, translation: string, hint?: string) => {
    if (!userId || !institutionId || !destination) throw new Error("A sua biblioteca ainda está abrindo.");
    if (!destination.listId && !destination.listTitle.trim()) throw new Error("Dê um nome para a lista em Alterar.");
    const saved = await saveQuickCard(userId, institutionId, destination, { term, translation, hint });
    savedListId.current = saved.listId;
    setDestination(saved);
    if (saved.listId) rememberList(saved.listId);
    invalidateFlashcardDerivedState(queryClient);
    // The new list has to be in the choices; a failure here does not touch the card.
    if (!destination.listId) void listImportDestinations(userId).then(setLibrary).catch(() => undefined);
  };

  const sample = destination && buildExampleLines(destination.langA, destination.langB);
  const example = sample && !sample.generic ? sample.lines[0].split(" / ") : undefined;

  const changeDestination = (next: QuickDestination) => {
    savedListId.current = null;
    setDestination(next);
  };

  const closeEditor = () => {
    setEditing(false);
    changeButton.current?.focus();
  };

  return (
    <main className="container mx-auto max-w-2xl space-y-4 px-4 py-4 pb-28 md:p-8 md:pb-28">
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" aria-label="Voltar" className="min-h-11 min-w-11 shrink-0" onClick={() => goBack(navigate, { fallback: "/dashboard" })}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">Criar flashcards</h1>
      </div>

      {failed && (
        <Card role="alert" className="space-y-3 p-4">
          <p className="font-medium">Não consegui abrir a sua biblioteca.</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void load()}>Tentar novamente</Button>
        </Card>
      )}

      {destination && library && (
        <>
          <Card className="space-y-3 p-3 sm:p-4" data-tour="create-destination">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="min-w-0 flex-1 basis-40 break-words text-sm" data-quick-destination>
                <span className="sr-only">Destino: </span>
                <strong>{destination.listTitle || "Lista sem nome"}</strong> · {languageName(destination.langA)} → {languageName(destination.langB)}
              </p>
              <Button
                ref={changeButton} type="button" variant="outline" className="min-h-11 w-auto" aria-expanded={editing} aria-controls={editorId}
                aria-label="Alterar a lista e os idiomas" onClick={() => (editing ? closeEditor() : setEditing(true))}
              >
                {editing ? "Fechar" : "Alterar"}
              </Button>
            </div>
            {editing && <DestinationEditor id={editorId} library={library} destination={destination} onChange={changeDestination} onDone={closeEditor} />}
          </Card>

          <CreateFlashcardForm
            autoFocus
            onAdd={add}
            onStudy={() => {
              const listId = savedListId.current ?? destination.listId;
              if (listId) navigate(firstStudyPath(listId));
            }}
            hasCards={destination.cardCount > 0}
            labelA={`Frente · ${languageName(destination.langA)}`}
            labelB={`Verso · ${languageName(destination.langB)}`}
            exampleA={example && `Ex.: ${example[0]}`}
            exampleB={example && `Ex.: ${example[1]}`}
          />

          {destination.listId && destination.cardCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-muted-foreground">{destination.cardCount} {destination.cardCount === 1 ? "card" : "cards"} em “{destination.listTitle}”.</p>
              <Button type="button" variant="ghost" className="min-h-11 w-auto" onClick={() => navigate(`/list/${destination.listId}`)}>Ver a lista</Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
