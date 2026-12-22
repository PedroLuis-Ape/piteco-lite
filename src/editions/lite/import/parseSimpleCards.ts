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
 * - A CSV may bring the whole lesson: Pasta, Lista, Idioma frente, Idioma verso, Glossário and Glossário verso. Each entry
 *   carries what its row says; importPlan.ts groups the entries into lists.
 * - Files exported by the Personal app (text with === PASTA ===, the app-piteco-super-import JSON, the special-cards CSV)
 *   import their front/back text, folders, lists, list languages and the meanings kept in each card; what the Lite has no
 *   place for is listed in `warnings` and dropped.
 * - Nothing is dropped silently: every unreadable line comes back as an entry with an `error`.
 */
import { formatGlossaryPairs, parseGlossaryCell, type GlossaryPair } from "./glossarySyntax";
import { parseWordHints } from "@/features/study/lib/wordHints";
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
  /** Front and back came in separate cells, so they are corrected separately and may hold " / ". */
  cells?: true;
  /** The problem is in how the file was written, so it is corrected in the file and not in the preview. */
  onlyInFile?: true;
  /** Folder and list the source puts the card in. Absent when it does not say. */
  folder?: string;
  list?: string;
  /** Language cells as written; the plan resolves them per list. */
  langLeft?: string;
  langRight?: string;
  glossary?: GlossaryPair[];
}

