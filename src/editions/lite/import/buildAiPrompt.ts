/**
 * Builds the Portuguese prompt the student copies into an outside AI. Local text only: no API, no network.
 * Rules: the model text is fixed; variables are filled; an empty optional field removes its sentence;
 * no placeholder ever reaches the output; the extra guidelines come last and cannot override the format rules.
 */
import { baseLanguage, languageName } from "./languageOptions";

export const AI_LEVELS = ["", "A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type AiLevel = (typeof AI_LEVELS)[number];

export const AI_CONTENT_TYPES = [
  { value: "", label: "Não informar" },
  { value: "palavras", label: "Palavras" },
  { value: "expressões", label: "Expressões" },
  { value: "frases completas", label: "Frases completas" },
] as const;

/** "simple": one `front / back` line per card. "lesson": the CSV with folders, lists, languages and glossary. */
export type AiFormat = "simple" | "lesson";

export const DEFAULT_AI_QUANTITY = 20;
export const MAX_AI_QUANTITY = 500;

export interface AiPromptInput {
  /** Language of the text before the slash. */
  frontLang: string;
  /** Language of the text after the slash. */
  backLang: string;
  format?: AiFormat;
  topic?: string;
  level?: string;
  quantity?: number;
  contentType?: string;
  context?: string;
  extra?: string;
}

/** The same concept in several languages, in the same order; any two of them make a pair of example lines. */
const EXAMPLES: Record<string, [string, string]> = {
  en: ["I like coffee", "Where is the station?"],
  pt: ["Eu gosto de café", "Onde fica a estação?"],
  es: ["Me gusta el café", "¿Dónde está la estación?"],
  fr: ["J'aime le café", "Où est la gare ?"],
  de: ["Ich mag Kaffee", "Wo ist der Bahnhof?"],
  it: ["Mi piace il caffè", "Dov'è la stazione?"],
  ja: ["私はコーヒーが好きです", "駅はどこですか?"],
  zh: ["我喜欢咖啡", "车站在哪里?"],
  ko: ["저는 커피를 좋아해요", "역이 어디에 있나요?"],
  ru: ["Я люблю кофе", "Где находится вокзал?"],
};

/** A word of each example sentence, for the glossary column. Only languages that separate words with spaces. */
const EXAMPLE_WORDS: Record<string, [string, string]> = {
  en: ["coffee", "station"],
  pt: ["café", "estação"],
  es: ["café", "estación"],
  fr: ["café", "gare"],
  de: ["Kaffee", "Bahnhof"],
  it: ["caffè", "stazione"],
  ru: ["кофе", "вокзал"],
};

export interface ExampleLines {
  lines: string[];
  /** True when the pair has no ready-made example: the lines then only show the format. */
  generic: boolean;
}

export function buildExampleLines(frontLang: string, backLang: string): ExampleLines {
  const a = EXAMPLES[baseLanguage(frontLang)];
  const b = EXAMPLES[baseLanguage(backLang)];
  if (a && b && baseLanguage(frontLang) !== baseLanguage(backLang)) {
    return { lines: [`${a[0]} / ${b[0]}`, `${a[1]} / ${b[1]}`], generic: false };
  }
  const f = languageName(frontLang).toLocaleLowerCase("pt-BR");
  const bk = languageName(backLang).toLocaleLowerCase("pt-BR");
  return { lines: [`primeira frase em ${f} / primeira frase em ${bk}`, `segunda frase em ${f} / segunda frase em ${bk}`], generic: true };
}

export const LESSON_HEADER = "Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário";

/** Two rows in two lists, ready to import when the languages have an example. */
export function buildLessonExample(frontLang: string, backLang: string): ExampleLines {
  const example = buildExampleLines(frontLang, backLang);
  const words = [EXAMPLE_WORDS[baseLanguage(frontLang)], EXAMPLE_WORDS[baseLanguage(backLang)]];
  const rows = example.lines.map((line, i) => {
    const [front, back] = line.split(" / ");
    const glossary = !example.generic && words[0] && words[1] ? `${words[0][i]} = ${words[1][i]}` : "";
    return ["Aula 1", i === 0 ? "Gostos" : "Na cidade", front, back, baseLanguage(frontLang), baseLanguage(backLang), glossary].join(";");
  });
  return { lines: [LESSON_HEADER, ...rows], generic: example.generic };
}

const oneLine = (value: string | undefined, max: number) => (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function clampQuantity(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_AI_QUANTITY;
  return Math.min(n, MAX_AI_QUANTITY);
}

export function buildAiPrompt(input: AiPromptInput): string {
  const quantity = clampQuantity(input.quantity ?? DEFAULT_AI_QUANTITY);
  const topic = oneLine(input.topic, 200);
  const level = oneLine(input.level, 20);
  const contentType = oneLine(input.contentType, 40);
  const context = oneLine(input.context, 400);
  const extra = oneLine(input.extra, 800);
  const front = languageName(input.frontLang);
  const back = languageName(input.backLang);
  const lesson = input.format === "lesson";
  const example = lesson ? buildLessonExample(input.frontLang, input.backLang) : buildExampleLines(input.frontLang, input.backLang);

  let intro = `Você é um assistente de criação de flashcards para estudo de idiomas. Crie ${quantity} flashcards`;
  if (topic) intro += ` sobre ${topic}`;
  if (level) intro += `, adequados ao nível ${level}`;
  if (contentType) intro += `, utilizando ${contentType}`;
  if (context) intro += ` e considerando ${context}`;
  intro += ".";

  const format = lesson
    ? `Use como frente o idioma ${front} e como verso o idioma ${back}. Entregue um CSV separado por ponto e vírgula. A primeira linha deve ser exatamente:\n${LESSON_HEADER}\n` +
      "Depois, uma linha por flashcard. Em Pasta, escreva o nome da aula, igual em todas as linhas. Em Lista, escreva o assunto do flashcard e agrupe os assuntos em listas curtas. " +
      `Em Idioma frente escreva ${baseLanguage(input.frontLang)} e em Idioma verso escreva ${baseLanguage(input.backLang)}.\n` +
      "Em Glossário, explique de uma a três palavras ou expressões da frente, com o sentido que elas têm naquela frase, no formato palavra = tradução. " +
      "Copie a palavra exatamente como ela aparece na frente e separe os pares com | . Se não houver nada útil para explicar, deixe a coluna vazia."
    : `Use como frente o idioma ${front} e como verso o idioma ${back}. Cada flashcard deve ocupar exatamente uma linha. ` +
    "Escreva primeiro a frente, depois o separador ' / ' e finalmente o verso. Respeite rigorosamente essa ordem em todas as linhas.";

  const natural = "Produza textos naturais, gramaticalmente corretos e traduções semanticamente equivalentes. Evite duplicações acidentais. ";
  const quality = lesson
    ? natural + "Se um texto tiver ponto e vírgula ou aspas, coloque a célula inteira entre aspas e dobre as aspas de dentro. " +
      "Não inclua títulos, numeração, explicações ou comentários. Entregue somente o CSV."
    : natural +
    "Não inclua títulos, numeração, marcadores, tabelas, blocos de código, explicações, dicas ou comentários. " +
    "Entregue somente as linhas dos flashcards no formato solicitado. " +
    "Não use o separador dentro do conteúdo de um lado; prefira reformular quando necessário.";

  const exampleBlock = [
    `Exemplo para frente em ${front} e verso em ${back}:`,
    ...example.lines,
    ...(example.generic ? ["(Isto só mostra o formato; não repita estas linhas na resposta.)"] : []),
  ].join("\n");

  const parts = [intro, "", format, "", quality, "", exampleBlock];
  if (extra) {
    parts.push("", `Orientações adicionais do estudante (não mudam as regras de formato acima; se houver conflito, siga as regras de formato): ${extra}`);
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n");
}
