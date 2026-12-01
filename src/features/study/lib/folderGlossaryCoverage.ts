import { supabase } from "@/integrations/supabase/client";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { findGlossaryOccurrences } from "./glossaryLayers";
import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import type { FolderGlossaryEntry, GlossarySide } from "./folderGlossaryTypes";
import { discoverExpressionCandidates, type ExpressionCandidate } from "./glossaryExpressions";
import type { AccountGlossaryScope } from "./accountGlossaryScope";

/**
 * MOTOR CANÔNICO DE COBERTURA
 *
 * Este arquivo mantém tokenizer, identidade e classificação compartilhados por
 * cobertura de pasta, turma e conta. A autoridade global do produto é
 * `account_glossary`; pasta/turma são overrides contextuais no Study.
 *
 * Os chamadores escolhem a fonte de dados, mas NÃO duplicam a lógica de
 * identidade/cobertura. Assim auditoria, importação e runtime continuam usando
 * `folderGlossaryIdentity` como a mesma noção de termo.
 */

const TOKEN_REGEX = /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;
const QUERY_CHUNK_SIZE = 50;
const PAGE_SIZE = 1_000;
const MAX_EXAMPLES_PER_TERM = 5;

/**
 * Teto de tempo da auditoria em segundo plano. Generoso o bastante para a
 * cobertura de um professor grande, mas finito: a UI nunca pode ficar em
 * "carregando glossario" sem fim.
 */
export const COVERAGE_WORKER_TIMEOUT_MS = 120_000;

/** Teto de páginas por lote ao carregar cards para auditoria. */
export const MAX_CARDS_PAGES_PER_CHUNK = 200;

export type FolderGlossaryCoverageStatus =
  | "covered"
  | "expression"
  | "inactive"
  | "wrong_side"
  | "missing";

export interface FolderGlossaryCoverageOccurrence {
  cardId: string;
  listId: string;
  listTitle: string;
  side: GlossarySide;
  text: string;
  oppositeText?: string;
  context_tag?: string | null;
  example_text?: string | null;
  example_translation?: string | null;
  word_hints?: unknown;
  institutionId?: string | null;
  institutionName?: string | null;
}

export interface FolderGlossaryCoverageTerm {
  term: string;
  normalized: string;
  side: GlossarySide;
  status: FolderGlossaryCoverageStatus;
  occurrenceCount: number;
  cardCount: number;
  listCount: number;
  examples: FolderGlossaryCoverageOccurrence[];
  matchedGlossaryTerms: string[];
  statusCounts: Record<FolderGlossaryCoverageStatus, number>;
}

export interface FolderGlossaryCoverageReport {
  folderId: string;
  generatedAt: string;
  listsScanned: number;
  cardsScanned: number;
  distinctTerms: number;
  coveredTerms: number;
  pendingTerms: number;
  expressionTerms: number;
  inactiveTerms: number;
  wrongSideTerms: number;
  missingTerms: number;
  coveredOccurrences: number;
  totalOccurrences: number;
  usedGlossaryEntryIds: string[];
  terms: FolderGlossaryCoverageTerm[];
  expressionCandidates?: Array<ExpressionCandidate & { cardId: string; listId: string; side: GlossarySide; text: string; oppositeText: string }>;
  scope?: AccountGlossaryScope;
  institutionBreakdown?: GlossaryInstitutionBreakdown[];
}

export interface GlossaryInstitutionBreakdown {
  institutionId: string | null;
  institutionName: string;
  listsScanned: number;
  cardsScanned: number;
  distinctTerms: number;
  coveredTerms: number;
  pendingTerms: number;
  coveragePercent: number;
}

export interface CoverageListRow {
  id: string;
  title: string;
  study_type?: string | null;
  institution_id?: string | null;
  institution_name?: string | null;
  owner_id?: string | null;
}

export interface CoverageCardRow {
  id: string;
  list_id: string;
  term: string;
  translation: string;
  context_tag?: string | null;
  example_text?: string | null;
  example_translation?: string | null;
  word_hints?: unknown;
}

export interface FolderGlossaryCoverageAnalysisInput {
  folderId: string;
  lists: CoverageListRow[];
  cards: CoverageCardRow[];
  glossary: FolderGlossaryEntry[];
  scope?: AccountGlossaryScope;
}

