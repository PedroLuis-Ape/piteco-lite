import { useState } from "react";
import { isLiteEdition } from "@/editions/edition";
import { Volume2, VolumeX } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { readFlipEntryAudioPreference, writeFlipEntryAudioPreference } from "../lib/flipEntryAudioPreference";

/**
 * Configurações › Voz: whether the voice starts by itself when you move to another card. Normal: the sound comes only
 * when you press the button. Automatic: the card is read when it appears, with a short cooldown so voices never pile up
 * (autoSpeakCooldown.ts). The same choice the Flip session sheet shows as "Áudio ao trocar".
 */
export function AutoSpeakSettingsCard() {
  const [automatic, setAutomatic] = useState(() => readFlipEntryAudioPreference("language"));
  const choose = (next: boolean) => {
    setAutomatic(next);
    writeFlipEntryAudioPreference(next, "language");
    writeFlipEntryAudioPreference(next, "knowledge");
  };
  const options = [
    { value: false, icon: VolumeX, title: "Normal", text: "O som só toca quando eu aperto o botão." },
    { value: true, icon: Volume2, title: "Automático", text: "O som toca sozinho quando eu passo de um card para o outro, com uma pausa curta para as vozes não se sobreporem." },
  ];
  return (
    <Card data-auto-speak-settings="true">
      <CardHeader>
        <CardTitle className="text-lg">Som ao trocar de card</CardTitle>
        <CardDescription>{isLiteEdition() ? "Vale para todos os modos de jogo (Flip, Escrita, Múltipla escolha, Ordenar e o misto)." : "Vale para todos os modos de jogo (Flip, Escrita, Múltipla escolha, Ordenar, Pronúncia e o misto)."} Fala o lado que aparece, nunca a resposta. O botão de som continua funcionando nos dois jeitos.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2" role="radiogroup" aria-label="Som ao trocar de card">
        {options.map(({ value, icon: Icon, title, text }) => (
          <button
            key={title}
            type="button"
            role="radio"
            aria-checked={automatic === value}
            onClick={() => choose(value)}
            className={cn(
              "flex min-h-14 items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              automatic === value ? "border-primary bg-primary/10" : "hover:bg-muted/50",
            )}
          >
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-base font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{text}</span>
            </span>
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
