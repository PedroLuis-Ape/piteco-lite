import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buildGrammarContract, validateGrammarFile, type GrammarValidation } from "@/features/kits/grammarKit";
import { importGrammarItems, planGrammarImport, type ImportPlan } from "@/local/itemRepository";

interface ItemsImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  onImported: () => void;
}

interface Checked {
  validation: GrammarValidation;
  plan: ImportPlan | null;
  parseError: string | null;
}

/** Two steps: ask an AI for the file (the contract), then paste what it made, check it, and import. */
export function ItemsImportDialog({ open, onOpenChange, listId, onImported }: ItemsImportDialogProps) {
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("5");
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [partial, setPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const copyContract = async () => {
    const contract = buildGrammarContract({ topic: topic.trim() || undefined, items: Number(count) > 0 ? Number(count) : undefined, variationsPerItem: 12 });
    try {
      await navigator.clipboard.writeText(contract);
      toast.success("Contrato copiado. Cole na sua IA e peça o arquivo.");
    } catch {
      toast.error("Não consegui copiar. Tente de novo.");
    }
  };

  const check = async () => {
    setBusy(true);
    try {
      let data: unknown;
      try { data = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch (error) {
        setChecked({ validation: { ok: false, errors: [], warnings: [], items: [] }, plan: null, parseError: `Isso não é um JSON válido (${error instanceof Error ? error.message : "erro de leitura"}).` });
        return;
      }
      const validation = validateGrammarFile(data);
      setChecked({ validation, plan: await planGrammarImport(listId, validation), parseError: null });
      setPartial(false);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!checked) return;
    setBusy(true);
    try {
      const result = await importGrammarItems(listId, checked.validation, { allowPartial: partial });
      if (!result.applied) { toast.error(result.reason ?? "Nada foi importado."); return; }
      const { new: made, updated } = result.totals;
      toast.success(made + updated === 0 ? "Nada mudou: o arquivo já estava importado." : `${made} ${made === 1 ? "regra nova" : "regras novas"}, ${updated} ${updated === 1 ? "atualizada" : "atualizadas"}.`);
      setText(""); setChecked(null); onImported(); onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui importar.");
    } finally {
      setBusy(false);
    }
  };

  const hasErrors = Boolean(checked && (checked.parseError || checked.validation.errors.length > 0));
  const canRun = Boolean(checked && !checked.parseError && (checked.validation.ok || (partial && checked.validation.items.length > 0)) && (checked.plan?.items.length ?? 0) > 0);
  const summary = useMemo(() => {
    const totals = checked?.plan?.totals;
    return totals ? `${totals.new} nova(s) · ${totals.updated} atualizada(s) · ${totals.unchanged} igual(is) · ${totals.variationsNew} frase(s) nova(s)` : "";
  }, [checked]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" data-items-import="true">
        <DialogHeader>
          <DialogTitle>Importar itens de estudo</DialogTitle>
          <DialogDescription>Regras com várias frases, para treinar lacuna e correção de erro. Uma IA escreve o arquivo; o app confere antes de gravar.</DialogDescription>
        </DialogHeader>

        <section className="space-y-3 rounded-lg border bg-muted/20 p-3">
          <p className="text-sm font-medium">1. Peça o arquivo à sua IA</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
            <div className="space-y-1"><Label htmlFor="items-topic" className="text-xs">Tema</Label><Input id="items-topic" value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="ex.: crase antes de horas" /></div>
            <div className="space-y-1"><Label htmlFor="items-count" className="text-xs">Regras</Label><Input id="items-count" type="number" min={1} max={50} value={count} onChange={(event) => setCount(event.target.value)} /></div>
          </div>
          <Button type="button" variant="outline" onClick={() => void copyContract()}>Copiar contrato para a IA</Button>
          <p className="text-xs text-muted-foreground">Cole o contrato na IA e peça o arquivo. Se você usa a IA pelo MCP, ela lê o contrato e importa sozinha.</p>
          <p className="text-xs text-muted-foreground">
            Vários kits de uma vez, cada um na sua lista?{" "}
            <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => { onOpenChange(false); navigate("/import/super?conteudo=estudo-avancado"); }}>Use o Super Importador</button>
          </p>
        </section>

        <section className="space-y-2">
          <p className="text-sm font-medium">2. Cole o que ela escreveu</p>
          <Textarea value={text} onChange={(event) => { setText(event.target.value); setChecked(null); }} rows={8} placeholder='{ "contrato": "gramatica-pt@1", "itens": [ ... ] }' aria-label="Arquivo de itens" className="font-mono text-xs" />
          <Button type="button" onClick={() => void check()} disabled={busy || !text.trim()}>Conferir</Button>
        </section>

        {checked ? (
          <section className="space-y-3" data-items-check="true">
            {checked.parseError ? <p className="text-sm text-destructive">{checked.parseError}</p> : null}
            {checked.validation.errors.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-destructive">{checked.validation.errors.length} problema(s). Cole estas linhas de volta na IA para ela corrigir:</p>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-2 text-xs" data-items-errors="true">{checked.validation.errors.join("\n")}</pre>
              </div>
            ) : null}
            {checked.plan?.problems.length ? <p className="text-sm text-destructive">{checked.plan.problems.join(" · ")}</p> : null}
            {(checked.plan?.warnings.length ?? 0) > 0 ? (
              <details className="text-sm text-muted-foreground"><summary className="cursor-pointer">{checked.plan!.warnings.length} aviso(s)</summary><ul className="mt-1 list-disc space-y-1 pl-5">{checked.plan!.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>
            ) : null}
            {checked.plan && checked.plan.items.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium" data-items-summary="true">{summary}</p>
                <ul className="space-y-1 text-sm">
                  {checked.plan.items.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-baseline gap-2"><span className="font-mono text-xs text-muted-foreground">{entry.id}</span><span>{entry.title}</span><span className="text-xs text-muted-foreground">{entry.status === "new" ? "nova" : entry.status === "updated" ? "atualiza" : "igual"}{entry.revived ? " (volta da lixeira)" : ""}</span></li>
                  ))}
                </ul>
              </div>
            ) : null}
            {hasErrors && checked.validation.items.length > 0 ? (
              <div className="flex items-center gap-2"><Checkbox id="items-partial" checked={partial} onCheckedChange={(value) => setPartial(value === true)} /><Label htmlFor="items-partial" className="text-sm">Importar só o que está válido ({checked.validation.items.length})</Label></div>
            ) : null}
          </section>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" onClick={() => void run()} disabled={busy || !canRun} data-items-run="true">Importar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
