// What audio a text needs, shared by the background queue, the voice diagnostics and the MCP audit (no engine here).
import { cleanTextForTTS } from "./ttsText";
import { hasQuotedSpan, isNeuralLanguageSupported, resolveTtsRequest, resolveTtsSegments } from "./resolveTtsRequest";

export interface NeuralAudioJob {
  text: string;
  language: string;
}

/**
 * The audio a text needs, as a click would ask for it: one per language when the text mixes languages.
 * Text whose language is unknown or not in the model is left for the click, which reports it.
 */
export function audioJobsForText(text: string | null | undefined, language: string | null | undefined): NeuralAudioJob[] {
  const cleaned = cleanTextForTTS(text ?? "");
  if (!cleaned) return [];
  const resolution = resolveTtsRequest(cleaned, { sideLanguage: language });
  // The same split a tap makes (useTTS): only a quoted phrase in another language gets its own audio.
  if (hasQuotedSpan(cleaned)) {
    const segments = resolveTtsSegments(cleaned, { sideLanguage: language });
    if (segments.length > 1) {
      return segments
        .filter((segment) => isNeuralLanguageSupported(segment.languageCode))
        .map((segment) => ({ text: segment.text, language: segment.languageCode }));
    }
  }
  if (!resolution.languageCode || !isNeuralLanguageSupported(resolution.languageCode)) return [];
  return [{ text: cleaned, language: resolution.languageCode }];
}

export const jobId = (job: NeuralAudioJob) => `${job.language}\u0000${job.text}`;
