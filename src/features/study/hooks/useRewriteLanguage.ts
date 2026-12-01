import { useCallback, useEffect, useState } from "react";
import { asksRewriteLanguage, type StudyKind } from "@/features/study/lib/cardOrientation";
import { getLanguageBaseCode } from "@/lib/languageClassifier";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";
import { institutionOfLocalList } from "@/local/glossaryRepository";

/**
 * The language a person rewrites in, remembered per institution and language pair: the answer holds for every list of
 * that pair, whichever side each one puts the language on.
 */
export function rewriteLanguageKey(institutionId: string | null | undefined, langA: string | null | undefined, langB: string | null | undefined): string {
  const pair = [getLanguageBaseCode(langA), getLanguageBaseCode(langB)].sort().join("+");
  return `rewrite_language:${institutionId ?? "geral"}:${pair}`;
}

export async function readRewriteLanguage(key: string): Promise<string | null> {
  if (isDesktopLocalRuntime()) {
    const rows = await (await openLocalDatabase()).select<Array<{ value_json: string }>>("SELECT value_json FROM app_preferences WHERE key = $1 LIMIT 1", [key]);
    const value = rows[0] ? JSON.parse(rows[0].value_json) : null;
    return typeof value === "string" ? value : null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function writeRewriteLanguage(key: string, language: string): Promise<void> {
  if (isDesktopLocalRuntime()) {
    await (await openLocalDatabase()).execute(
      "INSERT INTO app_preferences (key, value_json, updated_at) VALUES ($1, $2, datetime('now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
      [key, JSON.stringify(language)],
    );
    return;
  }
  try {
    window.localStorage.setItem(key, language);
  } catch {
    // Blocked storage only means the question comes back next time.
  }
}

/** The list's own institution, not the one on screen: a link can open a list of another institution. */
async function institutionOfStudy(listId: string | null | undefined, onScreen: string | null | undefined): Promise<string | null | undefined> {
  if (listId && isDesktopLocalRuntime()) return (await institutionOfLocalList("local-admin", listId)) ?? onScreen;
  return onScreen;
}

export function useRewriteLanguage(input: { kind: StudyKind; listId?: string | null; institutionId: string | null | undefined; langA: string | null | undefined; langB: string | null | undefined; rewriting: boolean }) {
  const applies = asksRewriteLanguage(input.kind, input.langA, input.langB);
  const asked = applies ? `${input.listId ?? ""}|${input.institutionId ?? ""}|${input.langA}|${input.langB}` : null;
  const [state, setState] = useState<{ asked: string | null; key: string | null; language: string | null }>({ asked: null, key: null, language: null });

  useEffect(() => {
    if (!asked) return;
    let cancelled = false;
    (async () => {
      const key = rewriteLanguageKey(await institutionOfStudy(input.listId, input.institutionId), input.langA, input.langB);
      const language = await readRewriteLanguage(key);
      if (!cancelled) setState({ asked, key, language });
    })().catch(() => {
      // A failed read asks again, which is the safe side: the answer is one click away.
      if (!cancelled) setState({ asked, key: rewriteLanguageKey(input.institutionId, input.langA, input.langB), language: null });
    });
    return () => { cancelled = true; };
  }, [asked, input.institutionId, input.langA, input.langB, input.listId]);

  const choose = useCallback((language: string) => {
    const code = getLanguageBaseCode(language);
    if (!code) return;
    if (state.key) void writeRewriteLanguage(state.key, code);
    setState((current) => ({ ...current, language: code }));
  }, [state.key]);

  const ready = !asked || state.asked === asked;
  const language = asked && state.asked === asked ? state.language : null;
  return { applies, ready, language, needsChoice: Boolean(applies && input.rewriting && ready && !language), choose };
}