export interface ParseResult {
  entries: ParsedEntry[];
  warnings: string[];
  format: ParseFormat;
  /** Hints from the file itself (list name and languages). They only suggest; the student decides. */
  suggestedList?: { title?: string; langA?: string; langB?: string };
  /** True when the source says in which folder or list its cards go. */
  structured: boolean;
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

/** The same for a row of a table, where there is no slash to talk about. */
function checkCells(left: string, right: string): string | null {
  if (!left && !right) return "Faltam a frente e o verso.";
  if (!left) return "Falta o texto da frente.";
  if (!right) return "Falta o texto do verso.";
  return checkSides(left, right);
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
const LIST_NAME_COLUMNS = new Set(["list name", "lista", "list", "nome da lista"]);
const FOLDER_COLUMNS = new Set(["folder name", "pasta", "folder", "nome da pasta"]);
const GLOSSARY_COLUMNS = new Set(["glossario", "glossary", "glossario frente", "glossario da frente", "front glossary"]);
const GLOSSARY_BACK_COLUMNS = new Set(["glossario verso", "glossario do verso", "back glossary", "glossary back"]);
/** Columns that only exist in a file that brings a whole lesson. */
const LESSON_COLUMNS = [LIST_NAME_COLUMNS, FOLDER_COLUMNS, GLOSSARY_COLUMNS, GLOSSARY_BACK_COLUMNS];
const isLessonColumn = (folded: string) => LESSON_COLUMNS.some((names) => names.has(folded));

const MSG_NO_COLUMNS = "Não achei as colunas Frente e Verso no cabeçalho. Confira os nomes na primeira linha.";
const MSG_EXTRA_CELLS = "Esta linha tem mais colunas que o cabeçalho. Um texto com o separador do arquivo precisa ficar entre aspas.";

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
  // The first line with something in it: a file may start with blank lines.
  for (const ch of text.replace(/^(?:[ \t]*\r?\n)+/, "")) {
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

/** Where each thing is in the header row; -1 when the file does not have the column. */
interface CsvColumns {
  front: number;
  back: number;
  langLeft: number;
  langRight: number;
  list: number;
  folder: number;
  glossary: number;
  glossaryBack: number;
}

const NO_COLUMNS: CsvColumns = { front: 0, back: 1, langLeft: -1, langRight: -1, list: -1, folder: -1, glossary: -1, glossaryBack: -1 };

/** Reads the header row, or returns null when the first row is already a card. */
function readHeader(values: string[]): { columns: CsvColumns; langA?: string; langB?: string } | "no-sides" | null {
  const head = values.map(fold);
  const at = (names: Set<string>) => head.findIndex((c) => names.has(c));
  const rest = {
    langLeft: at(LANG_A_COLUMNS), langRight: at(LANG_B_COLUMNS), list: at(LIST_NAME_COLUMNS), folder: at(FOLDER_COLUMNS),
    glossary: at(GLOSSARY_COLUMNS), glossaryBack: at(GLOSSARY_BACK_COLUMNS),
  };
  const front = at(FRONT_HEADERS);
  const back = head.findIndex((c, i) => BACK_HEADERS.has(c) && i !== front);
  if (front >= 0 && back >= 0) return { columns: { ...rest, front, back } };
  // "Inglês;Português": the two languages name the sides, alone or beside the lesson columns.
  const lesson = head.some(isLessonColumn);
  const sides = lesson
    ? head.map((_c, i) => i).filter((i) => head[i].length > 2 && languageFromText(values[i]) !== null)
    : [0, 1];
  if (sides.length === 2 && values.length >= 2 && sides.every((i) => isHeaderToken(values[i]))) {
    return {
      columns: { ...rest, front: sides[0], back: sides[1] },
      langA: languageFromText(values[sides[0]]) ?? undefined,
      langB: languageFromText(values[sides[1]]) ?? undefined,
    };
  }
  return lesson && values.length >= 3 ? "no-sides" : null;
}

function parseCsv(text: string, kindHint: "csv" | "tsv"): ParseResult {
  const warnings: string[] = [];
  const delimiter = kindHint === "tsv" ? "\t" : detectDelimiter(text);
  const { rows, unclosedAt } = readDelimitedRows(text, delimiter);
  const entries: ParsedEntry[] = [];
  const header = rows.length ? readHeader(rows[0].values) : null;
  if (header === "no-sides") {
    const error: ParsedEntry = { id: 0, line: rows[0].line, raw: rows[0].values.join(` ${delimiter} `), left: "", right: "", error: MSG_NO_COLUMNS, onlyInFile: true };
    return { entries: [error], warnings, format: "csv", hadHeader: true, structured: false };
  }

  const hadHeader = header !== null;
  const columns = header?.columns ?? NO_COLUMNS;
  const width = rows[0]?.values.length ?? 0;
  const suggestedList: NonNullable<ParseResult["suggestedList"]> = {};
  if (header?.langA) suggestedList.langA = header.langA;
  if (header?.langB) suggestedList.langB = header.langB;
  const used = new Set(Object.values(columns));
  const ignored = hadHeader ? rows[0].values.map((v) => v.trim()).filter((name, i) => name && !used.has(i)) : [];

  let extraColumns = 0;
  let structured = false;
  for (const { values, line } of rows.slice(hadHeader ? 1 : 0)) {
    const cells = values.map((v) => v.trim());
    if (!hadHeader && cells.length === 1) {
      entries.push(entryFromLine(entries.length, line, cells[0]));
      continue;
    }
    if (!hadHeader && cells.slice(2).some(Boolean)) extraColumns++;
    const cell = (index: number) => (index >= 0 ? cells[index] ?? "" : "");
    const left = cell(columns.front);
    const right = cell(columns.back);
    // A separator inside an unquoted text pushes the rest of the row to the wrong columns; nobody can tell which.
    if (hadHeader && cells.slice(width).some(Boolean)) {
      entries.push({ id: entries.length, line, raw: cells.join(` ${delimiter} `), left: "", right: "", error: MSG_EXTRA_CELLS, onlyInFile: true });
      continue;
    }
    const raw = left || right ? `${left} / ${right}` : cells.join(" ; ");
    const entry: ParsedEntry = { id: entries.length, line, raw, left, right, error: checkCells(left, right), cells: true };
    const langLeft = cell(columns.langLeft) || header?.langA;
    const langRight = cell(columns.langRight) || header?.langB;
    const folder = cell(columns.folder);
    const list = cell(columns.list);
    const glossary = [...parseGlossaryCell(cell(columns.glossary), "left"), ...parseGlossaryCell(cell(columns.glossaryBack), "right")];
    if (langLeft) entry.langLeft = langLeft;
    if (langRight) entry.langRight = langRight;
    if (folder) entry.folder = folder;
    if (list) entry.list = list;
    if (glossary.length) entry.glossary = glossary;
    if (folder || list) structured = true;
    suggestedList.langA ??= languageFromText(langLeft) ?? undefined;
    suggestedList.langB ??= languageFromText(langRight) ?? undefined;
    if (list) suggestedList.title ??= list;
    entries.push(entry);
  }

  if (unclosedAt !== null) {
    entries.push({
      id: entries.length, line: unclosedAt, raw: "", left: "", right: "",
      error: "Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.", onlyInFile: true,
    });
  }
  if (hadHeader && !structured) warnings.push("A primeira linha parece um cabeçalho e não foi contada como flashcard.");
  if (ignored.length) warnings.push(`Estas colunas não existem no Piteco Lite e foram ignoradas: ${[...new Set(ignored)].join(", ")}. O arquivo original não foi alterado.`);
  if (extraColumns) warnings.push(`${extraColumns} linha(s) têm mais de duas colunas: usei só as duas primeiras.`);
  return { entries, warnings, format: "csv", suggestedList: hasKeys(suggestedList) ? suggestedList : undefined, hadHeader, structured };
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
  let layerGroups = 0;
  let title: string | undefined;
  let folder: string | undefined;
  let list: string | undefined;
  lines.forEach((rawLine, i) => {
    const t = rawLine.trim();
    if (!t) return;
    const folderMatch = /^===\s*PASTA:\s*(.*?)\s*===$/i.exec(t);
    if (folderMatch) {
      folder = folderMatch[1] || undefined;
      list = undefined;
      return;
    }
    const listMatch = /^---\s*LISTA:\s*(.*?)\s*---$/i.exec(t);
    if (listMatch) {
      list = listMatch[1] || undefined;
      title ??= list;
      return;
    }
    if (/^\[CAMADAS:/i.test(t)) {
      layerGroups++;
      return;
    }
    if (PERSONAL_MARKER.test(t) || FENCE.test(t)) return;
    const entry = entryFromLine(entries.length, i + 1, t);
    if (folder) entry.folder = folder;
    if (list) entry.list = list;
    entries.push(entry);
  });
  const warnings: string[] = [];
  if (layerGroups) warnings.push(`${layerGroups} grupo(s) em camadas viram flashcards simples, um para cada camada.`);
  return { entries, warnings, format: "personal-text", suggestedList: title ? { title } : undefined, hadHeader: false, structured: entries.some((e) => e.folder || e.list) };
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

/** The meanings a JSON card carries. A highlight without a translation is not a meaning, so `lost` counts it. */
function pairsFromWordHints(raw: unknown): { pairs: GlossaryPair[]; lost: number } {
  let items = raw;
  if (typeof raw === "string") {
    try {
      items = JSON.parse(raw);
    } catch {
      return { pairs: [], lost: raw.trim() ? 1 : 0 };
    }
  }
  if (!Array.isArray(items)) return { pairs: [], lost: 0 };
  const pairs = parseWordHints(items).map((hint): GlossaryPair => ({
    of: hint.side === "B" ? "right" : "left",
    raw: formatGlossaryPairs([hint]),
    text: hint.text.trim(),
    translation: hint.translation.trim(),
    ...(hint.note?.trim() ? { note: hint.note.trim() } : {}),
    error: null,
  }));
  return { pairs, lost: items.length - pairs.length };
}

interface JsonPlace {
  folder?: unknown;
  list?: unknown;
  langLeft?: unknown;
  langRight?: unknown;
}

/** One card of a JSON file, in the folder and list the file has it in. */
function entryFromJson(id: number, front: unknown, back: unknown, place: JsonPlace, pairs: GlossaryPair[]): ParsedEntry {
  const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const left = textOf(front);
  const right = textOf(back);
  const entry: ParsedEntry = { id, line: id + 1, raw: left || right ? `${left} / ${right}` : "", left, right, error: checkCells(left, right), cells: true };
  if (textOf(place.folder)) entry.folder = textOf(place.folder);
  if (textOf(place.list)) entry.list = textOf(place.list);
  if (textOf(place.langLeft)) entry.langLeft = textOf(place.langLeft);
  if (textOf(place.langRight)) entry.langRight = textOf(place.langRight);
  if (pairs.length) entry.glossary = pairs;
  return entry;
}

const listGlossaryWarning = (count: number) =>
  `${count} entrada(s) de glossário da lista, da pasta ou da conta ficaram de fora: no Piteco Lite o glossário pertence a cada card.`;

/** The JSON package of the Personal app (app-piteco-super-import). Folders, lists, languages, front/back and card meanings are kept. */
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
  const push = (card: any, place: JsonPlace) => {
    const hints = pairsFromWordHints(card?.word_hints);
    for (const key of Object.keys(JSON_FIELD_NAMES)) {
      if (key === "word_hints" && !hints.lost) continue;
      const v = card?.[key];
      if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0) && String(v).trim() !== "") ignored.add(JSON_FIELD_NAMES[key]);
    }
    entries.push(entryFromJson(entries.length, card?.front, card?.back, place, hints.pairs));
  };
  for (const folder of data.package.folders) {
    for (const list of folder?.lists ?? []) {
      const place = { folder: folder?.name, list: list?.name, langLeft: list?.front_language, langRight: list?.back_language };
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
          for (const layer of card.layers ?? []) push(layer, place);
        } else {
          push(card, place);
        }
      }
    }
  }
  const warnings: string[] = [];
  if (layered) warnings.push(`${layered} grupo(s) em camadas viram flashcards simples, um para cada camada.`);
  if (glossary) warnings.push(listGlossaryWarning(glossary));
  if (listImage) warnings.push("A imagem da lista não existe no Piteco Lite e foi ignorada.");
  if (ignored.size) warnings.push(`Estes campos avançados não existem no Piteco Lite e foram ignorados: ${[...ignored].join(", ")}. O arquivo original não foi alterado.`);
  return { entries, warnings, format: "personal-json", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader: false, structured: entries.some((e) => e.folder || e.list) };
}

