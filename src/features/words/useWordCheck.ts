import { useEffect, useRef, useState } from "react";
import { useLibraryChangeRevision } from "@/hooks/useLibraryChangeRevision";
import { foldWord, forgetWordIndex, lookupWord, lookupWords, wordIndexForScreen, type WordLookupOptions, type WordVerdict } from "@/local/wordLookup";

/** The index is dropped whenever the library changes, wherever the change came from (the app, an AI, an import). */
function useFreshWordIndex(): number {
  const revision = useLibraryChangeRevision();
  const seen = useRef(revision);
  if (seen.current !== revision) {
    seen.current = revision;
    forgetWordIndex();
  }
  return revision;
}

/**
 * Starts reading the index now, in the background, so the first word typed does not wait for it. Called when the
 * person goes to write, not when a form appears: the index reads the whole library, and building it every time a list
 * was opened froze phones for one or two seconds.
 */
export function warmWordIndex(): void {
  void wordIndexForScreen().catch(() => undefined);
}

/** Reads the index in the background, so the first word typed does not wait for it. */
export function useWarmWordIndex(afterMs = 1200): void {
  useEffect(() => {
    const timer = setTimeout(() => { void wordIndexForScreen().catch(() => undefined); }, afterMs);
    return () => clearTimeout(timer);
  }, [afterMs]);
}

/** The verdict for one text, a moment after the person stops typing. Nothing is looked up for less than two letters. */
export function useWordCheck(text: string, options: WordLookupOptions & { enabled?: boolean; delayMs?: number } = {}): { verdict: WordVerdict | null; loading: boolean } {
  const [state, setState] = useState<{ text: string; verdict: WordVerdict | null }>({ text: "", verdict: null });
  const { enabled = true, delayMs = 350, scope, includeSimilar, limit } = options;
  const folded = foldWord(text);
  const revision = useFreshWordIndex();

  useEffect(() => {
    if (!enabled || folded.length < 2) {
      setState({ text: "", verdict: null });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      wordIndexForScreen()
        .then((index) => { if (!cancelled) setState({ text: folded, verdict: lookupWord(index, text, { scope, includeSimilar, limit }) }); })
        .catch(() => { if (!cancelled) setState({ text: folded, verdict: null }); });
    }, delayMs);
    return () => { cancelled = true; clearTimeout(timer); };
    // The scope object is rebuilt by callers; its contents are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, folded, delayMs, includeSimilar, limit, revision, scope?.institutionIds, scope?.listIds]);

  return { verdict: state.text === folded ? state.verdict : null, loading: enabled && folded.length >= 2 && state.text !== folded };
}

/** Many words at once, for the lookup page. */
export function useWordChecks(words: string[], options: WordLookupOptions & { delayMs?: number } = {}): { verdicts: WordVerdict[]; loading: boolean } {
  const [state, setState] = useState<{ key: string; verdicts: WordVerdict[] }>({ key: "", verdicts: [] });
  const { delayMs = 300, scope, includeSimilar, limit } = options;
  const key = words.map((word) => foldWord(word)).filter(Boolean).join("\n");
  const revision = useFreshWordIndex();

  useEffect(() => {
    if (!key) {
      setState({ key: "", verdicts: [] });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      wordIndexForScreen()
        .then((index) => { if (!cancelled) setState({ key, verdicts: lookupWords(index, words, { scope, includeSimilar, limit }) }); })
        .catch(() => { if (!cancelled) setState({ key, verdicts: [] }); });
    }, delayMs);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, delayMs, includeSimilar, limit, revision, scope?.institutionIds, scope?.listIds]);

  return { verdicts: state.key === key ? state.verdicts : [], loading: Boolean(key) && state.key !== key };
}
