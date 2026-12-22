/**
 * The last audios played on this device, with everything that decided them, for Configurações › Voz › Diagnóstico.
 * Each record says what the screen asked (text and the language registered for that side), what the voice got (text
 * after cleaning, language code, voice, speed, steps, cache key, model) and where the sound came from (stored, made now,
 * the phone's own voice). Kept on this device only, newest first, at most MAX_RECORDS.
 */
import type { NeuralRequestPlan } from "./offlineNeuralTts";

export type VoiceAudioOrigin = "stored" | "generated" | "phone-voice" | "none";

export interface VoicePlayRecord {
  at: number;
  /** The text as the screen passed it. */
  original: string;
  /** The text after cleanTextForTTS. */
  spoken: string;
  /** The language the screen registered for this side (the card side, list or folder), if any. */
  registered: string | null;
  listLanguage?: string | null;
  folderLanguage?: string | null;
  /** The language the voice was asked for (BCP 47). */
  resolved: string;
  /** Where that language came from: side-metadata, list-metadata, folder-metadata, preference, text-detection... */
  source: string;
  reason: string;
  /** What the words alone look like, when it differs from the registered language (the voice did not follow it). */
  textSignal?: string;
  provider: "neural" | "native";
  plan?: NeuralRequestPlan;
  /** Only for the phone's voice: the voice and its language as Android reported them. */
  phoneVoice?: string;
  phoneLocale?: string;
  origin: VoiceAudioOrigin;
  segments?: number;
  success: boolean;
  outcome: string;
  fallbackReason?: string;
  generationMs?: number;
  timeToPlaybackMs?: number;
  error?: string;
}

/** The phrases of the voice-language check: each must be read in the language beside it. */
export const VOICE_CHECK_PHRASES: Array<{ text: string; language: string }> = [
  { text: "I went to São Paulo as a child.", language: "en" },
  { text: "Do you understand what I mean?", language: "en" },
  { text: "As far as I know, everything is fine.", language: "en" },
  { text: "Good morning.", language: "en" },
  { text: "Bom dia.", language: "pt" },
  { text: "I live in Brazil.", language: "en" },
  { text: "Eu moro no Brasil.", language: "pt" },
  { text: "No.", language: "en" },
  { text: "Animal.", language: "en" },
  { text: "Animal.", language: "pt" },
  { text: "Record.", language: "en" },
  { text: "Read.", language: "en" },
  { text: "I have already finished my work.", language: "en" },
  { text: "She said, \"bom dia\", and smiled.", language: "en" },
];

const STORAGE_KEY = "piteco.voice-play-log.v1";
const EVENT = "pitecoVoicePlayLog";
export const MAX_RECORDS = 30;

let memory: VoicePlayRecord[] | null = null;

function storage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

export function readVoicePlays(): VoicePlayRecord[] {
  if (memory) return memory;
  try {
    const parsed = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "[]");
    memory = Array.isArray(parsed) ? (parsed as VoicePlayRecord[]).slice(0, MAX_RECORDS) : [];
  } catch {
    memory = [];
  }
  return memory;
}

function save(records: VoicePlayRecord[]): void {
  memory = records;
  try { storage()?.setItem(STORAGE_KEY, JSON.stringify(records)); } catch { /* full or private storage: memory only */ }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent(EVENT));
  }
}

export function recordVoicePlay(record: VoicePlayRecord): void {
  save([record, ...readVoicePlays()].slice(0, MAX_RECORDS));
}

export function clearVoicePlays(): void {
  save([]);
}

export function onVoicePlaysChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/** Test hook: forget what was read from storage. */
export function resetVoicePlayLogForTests(): void {
  memory = null;
}
