import { useEffect, type ReactNode } from "react";
import { BarChart3, ChevronDown } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { StudyProgressMetrics } from "@/features/study/lib/studyProgressMetrics";
import { setMasteryRepeatEnabled } from "@/features/study/lib/masteryRepeatRequest";
import { cn } from "@/lib/utils";
import "./studyMobileLayout.css";

type StudyProgressHudProps = {
  metrics: StudyProgressMetrics;
  overallTotal: number;
  currentRoundTotal: number;
  roundNumber: number;
  isMasteryMode: boolean;
  correctCount: number;
  errorCount: number;
  skippedCount: number;
  pendingReview?: number;
  unseenRemaining?: number;
  /** Shown at the right of the second line (points, streak and time of Estudo avançado). */
  extras?: ReactNode;
  /** Modes without skipping leave the skipped count out. */
  showSkipped?: boolean;
  className?: string;
};

const ScoreLine = ({
  correctCount,
  errorCount,
  skippedCount,
  showSkipped = true,
  className,
}: Pick<StudyProgressHudProps, "correctCount" | "errorCount" | "skippedCount" | "showSkipped" | "className">) => (
  <div className={cn("flex shrink-0 items-center gap-3 font-semibold tabular-nums", className)}>
    <span className="text-success" title="Acertos">✓ {correctCount}</span>
    <span className="text-destructive" title="Erros">✗ {errorCount}</span>
    {showSkipped ? <span className="text-warning" title="Pulados">⊘ {skippedCount}</span> : null}
  </div>
);

/**
 * Compact two-line progress HUD, the same in every study game and in Estudo avançado.
 *
 * First line: where you are ("3 de 20"), the bar of the whole effective session and its percent (which opens the
 * details). Second line: right, wrong and skipped, and whatever the mode adds on the right.
 */
export function StudyProgressHud({
  metrics,
  overallTotal,
  currentRoundTotal,
  roundNumber,
  isMasteryMode,
  correctCount,
  errorCount,
  skippedCount,
  pendingReview = 0,
  unseenRemaining = 0,
  extras,
  showSkipped = true,
  className,
}: StudyProgressHudProps) {
  const roundedOverallPercent = Math.round(metrics.overallPercent);
  const roundedRoundPercent = Math.round(metrics.roundPercent);

  // The shared feedback panel is used by several game modes. Publishing the
  // current flow from the HUD keeps the optional repeat button strictly scoped
  // to Rodadas de Domínio without threading another prop through every view.
  useEffect(() => {
    setMasteryRepeatEnabled(isMasteryMode);
    return () => setMasteryRepeatEnabled(false);
  }, [isMasteryMode]);

  const position = isMasteryMode
    ? `Rodada ${roundNumber} · ${metrics.roundPosition} de ${currentRoundTotal}`
    : `${metrics.roundPosition} de ${currentRoundTotal}`;

  return (
    <div
      className={cn(
        "rounded-xl border bg-card/90 px-3 py-2 shadow-sm backdrop-blur",
        className,
      )}
      data-testid="study-progress-hud"
    >
      <div className="flex items-center gap-2.5">
        <span
          data-study-card-position="true"
          className="inline-flex min-w-0 shrink-0 items-center gap-1.5 truncate text-sm font-semibold tabular-nums text-foreground"
          aria-label={`Posição atual: ${isMasteryMode ? `Rodada ${roundNumber}, card ${metrics.roundPosition} de ${currentRoundTotal}` : `card ${metrics.roundPosition} de ${currentRoundTotal}`}`}
        >
          <BarChart3 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {position}
        </span>
        <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={roundedOverallPercent} aria-label={`Progresso geral: ${roundedOverallPercent}%`}>
          <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-primary transition-[width]" style={{ width: `${Math.min(100, Math.max(0, metrics.overallPercent))}%` }} />
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md px-1 text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Abrir detalhes do progresso geral: ${roundedOverallPercent}%`}
            >
              <strong className="text-sm tabular-nums text-foreground">{roundedOverallPercent}%</strong>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3 p-4">
            <div>
              <p className="font-semibold">Progresso da sessão</p>
              <p className="text-xs text-muted-foreground">
                {isMasteryMode
                  ? "Conta apenas cards únicos já dominados."
                  : "Acompanha sua posição no baralho efetivo desta sessão."}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-sm">
                <span>{isMasteryMode ? "Dominados" : "Percorridos"}</span>
                <strong className="tabular-nums">
                  {metrics.overallCompleted} / {overallTotal}
                </strong>
              </div>
              <Progress value={metrics.overallPercent} className="h-2" />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-muted/60 p-2">
                <span className="block text-muted-foreground">Restantes</span>
                <strong className="text-base tabular-nums">{metrics.overallRemaining}</strong>
              </div>
              <div className="rounded-lg bg-muted/60 p-2">
                <span className="block text-muted-foreground">Rodada atual</span>
                <strong className="text-base tabular-nums">
                  {metrics.roundPosition} / {currentRoundTotal}
                </strong>
              </div>
              {isMasteryMode && (
                <>
                  <div className="rounded-lg bg-muted/60 p-2">
                    <span className="block text-muted-foreground">Para revisar</span>
                    <strong className="text-base tabular-nums">{pendingReview}</strong>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-2">
                    <span className="block text-muted-foreground">Ainda inéditos</span>
                    <strong className="text-base tabular-nums">{unseenRemaining}</strong>
                  </div>
                </>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground sm:text-sm">
        <ScoreLine correctCount={correctCount} errorCount={errorCount} skippedCount={skippedCount} showSkipped={showSkipped} />
        {isMasteryMode ? (
          <span className="hidden truncate tabular-nums sm:inline">{metrics.overallCompleted}/{overallTotal} dominados</span>
        ) : null}
        {extras ? <span className="flex shrink-0 items-center gap-3 tabular-nums">{extras}</span> : null}
      </div>
    </div>
  );
}
