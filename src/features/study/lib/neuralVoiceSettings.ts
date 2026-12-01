// The student's choices for the Supertonic voice. Every choice is part of the audio cache key, so
// changing one makes the next playback generate again instead of playing the old audio.

/** Supertonic 3's language list, without its language-agnostic "na" mode. */
export const NEURAL_LANGUAGES = [
  "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu",
  "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi",
];

export const NEURAL_VOICES = ["M1", "M2", "M3", "M4", "M5", "F1", "F2", "F3", "F4", "F5"];
export const DEFAULT_NEURAL_VOICE = "M1";

export const NEURAL_STEP_CHOICES = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20];
export const DEFAULT_NEURAL_STEPS = 8;

import { PAUSE_MODES, type PauseMode } from "./clausePauses";

const STEPS_KEY = "piteco.neural-tts.steps";
const PAUSES_BY_LANGUAGE_KEY = "piteco.neural-tts.pauses-by-language";
const VOICE_BY_LANGUAGE_KEY = "piteco.neural-tts.voice-by-language";
const GENERATE_HERE_KEY = "piteco.neural-tts.generate-here";

function read(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

const settingsListeners = new Set<() => void>();

function write(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
  } catch { /* the default keeps working */ }
  settingsListeners.forEach((listener) => listener());
}

/**
 * Whether this device generates, in the background, the voice the cloud does not have yet. On by default. Off, it only
 * downloads what the other devices made; a phrase the student taps is still generated on the spot. It belongs to this
 * device and never travels with the account's voice choices.
 */
export function getGenerateVoiceHere(): boolean {
  return read(GENERATE_HERE_KEY) !== "0";
}

export function setGenerateVoiceHere(on: boolean): void {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(GENERATE_HERE_KEY, on ? "1" : "0"); } catch { /* keep the default */ }
}

/** Called after the student changes a voice setting on this device. */
export function subscribeNeuralVoiceSettings(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => settingsListeners.delete(listener);
}

/** Every voice choice that is part of an audio's key: two devices with the same ones name each phrase the same way. */
export interface NeuralVoiceKeySettings {
  steps: number;
  voiceByLanguage: Record<string, string>;
  pausesByLanguage: Record<string, string>;
}

export function readNeuralVoiceKeySettings(): NeuralVoiceKeySettings {
  return { steps: getNeuralSteps(), voiceByLanguage: getNeuralVoiceMap(), pausesByLanguage: getNeuralPauseMap() };
}

/** Takes another device's choices, keeping only valid values. Does not notify: it is not a change made here. */
export function applyNeuralVoiceKeySettings(settings: Partial<NeuralVoiceKeySettings>): void {
  const store = (key: string, value: string) => {
    try { if (typeof localStorage !== "undefined") localStorage.setItem(key, value); } catch { /* keep the old value */ }
  };
  if (typeof settings.steps === "number" && NEURAL_STEP_CHOICES.includes(settings.steps)) store(STEPS_KEY, String(settings.steps));
  const pick = (map: unknown, valid: readonly string[]) => Object.fromEntries(
    Object.entries(map && typeof map === "object" && !Array.isArray(map) ? map as Record<string, unknown> : {})
      .filter(([language, value]) => NEURAL_LANGUAGES.includes(language) && typeof value === "string" && valid.includes(value)),
  );
  if (settings.voiceByLanguage) store(VOICE_BY_LANGUAGE_KEY, JSON.stringify(pick(settings.voiceByLanguage, NEURAL_VOICES)));
  if (settings.pausesByLanguage) store(PAUSES_BY_LANGUAGE_KEY, JSON.stringify(pick(settings.pausesByLanguage, PAUSE_MODES as readonly string[])));
}

export function getNeuralSteps(): number {
  const stored = Number(read(STEPS_KEY));
  return NEURAL_STEP_CHOICES.includes(stored) ? stored : DEFAULT_NEURAL_STEPS;
}

export function setNeuralSteps(steps: number): void {
  if (NEURAL_STEP_CHOICES.includes(steps)) write(STEPS_KEY, String(steps));
}

export function getNeuralVoiceMap(): Record<string, string> {
  try {
    const parsed = JSON.parse(read(VOICE_BY_LANGUAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function setNeuralVoiceForLanguage(language: string, voice: string): void {
  if (!NEURAL_VOICES.includes(voice)) return;
  write(VOICE_BY_LANGUAGE_KEY, JSON.stringify({ ...getNeuralVoiceMap(), [language]: voice }));
}

/** Which pauses each language gets, by base code ("pt"). A language without a choice is left to the model, as it always was. */
export function getNeuralPauseMap(): Record<string, PauseMode> {
  try {
    const parsed = JSON.parse(read(PAUSES_BY_LANGUAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getNeuralPauseMode(language: string): PauseMode {
  const chosen = getNeuralPauseMap()[language];
  return PAUSE_MODES.includes(chosen) ? chosen : "off";
}

export function setNeuralPauseMode(language: string, mode: PauseMode): void {
  if (!PAUSE_MODES.includes(mode)) return;
  write(PAUSES_BY_LANGUAGE_KEY, JSON.stringify({ ...getNeuralPauseMap(), [language]: mode }));
}

export function neuralVoiceForLanguage(language: string): string {
  const chosen = getNeuralVoiceMap()[language];
  return NEURAL_VOICES.includes(chosen) ? chosen : DEFAULT_NEURAL_VOICE;
}
