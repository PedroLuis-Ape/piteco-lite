/**
 * The Lite importer's reader. Pure functions, no React, no database.
 *
 * Contract (tested in parseSimpleCards.test.ts):
 * - Canonical line: `front / back`, a slash with a space on both sides. One line is one card.
 * - A slash without spaces is text (URLs, "and/or", "he/she"). It never splits a line.
 * - Two or more " / " in one line is ambiguous: the line is invalid, never guessed.
 * - A missing side is invalid. Blank lines are ignored and not counted. BOM and CRLF are handled.
 * - Legacy separators of the Personal app are accepted only when they appear once: a tab, " | ", " => ", " — ", " – ".
 *   Leading list numbers/bullets and **bold** marks that AIs add are removed, like the Personal importer does.
 * - CSV/TSV: header detection, quotes, delimiter `,` `;` or tab, multi-line quoted cells. Extra columns are ignored with a warning.
 * - Files exported by the Personal app (text with === PASTA ===, the app-piteco-super-import JSON, the special-cards CSV)
 *   import their front/back text and list languages; what the Lite has no place for is listed in `warnings` and dropped.
 * - Nothing is dropped silently: every unreadable line comes back as an entry with an `error`.
 */
import { languageFromText } from "./languageOptions";

export const MAX_SIDE_LENGTH = 5000;

export type ParseFormat = "lines" | "csv" | "personal-text" | "personal-json";

export interface ParsedEntry {
  /** Position in `entries`; stable for one parse. */
  id: number;
  /** Line (or CSV row, or card number for JSON) in the source, starting at 1. */
  line: number;
  /** The line as the student can edit it. */
  raw: string;
  /** Text before the slash (or the front column). */
  left: string;
  /** Text after the slash (or the back column). */
  right: string;
  error: string | null;
}

export interface ParseResult {
  entries: ParsedEntry[];
  warnings: string[];
  format: ParseFormat;
  /** Hints from the file itself (list name and languages). They only suggest; the student decides. */
  suggestedList?: { title?: string; langA?: string; langB?: string };
  /** True when the first line was a header and was not counted as a card. */
  hadHeader: boolean;
}

export interface ParseOptions {
  /** "csv" | "tsv" | "txt" | "json"; a file name works too. Without it the text is detected. */
  kind?: "csv" | "tsv" | "txt" | "json";
  fileName?: string;
}

const MSG_MANY = "Mais de uma barra com espaços: deixe só uma.";
const MSG_NO_SEP = "Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.";
const MSG_EMPTY_SIDE = "Falta o texto de um dos lados da barra.";
const MSG_LONG = `Texto muito longo (mais de ${MAX_SIDE_LENGTH} letras).`;

const OTHER_SEPARATORS = [" | ", " => ", " — ", " – "] as const;

/** Removes what AI answers add around a line: numbering, bullets and **bold**. */
function stripAiArtifacts(line: string): string {
  return line
    .replace(/^\d{1,4}[.)]\s+/, "")
    .replace(/^[-•*]\s+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
}

function checkSides(left: string, right: string): string | null {
  if (!left || !right) return MSG_EMPTY_SIDE;
  if (left.length > MAX_SIDE_LENGTH || right.length > MAX_SIDE_LENGTH) return MSG_LONG;
  return null;
}

/** Reads one `front / back` line. */
export function parseSideLine(rawLine: string): { left: string; right: string; error: string | null } {
  const line = stripAiArtifacts(rawLine.trim());
  const fail = (error: string) => ({ left: "", right: "", error });
  if (!line) return fail(MSG_EMPTY_SIDE);

  const slashes = [...line.matchAll(/\s\/\s/g)];
  if (slashes.length > 1) return fail(MSG_MANY);
  if (slashes.length === 1) {
    const m = slashes[0];
    const left = line.slice(0, m.index).trim();
    const right = line.slice((m.index ?? 0) + m[0].length).trim();
    return { left, right, error: checkSides(left, right) };
  }

  // "hello /" or "/ olá": the separator is there but one side is missing.
  if (/\s\/$/.test(line) || /^\/\s/.test(line)) return fail(MSG_EMPTY_SIDE);

  if (line.includes("\t")) {
    const parts = line.split("\t").map((p) => p.trim());
    if (parts.length > 2) return fail("Mais de uma tabulação: deixe só uma, entre a frente e o verso.");
    return { left: parts[0], right: parts[1] ?? "", error: checkSides(parts[0], parts[1] ?? "") };
  }

  for (const sep of OTHER_SEPARATORS) {
    const count = line.split(sep).length - 1;
    if (count === 1) {
      const at = line.indexOf(sep);
      const left = line.slice(0, at).trim();
      const right = line.slice(at + sep.length).trim();
      return { left, right, error: checkSides(left, right) };
    }
    if (count > 1) return fail(`Mais de um "${sep.trim()}": deixe só um separador por linha.`);
  }
  return fail(MSG_NO_SEP);
}