/**
 * The "Exportar" file of the library (ape-library-export, JSON). Cards keep term → front and translation → back;
 * layer cards become simple cards; folders, lists and card meanings are kept; what is left out is listed.
 */
function parseLibraryExportJson(data: any): ParseResult {
  const entries: ParsedEntry[] = [];
  let lists = 0;
  let layered = 0;
  let glossary = Array.isArray(data?.account_glossary) ? data.account_glossary.length : 0;
  let advanced = false;
  let suggested: NonNullable<ParseResult["suggestedList"]> = {};
  const advancedKeys = ["hint", "image_url_a", "image_url_b", "example_text", "short_explanation", "detailed_explanation", "usage_notes", "common_mistakes"];
  let lostHints = 0;
  const takeList = (list: any, folder?: unknown) => {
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
      const hints = pairsFromWordHints(card?.word_hints);
      lostHints += hints.lost;
      const place = { folder, list: list?.title, langLeft: list?.lang_a, langRight: list?.lang_b };
      entries.push(entryFromJson(entries.length, card?.term, card?.translation, place, hints.pairs));
    }
  };
  for (const folder of Array.isArray(data?.folders) ? data.folders : []) {
    glossary += Array.isArray(folder?.glossary) ? folder.glossary.length : 0;
    for (const list of folder?.lists ?? []) takeList(list, folder?.title);
  }
  for (const list of Array.isArray(data?.lists_without_folder) ? data.lists_without_folder : []) takeList(list);
  const warnings: string[] = [];
  if (layered) warnings.push(`${layered} card(s) de camadas viram flashcards simples.`);
  if (glossary) warnings.push(listGlossaryWarning(glossary));
  if (lostHints) warnings.push(`${lostHints} destaque(s) de palavras não têm tradução e ficaram de fora.`);
  if (advanced) warnings.push("Dicas, imagens, explicações e exemplos não existem no Piteco Lite e foram ignorados. O arquivo original não foi alterado.");
  return { entries, warnings, format: "personal-json", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader: false, structured: entries.some((e) => e.folder || e.list) };
}

