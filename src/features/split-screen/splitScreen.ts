import { invoke } from "@tauri-apps/api/core";

/**
 * Split screen on Android: the Piteco asks the system to open another app beside it (a video, music) and keeps the
 * study in the other half. Android 12L and newer split the screen by themselves; older versions only when the
 * screen is already split. The system decides the sides and the person drags the divider.
 */

export interface LaunchableApp {
  packageName: string;
  label: string;
  icon?: string | null;
}

const RECENT_KEY = "piteco:split-screen:recent";

/** Apps people usually keep on while studying come first. */
const SUGGESTED = [
  "com.google.android.youtube",
  "com.netflix.mediaclient",
  "com.spotify.music",
  "com.amazon.avod.thirdpartyclient",
  "com.disney.disneyplus",
  "com.wbd.stream",
  "com.hbo.hbonow",
  "tv.twitch.android.app",
  "com.google.android.apps.youtube.music",
  "com.globo.globotv",
  "com.android.chrome",
];

let cached: Promise<LaunchableApp[]> | null = null;

export function listLaunchableApps(): Promise<LaunchableApp[]> {
  cached ??= invoke<{ apps: LaunchableApp[] }>("plugin:update-installer|list_launchable_apps")
    .then((result) => result.apps ?? [])
    .catch((error) => {
      cached = null;
      throw error;
    });
  return cached;
}

export async function openBeside(app: LaunchableApp): Promise<"adjacent" | "fullscreen"> {
  rememberRecent(app.packageName);
  const result = await invoke<{ state: string }>("plugin:update-installer|open_adjacent", { request: { packageName: app.packageName } });
  return result.state === "fullscreen" ? "fullscreen" : "adjacent";
}

export function recentPackages(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function rememberRecent(packageName: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([packageName, ...recentPackages().filter((item) => item !== packageName)].slice(0, 8)));
  } catch {
    // The order of the list is a convenience.
  }
}

/** Recent first, then the usual video and music apps, then the rest by name. */
export function orderApps(apps: LaunchableApp[], recent: string[] = recentPackages()): LaunchableApp[] {
  const rank = (app: LaunchableApp) => {
    const r = recent.indexOf(app.packageName);
    if (r >= 0) return r;
    const s = SUGGESTED.indexOf(app.packageName);
    return s >= 0 ? 100 + s : 1000;
  };
  return [...apps].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "pt-BR"));
}

export function isAndroidApp(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent) && typeof (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== "undefined";
}