interface MutableCoverageTerm {
  term: string;
  normalized: string;
  side: GlossarySide;
  statusCounts: Record<FolderGlossaryCoverageStatus, number>;
  cardIds: Set<string>;
  listIds: Set<string>;
  examples: FolderGlossaryCoverageOccurrence[];
  matchedGlossaryTerms: Map<string, string>;
}

interface ExpressionSpan {
  startIndex: number;
  endIndex: number;
  entry: FolderGlossaryEntry;
}

interface CoverageWorkerSuccess {
  ok: true;
  report: FolderGlossaryCoverageReport;
}

interface CoverageWorkerFailure {
  ok: false;
  error: string;
}

type CoverageWorkerResponse = CoverageWorkerSuccess | CoverageWorkerFailure;

/**
 * Identidade canônica compartilhada com importador, dedupe e runtime.
 *
 * Antes a cobertura tinha um normalize() próprio, mais fraco que
 * `folderGlossaryIdentity`: apóstrofo/hífen tipográfico e formas Unicode
 * equivalentes viravam termos DISTINTOS na auditoria, mas o MESMO termo no
 * import (que compacta pela identidade canônica). O efeito era exatamente o bug
 * relatado — exportar N pendências, o importador agrupar parte delas, e a
 * cobertura subir só um pouco. Uma única autoridade resolve a classe inteira.
 */
const normalize = (value: string): string => folderGlossaryIdentity(value);

function chunk<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

function tokenMatches(text: string) {
  return Array.from(text.matchAll(TOKEN_REGEX), (match) => ({
    value: match[0],
    normalized: normalize(match[0]),
    startIndex: match.index ?? 0,
    endIndex: (match.index ?? 0) + match[0].length,
  }));
}

function firstToken(value: string): string {
  return tokenMatches(value)[0]?.normalized ?? normalize(value);
}

function emptyStatusCounts(): Record<FolderGlossaryCoverageStatus, number> {
  return {
    covered: 0,
    expression: 0,
    inactive: 0,
    wrong_side: 0,
    missing: 0,
  };
}

function finalStatus(
  counts: Record<FolderGlossaryCoverageStatus, number>,
): FolderGlossaryCoverageStatus {
  if (counts.missing > 0) return "missing";
  if (counts.inactive > 0) return "inactive";
  if (counts.wrong_side > 0) return "wrong_side";
  if (counts.expression > 0) return "expression";
  return "covered";
}

function mapEntriesBySide(entries: FolderGlossaryEntry[], active: boolean) {
  const maps: Record<GlossarySide, Map<string, FolderGlossaryEntry[]>> = {
    A: new Map(),
    B: new Map(),
  };

  for (const entry of entries) {
    if (entry.is_active !== active) continue;
    const key = normalize(entry.original_text);
    if (!key) continue;
    const bucket = maps[entry.side].get(key) ?? [];
    bucket.push(entry);
    maps[entry.side].set(key, bucket);
  }
  return maps;
}

function buildExpressionIndex(entries: FolderGlossaryEntry[]) {
  const index: Record<GlossarySide, Map<string, FolderGlossaryEntry[]>> = {
    A: new Map(),
    B: new Map(),
  };

  for (const entry of entries) {
    if (!entry.is_active || !/\s/u.test(entry.original_text.trim())) continue;
    const key = firstToken(entry.original_text);
    if (!key) continue;
    const bucket = index[entry.side].get(key) ?? [];
    bucket.push(entry);
    index[entry.side].set(key, bucket);
  }
  return index;
}

function expressionSpansForText(
  text: string,
  side: GlossarySide,
  expressionIndex: Record<GlossarySide, Map<string, FolderGlossaryEntry[]>>,
  sideAgnostic = false,
): ExpressionSpan[] {
  const spans: ExpressionSpan[] = [];
  const candidateEntries = new Map<string, FolderGlossaryEntry>();
  const sides: GlossarySide[] = sideAgnostic
    ? ["A", "B"]
    : [side];

  for (const token of tokenMatches(text)) {
    for (const candidateSide of sides) {
      for (const entry of expressionIndex[candidateSide].get(token.normalized) ?? []) {
        candidateEntries.set(entry.id, entry);
      }
    }
  }

  for (const entry of candidateEntries.values()) {
    for (const occurrence of findGlossaryOccurrences(text, entry.original_text)) {
      spans.push({ ...occurrence, entry });
    }
  }
  return spans;
}

