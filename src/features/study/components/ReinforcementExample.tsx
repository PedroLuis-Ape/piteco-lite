import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTTS } from "../hooks/useTTS";
import { getSpeechRate } from "./SpeechRateControl";
import { InteractiveText } from "./InteractiveText";

export function ReinforcementExample({ term, translation, langA, langB, ttsEnabled, wordHints }: {
  wordHints?: unknown;
  term: string;
  translation?: string | null;
  langA: string;
  langB: string;
  ttsEnabled: boolean;
}) {
  const { speak } = useTTS();
  return (
    <details className="mx-auto max-w-2xl rounded-lg border px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">Ver a frase original</summary>
      {([[term, langA, "A"], [translation, langB, "B"]] as const).map(([text, language, side]) => text && (
        <div key={side} className="mt-2 flex items-center justify-between gap-2">
          <p className="min-w-0 break-words text-sm">
            <InteractiveText text={text} side={side} wordHints={wordHints} speakOnHintClick={ttsEnabled} speakLang={language} />
          </p>
          {ttsEnabled && <Button variant="ghost" size="icon" className="shrink-0"
            aria-label={side === "A" ? "Ouvir frase original" : "Ouvir tradução da frase"}
            onClick={() => {
              const rate = getSpeechRate();
              void speak(text, { langOverride: language, rate, mode: rate === 0.5 ? "word-by-word" : "natural" });
            }}><Volume2 className="h-4 w-4" /></Button>}
        </div>
      ))}
    </details>
  );
}
