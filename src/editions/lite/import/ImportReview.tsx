/** What the import will do, in numbers first and card by card on demand, and what has to be corrected before. */
import { useState } from "react";
import { Check, ChevronDown, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GlossaryIssue, ImportPlan, PlannedDestination } from "./importPlan";
import { languageName } from "./languageOptions";
import type { EntryFix, ParsedEntry } from "./parseSimpleCards";

const PAGE_STEP = 100;
const FIRST_PAGE = 30;

export const countText = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function MoreButton({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return <Button type="button" variant="outline" className="min-h-11" onClick={onClick}>Mostrar mais ({left} restantes)</Button>;
}

// ---------------------------------------------------------------- numbers

function Figure({ value, label, note, alert }: { value: number | null; label: string; note?: string; alert?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end rounded-lg border p-3">
      <dt className="break-words text-sm text-muted-foreground">{label}{note ? <span className="block">{note}</span> : null}</dt>
      <dd className={`text-2xl font-bold tabular-nums ${alert ? "text-destructive" : ""}`}>{value ?? "…"}</dd>
    </div>
  );
}

/** `checking`: the cards of the lists found were not read yet, so what repeats is not known. No number is better than a wrong one. */
export function ImportSummary({ plan, pending, checking }: { plan: ImportPlan; pending: number; checking: boolean }) {
  const { totals } = plan;
  const known = (value: number) => (checking ? null : value);
  const fresh = (value: number) => (checking ? undefined : value === 0 ? "já existem" : value === 1 ? "1 nova" : `${value} novas`);
  const sentence = [
    countText(totals.cards, "card vai entrar", "cards vão entrar"),
    countText(totals.lists, "lista", "listas"),
    countText(totals.folders, "pasta", "pastas"),
    countText(totals.glossaryLinks, "vínculo de glossário", "vínculos de glossário"),
    countText(totals.duplicates, "repetido", "repetidos"),
    countText(pending, "pendência", "pendências"),
  ].join(", ");
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-import-summary aria-busy={checking}>
        <Figure value={known(totals.folders)} label={totals.folders === 1 ? "pasta" : "pastas"} note={fresh(totals.newFolders)} />
        <Figure value={known(totals.lists)} label={totals.lists === 1 ? "lista" : "listas"} note={fresh(totals.newLists)} />
        <Figure value={known(totals.cards)} label={totals.cards === 1 ? "card vai entrar" : "cards vão entrar"} />
        <Figure
          value={known(totals.glossaryLinks)} label={totals.glossaryLinks === 1 ? "vínculo de glossário" : "vínculos de glossário"}
          note={!checking && totals.completedLinks > 0 ? `${totals.completedLinks} em cards que você já tem` : undefined}
        />
        <Figure value={known(totals.duplicates)} label={totals.duplicates === 1 ? "repetido" : "repetidos"} />
        <Figure value={pending} label={pending === 1 ? "pendência" : "pendências"} alert={pending > 0} />
      </dl>
      <p className="sr-only" role="status">{checking ? "" : `${sentence}.`}</p>
    </>
  );
}

// ---------------------------------------------------------------- repeats

export interface RepeatOptionsProps {
  plan: ImportPlan;
  skipDuplicates: boolean;
  completeGlossary: boolean;
  disabled: boolean;
  onSkipDuplicates: (value: boolean) => void;
  onCompleteGlossary: (value: boolean) => void;
}

function Option({ id, label, checked, disabled, onChange }: { id: string; label: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm leading-snug">{label}</Label>
    </div>
  );
}

