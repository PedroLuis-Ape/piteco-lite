/**
 * A rule as the editor holds it while the person types: plain strings, one entry per line where a field is a list.
 * Saving turns it into the same file an AI would write (contract gramatica-pt), so a rule typed by hand goes through the
 * same checks and the same import as any other, and brings its flashcards too.
 */
import { GRAMMAR_CONTRACT_ID, type GrammarVariation } from "@/features/kits/grammarKit";
import type { PedagogyPatch, StoredItem } from "@/local/itemRepository";
import type { ActivityContrast, ActivityIntent, StructureObligation } from "./activityPedagogy";

export interface DraftSentence {
  /** Stable key for the screen. */
  key: string;
  /** The id of the sentence in the rule (v1, v2…), absent for a new one. */
  externalId?: string;
  /** The row of a stored sentence, so removing it from the editor sends it to the trash. */
  storedId?: string;
  exercicio: "lacuna" | "correcao";
  frase: string;
  resposta: string;
  /** Other right answers, one per line. */
  aceitas: string;
  erro: string;
  correcao: string;
  correta: boolean;
  destaque: string;
  explicacao: string;
  /** The activity's own statement; empty = the standard one of its intention. */
  enunciado: string;
  /** "" = decided by the format (blank, rewrite, correction). */
  intencao: ActivityIntent | "";
  estrutura: string;
  /** Kept as they are, not edited here: the exception a sentence tests and the section it belongs to. */
  pegadinha?: string;
  secao?: string;
  /** "" = not said. */
  obrigatoriedade: StructureObligation | "";
  condicoes: string;
  /** One per line: "[rótulo ::] frase => avaliação [=> nota]". */
  contrastes: string;
}

/** The separator between a contrast's label and its sentence, in the editor. */
export const LABEL_SEPARATOR = "::";

export interface RuleDraft {
  externalId?: string;
  regra: string;
  explicacao: string;
  ideia: string;
  porque: string;
  formula: string;
  quando_usar: string;
  /** One per line. */
  excecoes: string;
  /** One pair per line: "comum => como a regra pede". */
  contraste: string;
  /** One per line: "pergunta => resposta". */
  checagem: string;
  sentences: DraftSentence[];
}

/** What a list line pairs with: "a => b". */
export const PAIR_SEPARATOR = "=>";

