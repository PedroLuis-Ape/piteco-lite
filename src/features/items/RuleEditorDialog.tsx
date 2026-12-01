/**
 * Writing or editing one rule of Estudo avançado by hand: the rule, its sheet (what it means, why, formula, when to
 * use it, contrasts, checks, traps) and the sentences to practise it. Saving goes through the same checks and import
 * as a file from an AI, so every new sentence brings its flashcard to the list too.
 */
import { useEffect, useMemo, useState } from "react";
import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { validateGrammarFile } from "@/features/kits/grammarKit";
import { importGrammarItems, setVariationPedagogy, trashStudyVariation, type StoredItem } from "@/local/itemRepository";
import { LABEL_SEPARATOR, PAIR_SEPARATOR, draftFromItem, draftToFile, emptyDraft, newSentence, parseBulkSentences, pedagogyPatchOf, removedSentences, type DraftSentence, type RuleDraft } from "./ruleDraft";
import { ACTIVITY_INTENTS, INTENT_LABELS, OBLIGATION_LABELS, STRUCTURE_OBLIGATIONS, intentFitsExercise, instructionOf, type ActivityIntent, type StructureObligation } from "./activityPedagogy";

interface RuleEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  /** The rule to edit; null writes a new one. */
  item: StoredItem | null;
  onSaved: () => void;
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help ? <p className="text-xs text-muted-foreground">{help}</p> : null}
    </div>
  );
}

/** The messages of the contract, said about this rule: "frase v2" instead of the item id. */
function readable(message: string, externalId: string): string {
  return message
    .replace(`item "${externalId}", variação `, "frase ")
    .replace(`item "${externalId}": `, "")
    .replace(/^item "[^"]+": /, "");
}

