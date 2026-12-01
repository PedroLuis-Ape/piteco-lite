import { SUPPORTED_LANGUAGES, normalizeLangCode, toBCP47 } from "./languages";

export type TtsLanguageStatus = "identified" | "uncertain" | "unsupported";
export type TtsLanguageConfidence = "high" | "medium" | "low";
export type TtsLanguageSource =
  | "side-metadata"
  | "list-metadata"
  | "folder-metadata"
  | "preference"
  | "script"
  | "text"
  | "none";

export interface TtsLanguageContext {
  /** Language explicitly attached to the physical side being spoken. */
  sideLanguage?: string | null;
  /** List language for the physical side, used when card metadata is absent. */
  listLanguage?: string | null;
  /** Folder language inherited by the list, used as a last metadata fallback. */
  folderLanguage?: string | null;
  /** A deliberate user choice for ambiguous text. */
  preferredLanguage?: string | null;
}

export interface TtsLanguageResolution {
  language: string | null;
  languageCode: string | null;
  status: TtsLanguageStatus;
  confidence: TtsLanguageConfidence;
  source: TtsLanguageSource;
  candidates: string[];
  mixed: boolean;
  reason?: string;
}

export interface ResolveTtsRequestOptions extends TtsLanguageContext {
  text: string;
}

const KNOWN_CODES = new Set(SUPPORTED_LANGUAGES.map(({ code }) => code));
const SCRIPT_ONLY_CODES = new Set(["ar", "hi", "ja", "ko", "ru", "zh"]);
// Languages text detection cannot name. Its guess can only be wrong for them, so the list wins,
// and a Cyrillic signal (always reported as "ru") does not overrule Ukrainian or Bulgarian.
const METADATA_ONLY_CODES = new Set(["bg", "cs", "da", "el", "et", "fi", "hr", "hu", "id", "lt", "lv", "nl", "pl", "ro", "sk", "sl", "sv", "tr", "uk", "vi"]);

