// The text the voice reads, without anything else: shared by playback, the audio queue, the voice diagnostics and the
// MCP audit, which must not load the voice engine.
import { stripSemanticMarkup } from "@/lib/semanticText";

/**
 * Limpa o texto para TTS:
 * - Remove parênteses e conteúdo entre eles (anotações pedagógicas)
 * - Remove emojis e símbolos não textuais
 * - Remove colchetes e escolhe a primeira opção
 * - Remove espaços múltiplos
 */
export function cleanTextForTTS(text: string): string {
  let cleaned = text;

  // 0. Bold marks (**parte**) and colour tags ([color=red]parte[/color]) are for the eye only: the voice reads the words,
  // and the audio cache key is made from this clean text, so changing only a colour never makes the audio again.
  // This runs before step 3, which would otherwise take a colour tag for a [a / b] alternative.
  cleaned = stripSemanticMarkup(cleaned);
  cleaned = cleaned.replace(/\*\*(.+?)\*\*/g, '$1');
  
  // 1. Remove parênteses e conteúdo (anotações pedagógicas)
  cleaned = cleaned.replace(/\([^)]*\)/g, '');
  
  // 2. Remove emojis (todos os ranges Unicode de emojis)
  cleaned = cleaned.replace(/[\u{1F600}-\u{1F64F}]/gu, ''); // Emoticons
  cleaned = cleaned.replace(/[\u{1F300}-\u{1F5FF}]/gu, ''); // Misc Symbols and Pictographs
  cleaned = cleaned.replace(/[\u{1F680}-\u{1F6FF}]/gu, ''); // Transport and Map
  cleaned = cleaned.replace(/[\u{1F700}-\u{1F77F}]/gu, ''); // Alchemical Symbols
  cleaned = cleaned.replace(/[\u{1F780}-\u{1F7FF}]/gu, ''); // Geometric Shapes Extended
  cleaned = cleaned.replace(/[\u{1F800}-\u{1F8FF}]/gu, ''); // Supplemental Arrows-C
  cleaned = cleaned.replace(/[\u{1F900}-\u{1F9FF}]/gu, ''); // Supplemental Symbols and Pictographs
  cleaned = cleaned.replace(/[\u{1FA00}-\u{1FA6F}]/gu, ''); // Chess Symbols
  cleaned = cleaned.replace(/[\u{1FA70}-\u{1FAFF}]/gu, ''); // Symbols and Pictographs Extended-A
  cleaned = cleaned.replace(/[\u{2600}-\u{26FF}]/gu, '');   // Misc symbols
  cleaned = cleaned.replace(/[\u{2700}-\u{27BF}]/gu, '');   // Dingbats
  cleaned = cleaned.replace(/[\u{FE00}-\u{FE0F}]/gu, '');   // Variation Selectors
  cleaned = cleaned.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ''); // Regional Indicator Symbols
  
  // 3. Trata colchetes com alternativas [opção1 / opção2] - escolhe a primeira
  cleaned = cleaned.replace(/\[([^\]\/]+)(?:\/[^\]]+)?\]/g, '$1');
  
  // 4. Remove espaços múltiplos e trim
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  return cleaned;
}