function entryFromLine(id: number, line: number, raw: string): ParsedEntry {
  const parsed = parseSideLine(raw);
  return { id, line, raw, left: parsed.left, right: parsed.right, error: parsed.error };
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

const fold = (s: string) =>
  s.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s_-]+/g, " ");

const FRONT_HEADERS = new Set(["frente", "front", "termo", "term", "lado a", "side a", "pergunta", "question", "palavra", "word", "original", "source"]);
const BACK_HEADERS = new Set(["verso", "back", "traducao", "translation", "lado b", "side b", "resposta", "answer", "significado", "target"]);
const LANG_A_COLUMNS = new Set(["front language", "lang a", "idioma frente", "idioma da frente", "source language"]);
const LANG_B_COLUMNS = new Set(["back language", "lang b", "idioma verso", "idioma do verso", "target language"]);
const LIST_NAME_COLUMNS = new Set(["list name", "lista", "list"]);

/** Cells that are plainly a header: role names or language names. */
function isHeaderToken(cell: string): boolean {
  const f = fold(cell);
  return FRONT_HEADERS.has(f) || BACK_HEADERS.has(f) || (f.length > 2 && languageFromText(cell) !== null);
}

// ---------------------------------------------------------------- CSV

interface CsvRow {
  values: string[];
  line: number;
}

function detectDelimiter(text: string): "," | ";" | "\t" {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "\n" && !quoted) break;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  if (counts["\t"] > 0 && counts["\t"] >= counts[","] && counts["\t"] >= counts[";"]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

/** Quoted fields, doubled quotes, delimiter and line breaks inside quotes. An unclosed quote is reported, not thrown. */
export function readDelimitedRows(text: string, delimiter: string): { rows: CsvRow[]; unclosedAt: number | null } {
  const rows: CsvRow[] = [];
  let values: string[] = [];
  let value = "";
  let quoted = false;
  let wasQuoted = false;
  let line = 1;
  let rowLine = 1;
  const endValue = () => {
    values.push(value);
    value = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endValue();
    if (values.some((v) => v.trim())) rows.push({ values, line: rowLine });
    values = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        value += ch;
        if (ch === "\n") line++;
      }
    } else if (ch === '"' && !value.trim() && !wasQuoted) {
      quoted = true;
      wasQuoted = true;
      value = "";
    } else if (ch === delimiter) {
      endValue();
    } else if (ch === "\n") {
      endRow();
      line++;
      rowLine = line;
    } else if (ch !== "\r") {
      value += ch;
    }
  }
  if (quoted) return { rows, unclosedAt: rowLine };
  if (value || values.length) endRow();
  return { rows, unclosedAt: null };
}

const hasKeys = (o: object) => Object.values(o).some((v) => v !== undefined);

