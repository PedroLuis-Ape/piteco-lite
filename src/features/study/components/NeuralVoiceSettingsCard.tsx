import { useState } from "react";
import { isLiteEdition } from "@/editions/edition";
import { Mic } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NeuralAudioPauseButton, neuralAudioStatusText, useNeuralAudioStatus } from "@/features/study/components/NeuralAudioQueueIndicator";
import {
  getGenerateVoiceHere,
  getNeuralSteps,
  NEURAL_LANGUAGES,
  NEURAL_STEP_CHOICES,
  NEURAL_VOICES,
  neuralVoiceForLanguage,
  setGenerateVoiceHere,
  setNeuralSteps,
  setNeuralVoiceForLanguage,
} from "@/features/study/lib/neuralVoiceSettings";
import { getLangLabel } from "@/features/study/lib/languages";

export function NeuralVoiceSettingsCard() {
  const [steps, setSteps] = useState(getNeuralSteps);
  const [language, setLanguage] = useState("en");
  const [voice, setVoice] = useState(() => neuralVoiceForLanguage("en"));
  const [generateHere, setGenerateHere] = useState(getGenerateVoiceHere);
  const { status, paused } = useNeuralAudioStatus();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mic className="h-5 w-5 text-primary" />
          Voz neural
        </CardTitle>
        <CardDescription>Ao mudar a qualidade ou a voz, os áudios são gerados de novo em segundo plano.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="neural-steps">Passos de geração (mais passos, mais demora)</Label>
          <Select
            value={String(steps)}
            onValueChange={(value) => { setNeuralSteps(Number(value)); setSteps(Number(value)); }}
          >
            <SelectTrigger id="neural-steps"><SelectValue /></SelectTrigger>
            <SelectContent>
              {NEURAL_STEP_CHOICES.map((choice) => <SelectItem key={choice} value={String(choice)}>{choice}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="neural-language">Idioma</Label>
            <Select
              value={language}
              onValueChange={(value) => { setLanguage(value); setVoice(neuralVoiceForLanguage(value)); }}
            >
              <SelectTrigger id="neural-language"><SelectValue /></SelectTrigger>
              <SelectContent>
                {NEURAL_LANGUAGES.map((code) => <SelectItem key={code} value={code}>{getLangLabel(code)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="neural-voice">Voz para este idioma</Label>
            <Select
              value={voice}
              onValueChange={(value) => { setNeuralVoiceForLanguage(language, value); setVoice(value); }}
            >
              <SelectTrigger id="neural-voice"><SelectValue /></SelectTrigger>
              <SelectContent>
                {NEURAL_VOICES.map((choice) => <SelectItem key={choice} value={choice}>{choice}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        {!isLiteEdition() && <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="neural-generate-here">Gerar a voz neste aparelho</Label>
            <p className="text-xs text-muted-foreground">
              Cria em segundo plano a voz que ainda não está na nuvem e a envia para os seus outros aparelhos. Desligado, este aparelho só baixa a voz que os outros fizeram; a frase que você tocar continua sendo gerada na hora.
            </p>
          </div>
          <Switch
            id="neural-generate-here"
            className="shrink-0"
            checked={generateHere}
            onCheckedChange={(on) => { setGenerateVoiceHere(on); setGenerateHere(on); }}
          />
        </div>}
        <div className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
          <span>{neuralAudioStatusText(status, paused)}</span>
          <NeuralAudioPauseButton paused={paused} />
        </div>
      </CardContent>
    </Card>
  );
}
