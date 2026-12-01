/**
 * "Criar flashcards com IA": a dialog that builds a prompt for an outside AI. Local text only: no API, no network.
 * The student copies the prompt, pastes it into the AI of their choice, copies the answer and pastes it in the importer.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ClipboardCheck, Copy, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AI_CONTENT_TYPES, AI_LEVELS, DEFAULT_AI_QUANTITY, MAX_AI_QUANTITY, buildAiPrompt } from "./buildAiPrompt";
import { LITE_LANGUAGES, languageLabel } from "./languageOptions";

export interface AiPromptGeneratorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Language of the text before the slash, as the importer has it now. */
  frontLang: string;
  /** Language of the text after the slash. */
  backLang: string;
  /** The student wants to go back to the paste box with the AI's answer. */
  onPasteResponse: () => void;
}

const STEPS = [
  "Escolha o tema e a quantidade.",
  "Confira os idiomas e os lados.",
  "Copie o prompt e cole na IA externa.",
  "Copie apenas os flashcards retornados.",
  "Cole no importador, confira a prévia e confirme.",
];

const NO_VALUE = "none";

function LanguageSelect({ value, onChange, id }: { value: string; onChange: (code: string) => void; id: string }) {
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

export function AiPromptGenerator({ open, onOpenChange, frontLang, backLang, onPasteResponse }: AiPromptGeneratorProps) {
  const [front, setFront] = useState(frontLang);
  const [back, setBack] = useState(backLang);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("");
  const [quantity, setQuantity] = useState(String(DEFAULT_AI_QUANTITY));
  const [contentType, setContentType] = useState("palavras");
  const [context, setContext] = useState("");
  const [extra, setExtra] = useState("");

  // Every time the dialog opens it starts from what the importer has now; the student may adjust it here.
  useEffect(() => {
    if (open) {
      setFront(frontLang);
      setBack(backLang);
    }
  }, [open, frontLang, backLang]);

  const prompt = useMemo(
    () => buildAiPrompt({ frontLang: front, backLang: back, topic, level, quantity: Number(quantity), contentType, context, extra }),
    [front, back, topic, level, quantity, contentType, context, extra],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success("Prompt copiado. Cole na IA que você usa.");
    } catch {
      toast.error("Não consegui copiar. Selecione o texto do prompt e copie com Ctrl+C.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
            Criar flashcards com IA
          </DialogTitle>
          <DialogDescription>
            O Piteco monta o pedido. Quem cria os flashcards é a IA que você escolher, fora do aplicativo.
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-2">
              <span className="font-semibold text-primary">{i + 1}.</span>
              <span className="min-w-0 break-words">{step}</span>
            </li>
          ))}
        </ol>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ai-topic">Tema ou assunto (opcional)</Label>
            <Input id="ai-topic" className="min-h-11" value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} placeholder="Ex.: viagens, restaurante, trabalho" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-front">Idioma da frente (antes da barra)</Label>
            <LanguageSelect id="ai-front" value={front} onChange={setFront} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ai-back">Idioma do verso (depois da barra)</Label>
            <LanguageSelect id="ai-back" value={back} onChange={setBack} />
          </div>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => { setFront(back); setBack(front); }}>
              <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" />
              Inverter idiomas
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-level">Nível</Label>
            <Select value={level || NO_VALUE} onValueChange={(v) => setLevel(v === NO_VALUE ? "" : v)}>
              <SelectTrigger id="ai-level" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {AI_LEVELS.map((l) => (
                  <SelectItem key={l || NO_VALUE} value={l || NO_VALUE}>{l || "Não informar"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ai-quantity">Quantidade</Label>
            <Input
              id="ai-quantity" className="min-h-11" type="number" inputMode="numeric" min={1} max={MAX_AI_QUANTITY}
              value={quantity} onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ai-type">Tipo de conteúdo</Label>
            <Select value={contentType || NO_VALUE} onValueChange={(v) => setContentType(v === NO_VALUE ? "" : v)}>
              <SelectTrigger id="ai-type" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {AI_CONTENT_TYPES.map((t) => (
                  <SelectItem key={t.value || NO_VALUE} value={t.value || NO_VALUE}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ai-context">Contexto ou objetivo (opcional)</Label>
            <Input id="ai-context" className="min-h-11" value={context} maxLength={400} onChange={(e) => setContext(e.target.value)} placeholder="Ex.: uma viagem de trabalho para Londres" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ai-extra">Orientações adicionais (opcional)</Label>
            <Textarea id="ai-extra" rows={2} value={extra} maxLength={800} onChange={(e) => setExtra(e.target.value)} placeholder="Ex.: use um tom informal" />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ai-prompt">Prompt pronto</Label>
          <Textarea id="ai-prompt" readOnly rows={10} value={prompt} className="min-w-0 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        </div>

        <Alert>
          <TriangleAlert className="h-4 w-4" />
          <AlertDescription>
            A IA pode errar. Confira os flashcards na prévia do importador antes de confirmar.
          </AlertDescription>
        </Alert>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" onClick={copy}>
            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
            Copiar prompt
          </Button>
          <Button
            type="button" className="min-h-11"
            onClick={() => { onOpenChange(false); onPasteResponse(); }}
          >
            <ClipboardCheck className="mr-2 h-4 w-4" aria-hidden="true" />
            Colar resposta no importador
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default AiPromptGenerator;
