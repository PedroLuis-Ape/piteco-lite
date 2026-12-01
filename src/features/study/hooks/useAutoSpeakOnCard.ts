import { useEffect, useRef } from "react";
import { nextAutoSpeakDelay } from "../lib/autoSpeakCooldown";
import { readFlipEntryAudioPreference } from "../lib/flipEntryAudioPreference";

/**
 * The ONE implementation of "som ao trocar de card" for every game mode (Flip, Escrita, Múltipla escolha, Ordenar,
 * Pronúncia and the mixed practice, which uses them). The learner's preference (Configurações › Voz, or the switch of a
 * session) says whether it is on; the mode says what to speak (always the side shown, never the answer) and when it
 * must stay quiet (a mode whose exercise is the audio). Cooldown rules: autoSpeakCooldown.ts.
 */
export function useAutoSpeakOnCard({ cardKey, enabled, speakNow }: { cardKey: string; enabled: boolean; speakNow: () => unknown }) {
  const seenRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAtRef = useRef(0);
  const speakRef = useRef(speakNow);
  speakRef.current = speakNow;

  useEffect(() => {
    if (seenRef.current === cardKey) return;
    seenRef.current = cardKey;
    // A new card cancels the voice still waiting for the previous one: moving through cards quickly speaks none of them.
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    if (!enabled) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      lastAtRef.current = Date.now();
      void speakRef.current();
    }, nextAutoSpeakDelay(Date.now(), lastAtRef.current));
  }, [cardKey, enabled]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
}

/** The stored preference, read when called (so a change in Configurações applies to the next card). */
export const autoSpeakPreferred = () => readFlipEntryAudioPreference("language");