// ---------------------------------------------------------------- plain lines

function parseLines(text: string): ParseResult {
  const entries: ParsedEntry[] = [];
  const warnings: string[] = [];
  let hadHeader = false;
  let fences = 0;
  let sawFirst = false;
  const suggested: NonNullable<ParseResult["suggestedList"]> = {};
  /** The languages the header names go on every card, as the language columns of a CSV do. */
  const languages: Pick<ParsedEntry, "langLeft" | "langRight"> = {};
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
        if (suggested.langA) languages.langLeft = p.left;
        if (suggested.langB) languages.langRight = p.right;
        continue;
      }
    }
    entries.push({ ...entryFromLine(entries.length, i + 1, t), ...languages });
  }
  if (hadHeader) warnings.push("A primeira linha parece um cabeçalho e não foi contada como flashcard.");
  if (fences) warnings.push("Ignorei as marcas ``` de bloco de código que algumas IAs colocam.");
  return { entries, warnings, format: "lines", suggestedList: hasKeys(suggested) ? suggested : undefined, hadHeader, structured: false };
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
function csvHeaderKind(text: string): "lesson" | "simple" | null {
  const first = text.split(/\r?\n/).find((l) => l.trim());
  if (!first || /\s\/\s/.test(first)) return null;
  const cells = readDelimitedRows(first, detectDelimiter(first)).rows[0]?.values ?? [];
  if (cells.length < 2 || !readHeader(cells)) return null;
  return cells.map(fold).some(isLessonColumn) ? "lesson" : "simple";
}

