/**
 * Speech speeds the student can pick, in the order the button cycles through them.
 *
 * 0.5 is the didactic voice (the engine says it slowly, word by word). 1.1 and 1.2 are for people who like it quicker:
 * they are played faster, not generated again, so the audio already stored for 1x serves them too and nothing has to
 * be regenerated when the speed changes.
 */
export const SPEECH_RATES = [1, 1.1, 1.2, 0.5] as const;

export function nextSpeechRate(current: number): number {
  const index = SPEECH_RATES.findIndex((rate) => Math.abs(rate - current) < 0.001);
  return SPEECH_RATES[(index + 1) % SPEECH_RATES.length];
}

/** The speed the voice engine is asked for: only the slow, didactic voice is generated differently. */
export function generationSpeechRate(rate: number): number {
  return rate < 1 ? Math.max(0.5, rate) : 1;
}

/** The speed the stored audio is played at. */
export function playbackSpeechRate(rate: number): number {
  return rate > 1 ? Math.min(2, rate) : 1;
}

export function speechRateText(rate: number): string {
  return `${Number(rate.toFixed(2))}x`;
}

export function speechRateDescription(rate: number): string {
  if (rate < 1) return `Fala didática: palavras separadas e termos difíceis articulados em partes (${speechRateText(rate)})`;
  if (rate > 1) return `Velocidade da fala: mais rápida (${speechRateText(rate)})`;
  return "Velocidade da fala: natural (1x)";
}
