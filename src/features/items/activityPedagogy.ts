/**
 * What an activity of Estudo avançado is FOR, apart from how it is answered (the owner, 01/12/2026: "a dificuldade deve
 * estar no conhecimento, nunca na ambiguidade").
 *
 * The engine answers in two formats only (a blank, a sentence to correct). The pedagogical intention sits on top of the
 * format: a blank can be a gap-fill, a rewrite, a translation, an application; a sentence to correct is always a
 * grammatical correction. Every activity gets a statement (enunciado) shown before it: its own, written by a person or an
 * agent, or the standard one of its intention. A correct sentence that does not do what the task asks is told apart from
 * a wrong one, and a valid alternative is never marked as an error.
 *
 * Pure: no React, no database. The contract (grammarKit), the screen, the MCP and the validators all read from here, so
 * a rule cannot be added in one and forgotten in another.
 */
import type { GrammarVariation } from "@/features/kits/grammarKit";

/** The pedagogical intentions, in the order a teacher would list them. Extensible: a new one is a new entry here. */
export const ACTIVITY_INTENTS = ["identificacao", "correcao", "transformacao", "preenchimento", "traducao", "comparacao", "aplicacao", "producao"] as const;
export type ActivityIntent = (typeof ACTIVITY_INTENTS)[number];

/** In this sentence, the structure the activity trains is… */
export const STRUCTURE_OBLIGATIONS = ["obrigatoria", "opcional", "inadequada", "incorreta"] as const;
export type StructureObligation = (typeof STRUCTURE_OBLIGATIONS)[number];

/** How a contrasting sentence is judged, and how a student's answer equal to it is judged. */
export const CONTRAST_VERDICTS = ["correta", "menos_natural", "fora_da_tarefa", "incorreta"] as const;
export type ContrastVerdict = (typeof CONTRAST_VERDICTS)[number];

export interface ActivityContrast {
  /** "Construção convencional", "Construção invertida". */
  rotulo?: string;
  frase: string;
  avaliacao: ContrastVerdict;
  /** Why, in a few words. */
  nota?: string;
}

/** The pedagogical fields every variation may carry, whatever its exercise. All optional. */
export interface ActivityPedagogy {
  enunciado?: string;
  intencao?: ActivityIntent;
  estrutura?: string;
  obrigatoriedade?: StructureObligation;
  condicoes?: string;
  contrastes?: ActivityContrast[];
}

export const PEDAGOGY_LIMITS = { instruction: 300, structure: 120, conditions: 800, contrasts: 6, contrastLabel: 80, contrastNote: 300 } as const;

/** The pedagogical keys of a variation: kept when a file imported again does not carry them (written apart, by MCP). */
export const PEDAGOGY_KEYS = ["enunciado", "intencao", "estrutura", "obrigatoriedade", "condicoes", "contrastes"] as const;

export const INTENT_LABELS: Record<ActivityIntent, string> = {
  identificacao: "Identificação",
  correcao: "Correção gramatical",
  transformacao: "Transformação",
  preenchimento: "Lacuna",
  traducao: "Tradução",
  comparacao: "Comparação",
  aplicacao: "Aplicação",
  producao: "Produção",
};

export const INTENT_MEANINGS: Record<ActivityIntent, string> = {
  identificacao: "reconhecer a construção presente na frase",
  correcao: "achar e corrigir um erro gramatical, se existir; uma frase correta fica como está",
  transformacao: "reescrever a frase com a estrutura pedida, mantendo o sentido",
  preenchimento: "completar a lacuna com a forma adequada",
  traducao: "traduzir usando a estrutura pedida",
  comparacao: "perceber a diferença entre duas construções",
  aplicacao: "aplicar a regra estudada ao contexto apresentado",
  producao: "escrever uma frase própria com a estrutura",
};

export const OBLIGATION_LABELS: Record<StructureObligation, string> = {
  obrigatoria: "Obrigatória",
  opcional: "Opcional",
  inadequada: "Inadequada",
  incorreta: "Incorreta",
};

export const VERDICT_LABELS: Record<ContrastVerdict, string> = {
  correta: "Correta",
  menos_natural: "Correta, menos natural",
  fora_da_tarefa: "Correta, fora da tarefa",
  incorreta: "Incorreta",
};

const ARROW = /\s(?:→|->|=>)\s/u;
const KEYWORD = /\[[^\]\n]{1,40}\]\s*(?:→|->|=>)/u;

/** The intention written on the variation, or the one its format and shape imply. */
export function intentOf(variation: Pick<GrammarVariation, "exercicio" | "frase"> & { intencao?: unknown }): ActivityIntent {
  if (typeof variation.intencao === "string" && (ACTIVITY_INTENTS as readonly string[]).includes(variation.intencao)) return variation.intencao as ActivityIntent;
  if (variation.exercicio === "correcao") return "correcao";
  // A blank after an arrow is a rewrite of the sentence before it ("original [KEYWORD] → new with __").
  const at = variation.frase.search(ARROW);
  if (at >= 0 && variation.frase.indexOf("__", at) > at) return "transformacao";
  return "preenchimento";
}

