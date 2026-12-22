/**
 * Updates of the Piteco Lite (docs/piteco-lite/ATUALIZACAO-LITE.md).
 *
 * Only the Lite channel is ever asked: the GitHub repository of the Lite releases, over HTTPS. Nothing here can
 * reach the Personal feed.
 *
 * - Windows: the official Tauri updater (plugin compiled only into the Lite desktop build). It reads latest.json of
 *   the Lite channel, downloads the installer and refuses it unless its minisign signature matches the Lite public
 *   key compiled into the app. The installer runs over the current installation in passive mode; the library lives
 *   in the app-data folder, which the installer never touches.
 * - Android: the app never installs anything (no install permission). It only tells the student that a newer
 *   version exists and opens the official download page; Android itself refuses an APK signed with another key.
 * - Microsoft Store: the Store updates the app. This copy never checks, downloads or installs anything
 *   (src-tauri/src/lite_channel.rs says which copy it is; the Store one is compiled the same, but gets no updater).
 * - Google Play: Play updates the app and its policy forbids any other way, so the bundle built for it
 *   (build-android-lite.ps1 -Distribution aab sets VITE_PITECO_LITE_CHANNEL=play) never checks or opens the APK page.
 *
 * Checking needs the internet; studying never does. Every failure here is silent for the student unless they asked
 * to check, and never blocks the app.
 */
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { useSyncExternalStore } from "react";

export const LITE_RELEASES_REPO = "PedroLuis-Ape/piteco-lite";
/** The stable link students receive: always the newest Lite release. */
// Written out in full (not built from LITE_RELEASES_REPO) so the package scan sees exactly the Lite channel.
export const LITE_DOWNLOAD_PAGE = "https://github.com/PedroLuis-Ape/piteco-lite/releases/latest";
const LATEST_RELEASE_API = "https://api.github.com/repos/PedroLuis-Ape/piteco-lite/releases/latest";
const LAST_CHECK_KEY = "piteco-lite:update:last-check";
const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

export type LiteUpdateStatus = "idle" | "checking" | "none" | "available" | "downloading" | "installing" | "error";

export interface LiteUpdateState {
  status: LiteUpdateStatus;
  currentVersion: string | null;
  latestVersion: string | null;
  notes: string | null;
  /** 0–100 while downloading on Windows. */
  percent: number | null;
  message: string | null;
  platform: "windows" | "android" | "other";
  /** "store" (Microsoft Store) and "play" (Google Play) copies are updated only by the shop they came from. */
  channel: "store" | "play" | "direct";
}

