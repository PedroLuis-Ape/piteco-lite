import { useSyncExternalStore } from "react";

/**
 * Sound of the game modes, chosen on each device: the volume of the right/wrong effects and one switch that silences
 * them. Whether the effects play at all stays where it always was (Desempenho › Efeitos sonoros,
 * performanceSettings.soundEffects). The games have no music (the theme music of rc.45 was removed at the owner's
 * request in rc.56); the old music fields saved on a device are simply ignored.
 */

export interface GameAudioSettings {
  /** Silences the effects, keeping the volume. */
  muted: boolean;
  /** 0..1; 0.6 is the level the effects always had. */
  sfxVolume: number;
}

export const DEFAULT_GAME_AUDIO: GameAudioSettings = {
  muted: false,
  sfxVolume: 0.6,
};

export const VOLUME_STEP = 0.1;
const STORAGE_KEY = "piteco:game-audio";

const clamp01 = (value: unknown, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : fallback;
};

export function normalizeGameAudio(value: unknown): GameAudioSettings {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<GameAudioSettings>;
  return {
    muted: raw.muted === true,
    sfxVolume: clamp01(raw.sfxVolume, DEFAULT_GAME_AUDIO.sfxVolume),
  };
}

/** One step up or down, on a grid of 5%, never past 0 or 100%. */
export function stepVolume(value: number, direction: 1 | -1): number {
  return Math.min(1, Math.max(0, Math.round((value + direction * VOLUME_STEP) * 20) / 20));
}

function read(): GameAudioSettings {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
    return normalizeGameAudio(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_GAME_AUDIO };
  }
}

let current: GameAudioSettings | null = null;
const listeners = new Set<() => void>();

export function getGameAudio(): GameAudioSettings {
  current ??= read();
  return current;
}

export function setGameAudio(patch: Partial<GameAudioSettings>): GameAudioSettings {
  current = normalizeGameAudio({ ...getGameAudio(), ...patch });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Without storage the choice lasts until the app closes.
  }
  listeners.forEach((listener) => listener());
  return current;
}

export function subscribeGameAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGameAudio(): GameAudioSettings {
  return useSyncExternalStore(subscribeGameAudio, getGameAudio, getGameAudio);
}

/** Test hook. */
export function resetGameAudioForTests(): void {
  current = null;
  listeners.clear();
}
