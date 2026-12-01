import { useEffect, useState } from "react";
import { FlaskConical, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cancelOfflineNeuralTts, speakWithOfflineNeuralTts } from "@/features/study/lib/offlineNeuralTts";
import { PAUSE_LABEL, PAUSE_MODES, type PauseMode } from "@/features/study/lib/clausePauses";
import { getLangLabel } from "@/features/study/lib/languages";
import { getNeuralPauseMode, NEURAL_LANGUAGES, NEURAL_VOICES, neuralVoiceForLanguage, setNeuralPauseMode, setNeuralVoiceForLanguage } from "@/features/study/lib/neuralVoiceSettings";
import { getSpeechRate } from "./SpeechRateControl";

/** Sentences with what the voice finds hard: commas, colons, accents, numbers, quotes. */
const SAMPLES: Record<string, string> = {
  pt: 'Olá, tudo bem? Hoje é segunda-feira, dia 4 de novembro; a reunião começa às 8h30. O café custa R$ 12,50, mas, com 15% de desconto, sai por menos. Ele disse: "não sei" e saiu, sem pressa.',
  en: 'Hello, how are you? Today is Monday, November 4th; the meeting starts at 8:30. The coffee costs $12.50, but, with a 15% discount, it is cheaper. He said: "I don\'t know," and left, in no hurry.',
  es: "Hola, ¿cómo estás? Hoy es lunes, 4 de noviembre; la reunión empieza a las 8:30. El café cuesta 12,50 euros, pero, con un 15% de descuento, sale más barato.",
  fr: "Bonjour, comment allez-vous ? Aujourd'hui, c'est lundi 4 novembre ; la réunion commence à 8 h 30. Le café coûte 12,50 euros, mais, avec 15 % de réduction, il coûte moins.",
};

/**
 * Hear the same sentences with each voice and with each level of pause, then keep what sounds right. Nothing here changes
 * the saved choices until a button says so.
 */
export function VoiceLabCard() {
  const [language, setLanguage] = useState("pt");
  const [text, setText] = useState(SAMPLES.pt);
  const [voice, setVoice] = useState(() => neuralVoiceForLanguage("pt"));
  const [savedMode, setSavedMode] = useState<PauseMode>(() => getNeuralPauseMode("pt"));
  const [mode, setMode] = useState<PauseMode>(() => getNeuralPauseMode("pt"));
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => () => cancelOfflineNeuralTts(), []);

  const chooseLanguage = (code: string) => {
    cancelOfflineNeuralTts();
    setPlaying(null);
    setLanguage(code);
    setText(SAMPLES[code] ?? "");
    setVoice(neuralVoiceForLanguage(code));
    setSavedMode(getNeuralPauseMode(code));
    setMode(getNeuralPauseMode(code));
  };

  const hear = async (label: string, options: { voice: string; pauses: PauseMode }) => {
    if (!text.trim()) { toast.info("Escreva um texto para ouvir."); return; }
    cancelOfflineNeuralTts();
    setPlaying(label);
    try {
      const result = await speakWithOfflineNeuralTts(text, language, { ...options, rate: getSpeechRate() });
      if (!result) toast.error("A voz neural não está disponível neste computador.");
      else if (!result.success && result.reason !== "cancelled") toast.error("Não consegui gerar esse áudio.");
    } finally {
      setPlaying((current) => (current === label ? null : current));
    }
  };

  const keepVoice = (choice: string) => {
    setNeuralVoiceForLanguage(language, choice);
    setVoice(choice);
    toast.success(`Voz ${choice} para ${getLangLabel(language)}. Os áudios desse idioma serão gerados de novo em segundo plano.`);
  };

  const keepPauses = (choice: PauseMode) => {
    setNeuralPauseMode(language, choice);
    setSavedMode(choice);
    toast.success(choice === "off" ? `${getLangLabel(language)} volta a ser lido como o modelo faz.` : `Pausas "${PAUSE_LABEL[choice]}" para ${getLangLabel(language)}. Os áudios desse idioma serão gerados de novo em segundo plano.`);
  };

  const busy = (label: string) => playing === label;

  return (
    <Card data-voice-lab="true">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FlaskConical className="h-5 w-5 text-primary" />Laboratório de voz</CardTitle>
        <CardDescription>Ouça a mesma frase com cada voz e com cada nível de pausa nas vírgulas e nos pontos, e fique com o que soar melhor. Nada muda até você escolher.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="lab-language">Idioma</Label>
          <Select value={language} onValueChange={chooseLanguage}>
            <SelectTrigger id="lab-language"><SelectValue /></SelectTrigger>
            <SelectContent>{NEURAL_LANGUAGES.map((code) => <SelectItem key={code} value={code}>{getLangLabel(code)}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="lab-text">Texto de teste</Label>
          <Textarea id="lab-text" value={text} onChange={(event) => setText(event.target.value)} rows={4} placeholder="Escreva aqui uma frase neste idioma." />
        </div>

        <section className="space-y-2" aria-label="Pausas">
          <p className="text-sm font-medium">Pausas nas vírgulas e nos pontos (voz {voice})</p>
          <div className="flex flex-wrap gap-2">
            {PAUSE_MODES.map((choice) => (
              <div key={choice} className="flex overflow-hidden rounded-md border">
                <Button type="button" variant={mode === choice ? "default" : "ghost"} size="sm" className="w-auto gap-1.5 rounded-none" onClick={() => { setMode(choice); void hear(`pause:${choice}`, { voice, pauses: choice }); }} aria-label={`Ouvir com pausas: ${PAUSE_LABEL[choice]}`}>
                  {busy(`pause:${choice}`) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {PAUSE_LABEL[choice]}
                </Button>
                {savedMode === choice ? <span className="flex items-center bg-muted px-2 text-xs text-muted-foreground">em uso</span> : (
                  <Button type="button" variant="outline" size="sm" className="w-auto rounded-none border-0 border-l" onClick={() => keepPauses(choice)} aria-label={`Usar pausas ${PAUSE_LABEL[choice]} em ${getLangLabel(language)}`}>Usar</Button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2" aria-label="Vozes">
          <p className="text-sm font-medium">Vozes (com as pausas: {PAUSE_LABEL[mode]})</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {NEURAL_VOICES.map((choice) => (
              <div key={choice} className="flex flex-col overflow-hidden rounded-md border">
                <Button type="button" variant="ghost" size="sm" className="w-full gap-1.5 rounded-none" onClick={() => void hear(`voice:${choice}`, { voice: choice, pauses: mode })} aria-label={`Ouvir a voz ${choice}`}>
                  {busy(`voice:${choice}`) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {choice}
                </Button>
                {voice === choice ? <span className="bg-muted py-1 text-center text-xs text-muted-foreground">em uso</span> : (
                  <Button type="button" variant="outline" size="sm" className="w-full rounded-none border-0 border-t" onClick={() => keepVoice(choice)} aria-label={`Usar a voz ${choice} em ${getLangLabel(language)}`}>Usar</Button>
                )}
              </div>
            ))}
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