let counter = 0;
const key = () => `s${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export function newSentence(exercicio: "lacuna" | "correcao"): DraftSentence {
  return { key: key(), exercicio, frase: "", resposta: "", aceitas: "", erro: "", correcao: "", correta: false, destaque: "", explicacao: "", enunciado: "", intencao: "", estrutura: "", obrigatoriedade: "", condicoes: "", contrastes: "" };
}

export function emptyDraft(): RuleDraft {
  return { regra: "", explicacao: "", ideia: "", porque: "", formula: "", quando_usar: "", excecoes: "", contraste: "", checagem: "", sentences: [newSentence("lacuna")] };
}

const lines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

function pairs<A extends string, B extends string>(text: string, first: A, second: B): Array<Record<A | B, string>> {
  return lines(text).map((line) => {
    const at = line.indexOf(PAIR_SEPARATOR);
    const a = (at < 0 ? line : line.slice(0, at)).trim();
    const b = (at < 0 ? "" : line.slice(at + PAIR_SEPARATOR.length)).trim();
    return { [first]: a, [second]: b } as Record<A | B, string>;
  });
}

export function draftFromItem(item: StoredItem): RuleDraft {
  return {
    externalId: item.externalId,
    regra: item.regra,
    explicacao: item.explicacao,
    ideia: item.ideia ?? "",
    porque: item.porque ?? "",
    formula: item.formula ?? "",
    quando_usar: item.quando_usar ?? "",
    excecoes: item.excecoes.join("\n"),
    contraste: (item.contraste ?? []).map((pair) => `${pair.comum} ${PAIR_SEPARATOR} ${pair.avancado}`).join("\n"),
    checagem: (item.checagem ?? []).map((pair) => `${pair.pergunta} ${PAIR_SEPARATOR} ${pair.resposta}`).join("\n"),
    sentences: item.variations.map((stored) => {
      const data = stored.data;
      return {
        key: key(),
        externalId: stored.externalId,
        storedId: stored.id,
        exercicio: data.exercicio,
        frase: data.frase,
        resposta: data.exercicio === "lacuna" ? data.resposta : "",
        aceitas: (data.aceitas ?? []).join("\n"),
        erro: data.exercicio === "correcao" ? data.erro ?? "" : "",
        correcao: data.exercicio === "correcao" ? data.correcao ?? "" : "",
        correta: data.exercicio === "correcao" ? data.correta : false,
        destaque: data.destaque ?? "",
        explicacao: data.explicacao ?? "",
        enunciado: data.enunciado ?? "",
        intencao: data.intencao ?? "",
        estrutura: data.estrutura ?? "",
        obrigatoriedade: data.obrigatoriedade ?? "",
        ...(data.pegadinha ? { pegadinha: data.pegadinha } : {}),
        ...(data.secao ? { secao: data.secao } : {}),
        condicoes: data.condicoes ?? "",
        contrastes: contrastsToText(data.contrastes ?? []),
      };
    }),
  };
}

/** A new rule's id: its first words, plain, plus a short random tail so two rules never meet. */
export function ruleIdFor(regra: string, random: () => string = () => Math.random().toString(36).slice(2, 6)): string {
  const base = regra.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return `${base || "regra"}-${random()}`;
}

/** Ids for the new sentences: after the highest vN the rule has. */
function nextIds(sentences: DraftSentence[]): (sentence: DraftSentence) => string {
  let top = 0;
  for (const sentence of sentences) {
    const match = /^v(\d+)$/i.exec(sentence.externalId ?? "");
    if (match) top = Math.max(top, Number(match[1]));
  }
  return (sentence) => sentence.externalId ?? `v${(top += 1)}`;
}

const optional = (value: string) => (value.trim() ? value.trim() : undefined);

export function contrastsToText(contrasts: readonly ActivityContrast[]): string {
  return contrasts.map((entry) => `${entry.rotulo ? `${entry.rotulo} ${LABEL_SEPARATOR} ` : ""}${entry.frase} ${PAIR_SEPARATOR} ${entry.avaliacao}${entry.nota ? ` ${PAIR_SEPARATOR} ${entry.nota}` : ""}`).join("\n");
}

/** The contrast lines as the contract wants them; a wrong verdict goes as typed, for the checks to name it. */
export function contrastsFromText(text: string): Array<Record<string, string>> {
  return lines(text).map((line) => {
    const [head = "", verdict = "", ...note] = line.split(PAIR_SEPARATOR).map((part) => part.trim());
    const at = head.indexOf(LABEL_SEPARATOR);
    const rotulo = at < 0 ? "" : head.slice(0, at).trim();
    const frase = at < 0 ? head : head.slice(at + LABEL_SEPARATOR.length).trim();
    return Object.fromEntries(Object.entries({ rotulo, frase, avaliacao: verdict.toLowerCase().replace(/\s+/g, "_"), nota: note.join(` ${PAIR_SEPARATOR} `) }).filter(([, value]) => value));
  });
}

const pedagogyOf = (sentence: DraftSentence) => ({
  enunciado: optional(sentence.enunciado),
  intencao: sentence.intencao || undefined,
  estrutura: optional(sentence.estrutura),
  obrigatoriedade: sentence.obrigatoriedade || undefined,
  condicoes: optional(sentence.condicoes),
  contrastes: sentence.contrastes.trim() ? contrastsFromText(sentence.contrastes) : undefined,
});

/**
 * What the editor says about a stored sentence's purpose, with empty fields as null: applied after the import, so a
 * field the person cleared is cleared (an import alone keeps what the file does not carry).
 */
export function pedagogyPatchOf(sentence: DraftSentence): PedagogyPatch {
  const fields = pedagogyOf(sentence);
  return {
    enunciado: fields.enunciado ?? null,
    intencao: fields.intencao ?? null,
    estrutura: fields.estrutura ?? null,
    obrigatoriedade: fields.obrigatoriedade ?? null,
    condicoes: fields.condicoes ?? null,
    contrastes: (fields.contrastes as unknown as ActivityContrast[] | undefined) ?? null,
    ...(sentence.exercicio === "correcao" && !sentence.correta ? { aceitas: lines(sentence.aceitas).length ? lines(sentence.aceitas) : null } : {}),
  };
}

/**
 * The file the draft becomes, and the stored sentences the person removed. Fields left empty are left out, so the
 * checks of the contract decide what is missing, with the same words they use for a file from an AI.
 */
export function draftToFile(draft: RuleDraft): { file: Record<string, unknown>; externalId: string } {
  const externalId = draft.externalId ?? ruleIdFor(draft.regra);
  const idOf = nextIds(draft.sentences);
  const variations: Array<Record<string, unknown>> = draft.sentences.map((sentence) => {
    const base = { id: idOf(sentence), exercicio: sentence.exercicio, frase: sentence.frase.trim(), explicacao: optional(sentence.explicacao), destaque: optional(sentence.destaque), pegadinha: sentence.pegadinha, secao: sentence.secao, ...pedagogyOf(sentence) };
    if (sentence.exercicio === "lacuna") return { ...base, resposta: sentence.resposta.trim(), aceitas: lines(sentence.aceitas) };
    const others = lines(sentence.aceitas);
    return sentence.correta ? { ...base, correta: true } : { ...base, erro: optional(sentence.erro), correcao: optional(sentence.correcao), ...(others.length ? { aceitas: others } : {}) };
  });
  const item: Record<string, unknown> = {
    id: externalId,
    regra: draft.regra.trim(),
    explicacao: draft.explicacao.trim(),
    excecoes: lines(draft.excecoes),
    ideia: optional(draft.ideia),
    porque: optional(draft.porque),
    formula: optional(draft.formula),
    quando_usar: optional(draft.quando_usar),
    contraste: pairs(draft.contraste, "comum", "avancado"),
    checagem: pairs(draft.checagem, "pergunta", "resposta"),
    variacoes: variations.map((variation) => Object.fromEntries(Object.entries(variation).filter(([, value]) => value !== undefined))),
  };
  const clean = Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0 && value !== item.variacoes)));
  return { file: { contrato: GRAMMAR_CONTRACT_ID, itens: [clean] }, externalId };
}

/** The stored sentences the person took out of the rule, to send to the trash after saving. */
export function removedSentences(original: StoredItem | null, draft: RuleDraft): string[] {
  if (!original) return [];
  const kept = new Set(draft.sentences.map((sentence) => sentence.storedId).filter(Boolean));
  return original.variations.map((variation) => variation.id).filter((id) => !kept.has(id));
}

/**
 * Many sentences pasted at once, one per line, so a bank of hundreds can be typed by hand too:
 * - blank:            "Chegamos __ 8h. => às"            (more right answers after "|": "=> às | as")
 * - error:            "A reunião começa as 14h. => as => às"
 * - right sentence:   "Estou aqui desde as 7h. => certa => desde as 7h"
 * - a short "why" may follow " // " on any of them.
 * Lines that fit none of these come back in `rejected`, as typed.
 */
export function parseBulkSentences(text: string): { sentences: DraftSentence[]; rejected: string[] } {
  const sentences: DraftSentence[] = [];
  const rejected: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const why = line.indexOf(" // ");
    const body = (why < 0 ? line : line.slice(0, why)).trim();
    const explicacao = why < 0 ? "" : line.slice(why + 4).trim();
    const parts = body.split(PAIR_SEPARATOR).map((part) => part.trim());
    const [frase = "", second = "", third = ""] = parts;
    if (!frase || parts.length < 2 || parts.length > 3 || !second) { rejected.push(line); continue; }
    if (frase.includes("__")) {
      if (parts.length !== 2) { rejected.push(line); continue; }
      const [resposta, ...others] = second.split("|").map((answer) => answer.trim()).filter(Boolean);
      if (!resposta) { rejected.push(line); continue; }
      sentences.push({ ...newSentence("lacuna"), frase, resposta, aceitas: others.join("\n"), explicacao });
    } else if (second.toLowerCase() === "certa") {
      sentences.push({ ...newSentence("correcao"), frase, correta: true, destaque: third, explicacao });
    } else if (parts.length === 3 && third && frase.includes(second)) {
      sentences.push({ ...newSentence("correcao"), frase, erro: second, correcao: third, explicacao });
    } else {
      rejected.push(line);
    }
  }
  return { sentences, rejected };
}
