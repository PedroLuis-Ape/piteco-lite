/**
 * The base size of the Windows app's screens: what 100% looks like on this computer. Half of the scale system; the
 * other half is the zoom (lib/uiZoom.ts), which multiplies this base.
 *
 * "Automático" grows with the window, by its width and by its height (a short ultrawide does not get giant text), see
 * index.css. "Fixo" keeps the original 16 px. Every measure of the screens is in rem, so text, spacing and widths grow
 * together. The old fixed sizes (18, 20, 22 px) became zoom levels (uiZoom readZoom migrates them once).
 */
export const DISPLAY_SIZES = [
  { id: "auto", label: "Automático", hint: "cresce com a janela" },
  { id: "16", label: "Fixo", hint: "16 px em qualquer janela", px: 16 },
] as const;

export type DisplaySizeId = (typeof DISPLAY_SIZES)[number]["id"];

const STORAGE_KEY = "piteco.displaySize";
const DEFAULT_SIZE: DisplaySizeId = "auto";

export function parseDisplaySize(raw: string | null | undefined): DisplaySizeId {
  return DISPLAY_SIZES.some((size) => size.id === raw) ? (raw as DisplaySizeId) : DEFAULT_SIZE;
}

/** Reads the saved choice. Blocked or missing storage gives the default, never an error. */
export function readDisplaySize(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): DisplaySizeId {
  try {
    return parseDisplaySize(storage?.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SIZE;
  }
}

export function writeDisplaySize(id: DisplaySizeId, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(STORAGE_KEY, id);
  } catch {
    // Blocked storage: the choice lasts until the window is closed.
  }
}

/** Sets the base font size of the screens: the window-based one when automatic, the chosen pixels otherwise. */
export function applyDisplaySize(id: DisplaySizeId, root: HTMLElement = document.documentElement): void {
  const size = DISPLAY_SIZES.find((entry) => entry.id === id) ?? DISPLAY_SIZES[0];
  if ("px" in size) root.style.setProperty("--ui-font", `${size.px}px`);
  else root.style.removeProperty("--ui-font");
  root.dataset.displaySize = size.id;
}
