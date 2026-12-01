/**
 * Links from a tour to the full instructions in the public repository of the Piteco Lite. The tours themselves
 * work offline; only this link needs the internet (and the system browser).
 */
import { invoke } from "@tauri-apps/api/core";

export const LITE_DOCS_BASE = "https://github.com/PedroLuis-Ape/piteco-lite/blob/main/docs/";

export function docsUrl(path: string): string {
  return `${LITE_DOCS_BASE}${path.replace(/^\/+/, "")}`;
}

/** Opens the page in the system browser. On failure it resolves false and the caller shows the URL as text. */
export async function openDocs(path: string): Promise<boolean> {
  try {
    await invoke("plugin:opener|open_url", { url: docsUrl(path) });
    return true;
  } catch {
    return false;
  }
}