/** The standard statement of an intention: what to do, never the answer. */
export function standardInstruction(intent: ActivityIntent, options: { structure?: string | null; keyword?: boolean } = {}): string {
  const structure = options.structure?.trim();
  switch (intent) {
    case "correcao": return "Identifique e corrija o erro gramatical, caso exista. Se a frase estiver correta, mantenha a construção original.";
    case "transformacao":
      if (options.keyword) return "Reescreva a frase usando a palavra indicada, sem mudar o sentido da original.";
      return structure ? `Reescreva a frase utilizando ${structure}, sem mudar o sentido.` : "Reescreva a frase com a estrutura indicada, sem mudar o sentido.";
    case "preenchimento": return "Complete a lacuna com a forma adequada à frase.";
    case "traducao": return structure ? `Traduza a frase utilizando ${structure}.` : "Traduza a frase utilizando a estrutura gramatical solicitada.";
    case "identificacao": return "Identifique a construção gramatical presente na frase.";
    case "comparacao": return "Identifique a diferença entre as duas construções apresentadas.";
    case "aplicacao": return "Complete a frase aplicando a regra estudada ao contexto apresentado.";
    case "producao": return structure ? `Escreva a frase aplicando ${structure}.` : "Escreva a frase aplicando a estrutura estudada.";
  }
}

export interface ActivityInstruction {
  intent: ActivityIntent;
  text: string;
  /** The activity has its own statement (written by a person or an agent), not the standard one. */
  own: boolean;
}

/** The statement shown before an activity: its own when it has one, else the standard one of its intention. */
export function instructionOf(variation: Pick<GrammarVariation, "exercicio" | "frase"> & ActivityPedagogy): ActivityInstruction {
  const intent = intentOf(variation);
  const own = typeof variation.enunciado === "string" ? variation.enunciado.trim() : "";
  if (own) return { intent, text: own, own: true };
  return { intent, text: standardInstruction(intent, { structure: variation.estrutura ?? null, keyword: KEYWORD.test(variation.frase) }), own: false };
}

/** Which intentions each format can carry: a sentence to correct is a correction; a blank is anything else. */
export function intentFitsExercise(intent: ActivityIntent, exercise: GrammarVariation["exercicio"]): boolean {
  return exercise === "correcao" ? intent === "correcao" || intent === "identificacao" : intent !== "correcao";
}

/**
 * The form two sentences are compared in: curly quotes, dashes and spacing as typed, case and the final punctuation not;
 * a leading context tag ("[Email] …") is not part of the sentence.
 */
export function sentenceKey(text: string): string {
  return text
    .normalize("NFC")
    .replace(/^\s*\[[^\]\n]{1,80}\]\s+/u, "")
    .replace(/\*\*|\[\/?color[^\]]*\]/g, "")
    .replace(/[“”„‟«»]/g, '"').replace(/[‘’‚‛]/g, "'").replace(/…/g, "...").replace(/[–—]/g, "—")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s"'(]+|[\s"').,;:!?]+$/gu, "")
    .toLowerCase();
}

/** The contrasting sentence equal to this one, when there is one. */
export function matchingContrast(contrasts: readonly ActivityContrast[] | undefined, sentence: string): ActivityContrast | null {
  const key = sentenceKey(sentence);
  if (!key || !contrasts?.length) return null;
  return contrasts.find((entry) => sentenceKey(entry.frase) === key) ?? null;
}

/** One finding of the pedagogical audit of an activity. */
export interface PedagogyFinding {
  code: string;
  /** error: the activity contradicts itself and must not be imported as is; warning: worth fixing, not blocking. */
  severity: "error" | "warning";
  message: string;
}

const startsWithVerdict = (text: string | undefined) => {
  const head = (text ?? "").trim().toLocaleLowerCase("pt-BR");
  if (/^(correta|certa|está certa|esta certa|frase correta)\b/u.test(head)) return "correta";
  if (/^(errada|incorreta|erro\b|está errada|esta errada)/u.test(head)) return "incorreta";
  return null;
};

/**
 * What is wrong or ambiguous in one activity, from its own fields. `complete` is the sentence once answered (the blank
 * filled, the error fixed). Used by the import checks (errors stop the file) and by the MCP audit of stored activities.
 */
