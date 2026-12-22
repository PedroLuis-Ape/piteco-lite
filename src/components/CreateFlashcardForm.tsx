import { EDITION_FEATURES } from "@/editions/features";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle, Loader2, Play, Plus, ImageIcon, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supportsImages } from "@/features/study/lib/studyTypeConfig";
import { CardImageField } from "@/components/CardImageField";
import { WordHintEditor } from "@/features/study/components/WordHintEditor";
import { isLiteEdition } from "@/editions/edition";
import { isPersonalEdition } from "@/local/personalEdition";
import { forgetWordIndex } from "@/local/wordLookup";
import { WordExistsHint } from "@/features/words/WordExistsHint";
import { warmWordIndex } from "@/features/words/useWordCheck";
import type { WordHint } from "@/features/study/lib/wordHints";

interface CreateFlashcardFormProps {
  /**
   * Stores the card. It must resolve only after the card is stored and reject when nothing was stored: the form
   * keeps everything that was typed and offers to try again. A screen that failed to refresh is not a rejection.
   */
  onAdd: (term: string, translation: string, hint?: string, imageUrlA?: string, imageUrlB?: string, wordHints?: WordHint[]) => Promise<unknown>;
  /** Offers "Salvar e estudar" (Lite). Called after the card is stored. */
  onStudy?: () => void;
  /** With no text in the form, "Salvar e estudar" just starts when the list already has cards. */
  hasCards?: boolean;
  labelA?: string;
  labelB?: string;
  /** Sample texts inside the empty fields (Lite), in the languages of the list. */
  exampleA?: string;
  exampleB?: string;
  studyType?: string;
  /** Puts the cursor on the front when the form opens. */
  autoFocus?: boolean;
}

type Side = "term" | "translation";
type AfterSave = "another" | "study";

function failureReason(error: unknown): string {
  return (error instanceof Error ? error.message : typeof error === "string" ? error : "").trim();
}

