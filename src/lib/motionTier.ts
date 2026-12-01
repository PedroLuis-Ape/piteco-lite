/**
 * How much the app moves, from Configurações › Desempenho. The page sets it on <html data-motion> (PerformanceContext);
 * CSS reads the attribute (src/styles/motion-tiers.css) and code that animates by hand reads it here.
 *
 * - rich (Alto): screens enter in sequence, the study card flies with depth, the end of a round celebrates.
 * - standard (Equilibrado): quick and quiet; the card flight is the light one.
 * - minimal (Leve): almost nothing moves; only what explains a change stays, and shorter.
 */
export type MotionTier = "rich" | "standard" | "minimal";

/**
 * The level from the settings. "rich" needs the independent "Motion avançado" switch and a desktop: on Android the
 * advanced motion is not offered in this first stage, so the phone is never above "standard".
 */
export function motionTierFor(
  settings: { animations: boolean; reduceMotion: boolean; advancedMotion?: boolean; decorativeEffects?: boolean },
  systemReducedMotion: boolean,
  platform: { android?: boolean } = {},
): MotionTier {
  if (!settings.animations || settings.reduceMotion || systemReducedMotion) return "minimal";
  const advanced = settings.advancedMotion ?? settings.decorativeEffects ?? false;
  return advanced && !platform.android ? "rich" : "standard";
}

/** Android app (the advanced motion is desktop-only for now). */
export function isAndroidRuntime(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export function currentMotionTier(): MotionTier {
  if (typeof document === "undefined") return "standard";
  const value = document.documentElement.getAttribute("data-motion");
  return value === "rich" || value === "minimal" ? value : "standard";
}