function parseCsv(text: string, kindHint: "csv" | "tsv"): ParseResult {
  const warnings: string[] = [];
  const delimiter = kindHint === "tsv" ? "\t" : detectDelimiter(text);
  const { rows, unclosedAt } = readDelimitedRows(text, delimiter);
  const entries: ParsedEntry[] = [];

  let frontIdx = 0;
  let backIdx = 1;
  let hadHeader = false;
  let start = 0;
  const suggestedList: NonNullable<ParseResult["suggestedList"]> = {};
  let langAIdx = -1;
  let langBIdx = -1;
  let listIdx = -1;
  const ignored: string[] = [];

  if (rows.length) {
    const head = rows[0].values.map(fold);
    const f = head.findIndex((c) => FRONT_HEADERS.has(c));
    const b = head.findIndex((c, i) => BACK_HEADERS.has(c) && i !== f);
    if (f >= 0 && b >= 0) {
      hadHeader = true;
      frontIdx = f;
      backIdx = b;
    } else if (rows[0].values.length >= 2 && isHeaderToken(rows[0].values[0]) && isHeaderToken(rows[0].values[1])) {
      hadHeader = true;
      const la = languageFromText(rows[0].values[0]);
      const lb = languageFromText(rows[0].values[1]);
      if (la) suggestedList.langA = la;
      if (lb) suggestedList.langB = lb;
    }
    if (hadHeader) {
      start = 1;
      langAIdx = head.findIndex((c) => LANG_A_COLUMNS.has(c));
      langBIdx = head.findIndex((c) => LANG_B_COLUMNS.has(c));
      listIdx = head.findIndex((c) => LIST_NAME_COLUMNS.has(c));
      head.forEach((_name, i) => {
        if (![frontIdx, backIdx, langAIdx, langBIdx, listIdx].includes(i) && rows[0].values[i].trim()) {
          ignored.push(rows[0].values[i].trim());
        }
      });
    }
  }

  let extraColumns = 0;
  for (let r = start; r < rows.length; r++) {
    const { values, line } = rows[r];
    const cells = values.map((v) => v.trim());
    if (hadHeader) {
      if (langAIdx >= 0 && !suggestedList.langA && cells[langAIdx]) suggestedList.langA = languageFromText(cells[langAIdx]) ?? undefined;
      if (langBIdx >= 0 && !suggestedList.langB && cells[langBIdx]) suggestedList.langB = languageFromText(cells[langBIdx]) ?? undefined;
      if (listIdx >= 0 && !suggestedList.title && cells[listIdx]) suggestedList.title = cells[listIdx];
    }
    if (!hadHeader && cells.length === 1) {
      entries.push(entryFromLine(entries.length, line, cells[0]));
      continue;
    }
    if (!hadHeader && cells.length > 2 && cells.slice(2).some(Boolean)) extraColumns++;
    const left = cells[frontIdx] ?? "";
    const right = cells[backIdx] ?? "";
    const raw = left || right ? `${left} / ${right}` : cells.join(" ; ");
    entries.push({ id: entries.length, line, raw, left, right, error: checkSides(left, right) });
  }

  if (unclosedAt !== null) {
    entries.push({
      id: entries.length, line: unclosedAt, raw: "", left: "", right: "",
      error: "Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.",
    });
  }
  if (hadHeader) warnings.push("A primeira linha parece um cabeçalho e não foi contada como flashcard.");
  if (ignored.length) warnings.push(`Estas colunas não existem no Piteco Lite e foram ignoradas: ${[...new Set(ignored)].join(", ")}. O arquivo original não foi alterado.`);
  if (extraColumns) warnings.push(`${extraColumns} linha(s) têm mais de duas colunas: usei só as duas primeiras.`);
  return { entries, warnings, format: "csv", suggestedList: hasKeys(suggestedList) ? suggestedList : undefined, hadHeader };
}

// ---------------------------------------------------------------- Personal app exports

