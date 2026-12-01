/**
 * The generated voice as files on disk, named by the hash of what they say (see src-tauri/src/audio_store.rs).
 *
 * The key is the one the voice layer already builds ("supertonic-3:sha256:<hash>"): the same phrase with the same voice
 * is the same file on every device. Audio travels as raw bytes, not as a JSON list of numbers.
 */
import { invoke } from "@tauri-apps/api/core";
import { OGG_OPUS_TYPE } from "./opusEncode";

export interface AudioFileStore {
  has(key: string): Promise<boolean>;
  /** The stored audio, or null when there is none (or it cannot be read). */
  get(key: string): Promise<Blob | null>;
  /** Stores it unless the key is already there: the first audio under a name stays. Resolves to whether it wrote. */
  put(key: string, blob: Blob): Promise<boolean>;
  remove(key: string): Promise<boolean>;
  stats(): Promise<{ count: number; bytes: number }>;
  /** The names (hashes) of every stored audio. */
  list?(): Promise<string[]>;
  /** Deletes the oldest audios until the folder fits. Resolves to how many it deleted. */
  enforceLimit(limitBytes: number): Promise<number>;
}

type Invoke = (command: string, args?: any, options?: { headers?: Record<string, string> }) => Promise<unknown>;

/** "supertonic-3:sha256:<hash>" -> "<hash>"; the file's name. */
const hashOfKey = (key: string) => key.split(":")[2] ?? "";

export function createTauriAudioFileStore(call: Invoke = invoke as unknown as Invoke): AudioFileStore {
  // Every call to the app costs a few milliseconds, and the voice queue asks about thousands of audios in a row. The
  // names on disk are read once and kept up to date by what this store itself writes and deletes.
  let known: Set<string> | null = null;
  let loading: Promise<Set<string> | null> | null = null;
  const names = (): Promise<Set<string> | null> => {
    if (known) return Promise.resolve(known);
    loading ??= (async () => {
      try {
        const list = (await call("audio_list")) as unknown;
        known = new Set(Array.isArray(list) ? (list as string[]) : []);
        return known;
      } catch {
        return null;
      } finally {
        loading = null;
      }
    })();
    return loading;
  };
  const forget = () => { known = null; };

  return {
    async has(key) {
      const set = await names();
      if (set) return set.has(hashOfKey(key));
      try { return Boolean(await call("audio_has", { key })); } catch { return false; }
    },
    async get(key) {
      try {
        const set = await names();
        if (set && !set.has(hashOfKey(key))) return null;
        const data = await call("audio_get", { key });
        const bytes = data instanceof ArrayBuffer ? data : Array.isArray(data) ? new Uint8Array(data as number[]).buffer : null;
        return bytes && bytes.byteLength > 0 ? new Blob([bytes], { type: OGG_OPUS_TYPE }) : null;
      } catch {
        return null;
      }
    },
    async put(key, blob) {
      const wrote = Boolean(await call("audio_put", new Uint8Array(await blob.arrayBuffer()), { headers: { "x-audio-key": key } }));
      known?.add(hashOfKey(key));
      return wrote;
    },
    async remove(key) {
      try {
        const removed = Boolean(await call("audio_delete", { key }));
        known?.delete(hashOfKey(key));
        return removed;
      } catch {
        return false;
      }
    },
    async list() {
      const set = await names();
      return set ? Array.from(set) : [];
    },
    async stats() {
      const stats = (await call("audio_stats")) as { count?: number; bytes?: number };
      return { count: Number(stats?.count ?? 0), bytes: Number(stats?.bytes ?? 0) };
    },
    async enforceLimit(limitBytes) {
      try {
        const deleted = Number(await call("audio_enforce_limit", { limitBytes }));
        if (deleted > 0) forget(); // the oldest ones are gone: read the names again
        return deleted;
      } catch {
        return 0;
      }
    },
  };
}

let store: AudioFileStore | null | undefined;

/** The file store, or null outside the desktop app (a browser, the tests): there the voice stays in the browser cache. */
export function audioFileStore(): AudioFileStore | null {
  if (store === undefined) {
    store = typeof globalThis !== "undefined" && (globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ? createTauriAudioFileStore() : null;
  }
  return store;
}

export function setAudioFileStoreForTests(next: AudioFileStore | null): void {
  store = next;
}
