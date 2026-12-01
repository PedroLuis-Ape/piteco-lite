import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isDesktopLocalRuntime } from "@/local";
import { useTTS } from "../hooks/useTTS";
import { readingGapMs } from "../lib/clausePauses";
import { getNeuralPauseMode } from "../lib/neuralVoiceSettings";
import { splitReadingChunks } from "../lib/readingChunks";
import { resolveTtsRequest } from "../lib/resolveTtsRequest";
import { SpeechRateControl, getSpeechRate } from "./SpeechRateControl";

interface TextReaderProps {
  text: string;
  /** What to fall back on when the text itself does not say which language it is in (the folder's languages). */
  fallbackLanguages?: Array<string | null | undefined>;
}

/**
 * A text shown as it is and read aloud with the voice of the app: sentence by sentence, the next one prepared while the
 * current one plays, the sentence being read marked, and a click on any sentence starting from there.
 */
export function TextReader({ text, fallbackLanguages = [] }: TextReaderProps) {
  const { speak, stop } = useTTS();
  const chunks = useMemo(() => splitReadingChunks(text), [text]);
  const language = useMemo(() => {
    const found = resolveTtsRequest(text.slice(0, 3000));
    if (found.status === "identified" && found.language) return found.language;
    return fallbackLanguages.find((candidate): candidate is string => Boolean(candidate)) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, fallbackLanguages.join("|")]);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState<number | null>(null);
  const session = useRef(0);
  const playingRef = useRef(false);
  const activeChunk = useRef<HTMLSpanElement | null>(null);

  const halt = () => {
    session.current += 1;
    playingRef.current = false;
    stop();
    setPlaying(false);
    setCurrent(null);
  };

  // A different text, or leaving the page, ends the reading.
  // Only speech this reader started is stopped: it must not cut off audio playing elsewhere.
  useEffect(() => () => { session.current += 1; if (playingRef.current) { playingRef.current = false; stop(); } }, [text, stop]);
  useEffect(() => { activeChunk.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [current]);

  const prepare = (index: number) => {
    const next = chunks.slice(index).find((chunk) => chunk.spoken);
    if (!next || !language || !isDesktopLocalRuntime()) return;
    void import("../lib/offlineNeuralTts").then(({ preloadOfflineNeuralTts }) => preloadOfflineNeuralTts(next.spoken, language, { priority: 1, rate: getSpeechRate() })).catch(() => { /* it is made when its turn comes */ });
  };

  const play = async (from = 0) => {
    const mine = ++session.current;
    playingRef.current = true;
    setPlaying(true);
    for (let index = from; index < chunks.length; index += 1) {
      if (mine !== session.current) return;
      const chunk = chunks[index];
      const mode = getNeuralPauseMode((language ?? "").split("-")[0].toLowerCase());
      if (!chunk.spoken) {
        // A blank line is a paragraph: a longer breath than between sentences.
        if (/\n\s*\n/.test(text.slice(chunk.start, chunk.end))) await new Promise((resolve) => setTimeout(resolve, readingGapMs(mode, "paragraph")));
        continue;
      }
      setCurrent(index);
      prepare(index + 1);
      const result = await speak(chunk.spoken, { langOverride: language ?? undefined, rate: getSpeechRate() });
      if (mine !== session.current) return;
      const gap = readingGapMs(mode, "sentence");
      if (result.success && gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
      if (mine !== session.current) return;
      if (!result.success && result.reason !== "cancelled") {
        if (result.reason !== "language-undetermined") toast.error("Não consegui ler este trecho em voz alta.");
        break;
      }
    }
    if (mine === session.current) {
      playingRef.current = false;
      setPlaying(false);
      setCurrent(null);
    }
  };

  const hasSpeech = chunks.some((chunk) => chunk.spoken);

  return (
    <div className="space-y-3" data-text-reader="true">
      {hasSpeech ? (
        <div className="flex flex-wrap items-center gap-2">
          {playing ? (
            <Button type="button" variant="default" size="sm" className="w-auto gap-1.5" onClick={halt} aria-label="Parar a leitura"><Square className="h-4 w-4" />Parar</Button>
          ) : (
            <Button type="button" variant="default" size="sm" className="w-auto gap-1.5" onClick={() => void play(0)} aria-label="Ouvir o texto"><Play className="h-4 w-4" />Ouvir</Button>
          )}
          <SpeechRateControl />
          <span className="text-xs text-muted-foreground">Clique em uma frase para ouvir a partir dela.</span>
        </div>
      ) : null}
      <div className="whitespace-pre-wrap font-sans text-base leading-relaxed" lang={language ?? undefined}>
        {chunks.map((chunk, index) => {
          const content = text.slice(chunk.start, chunk.end);
          if (!chunk.spoken) return <span key={index}>{content}</span>;
          return (
            <span
              key={index}
              ref={current === index ? activeChunk : undefined}
              data-reading={current === index ? "true" : undefined}
              className={cn("cursor-pointer rounded px-0.5 transition-colors hover:bg-muted/60", current === index && "bg-primary/20")}
              onClick={() => { if (!window.getSelection()?.toString()) void play(index); }}
            >
              {content}
            </span>
          );
        })}
      </div>
    </div>
  );
}