function classifyOccurrence(input: {
  normalized: string;
  startIndex: number;
  endIndex: number;
  side: GlossarySide;
  activeBySide: Record<GlossarySide, Map<string, FolderGlossaryEntry[]>>;
  inactiveBySide: Record<GlossarySide, Map<string, FolderGlossaryEntry[]>>;
  expressionSpans: ExpressionSpan[];
  sideAgnostic?: boolean;
}): { status: FolderGlossaryCoverageStatus; matches: FolderGlossaryEntry[] } {
  const reverseSide: GlossarySide = input.side === "A" ? "B" : "A";
  const exactActive = input.sideAgnostic
    ? [
      ...(input.activeBySide[input.side].get(input.normalized) ?? []),
      ...(input.activeBySide[reverseSide].get(input.normalized) ?? []),
    ]
    : input.activeBySide[input.side].get(input.normalized) ?? [];
  if (exactActive.length > 0) return { status: "covered", matches: exactActive };

  const expressionMatches = input.expressionSpans
    .filter((span) => span.startIndex < input.endIndex && span.endIndex > input.startIndex)
    .map((span) => span.entry);
  if (expressionMatches.length > 0) {
    return { status: "expression", matches: expressionMatches };
  }

  const inactive = input.sideAgnostic
    ? [
      ...(input.inactiveBySide[input.side].get(input.normalized) ?? []),
      ...(input.inactiveBySide[reverseSide].get(input.normalized) ?? []),
    ]
    : input.inactiveBySide[input.side].get(input.normalized) ?? [];
  if (inactive.length > 0) return { status: "inactive", matches: inactive };

  if (!input.sideAgnostic) {
    const wrongSide = input.activeBySide[reverseSide].get(input.normalized) ?? [];
    if (wrongSide.length > 0) return { status: "wrong_side", matches: wrongSide };
  }

  return { status: "missing", matches: [] };
}