export function pedagogyFindings(variation: GrammarVariation & ActivityPedagogy, complete: string): PedagogyFinding[] {
  const out: PedagogyFinding[] = [];
  const add = (severity: PedagogyFinding["severity"], code: string, message: string) => out.push({ code, severity, message });
  const intent = intentOf(variation);
  const contrasts = variation.contrastes ?? [];
  const correct = variation.exercicio === "correcao" && variation.correta;

  if (variation.intencao && !intentFitsExercise(variation.intencao, variation.exercicio)) {
    add("warning", "intent_format", `a intenção "${variation.intencao}" não combina com ${variation.exercicio === "correcao" ? "uma frase para corrigir (use correcao ou identificacao)" : "uma lacuna (correcao é só para frases para corrigir)"}`);
  }

  // The answer key against the contrasting sentences.
  const keys = new Set<string>();
  for (const entry of contrasts) {
    const key = sentenceKey(entry.frase);
    if (keys.has(key)) add("error", "contrast_repeated", `a frase de contraste "${entry.frase}" aparece duas vezes`);
    keys.add(key);
  }
  const sameAsComplete = matchingContrast(contrasts, complete);
  if (sameAsComplete && (sameAsComplete.avaliacao === "incorreta" || sameAsComplete.avaliacao === "fora_da_tarefa")) {
    add("error", "key_contradicts_contrast", `o gabarito ("${complete}") está nos contrastes como ${VERDICT_LABELS[sameAsComplete.avaliacao].toLocaleLowerCase("pt-BR")}`);
  }
  if (variation.exercicio === "correcao" && !variation.correta) {
    const asGiven = matchingContrast(contrasts, variation.frase);
    if (asGiven && (asGiven.avaliacao === "correta" || asGiven.avaliacao === "menos_natural")) {
      add("error", "error_marked_valid", `a frase tem erro no gabarito, mas está nos contrastes como ${VERDICT_LABELS[asGiven.avaliacao].toLocaleLowerCase("pt-BR")}`);
    }
  }
  if (variation.exercicio === "lacuna") {
    for (const accepted of variation.aceitas) {
      const filled = variation.frase.replace("__", accepted);
      const found = matchingContrast(contrasts, filled.split(/\s(?:→|->|=>)\s/u).pop() ?? filled) ?? matchingContrast(contrasts, filled);
      if (found?.avaliacao === "incorreta") add("error", "accepted_marked_wrong", `a resposta aceita "${accepted}" forma uma frase marcada como incorreta nos contrastes`);
    }
  }

  // The short explanation against the answer key.
  const said = startsWithVerdict(variation.explicacao);
  if (variation.exercicio === "correcao" && said && (said === "correta") !== correct) {
    // A warning, not an error: "Correta: ..." can also introduce the right form of a sentence that had an error.
    add("warning", "explanation_contradicts_key", `a explicação começa dizendo "${said}", mas o gabarito diz que a frase ${correct ? "está certa" : "tem erro"}`);
  }

  // Ambiguity: what the student cannot know from the screen.
  if (correct && (variation.obrigatoriedade === "opcional" || variation.pegadinha) && contrasts.length === 0) {
    add("warning", "missing_contrast", "frase certa que treina uma estrutura opcional ou uma exceção, sem contrastes: mostre a forma comum, a forma com a estrutura e a forma errada, cada uma avaliada");
  }
  if (correct && variation.obrigatoriedade === "opcional" && !variation.condicoes) {
    add("warning", "missing_conditions", "estrutura opcional nesta frase sem condicoes: diga quando ela passa a ser obrigatória");
  }
  if (intent === "transformacao" && !variation.estrutura && !variation.enunciado && !KEYWORD.test(variation.frase)) {
    add("warning", "transformation_without_target", "reescrita sem palavra-chave, sem estrutura e sem enunciado: o estudante não sabe que estrutura usar");
  }
  if ((intent === "traducao" || intent === "producao" || intent === "comparacao" || intent === "identificacao") && !variation.enunciado) {
    add("warning", "missing_instruction", `atividade de ${INTENT_LABELS[intent].toLocaleLowerCase("pt-BR")} sem enunciado próprio: diga exatamente o que fazer`);
  }

  // A statement must say what to do without giving the answer away.
  const statement = variation.enunciado?.trim().toLocaleLowerCase("pt-BR") ?? "";
  if (statement) {
    const answers = variation.exercicio === "lacuna" ? [variation.resposta, ...variation.aceitas] : variation.correta ? [] : [variation.correcao ?? ""];
    const shown = (variation.frase.match(KEYWORD)?.[0] ?? "").toLocaleLowerCase("pt-BR");
    for (const answer of answers) {
      const clean = answer.trim().toLocaleLowerCase("pt-BR");
      if (clean.length >= 3 && !shown.includes(clean) && new RegExp(`(^|[^\\p{L}])${clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(statement)) {
        add("warning", "instruction_reveals_answer", `o enunciado revela a resposta ("${answer}")`);
        break;
      }
    }
    if (correct && intent === "correcao" && /reescreva|transforme|use a invers|utilizando/u.test(statement)) {
      add("warning", "instruction_asks_transformation", "o enunciado pede uma transformação, mas a atividade é de correção e a frase já está certa");
    }
  }
  return out;
}