function SentenceEditor({ sentence, index, onChange, onRemove }: { sentence: DraftSentence; index: number; onChange: (next: DraftSentence) => void; onRemove: () => void }) {
  const at = (name: string) => `sentence-${sentence.key}-${name}`;
  const set = (patch: Partial<DraftSentence>) => onChange({ ...sentence, ...patch });
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-3" data-rule-sentence={sentence.exercicio}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">Frase {index + 1}</span>
          <div className="grid grid-cols-2 rounded-xl border-2 p-0.5 text-sm" role="group" aria-label={`Tipo da frase ${index + 1}`}>
            {(["lacuna", "correcao"] as const).map((kind) => (
              <button key={kind} type="button" aria-pressed={sentence.exercicio === kind} onClick={() => set({ exercicio: kind })} className={cn("min-h-10 rounded-lg px-3 font-semibold", sentence.exercicio === kind ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {kind === "lacuna" ? "Lacuna" : "Achar o erro"}
              </button>
            ))}
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-destructive" aria-label={`Tirar a frase ${index + 1}`} title="Tirar a frase" onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
      </div>

      {sentence.exercicio === "lacuna" ? (
        <>
          <Field id={at("frase")} label="Frase com a lacuna" help="Marque a lacuna com dois sublinhados: __">
            <Input id={at("frase")} value={sentence.frase} onChange={(event) => set({ frase: event.target.value })} placeholder="Never __ seen anything like this." />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={at("resposta")} label="Resposta">
              <Input id={at("resposta")} value={sentence.resposta} onChange={(event) => set({ resposta: event.target.value })} placeholder="have I" />
            </Field>
            <Field id={at("aceitas")} label="Outras respostas certas" help="Uma por linha (opcional).">
              <Textarea id={at("aceitas")} rows={2} value={sentence.aceitas} onChange={(event) => set({ aceitas: event.target.value })} />
            </Field>
          </div>
        </>
      ) : (
        <>
          <Field id={at("frase")} label="Frase como o aluno vê">
            <Input id={at("frase")} value={sentence.frase} onChange={(event) => set({ frase: event.target.value })} placeholder="Never I have seen anything like this." />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={sentence.correta} onCheckedChange={(checked) => set({ correta: checked === true })} />
            Esta frase está certa (o aluno precisa perceber que não há erro)
          </label>
          {sentence.correta ? (
            <Field id={at("destaque")} label="Trecho em destaque" help="A parte da frase que mostra a regra.">
              <Input id={at("destaque")} value={sentence.destaque} onChange={(event) => set({ destaque: event.target.value })} />
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={at("erro")} label="Trecho errado" help="Copiado exatamente como está na frase.">
                <Input id={at("erro")} value={sentence.erro} onChange={(event) => set({ erro: event.target.value })} placeholder="I have" />
              </Field>
              <Field id={at("correcao")} label="Como fica certo">
                <Input id={at("correcao")} value={sentence.correcao} onChange={(event) => set({ correcao: event.target.value })} placeholder="have I" />
              </Field>
              <Field id={at("aceitas")} label="Outras correções certas" help="Uma por linha (opcional).">
                <Textarea id={at("aceitas")} rows={2} value={sentence.aceitas} onChange={(event) => set({ aceitas: event.target.value })} />
              </Field>
            </div>
          )}
        </>
      )}
      <Field id={at("explicacao")} label="Por que (uma frase curta)" help="Aparece depois da resposta e no verso do flashcard.">
        <Input id={at("explicacao")} value={sentence.explicacao} onChange={(event) => set({ explicacao: event.target.value })} placeholder="Never no início: o auxiliar vem antes do sujeito." />
      </Field>
      <details className="rounded-lg border bg-muted/30 px-3 py-1.5" data-sentence-pedagogy="true">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-primary">Enunciado, intenção e contrastes</summary>
        <div className="flex flex-col gap-3 pb-2 pt-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={at("intencao")} label="Intenção pedagógica">
              <select id={at("intencao")} value={sentence.intencao} onChange={(event) => set({ intencao: event.target.value as ActivityIntent | "" })} className="h-11 rounded-xl border-2 bg-background px-3 text-sm">
                <option value="">Automática ({INTENT_LABELS[instructionOf({ exercicio: sentence.exercicio, frase: sentence.frase }).intent]})</option>
                {ACTIVITY_INTENTS.filter((intent) => intentFitsExercise(intent, sentence.exercicio)).map((intent) => <option key={intent} value={intent}>{INTENT_LABELS[intent]}</option>)}
              </select>
            </Field>
            <Field id={at("estrutura")} label="Estrutura treinada" help="Opcional (ex.: Negative Inversion).">
              <Input id={at("estrutura")} value={sentence.estrutura} onChange={(event) => set({ estrutura: event.target.value })} />
            </Field>
          </div>
          <Field id={at("enunciado")} label="Enunciado" help="O que o aluno deve fazer, sem revelar a resposta. Vazio: o padrão abaixo.">
            <Textarea id={at("enunciado")} rows={2} value={sentence.enunciado} onChange={(event) => set({ enunciado: event.target.value })} placeholder={instructionOf({ exercicio: sentence.exercicio, frase: sentence.frase, intencao: sentence.intencao || undefined, estrutura: sentence.estrutura || undefined }).text} />
          </Field>
          <Field id={at("obrigatoriedade")} label="Nesta frase, a estrutura é">
            <select id={at("obrigatoriedade")} value={sentence.obrigatoriedade} onChange={(event) => set({ obrigatoriedade: event.target.value as StructureObligation | "" })} className="h-11 rounded-xl border-2 bg-background px-3 text-sm">
              <option value="">Não informado</option>
              {STRUCTURE_OBLIGATIONS.map((value) => <option key={value} value={value}>{OBLIGATION_LABELS[value]}</option>)}
            </select>
          </Field>
          <Field id={at("condicoes")} label="Quando a estrutura é obrigatória, opcional ou inadequada" help="Opcional.">
            <Textarea id={at("condicoes")} rows={2} value={sentence.condicoes} onChange={(event) => set({ condicoes: event.target.value })} />
          </Field>
          <Field id={at("contrastes")} label="Contrastes (frases lado a lado, cada uma avaliada)" help={`Uma por linha: rótulo ${LABEL_SEPARATOR} frase ${PAIR_SEPARATOR} correta | menos_natural | fora_da_tarefa | incorreta ${PAIR_SEPARATOR} motivo. Rótulo e motivo são opcionais.`}>
            <Textarea id={at("contrastes")} rows={3} value={sentence.contrastes} onChange={(event) => set({ contrastes: event.target.value })} placeholder={`Invertida ${LABEL_SEPARATOR} Hardly had I finished speaking. ${PAIR_SEPARATOR} correta`} />
          </Field>
        </div>
      </details>
    </li>
  );
}

export function RuleEditorDialog({ open, onOpenChange, listId, item, onSaved }: RuleEditorDialogProps) {
  const [draft, setDraft] = useState<RuleDraft>(() => (item ? draftFromItem(item) : emptyDraft()));
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState("");
  const bulkParsed = useMemo(() => parseBulkSentences(bulk), [bulk]);

  useEffect(() => {
    if (!open) return;
    setDraft(item ? draftFromItem(item) : emptyDraft());
    setProblems([]);
  }, [open, item]);

  const set = (patch: Partial<RuleDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const text = (name: keyof RuleDraft) => ({ id: `rule-${String(name)}`, value: String(draft[name] ?? ""), onChange: (event: { target: { value: string } }) => set({ [name]: event.target.value } as Partial<RuleDraft>) });
  const counts = useMemo(() => ({ lacuna: draft.sentences.filter((s) => s.exercicio === "lacuna").length, correcao: draft.sentences.filter((s) => s.exercicio === "correcao").length }), [draft.sentences]);

  const save = async () => {
    setSaving(true);
    try {
      const { file, externalId } = draftToFile(draft);
      const validation = validateGrammarFile(file);
      if (!validation.ok) { setProblems(validation.errors.map((message) => readable(message, externalId))); return; }
      const result = await importGrammarItems(listId, validation);
      if (!result.applied) { setProblems([result.reason ?? "Não consegui salvar.", ...result.problems].map((message) => readable(message, externalId))); return; }
      for (const id of removedSentences(item, draft)) await trashStudyVariation(id);
      // A field cleared in the editor is cleared in the sentence (the import alone keeps what the file does not carry).
      for (const sentence of draft.sentences) if (sentence.storedId) await setVariationPedagogy(sentence.storedId, pedagogyPatchOf(sentence));
      const warnings = validation.warnings.map((message) => readable(message, externalId));
      toast.success(item ? "Regra salva." : "Regra criada, com os flashcards das frases novas.", warnings.length ? { description: warnings[0] } : undefined);
      onSaved();
      onOpenChange(false);
    } catch (error) {
      setProblems([error instanceof Error ? error.message : "Não consegui salvar."]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 p-0" data-rule-editor="true">
        <DialogHeader className="border-b px-4 py-3 sm:px-6">
          <DialogTitle>{item ? "Editar regra" : "Nova regra"}</DialogTitle>
          <DialogDescription>A regra, a ficha que explica e as frases para praticar. Cada frase nova vira também um flashcard.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4 sm:px-6">
          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-primary">A regra</h3>
            <Field id="rule-regra" label="Regra em uma frase"><Input {...text("regra")} placeholder="Expressão negativa no início → auxiliar antes do sujeito." /></Field>
            <Field id="rule-explicacao" label="Explicação curta"><Textarea rows={2} {...text("explicacao")} /></Field>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">A ficha (para entender)</h3>
            <Field id="rule-ideia" label="O que representa" help="A ideia ou o efeito que a regra cria."><Textarea rows={2} {...text("ideia")} /></Field>
            <Field id="rule-porque" label="Por que funciona assim" help="A lógica, ou uma imagem fácil de lembrar."><Textarea rows={2} {...text("porque")} /></Field>
            <Field id="rule-formula" label="Fórmula"><Input {...text("formula")} placeholder="Never / Rarely + auxiliar + sujeito + verbo" /></Field>
            <Field id="rule-quando_usar" label="Quando usar"><Textarea rows={2} {...text("quando_usar")} /></Field>
            <Field id="rule-contraste" label="Comum → como a regra pede" help={`Um par por linha, separado por ${PAIR_SEPARATOR}`}>
              <Textarea rows={2} {...text("contraste")} placeholder={`I have never seen this. ${PAIR_SEPARATOR} Never have I seen this.`} />
            </Field>
            <Field id="rule-checagem" label="Perguntas para checar se entendeu" help={`Uma por linha: pergunta ${PAIR_SEPARATOR} resposta`}>
              <Textarea rows={2} {...text("checagem")} placeholder={`"In no time" inverte? ${PAIR_SEPARATOR} Não: significa rapidamente.`} />
            </Field>
            <Field id="rule-excecoes" label="Armadilhas e exceções" help="Uma por linha."><Textarea rows={2} {...text("excecoes")} /></Field>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">Frases para praticar</h3>
              <span className="text-xs text-muted-foreground">{counts.lacuna} de lacuna · {counts.correcao} de achar o erro</span>
            </div>
            <ul className="flex flex-col gap-3">
              {draft.sentences.map((sentence, index) => (
                <SentenceEditor
                  key={sentence.key}
                  sentence={sentence}
                  index={index}
                  onChange={(next) => setDraft((current) => ({ ...current, sentences: current.sentences.map((entry) => (entry.key === next.key ? next : entry)) }))}
                  onRemove={() => setDraft((current) => ({ ...current, sentences: current.sentences.filter((entry) => entry.key !== sentence.key) }))}
                />
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="min-h-11 w-auto gap-1.5" onClick={() => setDraft((current) => ({ ...current, sentences: [...current.sentences, newSentence("lacuna")] }))}><Plus className="h-4 w-4" />Frase de lacuna</Button>
              <Button type="button" variant="outline" size="sm" className="min-h-11 w-auto gap-1.5" onClick={() => setDraft((current) => ({ ...current, sentences: [...current.sentences, newSentence("correcao")] }))}><Plus className="h-4 w-4" />Frase de achar o erro</Button>
              <Button type="button" variant="outline" size="sm" className="min-h-11 w-auto gap-1.5" aria-expanded={bulkOpen} onClick={() => setBulkOpen((open) => !open)} data-rule-bulk="true"><ClipboardPaste className="h-4 w-4" />Colar várias frases</Button>
            </div>
            {bulkOpen ? (
              <div className="space-y-2 rounded-xl border border-dashed p-3">
                <Label htmlFor="rule-bulk">Uma frase por linha</Label>
                <Textarea id="rule-bulk" rows={6} value={bulk} onChange={(event) => setBulk(event.target.value)}
                  placeholder={`Chegamos __ 8h. ${PAIR_SEPARATOR} às\nA reunião começa as 14h. ${PAIR_SEPARATOR} as ${PAIR_SEPARATOR} às\nEstou aqui desde as 7h. ${PAIR_SEPARATOR} certa ${PAIR_SEPARATOR} desde as 7h`} />
                <p className="text-xs text-muted-foreground">
                  Lacuna: frase com __ {PAIR_SEPARATOR} resposta (outras certas depois de |). Achar o erro: frase {PAIR_SEPARATOR} trecho errado {PAIR_SEPARATOR} correção.
                  Frase certa: frase {PAIR_SEPARATOR} certa {PAIR_SEPARATOR} destaque. Um porquê curto pode vir depois de // .
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" className="w-auto" disabled={bulkParsed.sentences.length === 0} onClick={() => {
                    setDraft((current) => ({
                      ...current,
                      // A first sentence left empty is replaced, not kept as a blank row.
                      sentences: [...current.sentences.filter((entry) => entry.frase.trim() || entry.storedId), ...bulkParsed.sentences],
                    }));
                    setBulk("");
                    setBulkOpen(false);
                  }}>Adicionar {bulkParsed.sentences.length} {bulkParsed.sentences.length === 1 ? "frase" : "frases"}</Button>
                  {bulkParsed.rejected.length ? (
                    <span className="text-xs text-destructive" role="status">{bulkParsed.rejected.length} {bulkParsed.rejected.length === 1 ? "linha não entendida" : "linhas não entendidas"}: {bulkParsed.rejected.slice(0, 2).join(" · ")}</span>
                  ) : null}
                </div>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">Dica: quanto mais frases variadas, menos você decora as respostas. Um banco pode ter centenas: a prática usa 20 por rodada, ou segue contínua.</p>
          </section>

          {problems.length ? (
            <div className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
              <p className="font-semibold text-destructive">Falta acertar antes de salvar:</p>
              <ul className="list-disc space-y-1 pl-5">{problems.slice(0, 12).map((problem) => <li key={problem} className="break-words">{problem}</li>)}</ul>
            </div>
          ) : null}
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 border-t px-4 py-3 sm:flex sm:px-6">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button type="button" className="min-h-11" onClick={() => void save()} disabled={saving} data-rule-save="true">{saving ? "Salvando…" : "Salvar regra"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
