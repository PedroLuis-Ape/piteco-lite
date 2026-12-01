import { Minus, Plus, Sparkles, Volume2, VolumeX } from "lucide-react";
import { isLiteEdition } from "@/editions/edition";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { usePerformance } from "@/contexts/PerformanceContext";
import { playCorrect, playWrong } from "@/lib/sfx";
import { cn } from "@/lib/utils";
import { setGameAudio, stepVolume, useGameAudio } from "./audioSettings";

const percent = (value: number) => `${Math.round(value * 100)}%`;

function VolumeRow({ label, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2", disabled && "opacity-50")}>
      <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-xl" onClick={() => onChange(stepVolume(value, -1))} disabled={disabled || value <= 0} aria-label={`Abaixar ${label}`}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Slider
        value={[Math.round(value * 100)]}
        min={0}
        max={100}
        step={5}
        onValueChange={([next]) => onChange(next / 100)}
        disabled={disabled}
        aria-label={`Volume ${label}`}
        className="min-w-0 flex-1"
      />
      <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-xl" onClick={() => onChange(stepVolume(value, 1))} disabled={disabled || value >= 1} aria-label={`Aumentar ${label}`}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </Button>
      <span className="w-11 shrink-0 text-right text-sm font-bold tabular-nums" aria-live="polite">{percent(value)}</span>
    </div>
  );
}

/**
 * The sound of the games in one place: silence all, and the right/wrong effects (on/off, volume, try them). Changes
 * apply at once and are kept on this device. It lives in Configurações › Som dos jogos only (the owner asked for no
 * extra button on the game screens). The games have no music: the owner asked to remove it (rc.56).
 */
export function GameSoundPanel() {
  const audio = useGameAudio();
  const { settings: perf, toggleSetting } = usePerformance();
  const effectsOn = perf.soundEffects;

  return (
    <div className="space-y-3" data-game-sound-panel="settings">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm leading-snug text-muted-foreground">Efeitos de acerto e erro dos jogos. Vale só para este aparelho.</p>
        <Button
          type="button"
          onClick={() => setGameAudio({ muted: !audio.muted })}
          aria-pressed={audio.muted}
          className={cn(
            "h-10 w-auto shrink-0 gap-2 rounded-xl border-2 border-[hsl(var(--ink,var(--border)))] px-3 font-bold shadow-[0_2px_0_hsl(var(--ink-shadow,var(--border)))] active:translate-y-0.5 active:shadow-none",
            audio.muted ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : "bg-card text-foreground hover:bg-muted",
          )}
          data-sound-mute="true"
        >
          {audio.muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
          {audio.muted ? "Silenciado" : "Silenciar"}
        </Button>
      </div>
      {audio.muted && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">Os efeitos estão sem som. Toque em "Silenciado" para ouvir de novo.</p>}

      <section className={cn("space-y-3 rounded-2xl border-2 bg-card p-3", audio.muted && "opacity-60")} aria-label="Efeitos">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary" aria-hidden="true"><Sparkles className="h-5 w-5" /></span>
          <label htmlFor="settings-sfx-on" className="min-w-0 flex-1 cursor-pointer">
            <span className="block text-base font-bold leading-tight">Som de acerto e erro</span>
            <span className="block text-sm leading-snug text-muted-foreground">{isLiteEdition() ? "Em todos os jogos." : "Em todos os jogos e no estudo avançado."}</span>
          </label>
          <Switch id="settings-sfx-on" checked={effectsOn} onCheckedChange={(value) => toggleSetting("soundEffects", value)} />
        </div>
        <VolumeRow label="os efeitos" value={audio.sfxVolume} onChange={(sfxVolume) => setGameAudio({ sfxVolume })} disabled={!effectsOn} />
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-10 rounded-xl font-bold text-success" onClick={() => playCorrect()} disabled={!effectsOn || audio.muted}>Testar acerto</Button>
          <Button type="button" variant="outline" className="h-10 rounded-xl font-bold text-destructive" onClick={() => playWrong()} disabled={!effectsOn || audio.muted}>Testar erro</Button>
        </div>
      </section>
    </div>
  );
}
