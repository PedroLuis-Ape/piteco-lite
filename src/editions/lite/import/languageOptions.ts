/**
 * Languages the Lite importer offers. The codes and the order come from the app's own registry
 * (SUPPORTED_LANGUAGES); only the Portuguese names are added here, because the Lite speaks Portuguese.
 */
import { SUPPORTED_LANGUAGES, normalizeLangCode } from "@/features/study/lib/languages";

const NAMES_PT: Record<string, string> = {
  en: "Inglês", pt: "Português", es: "Espanhol", fr: "Francês", de: "Alemão", it: "Italiano",
  ja: "Japonês", zh: "Chinês", ko: "Coreano", ru: "Russo", ar: "Árabe", hi: "Hindi",
  bg: "Búlgaro", cs: "Tcheco", da: "Dinamarquês", el: "Grego", et: "Estoniano", fi: "Finlandês",
  hr: "Croata", hu: "Húngaro", id: "Indonésio", lt: "Lituano", lv: "Letão", nl: "Holandês",
  pl: "Polonês", ro: "Romeno", sk: "Eslovaco", sl: "Esloveno", sv: "Sueco", tr: "Turco",
  uk: "Ucraniano", vi: "Vietnamita",
};

export interface LiteLanguageOption {
  code: string;
  /** "Inglês (EN)" */
  label: string;
  /** "inglês" */
  plain: string;
}

/** English and Portuguese come first; the rest keep the app's order. Neither is forced to be the front. */
export const LITE_LANGUAGES: readonly LiteLanguageOption[] = [
  ...["en", "pt"],
  ...SUPPORTED_LANGUAGES.map((l) => l.code).filter((c) => c !== "en" && c !== "pt"),
].map((code) => languageOption(code));

/** "pt-BR" -> "pt". Two codes with the same base are the same language for the importer. */
export function baseLanguage(code: string | null | undefined): string {
  if (!code?.trim()) return "";
  return normalizeLangCode(code).split("-")[0];
}

export function sameLanguage(a: string | null | undefined, b: string | null | undefined): boolean {
  return baseLanguage(a) === baseLanguage(b);
}

/**
 * How a pair is written on a list. A list saved as exactly en/pt is read as "no choice made" and follows the languages
 * of its folder (resolveEffectiveListSettings), so the most common choice needs the region to count as a choice.
 */
export function listLanguages(langA: string, langB: string): { lang_a: string; lang_b: string } {
  return { lang_a: langA, lang_b: langA === "en" && langB === "pt" ? "pt-BR" : langB };
}

export function languagePlainName(code: string | null | undefined): string {
  const base = baseLanguage(code);
  const name = NAMES_PT[base];
  return name ? name.toLocaleLowerCase("pt-BR") : (code?.trim() || "outro idioma");
}

/** Capitalised name for prompts and labels: "Inglês". */
export function languageName(code: string | null | undefined): string {
  const base = baseLanguage(code);
  return NAMES_PT[base] ?? (code?.trim() || "Outro idioma");
}

/** "Inglês (EN)". Keeps the region when the list has one ("Português (PT-BR)"). */
export function languageLabel(code: string | null | undefined): string {
  if (!code?.trim()) return "Idioma não definido";
  const norm = normalizeLangCode(code);
  return `${languageName(code)} (${norm.toUpperCase()})`;
}

function languageOption(code: string): LiteLanguageOption {
  return { code, label: languageLabel(code), plain: languagePlainName(code) };
}

/** Maps what a CSV header or a list field may call a language ("Inglês", "english", "en-US") to a code. */
export function languageFromText(text: string | null | undefined): string | null {
  const t = text?.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!t) return null;
  for (const lang of SUPPORTED_LANGUAGES) {
    const names = [lang.code, lang.label, NAMES_PT[lang.code]].map((n) => n.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    if (names.includes(t)) return lang.code;
  }
  const english: Record<string, string> = { english: "en", portuguese: "pt", spanish: "es", french: "fr", german: "de", italian: "it", japanese: "ja", chinese: "zh", korean: "ko", russian: "ru" };
  if (english[t]) return english[t];
  if (/^[a-z]{2,3}-[a-z0-9]{2,4}$/.test(t)) return languageFromText(t.split("-")[0]) ? normalizeLangCode(text!) : null;
  return null;
}