const FENCE = /^```/;
const PERSONAL_MARKER = /^(?:===\s*(?:PASTA:.*|CARDS)\s*===|---\s*LISTA:.*---|\(lista vazia\)|\[CAMADAS:.*\])$/i;

function looksPersonalText(text: string): boolean {
  return /^(?:===\s*PASTA:|---\s*LISTA:|\[CAMADAS:|===\s*CARDS\s*===)/im.test(text);
}

/** Plain-text export of the Personal app (and the legacy `=== CARDS ===` form). */
function parsePersonalText(text: string): ParseResult {
  const entries: ParsedEntry[] = [];
  const lines = text.split(/\r?\n/);
  let lists = 0;
  let folders = 0;
  let layerGroups = 0;
  let title: string | undefined;
  lines.forEach((rawLine, i) => {
    const t = rawLine.trim();
    if (!t) return;
    if (/^===\s*PASTA:/i.test(t)) {
      folders++;
      return;
    }
    const listMatch = /^---\s*LISTA:\s*(.*?)\s*---$/i.exec(t);
    if (listMatch) {
      lists++;
      title ??= listMatch[1] || undefined;
      return;
    }
    if (/^\[CAMADAS:/i.test(t)) {
      layerGroups++;
      return;
    }
    if (PERSONAL_MARKER.test(t) || FENCE.test(t)) return;
    entries.push(entryFromLine(entries.length, i + 1, t));
  });
  const warnings: string[] = [];
  if (lists > 1 || folders > 1) warnings.push(`O arquivo tem ${Math.max(lists, folders)} listas/pastas. No Piteco Lite todos os flashcards entram juntos na lista que você escolher.`);
  if (layerGroups) warnings.push(`${layerGroups} grupo(s) em camadas viram flashcards simples, um para cada camada.`);
  return { entries, warnings, format: "personal-text", suggestedList: title ? { title } : undefined, hadHeader: false };
}

const JSON_FIELD_NAMES: Record<string, string> = {
  hint: "dicas",
  short_observation: "observações curtas",
  detailed_explanation: "explicações detalhadas",
  usage_notes: "notas de uso",
  common_mistakes: "erros comuns",
  example: "exemplos",
  example_translation: "exemplos",
  context_tag: "etiquetas de contexto",
  tags: "etiquetas",
  word_hints: "destaques de palavras",
  image_a: "imagens dos cards",
  image_b: "imagens dos cards",
  key: "chaves internas",
};

/** The JSON package of the Personal app (app-piteco-super-import). Only front/back and list languages are kept. */
function parsePersonalJson(text: string): ParseResult | null {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (data?.schema === "ape-library-export") return parseLibraryExportJson(data);
  if (data?.schema !== "app-piteco-super-import" || !Array.isArray(data?.package?.folders)) return null;
  const entries: ParsedEntry[] = [];
  const ignored = new Set<string>();
  let lists = 0;
  let layered = 0;
  let glossary = 0;
  let listImage = false;
  let suggested: NonNullable<ParseResult["suggestedList"]> = {};
  const push = (card: any) => {
    for (const key of Object.keys(JSON_FIELD_NAMES)) {
      const v = card?.[key];
      if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0) && String(v).trim() !== "") ignored.add(JSON_FIELD_NAMES[key]);
    }
    const left = typeof card?.front === "string" ? card.front.trim() : "";
    const right = typeof card?.back === "string" ? card.back.trim() : "";
    const n = entries.length;
    entries.push({ id: n, line: n + 1, raw: left || right ? `${left} / ${right}` : "", left, right, error: checkSides(left, right) });
  };
  for (const folder of data.package.folders) {
    for (const list of folder?.lists ?? []) {
      lists++;
      if (lists === 1) {
        suggested = {
          title: typeof list.name === "string" ? list.name : undefined,
          langA: languageFromText(list.front_language) ?? undefined,
          langB: languageFromText(list.back_language) ?? undefined,
        };
      }
      glossary += Array.isArray(list.glossary) ? list.glossary.length : 0;
      if (list.list_image) listImage = true;
      for (const card of list.cards ?? []) {
        if (card?.type === "layered") {
          layered++;
          for (const layer of card.layers ?? []) push(layer);
        } else {
          push(card);
        }
      }
    }
  }
  const warnings: string[] = [];
  if (lists > 1) warnings.push(`O arquivo tem ${lists} listas. No Piteco Lite todos os flashcards entram juntos na lista que você escolher.`);
  if (layered) warnings.push(`${layered} grupo(s) em camadas viram flashcards simples, um para cada camada.`);
  if (glossary) warnings.push(`${glossary} entrada(s) de glossário não existem no Piteco Lite e foram ignoradas.`);
  if (listImage) warnings.push("A imagem da lista não existe no Piteco Lite e foi ignorada.");
  if (ignored.size) warnings.push(`Estes campos avançados não existem no Piteco Lite e foram ignorados: ${[...ignored].join(", ")}. O arquivo original não foi alterado.`);
  return { entries, warnings, format: "personal-json", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader: false };
}

/**
 * The "Exportar" file of the library (ape-library-export, JSON). Cards keep term → front and translation → back;
 * layer cards become simple cards; glossaries and advanced fields are listed and ignored.
 */
function parseLibraryExportJson(data: any): ParseResult {
  const entries: ParsedEntry[] = [];
  let lists = 0;
  let layered = 0;
  let glossary = Array.isArray(data?.account_glossary) ? data.account_glossary.length : 0;
  let advanced = false;
  let suggested: NonNullable<ParseResult["suggestedList"]> = {};
  const advancedKeys = ["hint", "image_url_a", "image_url_b", "word_hints", "example_text", "short_explanation", "detailed_explanation", "usage_notes", "common_mistakes"];
  const takeList = (list: any) => {
    lists++;
    if (lists === 1) {
      suggested = {
        title: typeof list?.title === "string" ? list.title : undefined,
        langA: typeof list?.lang_a === "string" && list.lang_a ? list.lang_a : undefined,
        langB: typeof list?.lang_b === "string" && list.lang_b ? list.lang_b : undefined,
      };
    }
    glossary += Array.isArray(list?.glossary) ? list.glossary.length : 0;
    for (const card of list?.cards ?? []) {
      if (card?.parent_card_id) layered++;
      if (advancedKeys.some((key) => card?.[key] !== undefined && card?.[key] !== null && String(card[key]).trim() !== "")) advanced = true;
      const left = typeof card?.term === "string" ? card.term.trim() : "";
      const right = typeof card?.translation === "string" ? card.translation.trim() : "";
      const n = entries.length;
      entries.push({ id: n, line: n + 1, raw: left || right ? `${left} / ${right}` : "", left, right, error: checkSides(left, right) });
    }
  };
  for (const folder of Array.isArray(data?.folders) ? data.folders : []) {
    glossary += Array.isArray(folder?.glossary) ? folder.glossary.length : 0;
    for (const list of folder?.lists ?? []) takeList(list);
  }
  for (const list of Array.isArray(data?.lists_without_folder) ? data.lists_without_folder : []) takeList(list);
  const warnings: string[] = [];
  if (lists > 1) warnings.push(`O arquivo tem ${lists} listas. No Piteco Lite todos os flashcards entram juntos na lista que você escolher.`);
  if (layered) warnings.push(`${layered} card(s) de camadas viram flashcards simples.`);
  if (glossary) warnings.push(`${glossary} entrada(s) de glossário não existem no Piteco Lite e foram ignoradas.`);
  if (advanced) warnings.push("Dicas, imagens, explicações e exemplos não existem no Piteco Lite e foram ignorados. O arquivo original não foi alterado.");
  return { entries, warnings, format: "personal-json", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader: false };
}

// ---------------------------------------------------------------- plain lines

function parseLines(text: string): ParseResult {
  const entries: ParsedEntry[] = [];
  const warnings: string[] = [];
  let hadHeader = false;
  let fences = 0;
  let sawFirst = false;
  const suggested: NonNullable<ParseResult["suggestedList"]> = {};
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (FENCE.test(t)) {
      fences++;
      continue;
    }
    if (!sawFirst) {
      sawFirst = true;
      const p = parseSideLine(t);
      if (!p.error && isHeaderToken(p.left) && isHeaderToken(p.right)) {
        hadHeader = true;
        suggested.langA = languageFromText(p.left) ?? undefined;
        suggested.langB = languageFromText(p.right) ?? undefined;
        continue;
      }
    }
    entries.push(entryFromLine(entries.length, i + 1, t));
  }
  if (hadHeader) warnings.push("A primeira linha parece um cabeçalho e não foi contada como flashcard.");
  if (fences) warnings.push("Ignorei as marcas ``` de bloco de código que algumas IAs colocam.");
  return { entries, warnings, format: "lines", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader };
}

