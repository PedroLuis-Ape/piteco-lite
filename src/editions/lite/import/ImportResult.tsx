/** What an import wrote, with the way to every list. It outlives the screen, because "Importar e estudar" leaves it. */
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Play, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { firstStudyPath } from "@/features/study/lib/studyLaunchParams";
import { countText } from "./ImportReview";

export interface ImportOutcome {
  /** In the order of the file; includes the lists where nothing was new. */
  lists: Array<{ id: string; title: string; folderTitle: string; newCards: number }>;
  imported: number;
  glossaryLinks: number;
  duplicates: number;
  /** Lines and glossary pairs the student left out. */
  leftOutLines: number;
  leftOutPairs: number;
}

const STORAGE_KEY = "piteco-lite:last-import";

export function rememberOutcome(outcome: ImportOutcome): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(outcome));
  } catch {
    // Without storage the lists are still in the Biblioteca.
  }
}

export function lastOutcome(): ImportOutcome | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as ImportOutcome | null;
    return Array.isArray(parsed?.lists) ? parsed : null;
  } catch {
    return null;
  }
}

export function outcomeSentence(outcome: ImportOutcome): string {
  const parts = [`${countText(outcome.imported, "card novo", "cards novos")} em ${countText(outcome.lists.length, "lista", "listas")}`];
  if (outcome.glossaryLinks > 0) parts.push(countText(outcome.glossaryLinks, "vínculo de glossário", "vínculos de glossário"));
  return parts.join(", ");
}

export function ImportResult({ outcome, onAgain }: { outcome: ImportOutcome; onAgain: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const incomplete = outcome.leftOutLines + outcome.leftOutPairs > 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle ref={title} tabIndex={-1} className="flex items-center gap-2 text-lg focus-visible:outline-none">
          {incomplete
            ? <TriangleAlert className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            : <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />}
          {incomplete ? "Importação concluída, com itens de fora" : "Importação concluída"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-1 text-sm" data-import-result>
          <li><strong>{outcome.imported}</strong> {outcome.imported === 1 ? "card importado" : "cards importados"}</li>
          <li><strong>{outcome.glossaryLinks}</strong> {outcome.glossaryLinks === 1 ? "vínculo de glossário guardado" : "vínculos de glossário guardados"}</li>
          {outcome.duplicates > 0 && <li><strong>{outcome.duplicates}</strong> {outcome.duplicates === 1 ? "repetido pulado" : "repetidos pulados"}</li>}
          {outcome.leftOutLines > 0 && <li><strong>{outcome.leftOutLines}</strong> {outcome.leftOutLines === 1 ? "linha ficou de fora" : "linhas ficaram de fora"}</li>}
          {outcome.leftOutPairs > 0 && <li><strong>{outcome.leftOutPairs}</strong> {outcome.leftOutPairs === 1 ? "vínculo ficou de fora" : "vínculos ficaram de fora"}</li>}
        </ul>
        <ul className="space-y-2" aria-label="Listas deste arquivo">
          {outcome.lists.map((list) => (
            <li key={list.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 pl-3">
              <span className="min-w-0 flex-1 basis-40">
                <Link to={`/list/${list.id}`} className="block break-words py-1 font-medium underline-offset-4 hover:underline">{list.title}</Link>
                <span className="block break-words text-sm text-muted-foreground">{list.folderTitle} · {countText(list.newCards, "card novo", "cards novos")}</span>
              </span>
              <Button asChild className="min-h-11">
                <Link to={firstStudyPath(list.id)} aria-label={`Estudar ${list.title}`}><Play className="mr-2 h-4 w-4" aria-hidden="true" />Estudar</Link>
              </Button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="min-h-11" onClick={onAgain}>Importar mais</Button>
      </CardContent>
    </Card>
  );
}