export const CreateFlashcardForm = ({
  onAdd,
  onStudy,
  hasCards = false,
  labelA = "Lado A (Termo)",
  labelB = "Lado B (Tradução)",
  exampleA,
  exampleB,
  studyType = "language",
  autoFocus = false,
}: CreateFlashcardFormProps) => {
  const [term, setTerm] = useState("");
  const [translation, setTranslation] = useState("");
  const [hint, setHint] = useState("");
  const lite = isLiteEdition();
  // The Lite runs on the same desktop runtime but has its own form.
  const personal = isPersonalEdition() && !lite;
  // The Personal and the Lite keep the optional description closed until it is wanted.
  const collapsibleHint = personal || lite;
  const [showHint, setShowHint] = useState(false);
  const [imageUrlA, setImageUrlA] = useState("");
  const [imageUrlB, setImageUrlB] = useState("");
  const [imageBusyA, setImageBusyA] = useState(false);
  const [imageBusyB, setImageBusyB] = useState(false);
  const [wordHints, setWordHints] = useState<WordHint[]>([]);
  const [saving, setSaving] = useState<AfterSave | null>(null);
  const [failure, setFailure] = useState<{ reason: string; after: AfterSave } | null>(null);
  const [missing, setMissing] = useState<Partial<Record<Side, string>>>({});
  const termRef = useRef<HTMLInputElement>(null);
  const translationRef = useRef<HTMLInputElement>(null);
  const hintRef = useRef<HTMLTextAreaElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  // A second tap, click or Enter can arrive before React draws the disabled button.
  const submitting = useRef(false);
  const errorId = useId();

  const showImages = EDITION_FEATURES.media && supportsImages(studyType);
  const showWordHints = EDITION_FEATURES.glossary && studyType === "language";
  const imagesBusy = imageBusyA || imageBusyB;

  useEffect(() => {
    if (autoFocus) termRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (failure) retryRef.current?.focus();
  }, [failure]);

  const edit = (side: Side, value: string) => {
    if (side === "term") setTerm(value);
    else setTranslation(value);
    if (missing[side] && value.trim()) setMissing((current) => ({ ...current, [side]: undefined }));
  };

  const save = async (after: AfterSave) => {
    if (submitting.current || imagesBusy) return;

    // Nothing typed and cards already in the list: the student only wants to start.
    if (after === "study" && hasCards && !term.trim() && !translation.trim() && !hint.trim()) {
      onStudy?.();
      return;
    }

    const nextMissing: Partial<Record<Side, string>> = {};
    if (!term.trim()) nextMissing.term = `Escreva o texto de “${labelA}”.`;
    if (!translation.trim()) nextMissing.translation = `Escreva o texto de “${labelB}”.`;
    setMissing(nextMissing);
    if (nextMissing.term || nextMissing.translation) {
      setFailure(null);
      (nextMissing.term ? termRef : translationRef).current?.focus();
      return;
    }

    // Filter out empty word hints before saving
    const validHints = wordHints.filter(h => h.text.trim() && h.translation.trim());

    submitting.current = true;
    setSaving(after);
    setFailure(null);
    try {
      await onAdd(
        term,
        translation,
        hint.trim() || undefined,
        imageUrlA.trim() || undefined,
        imageUrlB.trim() || undefined,
        validHints.length > 0 ? validHints : undefined,
      );
    } catch (error) {
      setFailure({ reason: failureReason(error), after });
      return;
    } finally {
      submitting.current = false;
      setSaving(null);
    }

    forgetWordIndex();
    setTerm("");
    setTranslation("");
    setHint("");
    setImageUrlA("");
    setImageUrlB("");
    setWordHints([]);
    toast.success("Flashcard criado com sucesso!");
    if (after === "study" && onStudy) onStudy();
    else termRef.current?.focus();
  };

  const sideField = (side: Side) => {
    const isTerm = side === "term";
    const label = isTerm ? labelA : labelB;
    const error = missing[side];
    const messageId = `${errorId}-${side}`;
    return (
      <div className="space-y-2">
        <Label htmlFor={side} className="text-foreground">
          {label}
        </Label>
        <Input
          id={side}
          ref={isTerm ? termRef : translationRef}
          value={isTerm ? term : translation}
          onChange={(e) => edit(side, e.target.value)}
          placeholder={lite ? (isTerm ? exampleA : exampleB) : `Digite o conteúdo para ${label}...`}
          className={error ? "bg-background border-destructive" : "bg-background"}
          readOnly={saving !== null}
          autoComplete="off"
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? messageId : undefined}
        />
        {error && (
          <p id={messageId} className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {EDITION_FEATURES.glossary && personal && <WordExistsHint text={isTerm ? term : translation} />}
      </div>
    );
  };

  const addLabel = saving === "another" ? "Salvando…" : lite ? "Salvar e criar outro" : personal ? "Adicionar" : "Adicionar Flashcard";
  const addIcon = (size: string) => saving === "another"
    ? <Loader2 className={`${size} motion-safe:animate-spin`} aria-hidden="true" />
    : <Plus className={size} aria-hidden="true" />;
  const blocked = saving !== null || imagesBusy;
  const openHint = () => {
    setShowHint(true);
    requestAnimationFrame(() => hintRef.current?.focus());
  };

  return (
    <Card className={personal ? "p-4" : lite ? "p-4 sm:p-5" : "p-6 bg-gradient-to-br from-card to-muted/10 shadow-[var(--shadow-card)]"}>
      <form noValidate aria-busy={saving !== null} onFocus={personal ? warmWordIndex : undefined} onSubmit={(event) => { event.preventDefault(); void save("another"); }} className={personal ? "space-y-3" : "space-y-4"}>
        {personal && <h2 className="text-[15px] font-extrabold">Novo flashcard</h2>}
        <div className={personal ? "grid gap-3 md:grid-cols-2" : "space-y-4"}>
          {sideField("term")}
          {sideField("translation")}
        </div>

        {(!collapsibleHint || showHint || hint) && <div className="space-y-2">
          <Label htmlFor="hint" className="text-foreground flex items-center gap-2">
            {lite ? "Dica" : "Descrição / Dica"}{" "}
            <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
          </Label>
          <Textarea
            id="hint"
            ref={hintRef}
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            readOnly={saving !== null}
            placeholder="Adicione uma explicação, observação ou dica para este card..."
            className="bg-background resize-none"
            rows={2}
          />
        </div>}

        {showImages && (
          <div className="space-y-3 p-3 border rounded-lg bg-muted/20">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ImageIcon className="h-4 w-4" />
              Imagens (opcional)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <CardImageField id="image-url-a" label="Imagem Lado A" value={imageUrlA} onChange={setImageUrlA} onBusyChange={setImageBusyA} />
              <CardImageField id="image-url-b" label="Imagem Lado B" value={imageUrlB} onChange={setImageUrlB} onBusyChange={setImageBusyB} />
            </div>
          </div>
        )}

        {showWordHints && (
          <WordHintEditor
            value={wordHints}
            onChange={setWordHints}
            sourceText={term}
            sourceTextB={translation}
            labelA={labelA}
            labelB={labelB}
          />
        )}

        {/* The button text shows the state; this line says it to a screen reader without moving the focus. */}
        <p role="status" aria-live="polite" className="sr-only">{saving ? "Salvando…" : ""}</p>

        {failure && (
          <div role="alert" className="space-y-2 rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">
            <p className="flex items-start gap-1.5 font-medium text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0">O card não foi salvo. O que você escreveu continua aqui.</span>
            </p>
            {failure.reason && <p className="break-words text-foreground">Motivo: {failure.reason}</p>}
            <Button ref={retryRef} type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => void save(failure.after)}>
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Tentar novamente
            </Button>
          </div>
        )}

        {personal ? (
          <div className="flex items-center justify-between gap-2">
            {!showHint && !hint ? (
              <Button type="button" variant="ghost" size="sm" className="w-auto text-muted-foreground" onClick={openHint}>
                <Plus className="mr-1.5 h-4 w-4" />
                Descrição
              </Button>
            ) : <span />}
            <Button type="submit" variant="outline" className="w-auto" disabled={blocked}>
              {addIcon("mr-1.5 h-4 w-4")}
              {addLabel}
            </Button>
          </div>
        ) : lite ? (
          <div className="space-y-2">
            {!showHint && !hint && (
              <Button type="button" variant="ghost" className="min-h-11 w-auto px-2 text-muted-foreground" onClick={openHint}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Adicionar dica
              </Button>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" className="h-auto min-h-12 w-full whitespace-normal sm:flex-1" disabled={blocked}>
                {addIcon("mr-2 h-5 w-5 shrink-0")}
                {addLabel}
              </Button>
              {onStudy && (
                <Button type="button" variant="outline" className="h-auto min-h-12 w-full whitespace-normal sm:flex-1" disabled={blocked} onClick={() => void save("study")}>
                  {saving === "study"
                    ? <Loader2 className="mr-2 h-5 w-5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                    : <Play className="mr-2 h-5 w-5 shrink-0" aria-hidden="true" />}
                  {saving === "study" ? "Salvando…" : "Salvar e estudar"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <Button type="submit" className="w-full" size="lg" disabled={blocked}>
            {addIcon("mr-2 h-5 w-5")}
            {addLabel}
          </Button>
        )}
      </form>
    </Card>
  );
};
