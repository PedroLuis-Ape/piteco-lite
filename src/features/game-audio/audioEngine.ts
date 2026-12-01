import { getGameAudio, subscribeGameAudio } from "./audioSettings";

/**
 * One audio graph for the right/wrong effects of the games, built on first use:
 *
 *   effects ──► sfxBus ──► master ──► speakers
 *
 * The buses follow the saved settings (audioSettings.ts): the effects volume and the switch that silences them.
 */

type AudioContextConstructor = typeof AudioContext;

interface Graph {
  context: AudioContext;
  master: GainNode;
  sfxBus: GainNode;
}

let graph: Graph | null = null;

/** 0.6 on the slider is the level the effects always had (gain 1); 100% is a little over twice that. */
export function sfxGain(volume: number): number {
  return Math.pow(Math.min(1, Math.max(0, volume)) / 0.6, 1.6);
}

function ramp(param: AudioParam, value: number, context: AudioContext, seconds = 0.05): void {
  const now = context.currentTime;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.setTargetAtTime(value, now, seconds);
}

function apply(): void {
  if (!graph) return;
  const settings = getGameAudio();
  const { context } = graph;
  ramp(graph.master.gain, settings.muted ? 0 : 1, context);
  ramp(graph.sfxBus.gain, sfxGain(settings.sfxVolume), context);
}

export function audioGraph(): Graph | null {
  if (graph && graph.context.state !== "closed") return graph;
  if (typeof window === "undefined") return null;
  const Ctor: AudioContextConstructor | undefined = window.AudioContext
    || (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    const context = new Ctor();
    const master = context.createGain();
    const sfxBus = context.createGain();
    sfxBus.connect(master);
    master.connect(context.destination);
    graph = { context, master, sfxBus };
    apply();
    return graph;
  } catch {
    return null;
  }
}

subscribeGameAudio(apply);

/** Browsers start audio suspended until the person touches the page: every touch tries again, cheaply. */
export function resumeAudio(): Promise<void> {
  const context = graph?.context;
  if (!context || context.state !== "suspended") return Promise.resolve();
  return context.resume().catch(() => undefined);
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { void resumeAudio(); }, { capture: true, passive: true });
  window.addEventListener("keydown", () => { void resumeAudio(); }, { capture: true, passive: true });
}
