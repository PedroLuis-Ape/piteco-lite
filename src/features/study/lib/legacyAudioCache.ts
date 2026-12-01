/**
 * Where the generated voice lived before it was kept as files: the browser's cache storage, as WAV. Whatever is still
 * there keeps playing, and moves to the file store a little at a time (see audioMigration.ts).
 */
import { NEURAL_TTS_CACHE_PREFIX } from "@/lib/protectedCaches";

export const LEGACY_CACHE_NAME = `${NEURAL_TTS_CACHE_PREFIX}-v2`;
const URL_PREFIX = "https://piteco.local/tts/";

export const legacyRequest = (key: string) => new Request(`${URL_PREFIX}${encodeURIComponent(key)}`);

async function open(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(LEGACY_CACHE_NAME);
  } catch {
    return null;
  }
}

export async function legacyHas(key: string): Promise<boolean> {
  const cache = await open();
  return cache ? Boolean(await cache.match(legacyRequest(key))) : false;
}

export async function legacyGet(key: string): Promise<Blob | null> {
  try {
    const response = await (await open())?.match(legacyRequest(key));
    return response ? await response.blob() : null;
  } catch {
    return null;
  }
}

export async function legacyPut(key: string, blob: Blob): Promise<void> {
  const cache = await open();
  if (!cache) throw new Error("legacy-cache-unavailable");
  await cache.put(legacyRequest(key), new Response(blob, { headers: { "content-type": "audio/wav" } }));
}

export async function legacyRemove(key: string): Promise<void> {
  try { await (await open())?.delete(legacyRequest(key)); } catch { /* nothing to remove */ }
}

/** The keys still stored there. */
export async function legacyKeys(): Promise<string[]> {
  try {
    const cache = await open();
    if (!cache) return [];
    return (await cache.keys()).map((request) => decodeURIComponent(new URL(request.url).pathname.replace(/^\/tts\//, "")));
  } catch {
    return [];
  }
}
