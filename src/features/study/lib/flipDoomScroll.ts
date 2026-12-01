export const FLIP_DOOM_SCROLL_STORAGE_KEY = "piteco:flip-doom-scroll:v1";

/**
 * Preferencia local do gesto vertical no Flip mobile.
 *
 * A fila de cards NAO mora aqui: quem resolve anterior/atual/proximo e o
 * Study Engine, que entrega a janela pronta para a superficie visual.
 */
export function readFlipDoomScrollPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(FLIP_DOOM_SCROLL_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeFlipDoomScrollPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FLIP_DOOM_SCROLL_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Device storage is an optional convenience only.
  }
}