// A word boundary that knows accented letters. JavaScript's \\b does not: "você" and "está" never
// matched as Portuguese, while "est" matched inside "está", so with the ê of "você" a Portuguese
// sentence scored as confident French and overruled its own list.
const words = (...list: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join("|")})(?![\\p{L}\\p{N}])`, "iu");

const WORD_MARKERS: Record<string, RegExp> = {
  pt: words("olá", "bom", "dia", "você", "como", "está", "estou", "eu", "sou", "não", "que", "para", "com", "em", "uma", "um", "os", "as", "do", "da", "de", "aprendi", "expressão"),
  es: words("hola", "buenos", "días", "cómo", "estás", "yo", "soy", "no", "que", "para", "con", "una", "uno", "los", "las", "del"),
  fr: words("bonjour", "comment", "allez", "vous", "je", "suis", "une", "un", "des", "les", "avec", "pour", "être", "est"),
  de: words("guten", "morgen", "wie", "geht", "ich", "bin", "und", "der", "die", "das", "nicht", "ein", "eine"),
  it: words("buongiorno", "ciao", "come", "stai", "io", "sono", "una", "uno", "gli", "con", "per", "che"),
  en: words("hello", "good", "morning", "how", "are", "you", "i", "am", "is", "the", "an", "and", "with", "for", "to", "studying", "english"),
};

const DISTINCTIVE_MARKERS: Record<string, RegExp> = {
  pt: new RegExp(`[ãõç]|${words("você", "está", "não", "bom dia", "eu estou").source}`, "iu"),
  es: new RegExp(`[¡¿ñ]|${words("hola", "cómo estás", "buenos días").source}`, "iu"),
  fr: new RegExp(`[àâçéèêëîïôûùüÿœ]|${words("bonjour", "allez-vous").source}`, "iu"),
  de: new RegExp(`[äöüß]|${words("guten morgen", "wie geht").source}`, "iu"),
  it: words("buongiorno", "come stai"),
  en: words("good morning", "how are you", "i am", "i'm", "english", "studying"),
  // Reliable, language-specific Chinese words/characters. Han script by
  // itself is shared with Japanese and is intentionally not sufficient.
  zh: /(你好|你怎么样|谢谢|再见|中文|普通话|中国|学习|什么|这个|我们|你们|吗|们|么|说|书|国|爱|学|习|时|车|门|东|开|发)/u,
};

function canonicalCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = normalizeLangCode(value);
  const base = normalized.split("-")[0].toLowerCase();
  return KNOWN_CODES.has(base) ? base : null;
}

function scriptSignals(text: string): Array<{ code: string; confidence: TtsLanguageConfidence }> {
  const signals: Array<{ code: string; confidence: TtsLanguageConfidence }> = [];
  if (/[\u0600-\u06ff]/u.test(text)) signals.push({ code: "ar", confidence: "high" });
  if (/[\u0900-\u097f]/u.test(text)) signals.push({ code: "hi", confidence: "high" });
  if (/[\u3040-\u30ff]/u.test(text)) signals.push({ code: "ja", confidence: "high" });
  if (/[\uac00-\ud7af]/u.test(text)) signals.push({ code: "ko", confidence: "high" });
  if (/[\u0400-\u04ff]/u.test(text)) signals.push({ code: "ru", confidence: "high" });
  // Han alone is shared by Mandarin and Japanese. Only a Chinese lexical
  // signal can identify Mandarin without side/list/folder metadata.
  if (/[\u4e00-\u9fff]/u.test(text) && DISTINCTIVE_MARKERS.zh.test(text)) signals.push({ code: "zh", confidence: "high" });
  return signals;
}

function textCandidates(text: string): { scores: Map<string, number>; mixed: boolean } {
  const scores = new Map<string, number>();
  const normalized = text.normalize("NFKC");
  for (const [code, marker] of Object.entries(WORD_MARKERS)) {
    if (marker.test(normalized)) scores.set(code, (scores.get(code) ?? 0) + 1);
  }
  for (const [code, marker] of Object.entries(DISTINCTIVE_MARKERS)) {
    if (marker.test(normalized)) scores.set(code, (scores.get(code) ?? 0) + 2);
  }
  const script = scriptSignals(normalized);
  for (const { code, confidence } of script) {
    scores.set(code, (scores.get(code) ?? 0) + (confidence === "high" ? 4 : 2));
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  return { scores, mixed: ranked.length > 1 && ranked[1][1] >= 2 && ranked[0][1] - ranked[1][1] <= 2 };
}

function bestTextLanguage(text: string): { code: string | null; confidence: TtsLanguageConfidence; candidates: string[]; mixed: boolean } {
  const { scores, mixed } = textCandidates(text);
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) return { code: null, confidence: "low", candidates: [], mixed: false };
  const [code, score] = ranked[0];
  const confidence: TtsLanguageConfidence = score >= 3 ? "high" : score >= 2 ? "medium" : "low";
  // Short ASCII words are deliberately left unresolved. A metadata side or
  // explicit preference must win for examples such as "a", "no" and "animal".
  const compact = text.trim().replace(/\s+/g, " ");
  if (compact.length <= 3 && !/[^\x00-\x7F]/u.test(compact)) {
    return { code: null, confidence: "low", candidates: ranked.map(([candidate]) => candidate), mixed };
  }
  return { code, confidence, candidates: ranked.map(([candidate]) => candidate), mixed };
}

function metadataIsCompatible(code: string, text: string): boolean {
  if ((code === "uk" || code === "bg") && /[\u0400-\u04ff]/u.test(text)) return true;
  const signals = scriptSignals(text);
  const hasHan = /[\u4e00-\u9fff]/u.test(text);
  const hasKana = /[\u3040-\u30ff]/u.test(text);
  if (hasHan && !hasKana && code !== "ja" && code !== "zh") return false;
  if (hasHan && !hasKana && code === "zh") return true;
  if (hasHan && !hasKana && code === "ja") return true;
  if (signals.length === 0) return true;
  if (code === "ja") return signals.some((signal) => signal.code === "ja") || signals.some((signal) => signal.code === "zh");
  if (code === "zh") return signals.some((signal) => signal.code === "zh") && !signals.some((signal) => signal.code === "ja");
  return signals.every((signal) => signal.code === code);
}

export interface TtsTextSegment {
  text: string;
  language: string;
  languageCode: string;
  confidence: TtsLanguageConfidence;
  source: TtsLanguageSource;
}

/**
 * Split only quoted foreign-language phrases when both the surrounding
 * language and the quoted phrase are confidently identifiable. This leaves
 * ambiguous short words intact and preserves every character of the source.
 */
export function resolveTtsSegments(text: string, context: TtsLanguageContext = {}): TtsTextSegment[] {
  const whole = resolveTtsRequest(text, context);
  if (!whole.language || !whole.languageCode || whole.confidence !== "high") return [];
  const quotePattern = /(["“”'‘’])([^"“”'‘’]{2,})\1/g;
  const segments: TtsTextSegment[] = [];
  const addSegment = (segment: TtsTextSegment) => {
    const previous = segments[segments.length - 1];
    if (previous && previous.languageCode === segment.languageCode && previous.source === segment.source) {
      previous.text += segment.text;
      return;
    }
    segments.push(segment);
  };
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = quotePattern.exec(text)) !== null) {
    const quoted = match[2];
    const detected = resolveTtsRequest(quoted);
    if (!detected.language || !detected.languageCode || detected.confidence !== "high" || detected.languageCode === whole.languageCode) continue;
    const before = text.slice(cursor, match.index + 1);
    const inside = quoted;
    const afterQuoteStart = match.index + match[0].indexOf(quoted) + quoted.length;
    const quoteTail = text.slice(afterQuoteStart, match.index + match[0].length);
    if (before) addSegment({ text: before, language: whole.language, languageCode: whole.languageCode, confidence: whole.confidence, source: whole.source });
    addSegment({ text: inside, language: detected.language, languageCode: detected.languageCode, confidence: detected.confidence, source: detected.source });
    if (quoteTail) addSegment({ text: quoteTail, language: whole.language, languageCode: whole.languageCode, confidence: whole.confidence, source: whole.source });
    cursor = match.index + match[0].length;
  }
  if (segments.length === 0) return [];
  if (cursor < text.length) addSegment({ text: text.slice(cursor), language: whole.language, languageCode: whole.languageCode, confidence: whole.confidence, source: whole.source });
  return segments;
}

/**
 * Resolve the language for the text that is actually being spoken.
 *
 * Physical-side metadata is authoritative when compatible with the text. A
 * strong script/text signal can correct stale imported metadata. The function
 * never silently turns uncertain short ASCII text into English.
 */
export function resolveTtsLanguage(options: ResolveTtsRequestOptions): TtsLanguageResolution {
  const text = options.text.trim();
  if (!text) {
    return { language: null, languageCode: null, status: "uncertain", confidence: "low", source: "none", candidates: [], mixed: false, reason: "empty-text" };
  }

  const explicit = [
    [options.sideLanguage, "side-metadata" as const],
    [options.listLanguage, "list-metadata" as const],
    [options.folderLanguage, "folder-metadata" as const],
    [options.preferredLanguage, "preference" as const],
  ] as const;
  const metadata = explicit.map(([value, source]) => ({ code: canonicalCode(value), source, raw: value })).find((entry) => entry.code);
  const unsupportedMetadata = explicit.some(([value]) => value && !canonicalCode(value));
  const detected = bestTextLanguage(text);

  const strongTextConflict = Boolean(
    metadata?.code
      && detected.code
      && detected.confidence === "high"
      && detected.code !== metadata.code
      && !detected.mixed,
  );
  const hanMetadataWins = Boolean(
    metadata?.code && ["ja", "zh"].includes(metadata.code)
      && /[\u4e00-\u9fff]/u.test(text)
      && !/[\u3040-\u30ff]/u.test(text),
  );

  const metadataOnlyWins = Boolean(metadata?.code && METADATA_ONLY_CODES.has(metadata.code));

  if (metadata?.code && metadataIsCompatible(metadata.code, text) && (!strongTextConflict || hanMetadataWins || metadataOnlyWins)) {
    return {
      language: toBCP47(metadata.code),
      languageCode: metadata.code,
      status: "identified",
      confidence: metadata.source === "side-metadata" ? "high" : "medium",
      source: metadata.source,
      candidates: detected.candidates,
      mixed: metadataOnlyWins ? false : detected.mixed,
      reason: detected.code && detected.code !== metadata.code ? "metadata-preferred-over-weak-text-signal" : undefined,
    };
  }

  if (detected.code) {
    return {
      language: toBCP47(detected.code),
      languageCode: detected.code,
      status: "identified",
      confidence: detected.confidence,
      source: scriptSignals(text).length ? "script" : "text",
      candidates: detected.candidates,
      mixed: detected.mixed,
      reason: metadata?.code ? "metadata-incompatible-with-text" : undefined,
    };
  }

  return {
    language: null,
    languageCode: null,
    status: unsupportedMetadata ? "unsupported" : "uncertain",
    confidence: "low",
    source: "none",
    candidates: detected.candidates,
    mixed: detected.mixed,
    reason: unsupportedMetadata ? "unsupported-metadata" : "language-undetermined",
  };
}

export function resolveTtsRequest(text: string, context: TtsLanguageContext = {}): TtsLanguageResolution {
  return resolveTtsLanguage({ text, ...context });
}

export function isNeuralLanguageSupported(code: string | null | undefined): boolean {
  const canonical = canonicalCode(code);
  // Supertonic 3's actual public language list excludes Mandarin Chinese;
  // keeping this explicit prevents a future provider from claiming zh-CN.
  return canonical !== null && canonical !== "zh";
}

export function getLanguageCode(code: string | null | undefined): string | null {
  return canonicalCode(code);
}