// ---------------------------------------------------------------- entry point

function kindFromName(name?: string): ParseOptions["kind"] | undefined {
  const lower = name?.toLowerCase() ?? "";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".tsv")) return "tsv";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".txt")) return "txt";
  return undefined;
}

function mostlySpacedSlash(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return false;
  return lines.filter((l) => /\s\/\s/.test(l)).length / lines.length > 0.5;
}

/** Looks like a CSV header (role or language names) so pasted CSV text can be told from plain lines. */
function looksLikeCsvHeader(text: string): boolean {
  const first = text.split(/\r?\n/).find((l) => l.trim());
  if (!first || /\s\/\s/.test(first)) return false;
  const cells = readDelimitedRows(first, detectDelimiter(first)).rows[0]?.values ?? [];
  const head = cells.map(fold);
  if (head.some((c) => FRONT_HEADERS.has(c)) && head.some((c) => BACK_HEADERS.has(c))) return true;
  return cells.length >= 2 && isHeaderToken(cells[0]) && isHeaderToken(cells[1]);
}

/** Reads pasted text or a file's text. */
export function parseSimpleCards(input: string, options: ParseOptions = {}): ParseResult {
  const text = stripBom(input);
  const kind = options.kind ?? kindFromName(options.fileName);
  const trimmed = text.trim();

  if (kind === "json" || trimmed.startsWith("{")) {
    const json = parsePersonalJson(trimmed);
    if (json) return json;
    if (kind === "json") {
      return {
        entries: [{ id: 0, line: 1, raw: "", left: "", right: "", error: "Este arquivo JSON não é uma exportação do Piteco." }],
        warnings: [],
        format: "personal-json",
        hadHeader: false,
      };
    }
  }
  if (looksPersonalText(text)) return parsePersonalText(text);
  if (kind === "csv" || kind === "tsv") {
    // A .csv that is really "front / back" lines keeps commas inside the text.
    if (kind === "csv" && !looksLikeCsvHeader(text) && mostlySpacedSlash(text)) return parseLines(text);
    return parseCsv(text, kind);
  }
  if (!kind && looksLikeCsvHeader(text)) return parseCsv(text, "csv");
  return parseLines(text);
}

/** Re-reads one line after the student edited it. */
export function reparseEntry(entry: ParsedEntry, raw: string): ParsedEntry {
  return entryFromLine(entry.id, entry.line, raw);
}

export function countEntries(entries: readonly ParsedEntry[]): { valid: number; invalid: number } {
  let invalid = 0;
  for (const e of entries) if (e.error) invalid++;
  return { valid: entries.length - invalid, invalid };
}