export function analyzeFolderGlossaryCoverageRows(
  input: FolderGlossaryCoverageAnalysisInput,
): FolderGlossaryCoverageReport {
  const listTitles = new Map(input.lists.map((list) => [list.id, list.title]));
  const listById = new Map(input.lists.map((list) => [list.id, list]));
  const activeBySide = mapEntriesBySide(input.glossary, true);
  const inactiveBySide = mapEntriesBySide(input.glossary, false);
  const expressionIndex = buildExpressionIndex(input.glossary);
  const terms = new Map<string, MutableCoverageTerm>();
  const usedGlossaryEntryIds = new Set<string>();
  let totalOccurrences = 0;
  let coveredOccurrences = 0;

  const processText = (
    card: CoverageCardRow,
    side: GlossarySide,
    text: string,
  ) => {
    if (!text?.trim()) return;
    const sourceList = listById.get(card.list_id);
    // Estudo Geral is intentionally open: A/B are storage positions, not
    // language identities. A valid glossary entry on either side covers the
    // term and the same word on front/back is one distinct glossary concept.
    const sideAgnostic = sourceList?.study_type === "general";
    const expressionSpans = expressionSpansForText(text, side, expressionIndex, sideAgnostic);

    for (const token of tokenMatches(text)) {
      if (!token.normalized) continue;
      totalOccurrences += 1;
      const classification = classifyOccurrence({
        normalized: token.normalized,
        startIndex: token.startIndex,
        endIndex: token.endIndex,
        side,
        activeBySide,
        inactiveBySide,
        expressionSpans,
        sideAgnostic,
      });
      if (classification.status === "covered" || classification.status === "expression") {
        coveredOccurrences += 1;
      }
      classification.matches.forEach((entry) => usedGlossaryEntryIds.add(entry.id));

      const key = sideAgnostic
        ? `general|${token.normalized}`
        : `${side}|${token.normalized}`;
      const current = terms.get(key) ?? {
        term: token.value,
        normalized: token.normalized,
        side,
        statusCounts: emptyStatusCounts(),
        cardIds: new Set<string>(),
        listIds: new Set<string>(),
        examples: [],
        matchedGlossaryTerms: new Map<string, string>(),
      };
      current.statusCounts[classification.status] += 1;
      current.cardIds.add(card.id);
      current.listIds.add(card.list_id);
      for (const entry of classification.matches) {
        current.matchedGlossaryTerms.set(normalize(entry.original_text), entry.original_text);
      }
      if (current.examples.length < MAX_EXAMPLES_PER_TERM) {
        current.examples.push({
          cardId: card.id,
          listId: card.list_id,
          listTitle: listTitles.get(card.list_id) ?? "Lista sem nome",
          side,
          text,
          oppositeText: side === "A" ? card.translation : card.term,
          context_tag: card.context_tag,
          example_text: card.example_text,
          example_translation: card.example_translation,
          word_hints: card.word_hints,
          institutionId: sourceList?.institution_id ?? null,
          institutionName: sourceList?.institution_name ?? null,
        });
      }
      terms.set(key, current);
    }
  };

  for (const card of input.cards) {
    processText(card, "A", card.term);
    processText(card, "B", card.translation);
  }

  const finalized: FolderGlossaryCoverageTerm[] = Array.from(terms.values()).map((term) => ({
    term: term.term,
    normalized: term.normalized,
    side: term.side,
    status: finalStatus(term.statusCounts),
    occurrenceCount: Object.values(term.statusCounts).reduce((sum, value) => sum + value, 0),
    cardCount: term.cardIds.size,
    listCount: term.listIds.size,
    examples: term.examples,
    matchedGlossaryTerms: Array.from(term.matchedGlossaryTerms.values()),
    statusCounts: term.statusCounts,
  })).sort((left, right) => {
    const statusOrder: Record<FolderGlossaryCoverageStatus, number> = {
      missing: 0,
      inactive: 1,
      wrong_side: 2,
      expression: 3,
      covered: 4,
    };
    return statusOrder[left.status] - statusOrder[right.status]
      || right.occurrenceCount - left.occurrenceCount
      || left.term.localeCompare(right.term);
  });

  const countStatus = (status: FolderGlossaryCoverageStatus) =>
    finalized.filter((term) => term.status === status).length;

  return {
    folderId: input.folderId,
    generatedAt: new Date().toISOString(),
    listsScanned: input.lists.length,
    cardsScanned: input.cards.length,
    distinctTerms: finalized.length,
    coveredTerms: countStatus("covered"),
    pendingTerms: finalized.length - countStatus("covered"),
    expressionTerms: countStatus("expression"),
    inactiveTerms: countStatus("inactive"),
    wrongSideTerms: countStatus("wrong_side"),
    missingTerms: countStatus("missing"),
    coveredOccurrences,
    totalOccurrences,
    usedGlossaryEntryIds: Array.from(usedGlossaryEntryIds),
    terms: finalized,
    scope: input.scope,
    expressionCandidates: input.cards.flatMap(card => (["A", "B"] as const).flatMap(side => {
      const text = side === "A" ? card.term : card.translation;
      return discoverExpressionCandidates(text).map(candidate => ({
        ...candidate, cardId: card.id, listId: card.list_id, side, text,
        oppositeText: side === "A" ? card.translation : card.term,
      }));
    })),
  };
}

async function loadFolderLists(folderId: string): Promise<CoverageListRow[]> {
  const { data, error } = await supabase
    .from("lists")
    .select("id, title, study_type")
    .eq("folder_id", folderId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as CoverageListRow[];
}

async function loadFolderCards(listIds: string[]): Promise<CoverageCardRow[]> {
  const result: CoverageCardRow[] = [];
  for (const ids of chunk(listIds, QUERY_CHUNK_SIZE)) {
    let offset = 0;
    let pagesLoaded = 0;
    while (true) {
      const { data, error } = await supabase
        .from("flashcards")
        .select("id, list_id, term, translation, context_tag, example_text, example_translation, word_hints")
        .in("list_id", ids)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      const page = (data ?? []) as CoverageCardRow[];
      result.push(...page);
      if (page.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
      pagesLoaded += 1;
      // Teto de páginas: uma origem que devolva sempre página cheia (range
      // ignorado) fazia este laço nunca terminar — a tela ficava em "lendo"
      // indefinidamente, sem erro e sem retry.
      if (pagesLoaded >= MAX_CARDS_PAGES_PER_CHUNK) {
        throw new Error(
          `Leitura de cards excedeu ${MAX_CARDS_PAGES_PER_CHUNK} páginas por lote. `
          + "A consulta provavelmente ignorou o intervalo pedido.",
        );
      }
    }
  }
  return result;
}

export function analyzeFolderGlossaryCoverageOffThread(
  input: FolderGlossaryCoverageAnalysisInput,
  options: { timeoutMs?: number } = {},
): Promise<FolderGlossaryCoverageReport> {
  if (typeof Worker === "undefined") {
    return Promise.resolve(analyzeFolderGlossaryCoverageRows(input));
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./folderGlossaryCoverage.worker.ts", import.meta.url),
      { type: "module", name: "folder-glossary-coverage" },
    );
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Encerramento unico: sempre termina o worker e o timer. Sem isso uma
     * auditoria grande (ou um worker que nao responde) deixava a tela em
     * "carregando o glossario" para sempre, sem erro e sem retry.
     */
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      worker.terminate();
      settle();
    };

    worker.onmessage = (event: MessageEvent<CoverageWorkerResponse>) => {
      const response = event.data;
      finish(() => {
        if (response.ok === true) resolve(response.report);
        else reject(new Error(response.error));
      });
    };

    worker.onerror = (event) => {
      finish(() => reject(new Error(
        event.message || "Não foi possível iniciar a auditoria em segundo plano.",
      )));
    };

    // Payload que nao pode ser desserializado tambem precisa encerrar o ciclo.
    worker.onmessageerror = () => {
      finish(() => reject(new Error(
        "A auditoria em segundo plano devolveu um resultado inválido.",
      )));
    };

    // Sem piso artificial: o default e alto o bastante para producao e um
    // chamador (teste, escopo pequeno) pode reduzir explicitamente.
    const timeoutMs = options.timeoutMs ?? COVERAGE_WORKER_TIMEOUT_MS;
    timer = setTimeout(() => {
      finish(() => reject(new Error(
        "A auditoria do glossário demorou demais e foi cancelada. Nada foi alterado — "
        + "tente novamente, ou reduza o escopo para uma instituição específica.",
      )));
    }, timeoutMs);

    worker.postMessage(input);
  });
}

