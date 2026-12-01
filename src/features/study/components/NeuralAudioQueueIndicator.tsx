import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { getNeuralAudioStatus, isNeuralAudioQueuePaused, setNeuralAudioQueuePaused, subscribeNeuralAudioStatus } from "@/features/study/lib/neuralAudioQueue";
import { getUrgentNeuralGenerations, subscribeUrgentNeuralGenerations } from "@/features/study/lib/offlineNeuralTts";

export function neuralAudioStatusText(status: ReturnType<typeof getNeuralAudioStatus>, paused: boolean): string {
  const count = `Áudios: ${status.done}/${status.total}`;
  const errors = status.failed ? ` · ${status.failed} com erro` : "";
  if (paused) return `${count} · em pausa${errors}`;
  if (status.state === "engine-retrying") return `${count} · o motor de voz falhou; tentando de novo em instantes`;
  if (status.state === "paused-no-engine") return `${count} · o motor de voz não carregou; reinicie o app`;
  return `${count}${errors}`;
}

export function useNeuralAudioStatus() {
  const [status, setStatus] = useState(getNeuralAudioStatus);
  const [paused, setPaused] = useState(isNeuralAudioQueuePaused);
  useEffect(() => subscribeNeuralAudioStatus(() => {
    setStatus(getNeuralAudioStatus());
    setPaused(isNeuralAudioQueuePaused());
  }), []);
  return { status, paused };
}

export function NeuralAudioPauseButton({ paused }: { paused: boolean }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-6 w-6 shrink-0"
      aria-label={paused ? "Retomar a geração de áudios" : "Pausar a geração de áudios"}
      title={paused ? "Retomar a geração de áudios" : "Pausar a geração de áudios"}
      onClick={() => setNeuralAudioQueuePaused(!paused)}
    >
      {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
    </Button>
  );
}

/** Small and out of the way: progress outside study, and only an urgent generation during it. */
export function NeuralAudioQueueIndicator({ inline = false, floatingLeft = "left-3" }: { inline?: boolean; floatingLeft?: string } = {}) {
  const { pathname } = useLocation();
  const { status, paused } = useNeuralAudioStatus();
  const [urgent, setUrgent] = useState(getUrgentNeuralGenerations);
  useEffect(() => subscribeUrgentNeuralGenerations(() => setUrgent(getUrgentNeuralGenerations())), []);

  const studying = isActiveStudyPath(pathname);
  const finished = status.total === 0 || (status.done + status.failed >= status.total && !status.failed);
  const showProgress = !studying && (paused || !finished);
  if (!urgent && !showProgress) return null;

  return (
    <div
      className={inline
        ? "flex items-center justify-between gap-1 px-1 text-[13px] text-muted-foreground"
        : `pointer-events-auto fixed bottom-3 ${floatingLeft} z-40 flex max-w-[calc(100vw-6rem)] items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground`}
      role="status"
      aria-live="polite"
    >
      {urgent > 0 && <span>Gerando áudio…</span>}
      {showProgress && (
        <>
          {urgent > 0 && <span aria-hidden="true">·</span>}
          <span className="truncate">{neuralAudioStatusText(status, paused)}</span>
          <NeuralAudioPauseButton paused={paused} />
        </>
      )}
    </div>
  );
}