type DesktopUpdate = {
  version: string;
  body?: string | null;
  downloadAndInstall: (onEvent?: (event: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void>;
};

let desktopUpdate: DesktopUpdate | null = null;
let state: LiteUpdateState = {
  status: "idle",
  currentVersion: null,
  latestVersion: null,
  notes: null,
  percent: null,
  message: null,
  platform: detectPlatform(),
  channel: "direct",
};
const listeners = new Set<() => void>();

function detectPlatform(): LiteUpdateState["platform"] {
  if (typeof navigator === "undefined") return "other";
  if (/android/i.test(navigator.userAgent)) return "android";
  if (/windows/i.test(navigator.userAgent)) return "windows";
  return "other";
}

function set(next: Partial<LiteUpdateState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function useLiteUpdate(): LiteUpdateState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

/** "1.2.3" → [1, 2, 3]; a leading "v" and any pre-release suffix are ignored. */
export function parseVersion(raw: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(raw.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

async function checkDesktop(current: string): Promise<void> {
  const { check } = await import("@tauri-apps/plugin-updater");
  const update = (await check()) as DesktopUpdate | null;
  if (!update || !isNewer(update.version, current)) {
    desktopUpdate = null;
    set({ status: "none", latestVersion: current, notes: null });
    return;
  }
  desktopUpdate = update;
  set({ status: "available", latestVersion: update.version, notes: update.body ?? null });
}

async function checkAndroid(current: string): Promise<void> {
  const response = await fetch(LATEST_RELEASE_API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const release = (await response.json()) as { tag_name?: string; body?: string | null; draft?: boolean; prerelease?: boolean };
  const latest = release.tag_name ?? "";
  if (release.draft || release.prerelease || !isNewer(latest, current)) {
    set({ status: "none", latestVersion: current, notes: null });
    return;
  }
  set({ status: "available", latestVersion: latest.replace(/^v/, ""), notes: release.body ?? null });
}

let channel: Promise<LiteUpdateState["channel"]> | null = null;

/** Which copy this is. On Windows, an answer that never comes counts as the direct installer. */
function installChannel(): Promise<LiteUpdateState["channel"]> {
  if (state.platform === "android" && import.meta.env.VITE_PITECO_LITE_CHANNEL === "play") return Promise.resolve("play");
  if (state.platform !== "windows") return Promise.resolve("direct");
  channel ??= invoke<string>("lite_install_channel").then(
    (value) => (value === "store" ? "store" : "direct"),
    () => "direct",
  );
  return channel;
}

/** Asks the Lite channel for a newer version. `manual` shows errors; the automatic check stays silent. */
export async function checkForLiteUpdate({ manual = false }: { manual?: boolean } = {}): Promise<void> {
  if (state.status === "checking" || state.status === "downloading" || state.status === "installing") return;
  const from = await installChannel();
  if (from !== "direct") {
    set({ channel: from, currentVersion: await getVersion().catch(() => null) });
    return;
  }
  if (!manual) {
    try {
      const last = Number(localStorage.getItem(LAST_CHECK_KEY) ?? "0");
      if (Date.now() - last < CHECK_EVERY_MS) return;
    } catch {
      /* without storage the app simply checks again next time */
    }
  }
  set({ status: "checking", message: null });
  try {
    const current = await getVersion();
    set({ currentVersion: current });
    if (state.platform === "android") await checkAndroid(current);
    else await checkDesktop(current);
    try {
      localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  } catch (error) {
    console.warn("[lite-update] check failed", error);
    set({
      status: manual ? "error" : "idle",
      message: manual ? "Não deu para procurar atualizações agora. Confira a internet e tente de novo. O app continua funcionando normalmente." : null,
    });
  }
}

/**
 * Windows: downloads, checks the signature (inside the plugin) and starts the installer over the current version.
 * The app closes while the installer runs; the library, favorites, notes, progress and the voice cache stay in the
 * app-data folder. A cut download leaves the installed version exactly as it was.
 */
export async function installLiteUpdate(): Promise<void> {
  if (state.platform === "android") {
    await openLiteDownloadPage();
    return;
  }
  if (!desktopUpdate) return;
  let total = 0;
  let received = 0;
  set({ status: "downloading", percent: 0, message: null });
  try {
    await desktopUpdate.downloadAndInstall((event) => {
      if (event.event === "Started") total = event.data?.contentLength ?? 0;
      if (event.event === "Progress") {
        received += event.data?.chunkLength ?? 0;
        if (total > 0) set({ percent: Math.min(100, Math.round((received / total) * 100)) });
      }
      if (event.event === "Finished") set({ status: "installing", percent: 100 });
    });
  } catch (error) {
    console.warn("[lite-update] install failed", error);
    const text = String(error ?? "");
    const signature = /signature|minisign|verify/i.test(text);
    set({
      status: "error",
      percent: null,
      message: signature
        ? "A atualização foi recusada porque a assinatura não confere. Nada foi instalado. Baixe só pelo link oficial do Piteco Lite."
        : "A atualização não terminou (internet, espaço em disco ou cancelamento). Nada foi alterado: a versão atual continua instalada. Tente de novo mais tarde.",
    });
  }
}

/** Opens the official Lite download page in the system browser. */
export async function openLiteDownloadPage(): Promise<void> {
  try {
    await invoke("plugin:opener|open_url", { url: LITE_DOWNLOAD_PAGE });
  } catch (error) {
    console.warn("[lite-update] could not open the browser", error);
    set({ message: `Abra no navegador: ${LITE_DOWNLOAD_PAGE}` });
  }
}
