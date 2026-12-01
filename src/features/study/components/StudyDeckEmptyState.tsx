import { Database, ListChecks, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface StudyDeckEmptyStateProps {
  onRetry: () => void;
  onBack: () => void;
  isRetrying?: boolean;
  resourceLabel?: string;
  /** How many study rules (itens de estudo) the list has, when it has any. */
  rulesCount?: number;
  /** Opens the rules of the list, when it has any: a list may have rules and no flashcards. */
  onStudyRules?: () => void;
}

export function StudyDeckEmptyState({
  onRetry,
  onBack,
  isRetrying = false,
  resourceLabel = "lista",
  rulesCount = 0,
  onStudyRules,
}: StudyDeckEmptyStateProps) {
  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <Card className="mx-auto max-w-xl space-y-5 p-6 text-center sm:p-8">
        <Database className="mx-auto h-12 w-12 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">Nenhum card disponível</h1>
          <p className="text-muted-foreground">
            Esta {resourceLabel} não tem cards para jogar.
            Nenhum dado foi removido.
          </p>
        </div>
        {onStudyRules ? (
          <Button onClick={onStudyRules} className="w-full">
            <ListChecks className="mr-2 h-4 w-4" />
            Estudar as {rulesCount} {rulesCount === 1 ? "regra" : "regras"} desta lista
          </Button>
        ) : null}
        <Button variant={onStudyRules ? "outline" : "default"} onClick={onRetry} disabled={isRetrying} className="w-full">
          <RefreshCcw className="mr-2 h-4 w-4" />
          {isRetrying ? "Verificando..." : "Verificar novamente"}
        </Button>
        <Button variant="ghost" onClick={onBack} className="w-full">
          Voltar para a lista
        </Button>
      </Card>
    </div>
  );
}
