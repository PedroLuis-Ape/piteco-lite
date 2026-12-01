import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useLocation } from "react-router-dom";

const PREFIX = "piteco.step.";
const INDEX_KEY = "piteco.step.index";
const MAX_ENTRIES = 300;

function storage(): Storage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

function readValue<T>(key: string): { found: boolean; value?: T } {
  try {
    const raw = storage()?.getItem(key);
    return raw === null || raw === undefined ? { found: false } : { found: true, value: JSON.parse(raw) as T };
  } catch {
    return { found: false };
  }
}

function writeValue(key: string, value: unknown): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
    // Keep the memory small: the oldest visits are forgotten first.
    const index = JSON.parse(store.getItem(INDEX_KEY) ?? "[]") as string[];
    const next = [...index.filter((entry) => entry !== key), key];
    while (next.length > MAX_ENTRIES) store.removeItem(next.shift()!);
    store.setItem(INDEX_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the value simply lives as long as the screen.
  }
}

/**
 * State that belongs to this visit of a screen (a search, a filter, a tab). Coming back to the visit with Voltar or the
 * phone's Back (the same history entry) brings it back as it was; a new visit to the same screen starts clean.
 */
export function useStepState<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { key: entry } = useLocation();
  const storageKey = `${PREFIX}${entry}.${name}`;
  const [value, setValue] = useState<T>(() => {
    const saved = readValue<T>(storageKey);
    return saved.found ? (saved.value as T) : initial;
  });
  const keyRef = useRef(storageKey);
  keyRef.current = storageKey;
  useEffect(() => { writeValue(storageKey, value); }, [storageKey, value]);
  const set = useCallback<Dispatch<SetStateAction<T>>>((next) => setValue(next), []);
  return [value, set];
}
