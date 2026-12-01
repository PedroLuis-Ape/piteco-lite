/**
 * Performance Settings Store
 *
 * Synchronous localStorage-based settings for performance/quality presets.
 */

const STORAGE_KEY = "ape-performance-settings";
const STORAGE_VERSION_KEY = "ape-performance-settings-version";
const STORAGE_VERSION = 3;

export type PerformancePreset = "high" | "balanced" | "light";
export type GalaxyVisualQuality = "standard" | "high";

export interface PerformanceSettings {
  preset: PerformancePreset;
  galaxyQuality: GalaxyVisualQuality;
  soundEffects: boolean;
  animations: boolean;
  hoverEffects: boolean;
  wordTooltips: boolean;
  decorativeEffects: boolean;
  /** Motion avançado (desktop): springs, shared transitions, grids that rearrange. Independent from the decorative glow. */
  advancedMotion: boolean;
  visualFeedback: boolean;
  highQualityImages: boolean;
  prefetching: boolean;
  reduceMotion: boolean;
  tabBarAnimations: boolean;
  backdropBlur: boolean;
}

export type BooleanPerformanceSettingKey = {
  [Key in keyof PerformanceSettings]: PerformanceSettings[Key] extends boolean ? Key : never;
}[keyof PerformanceSettings];

export const PRESET_HIGH: PerformanceSettings = {
  preset: "high",
  galaxyQuality: "standard",
  soundEffects: true,
  animations: true,
  hoverEffects: true,
  wordTooltips: true,
  decorativeEffects: true,
  advancedMotion: true,
  visualFeedback: true,
  highQualityImages: true,
  prefetching: true,
  reduceMotion: false,
  tabBarAnimations: true,
  backdropBlur: true,
};

export const PRESET_BALANCED: PerformanceSettings = {
  preset: "balanced",
  galaxyQuality: "standard",
  soundEffects: true,
  animations: true,
  hoverEffects: true,
  wordTooltips: true,
  decorativeEffects: false,
  advancedMotion: false,
  visualFeedback: true,
  highQualityImages: true,
  prefetching: false,
  reduceMotion: false,
  tabBarAnimations: true,
  backdropBlur: false,
};

export const PRESET_LIGHT: PerformanceSettings = {
  preset: "light",
  galaxyQuality: "standard",
  soundEffects: false,
  animations: false,
  hoverEffects: false,
  // Glossary translations are learning content, not a decorative effect.
  // Keep them available even in the light preset.
  wordTooltips: true,
  decorativeEffects: false,
  advancedMotion: false,
  visualFeedback: false,
  highQualityImages: false,
  prefetching: false,
  reduceMotion: true,
  tabBarAnimations: false,
  backdropBlur: false,
};

export const PRESETS: Record<PerformancePreset, PerformanceSettings> = {
  high: PRESET_HIGH,
  balanced: PRESET_BALANCED,
  light: PRESET_LIGHT,
};

function shouldPreferBalanced(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(max-width: 767px), (pointer: coarse), (update: slow)").matches;
}

export function getRecommendedPerformanceSettings(): PerformanceSettings {
  return { ...(shouldPreferBalanced() ? PRESET_BALANCED : PRESET_HIGH) };
}

function migrateStoredSettings(
  parsed: Partial<PerformanceSettings>,
  version: number,
): PerformanceSettings {
  const next = { ...getRecommendedPerformanceSettings(), ...parsed };

  // v3: the advanced motion used to follow "Efeitos decorativos"; a saved setting keeps the motion it had.
  if (parsed.advancedMotion === undefined && typeof parsed.decorativeEffects === "boolean") {
    next.advancedMotion = parsed.decorativeEffects;
  }

  // v2: older light presets silently disabled the entire glossary UI. Restore
  // the core learning feature while preserving explicit custom configurations.
  if (version < 2 && parsed.preset === "light" && parsed.wordTooltips === false) {
    next.wordTooltips = true;
  }

  return next;
}

export function readPerformanceSettings(): PerformanceSettings {
  if (typeof window === "undefined") return { ...PRESET_BALANCED };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getRecommendedPerformanceSettings();
    const parsed = JSON.parse(raw) as Partial<PerformanceSettings>;
    const version = Number(localStorage.getItem(STORAGE_VERSION_KEY) ?? 0);
    const migrated = migrateStoredSettings(parsed, Number.isFinite(version) ? version : 0);

    if (version < STORAGE_VERSION) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      localStorage.setItem(STORAGE_VERSION_KEY, String(STORAGE_VERSION));
    }

    return migrated;
  } catch {
    return getRecommendedPerformanceSettings();
  }
}

export function writePerformanceSettings(settings: PerformanceSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(STORAGE_VERSION_KEY, String(STORAGE_VERSION));
  } catch {
    // Best effort only.
  }
}

export function detectPreset(settings: PerformanceSettings): PerformancePreset | "custom" {
  for (const [key, preset] of Object.entries(PRESETS) as [PerformancePreset, PerformanceSettings][]) {
    const match = (Object.keys(preset) as (keyof PerformanceSettings)[])
      .filter((settingKey) => settingKey !== "preset" && settingKey !== "galaxyQuality")
      .every((settingKey) => settings[settingKey] === preset[settingKey]);
    if (match) return key;
  }
  return "custom";
}

let cachedSettings: PerformanceSettings | null = null;

export function getPerfSettings(): PerformanceSettings {
  if (!cachedSettings) cachedSettings = readPerformanceSettings();
  return cachedSettings;
}

export function updatePerfSettingsCache(settings: PerformanceSettings): void {
  cachedSettings = settings;
}
