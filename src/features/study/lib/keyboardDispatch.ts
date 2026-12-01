import {
  DEFAULT_SHORTCUTS,
  normalizeKey,
  type ShortcutActionId,
  type ShortcutMap,
} from "./keyboardShortcuts";
import { resolveStudyCommands, type StudyCommandContext } from "./studyCommandRegistry";

/**
 * Uma tecla, uma ação.
 *
 * Cada modo de estudo tem o seu próprio ouvinte de teclado. Antes, cada um
 * comparava a tecla com o mapa por conta própria, então duas ações na mesma
 * tecla (ou uma tecla de letra ligada a "pular" enquanto o aluno escreve)
 * disparavam coisas diferentes conforme a ordem dos ouvintes. Aqui existe uma
 * única função que decide, e TODO ouvinte pergunta a ela:
 *
 * - dentro de um campo de texto, caractere de texto (letra, número, espaço,
 *   pontuação) escreve e nunca vira comando; só Enter, Tab e afins podem;
 * - fora do campo vale a ação disponível no modo, na ordem de `ACTION_PRIORITY`;
 * - duas ações na mesma tecla nunca disparam juntas: ganha a de maior prioridade.
 */

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
}

/** Quando duas ações disputam a mesma tecla no mesmo modo, a primeira da lista vence. */
export const ACTION_PRIORITY: readonly ShortcutActionId[] = [
  "confirm",
  "flip",
  "knew",
  "didntKnow",
  "skip",
  "nextCard",
  "prevCard",
  "nextLayer",
  "restart",
  "playAudio",
];

/** Letra, número, espaço ou pontuação, sem Ctrl/Alt/Meta: o que um campo de texto escreve. */
export function isTextCharacterKey(event: KeyEventLike): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return typeof event.key === "string" && event.key.length === 1;
}

/**
 * Dentro da caixa de resposta a tecla de ouvir escreve. Para ouvir sem sair dela:
 * Ctrl + a tecla de ouvir (Ctrl + Espaço, no preset gamer).
 */
export function isListenWhileTyping(event: KeyEventLike, map: ShortcutMap): boolean {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false;
  const bound = map.playAudio;
  return Boolean(bound) && normalizeKey(event.key) === normalizeKey(bound);
}

export interface ResolveOptions {
  /** O foco está num campo de texto (ou o modo está recebendo digitação). */
  typing: boolean;
}

export function resolveShortcutAction(
  event: KeyEventLike,
  map: ShortcutMap,
  context: StudyCommandContext,
  options: ResolveOptions,
): ShortcutActionId | null {
  if (event.isComposing) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (options.typing && isTextCharacterKey(event)) return null;

  const key = normalizeKey(event.key);
  if (!key) return null;

  const available = new Set(resolveStudyCommands(context).map((command) => command.id));
  for (const id of ACTION_PRIORITY) {
    const bound = map[id];
    if (available.has(id) && bound && normalizeKey(bound) === key) return id;
  }
  return null;
}

/** As telas em que os comandos convivem: dois comandos só disputam tecla se aparecem na mesma. */
const CONFLICT_CONTEXTS: StudyCommandContext[] = [
  { mode: "flip", flowMode: "continuous", canGoNext: true, canGoPrevious: true, hasLayers: true, ttsEnabled: true },
  { mode: "flip", flowMode: "mastery_rounds", canGoNext: true, canGoPrevious: true, hasLayers: true, ttsEnabled: true },
  { mode: "write", flowMode: "continuous", canGoNext: true, canGoPrevious: true, hasLayers: true, ttsEnabled: true },
  { mode: "write", flowMode: "continuous", canGoNext: true, canGoPrevious: true, hasLayers: true, ttsEnabled: true, hasFeedback: true },
  { mode: "multiple-choice", flowMode: "continuous", canGoNext: true, canGoPrevious: true, ttsEnabled: true },
  { mode: "multiple-choice", flowMode: "continuous", canGoNext: true, canGoPrevious: true, ttsEnabled: true, hasFeedback: true },
  { mode: "unscramble", flowMode: "continuous", canGoNext: true, canGoPrevious: true, ttsEnabled: true },
  { mode: "unscramble", flowMode: "continuous", canGoNext: true, canGoPrevious: true, ttsEnabled: true, hasFeedback: true },
];

const availableIn = CONFLICT_CONTEXTS.map((context) => new Set(resolveStudyCommands(context).map((command) => command.id)));

/**
 * "Confirmar" e "Ouvir" dividem Enter de fábrica: onde existe resposta a confirmar,
 * Enter confirma; no Flip, que não confirma, Enter ouve. Não é conflito.
 */
function sharedByDesign(a: ShortcutActionId, b: ShortcutActionId): boolean {
  return (a === "confirm" && b === "playAudio") || (a === "playAudio" && b === "confirm");
}

/** Ações que disputariam `key` com `id` em algum modo, se `id` passasse a usá-la. */
export function shortcutConflicts(map: ShortcutMap, id: ShortcutActionId, key: string): ShortcutActionId[] {
  const wanted = normalizeKey(key);
  const found = new Set<ShortcutActionId>();
  if (!wanted) return [];
  for (const available of availableIn) {
    if (!available.has(id)) continue;
    for (const other of available) {
      if (other === id || sharedByDesign(id, other)) continue;
      const bound = map[other];
      if (bound && normalizeKey(bound) === wanted) found.add(other);
    }
  }
  return ACTION_PRIORITY.filter((action) => found.has(action));
}

/** Ações do mapa atual que já disputam tecla (mapas salvos antes desta regra). */
export function findShortcutProblems(map: ShortcutMap): Array<{ id: ShortcutActionId; with: ShortcutActionId[] }> {
  const problems: Array<{ id: ShortcutActionId; with: ShortcutActionId[] }> = [];
  for (const id of ACTION_PRIORITY) {
    const bound = map[id];
    if (!bound) continue;
    const others = shortcutConflicts(map, id, bound);
    if (others.length > 0) problems.push({ id, with: others });
  }
  return problems;
}

/**
 * Atribui `key` a `id` sem deixar nenhuma ação disputando tecla. A ação que usava
 * a tecla recebe a tecla antiga de `id` (troca); se isso também gerar disputa, volta
 * para a tecla de fábrica; se nem isso servir, fica sem tecla.
 */
export function assignShortcut(
  map: ShortcutMap,
  id: ShortcutActionId,
  key: string,
): { map: ShortcutMap; displaced: ShortcutActionId[] } {
  const previous = map[id];
  const displaced = shortcutConflicts(map, id, key);
  let next: ShortcutMap = { ...map, [id]: key };
  for (const other of displaced) {
    const candidates = [previous, DEFAULT_SHORTCUTS[other]];
    const free = candidates.find((candidate) => (
      Boolean(candidate)
      && normalizeKey(candidate) !== normalizeKey(key)
      && shortcutConflicts(next, other, candidate).length === 0
    ));
    next = { ...next, [other]: free ?? "" };
  }
  return { map: next, displaced };
}