/** The CSV inside the ``` marks that AIs put around it, with blank lines in their place so the line numbers stay. */
function unfenceCsv(text: string): string {
  if (!/^\s*```/.test(text)) return text;
  const inside = text.split("\n").map((line) => (FENCE.test(line.trim()) ? "" : line)).join("\n");
  return csvHeaderKind(inside) ? inside : text;
}

/** Reads pasted text or a file's text. */
export function parseSimpleCards(input: string, options: ParseOptions = {}): ParseResult {
  const text = unfenceCsv(stripBom(input));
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
        structured: false,
      };
    }
  }
  if (looksPersonalText(text)) return parsePersonalText(text);
  if (kind === "csv" || kind === "tsv") {
    // A .csv that is really "front / back" lines keeps commas inside the text.
    if (kind === "csv" && !csvHeaderKind(text) && mostlySpacedSlash(text)) return parseLines(text);
    return parseCsv(text, kind);
  }
  // A lesson CSV saved with a .txt name, or pasted, is still a CSV.
  const pasted = csvHeaderKind(text);
  if (pasted === "lesson" || (pasted && !kind)) return parseCsv(text, "csv");
  return parseLines(text);
}

/** What the student wrote in place of a line: the whole line, or each side when they came in separate cells. */
export type EntryFix = string | { left: string; right: string };

/** Re-reads one line after the student edited it. Its list, languages and glossary stay. */
export function reparseEntry(entry: ParsedEntry, fix: EntryFix): ParsedEntry {
  if (typeof fix === "string") return { ...entry, ...entryFromLine(entry.id, entry.line, fix) };
  const left = fix.left.trim();
  const right = fix.right.trim();
  return { ...entry, raw: `${left} / ${right}`, left, right, error: checkCells(left, right) };
}

export function countEntries(entries: readonly ParsedEntry[]): { valid: number; invalid: number } {
  let invalid = 0;
  for (const e of entries) if (e.error) invalid++;
  return { valid: entries.length - invalid, invalid };
}