export async function loadFolderGlossaryCoverage(
  folderId: string,
  glossary: FolderGlossaryEntry[],
): Promise<FolderGlossaryCoverageReport> {
  // Desktop offline: a auditoria lê listas/cards do Supabase e só é oferecida a
  // quem edita o glossário (somente leitura no Windows). Sem rede: análise vazia.
  if (isDesktopLocalRuntime()) {
    return analyzeFolderGlossaryCoverageOffThread({ folderId, lists: [], cards: [], glossary });
  }
  const lists = await loadFolderLists(folderId);
  const cards = lists.length > 0
    ? await loadFolderCards(lists.map((list) => list.id))
    : [];
  return analyzeFolderGlossaryCoverageOffThread({ folderId, lists, cards, glossary });
}

export function serializeMissingCoverageTerms(input: {
  folderTitle: string;
  report: FolderGlossaryCoverageReport;
}): string {
  const pending = input.report.terms.filter((term) =>
    term.status === "missing" || term.status === "wrong_side" || term.status === "inactive");

  return JSON.stringify({
    schema: "app-piteco-folder-glossary",
    version: "1.0",
    folder: { name: input.folderTitle },
    audit: {
      type: "coverage-gaps",
      generated_at: input.report.generatedAt,
      instructions: [
        "Preencha translation para cada entrada.",
        "Mantenha side exatamente como A ou B.",
        "Não remova term, occurrences nem examples.",
        "Devolva o mesmo objeto como JSON puro, sem Markdown.",
      ],
    },
    entries: pending.map((term) => ({
      term: term.term,
      translation: "",
      alternatives: [],
      note: null,
      side: term.side,
      active: true,
      coverage_status: term.status,
      occurrences: term.occurrenceCount,
      examples: term.examples.map((example) => ({
        list: example.listTitle,
        side: example.side,
        text: example.text,
      })),
    })),
  }, null, 2);
}

export function serializeUsedCoverageEntries(input: {
  folderTitle: string;
  report: FolderGlossaryCoverageReport;
  glossary: FolderGlossaryEntry[];
}): string {
  const used = new Set(input.report.usedGlossaryEntryIds);
  return JSON.stringify({
    schema: "app-piteco-folder-glossary",
    version: "1.0",
    folder: { name: input.folderTitle },
    audit: {
      type: "used-entries",
      generated_at: input.report.generatedAt,
    },
    entries: input.glossary
      .filter((entry) => used.has(entry.id))
      .map((entry) => ({
        term: entry.original_text,
        translation: entry.primary_translation,
        alternatives: entry.alternative_translations,
        note: entry.note,
        side: entry.side,
        source_language: entry.source_language,
        target_language: entry.target_language,
        active: entry.is_active,
      })),
  }, null, 2);
}