export function RepeatOptions({ plan, skipDuplicates, completeGlossary, disabled, onSkipDuplicates, onCompleteGlossary }: RepeatOptionsProps) {
  const inFile = plan.destinations.reduce((sum, d) => sum + d.duplicatesInFile, 0);
  const inList = plan.destinations.reduce((sum, d) => sum + d.duplicatesInList, 0);
  const { sameFront, keptStudentText } = plan.totals;
  const brings = plan.destinations.some((d) => d.preview.some((card) => card.duplicate === "list" && card.hints.length > 0));
  if (inFile + inList + sameFront === 0) return null;
  return (
    <section className="space-y-1 rounded-lg border p-3" aria-label="Cards repetidos">
      {inFile + inList > 0 && (
        <>
          <p className="text-sm">
            {inFile > 0 && <>{countText(inFile, "card se repete", "cards se repetem")} dentro da mesma lista do arquivo. </>}
            {inList > 0 && <>{countText(inList, "card já está", "cards já estão")} na lista de destino.</>}
          </p>
          <Option id="lite-skip-dups" label="Pular os repetidos" checked={skipDuplicates} disabled={disabled} onChange={onSkipDuplicates} />
          {brings && skipDuplicates && (
            <Option id="lite-complete-glossary" label="Completar o glossário dos cards que já tenho" checked={completeGlossary} disabled={disabled} onChange={onCompleteGlossary} />
          )}
        </>
      )}
      {keptStudentText > 0 && (
        <p className="text-sm text-muted-foreground">
          {countText(keptStudentText, "vínculo não entra porque o card já tem", "vínculos não entram porque os cards já têm")} outro sentido para a mesma palavra. O que você escreveu fica como está.
        </p>
      )}
      {sameFront > 0 && (
        <p className="text-sm text-muted-foreground">{countText(sameFront, "card tem", "cards têm")} a mesma frente de outro, com outro verso. {sameFront === 1 ? "Ele entra" : "Eles entram"} normalmente.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- corrections

function StateBadge({ problem }: { problem: boolean }) {
  return problem
    ? <Badge variant="destructive">Com problema</Badge>
    : <Badge variant="secondary"><Check className="mr-1 h-3 w-3" aria-hidden="true" />Corrigido</Badge>;
}

export interface CorrectionsProps {
  /** Lines with a problem, and the ones already corrected. */
  entries: readonly ParsedEntry[];
  fixes: Readonly<Record<number, EntryFix>>;
  issues: readonly GlossaryIssue[];
  disabled: boolean;
  onFixEntry: (id: number, fix: EntryFix) => void;
  onRemoveEntry: (id: number) => void;
  onFixPair: (key: string, text: string | null) => void;
}

function EntryFixer({ entry, fix, disabled, onFix, onRemove }: { entry: ParsedEntry; fix: EntryFix | undefined; disabled: boolean; onFix: (fix: EntryFix) => void; onRemove: () => void }) {
  const errorId = `import-line-${entry.id}-error`;
  const field = { disabled, className: "min-h-11 min-w-0", "aria-invalid": entry.error ? true : undefined, "aria-describedby": entry.error ? errorId : undefined } as const;
  const sides = typeof fix === "object" ? fix : { left: entry.left, right: entry.right };
  return (
    <li className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Linha {entry.line}</span>
        <StateBadge problem={!!entry.error} />
      </div>
      {entry.error && <p id={errorId} className="break-words text-sm text-destructive">{entry.error}</p>}
      {entry.onlyInFile ? (
        entry.raw && <p className="line-clamp-3 break-words rounded-md bg-muted/50 p-2 font-mono text-xs">{entry.raw}</p>
      ) : entry.cells ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`import-line-${entry.id}-front`}>Frente</Label>
            <Input {...field} id={`import-line-${entry.id}-front`} value={sides.left} onChange={(event) => onFix({ ...sides, left: event.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`import-line-${entry.id}-back`}>Verso</Label>
            <Input {...field} id={`import-line-${entry.id}-back`} value={sides.right} onChange={(event) => onFix({ ...sides, right: event.target.value })} />
          </div>
        </div>
      ) : (
        <Input {...field} aria-label={`Corrigir a linha ${entry.line}`} value={typeof fix === "string" ? fix : entry.raw} onChange={(event) => onFix(event.target.value)} />
      )}
      <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={onRemove}>
        <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Deixar a linha {entry.line} de fora
      </Button>
    </li>
  );
}

export function Corrections({ entries, fixes, issues, disabled, onFixEntry, onRemoveEntry, onFixPair }: CorrectionsProps) {
  const [shownEntries, setShownEntries] = useState(FIRST_PAGE);
  const [shownIssues, setShownIssues] = useState(FIRST_PAGE);
  if (entries.length + issues.length === 0) return null;
  return (
    <div className="space-y-5">
      {entries.length > 0 && (
        <section className="space-y-3" aria-labelledby="import-lines-title">
          <h3 id="import-lines-title" className="text-base font-semibold">Linhas para corrigir</h3>
          <p className="text-sm text-muted-foreground">Corrija o texto ou deixe a linha de fora.</p>
          <ul className="space-y-3">
            {entries.slice(0, shownEntries).map((entry) => (
              <EntryFixer key={entry.id} entry={entry} fix={fixes[entry.id]} disabled={disabled} onFix={(fix) => onFixEntry(entry.id, fix)} onRemove={() => onRemoveEntry(entry.id)} />
            ))}
          </ul>
          <MoreButton left={entries.length - shownEntries} onClick={() => setShownEntries((n) => n + PAGE_STEP)} />
        </section>
      )}
      {issues.length > 0 && (
        <section className="space-y-3" aria-labelledby="import-pairs-title">
          <h3 id="import-pairs-title" className="text-base font-semibold">Glossário para corrigir</h3>
          <p className="text-sm text-muted-foreground">Escreva palavra = tradução, com a palavra como ela aparece no card, ou deixe o vínculo de fora. O card entra de qualquer jeito.</p>
          <ul className="space-y-3">
            {issues.slice(0, shownIssues).map((issue) => (
              <li key={issue.key} className="space-y-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-medium">Linha {issue.line}, coluna {issue.column}: “{issue.card}”</span>
                  <StateBadge problem={!!issue.problem} />
                </div>
                {issue.problem && <p id={`import-pair-${issue.key}-error`} className="break-words text-sm text-destructive">{issue.problem}</p>}
                <Input
                  className="min-h-11 min-w-0" value={issue.raw} disabled={disabled} aria-label={`Vínculo da linha ${issue.line}`}
                  aria-invalid={issue.problem ? true : undefined} aria-describedby={issue.problem ? `import-pair-${issue.key}-error` : undefined}
                  onChange={(event) => onFixPair(issue.key, event.target.value)}
                />
                <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={() => onFixPair(issue.key, null)}>
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Deixar este vínculo de fora
                </Button>
              </li>
            ))}
          </ul>
          <MoreButton left={issues.length - shownIssues} onClick={() => setShownIssues((n) => n + PAGE_STEP)} />
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- card by card

function CardPreview({ destination, skipDuplicates }: { destination: PlannedDestination; skipDuplicates: boolean }) {
  const [shown, setShown] = useState(FIRST_PAGE);
  const front = `Frente · ${languageName(destination.langA)}`;
  const back = `Verso · ${languageName(destination.langB)}`;
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {destination.preview.slice(0, shown).map((card) => (
          <li key={card.entryId} className="space-y-2 rounded-lg border p-3">
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
              <div className="min-w-0"><p className="text-xs font-semibold text-muted-foreground">{front}</p><p className="whitespace-pre-line break-words">{card.front}</p></div>
              <div className="min-w-0"><p className="text-xs font-semibold text-muted-foreground">{back}</p><p className="whitespace-pre-line break-words">{card.back}</p></div>
            </div>
            {card.hints.length > 0 && (
              <p className="break-words text-sm"><span className="font-semibold">Glossário: </span>{card.hints.map((hint) => `${hint.text} = ${hint.translation}`).join("; ")}</p>
            )}
            {card.duplicate && (
              <Badge variant="secondary">{card.duplicate === "list" ? "Já está na lista" : "Repetido no arquivo"}{skipDuplicates ? ", será pulado" : ""}</Badge>
            )}
          </li>
        ))}
      </ul>
      <MoreButton left={destination.preview.length - shown} onClick={() => setShown((n) => n + PAGE_STEP)} />
    </div>
  );
}

export function DestinationDetails({ plan, skipDuplicates }: { plan: ImportPlan; skipDuplicates: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(FIRST_PAGE);
  if (plan.destinations.length === 0) return null;
  return (
    <section className="space-y-3" aria-labelledby="import-details-title">
      <h3 id="import-details-title" className="text-base font-semibold">{plan.destinations.length === 1 ? "Prévia" : "Listas do arquivo"}</h3>
      <ul className="space-y-2">
        {plan.destinations.slice(0, shown).map((destination, index) => {
          const expanded = open === destination.key;
          const links = destination.preview.reduce((sum, card) => sum + card.hints.length, 0);
          return (
            <li key={destination.key} className="rounded-lg border">
              <button
                type="button" aria-expanded={expanded} aria-controls={`import-destination-${index}`} onClick={() => setOpen(expanded ? null : destination.key)}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg p-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{destination.folderTitle} › {destination.listTitle}</span>
                  <span className="block break-words text-sm text-muted-foreground">
                    {languageName(destination.langA)} → {languageName(destination.langB)} · {countText(destination.preview.length, "card", "cards")}
                    {links > 0 ? ` · ${countText(links, "vínculo", "vínculos")}` : ""} · {destination.listId ? "lista que já existe" : destination.folderId ? "lista nova" : "pasta e lista novas"}
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <div id={`import-destination-${index}`} hidden={!expanded} className="border-t p-3">
                {expanded && <CardPreview destination={destination} skipDuplicates={skipDuplicates} />}
              </div>
            </li>
          );
        })}
      </ul>
      <MoreButton left={plan.destinations.length - shown} onClick={() => setShown((n) => n + PAGE_STEP)} />
    </section>
  );
}
