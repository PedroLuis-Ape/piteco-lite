/**
 * Zoom of the Windows app, like a browser's: one number (75% to 200%) chosen on this computer and kept between runs,
 * screens, practices and updates. It is the WebView's own zoom, so everything scales together (text, icons, borders,
 * images, menus) and the layout reflows at the new size: the breakpoints follow, nothing is cut or overlapped.
 *
 * The other half of the scale system is the base size (lib/displaySize.ts): "Automático" grows with the window. The
 * base decides what 100% looks like on this screen; the zoom multiplies it. index.css reads --ui-zoom so the automatic
 * base keeps measuring the real window, not the zoomed one.
 *
 * Desktop only: on Android the system font size and the responsive layout already do this job.
 */
import { getCurrentWebview } from "@tauri-apps/api/webview";

export const ZOOM_MIN = 75;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;
export const ZOOM_DEFAULT = 100;
/** The levels a step walks through: 75, 80, 90, 100 ... 200 (the browser's ladder, in 10s). */
export const ZOOM_LEVELS: readonly number[] = [75, ...Array.from({ length: (ZOOM_MAX - 80) / ZOOM_STEP + 1 }, (_, index) => 80 + index * ZOOM_STEP)];

const STORAGE_KEY = "piteco.uiZoom";
const LEGACY_SIZE_KEY = "piteco.displaySize";
/** The old fixed sizes (18, 20, 22 px over 16) become their nearest zoom level, once. */
const LEGACY_SIZE_ZOOM: Record<string, number> = { "18": 110, "20": 130, "22": 140 };

export function clampZoom(percent: number): number {
  if (!Number.isFinite(percent)) return ZOOM_DEFAULT;
  const bounded = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, percent));
  // Snap to the ladder, so a pinch or a stored odd value always lands on a level the buttons can reach.
  return ZOOM_LEVELS.reduce((best, level) => (Math.abs(level - bounded) < Math.abs(best - bounded) ? level : best), ZOOM_DEFAULT);
}

export function stepZoom(percent: number, direction: 1 | -1): number {
  const current = clampZoom(percent);
  const index = ZOOM_LEVELS.indexOf(current);
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, index + direction))];
}

type ZoomStorage = Pick<Storage, "getItem" | "setItem">;

/** The saved zoom; the first time, an old fixed text size is carried over. Blocked storage gives 100%. */
export function readZoom(storage: ZoomStorage | undefined = globalThis.localStorage): number {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    if (saved !== null && saved !== undefined) return clampZoom(Number(saved));
    const legacy = storage?.getItem(LEGACY_SIZE_KEY);
    if (legacy && legacy in LEGACY_SIZE_ZOOM) {
      const migrated = LEGACY_SIZE_ZOOM[legacy];
      storage?.setItem(STORAGE_KEY, String(migrated));
      storage?.setItem(LEGACY_SIZE_KEY, "16");
      return migrated;
    }
  } catch {
    // Blocked storage: default.
  }
  return ZOOM_DEFAULT;
}

export function writeZoom(percent: number, storage: ZoomStorage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(STORAGE_KEY, String(clampZoom(percent)));
  } catch {
    // Blocked storage: the zoom lasts until the window is closed.
  }
}

/** Whether this runtime has the zoom: the desktop app (not Android, not the web edition). */
export function zoomAvailable(): boolean {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return false;
  return !/Android/i.test(globalThis.navigator?.userAgent ?? "");
}

let current = ZOOM_DEFAULT;
const listeners = new Set<(percent: number) => void>();

export function currentZoom(): number {
  return current;
}

export function subscribeZoom(listener: (percent: number) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Applies a zoom: the WebView's own scale, the CSS variable the automatic base reads, and the saved value. */
export function setZoom(percent: number, options: { persist?: boolean; root?: HTMLElement } = {}): number {
  const next = clampZoom(percent);
  current = next;
  const root = options.root ?? (typeof document !== "undefined" ? document.documentElement : undefined);
  root?.style.setProperty("--ui-zoom", String(next / 100));
  if (root) root.dataset.uiZoom = String(next);
  if (options.persist !== false) writeZoom(next);
  if (zoomAvailable()) {
    void getCurrentWebview().setZoom(next / 100).catch(() => {
      // An older WebView without the zoom keeps working at 100%.
    });
  }
  for (const listener of listeners) listener(next);
  return next;
}

/**
 * Ctrl + / Ctrl − / Ctrl 0 and Ctrl + mouse wheel (also a touchpad pinch), like a browser. Installed once at startup.
 * `onChange` shows the small "110%" bubble.
 */
export function installZoomShortcuts(onChange?: (percent: number) => void, target: Window = window): () => void {
  let wheelBuffer = 0;
  const change = (next: number) => {
    if (next === current) return;
    onChange?.(setZoom(next));
  };
  const onKey = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key;
    const code = event.code;
    if (key === "+" || key === "=" || code === "NumpadAdd") { event.preventDefault(); change(stepZoom(current, 1)); }
    else if (key === "-" || key === "_" || code === "NumpadSubtract") { event.preventDefault(); change(stepZoom(current, -1)); }
    else if (key === "0" || code === "Numpad0") { event.preventDefault(); change(ZOOM_DEFAULT); }
  };
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    // A mouse wheel notch is ~100; a touchpad pinch sends many small deltas: one step per ~100 of travel.
    wheelBuffer += event.deltaY;
    if (Math.abs(wheelBuffer) < 60) return;
    const direction = wheelBuffer < 0 ? 1 : -1;
    wheelBuffer = 0;
    change(stepZoom(current, direction));
  };
  target.addEventListener("keydown", onKey, { capture: true });
  target.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    target.removeEventListener("keydown", onKey, { capture: true });
    target.removeEventListener("wheel", onWheel);
  };
}
