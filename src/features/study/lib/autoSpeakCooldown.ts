/**
 * "Som ao trocar de card": the voice that starts by itself when you move to another card. It must never pile up: swiping
 * through cards quickly speaks none of them (the card has to stay on screen a moment, SETTLE), and two automatic voices
 * start at least MIN_GAP apart. A new card cancels the one still waiting; the voice itself is stopped by the next speak().
 * The button always speaks at once: this only governs the automatic one.
 */
export const AUTO_SPEAK_SETTLE_MS = 450;
export const AUTO_SPEAK_MIN_GAP_MS = 1200;

/** How long to wait before an automatic voice may start, given when the last one started (0 = never). */
export function nextAutoSpeakDelay(now: number, lastStartedAt: number): number {
  const untilGap = lastStartedAt > 0 ? lastStartedAt + AUTO_SPEAK_MIN_GAP_MS - now : 0;
  return Math.max(AUTO_SPEAK_SETTLE_MS, untilGap);
}
