export type FlipDoomScrollAction = "next" | "previous" | null;

/**
 * Deteccao de intencao do Doom Scroll.
 *
 * Calibrada para polegar real: um gesto levemente diagonal conta como
 * vertical, o flick curto avanca, e o commit e bem menos exigente do que a
 * primeira versao (que pedia 54-120px e fazia o usuario repetir o swipe).
 */
export const DOOM_AXIS_SLOPE_RATIO = 0.85;
export const DOOM_FLICK_MIN_DISTANCE = 18;
export const DOOM_FLICK_MIN_VELOCITY = 0.35;

interface ResolveFlipDoomGestureInput {
  dy: number;
  elapsedMs: number;
  viewportHeight: number;
  canGoNext: boolean;
  canGoPrevious: boolean;
}

export function resolveFlipDoomGesture({
  dy,
  elapsedMs,
  viewportHeight,
  canGoNext,
  canGoPrevious,
}: ResolveFlipDoomGestureInput): FlipDoomScrollAction {
  const distance = Math.abs(dy);
  const velocity = distance / Math.max(1, elapsedMs);
  const distanceThreshold = Math.min(88, Math.max(36, viewportHeight * 0.12));
  const committed =
    distance >= distanceThreshold ||
    (distance >= DOOM_FLICK_MIN_DISTANCE && velocity >= DOOM_FLICK_MIN_VELOCITY);

  if (!committed) return null;
  if (dy < 0 && canGoNext) return "next";
  if (dy > 0 && canGoPrevious) return "previous";
  return null;
}

/**
 * O último card não deve parecer travado. Um swipe para cima com a mesma
 * intenção usada para avançar vira um evento terminal, sem inventar um novo
 * card nem tocar no engine de progresso.
 */
export function isFlipDoomTerminalNextGesture(
  input: ResolveFlipDoomGestureInput,
): boolean {
  if (input.canGoNext) return false;
  return resolveFlipDoomGesture({
    ...input,
    canGoNext: true,
    canGoPrevious: false,
  }) === "next";
}

/**
 * Geometria da pilha vertical do Doom Scroll.
 *
 * Um unico progresso (0..1) deriva o card atual, o ghost 1, o ghost 2 e o
 * preview anterior. Nada aqui conhece fila, engine ou progresso pedagogico:
 * a unica autoridade de navegacao continua sendo o Study Engine.
 *
 * Nao existe blur dinamico: profundidade vem de scale, opacity e sombra
 * estatica, porque atualizar `filter` a cada frame custa caro no mobile.
 */
export interface FlipDoomStackLayer {
  translateY: number;
  scale: number;
  opacity: number;
  /** How much of the card's content shows (the silhouette itself follows `opacity`). */
  contentOpacity?: number;
}

export interface FlipDoomStackFrame {
  progress: number;
  current: { translateY: number; scale: number; opacity: number };
  nextGhost: FlipDoomStackLayer | null;
  nextGhostBack: FlipDoomStackLayer | null;
  previous: FlipDoomStackLayer | null;
}

/**
 * The carousel (the owner, 14/11/2026): below the current card the next ones wait as SILHOUETTES (border, surface and
 * shadow, a strip of each visible), and the previous one waits above. What a card says is never readable while it is
 * behind: its content has its own opacity, 0 until the card is almost in front, then rising to 1 exactly as it takes
 * the main place. So the card coming up is seen as a card all the way, and only becomes THE card at the end.
 */
export const DOOM_STACK_PEEK_PX = 56;
export const DOOM_STACK_BACK_PEEK_PX = 112;
/** Escala em repouso de cada ghost; o ghost 1 termina em 1 (posicao principal). */
export const DOOM_STACK_GHOST_SCALE = 0.93;
export const DOOM_STACK_BACK_SCALE = 0.86;
/** Part of the gesture after which the content of the card coming forward starts to show. */
export const DOOM_STACK_CONTENT_FROM = 0.7;
/** Settle curto o bastante para nao pesar e longo o bastante para concluir. */
export const DOOM_STACK_SETTLE_MS = 260;
/** Leve: the card still lands where the finger sent it, in less than half the time. */
export const DOOM_MINIMAL_SETTLE_MS = 110;

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Empurra a camada para baixo mantendo o topo, deixando a borda inferior peek px abaixo da anterior. */
function stackOffset(height: number, scale: number, peek: number): number {
  return (1 - scale) * height + peek;
}

/** The content of a card coming forward: hidden until it is almost in front, then fading in (eased) to full. */
export function doomContentOpacity(progress: number): number {
  const t = clampProgress((progress - DOOM_STACK_CONTENT_FROM) / (1 - DOOM_STACK_CONTENT_FROM));
  return t * t * (3 - 2 * t);
}

export function computeFlipDoomStackFrame(input: {
  offsetY: number;
  stageHeight: number;
  ghostCount: number;
  hasPrevious: boolean;
}): FlipDoomStackFrame {
  const height = Math.max(1, Number.isFinite(input.stageHeight) ? input.stageHeight : 1);
  const offset = Number.isFinite(input.offsetY) ? input.offsetY : 0;
  const progress = clampProgress(Math.abs(offset) / height);
  const nextProgress = offset < 0 ? progress : 0;
  const previousProgress = offset > 0 ? progress : 0;

  const ghostOneScale = DOOM_STACK_GHOST_SCALE + (1 - DOOM_STACK_GHOST_SCALE) * nextProgress;
  const ghostTwoScale = DOOM_STACK_BACK_SCALE + (DOOM_STACK_GHOST_SCALE - DOOM_STACK_BACK_SCALE) * nextProgress;
  const ghostOnePeek = DOOM_STACK_PEEK_PX * (1 - nextProgress);
  // O ghost 2 avanca um degrau: termina exatamente no slot de repouso do ghost 1.
  const ghostTwoPeek =
    DOOM_STACK_BACK_PEEK_PX - (DOOM_STACK_BACK_PEEK_PX - DOOM_STACK_PEEK_PX) * nextProgress;
  const previousScale = 0.94 + 0.06 * previousProgress;
  const previousPeek = DOOM_STACK_PEEK_PX * (1 - previousProgress);

  return {
    progress,
    current: {
      translateY: offset,
      scale: 1 - 0.02 * progress,
      opacity: 1 - 0.18 * progress,
    },
    nextGhost:
      input.ghostCount >= 1
        ? {
            translateY: stackOffset(height, ghostOneScale, ghostOnePeek),
            scale: ghostOneScale,
            opacity: 0.92 + 0.08 * nextProgress,
            contentOpacity: doomContentOpacity(nextProgress),
          }
        : null,
    nextGhostBack:
      input.ghostCount >= 2
        ? {
            translateY: stackOffset(height, ghostTwoScale, ghostTwoPeek),
            scale: ghostTwoScale,
            opacity: 0.62 + 0.3 * nextProgress,
            // Only one card comes forward per gesture: the one after it stays a silhouette.
            contentOpacity: 0,
          }
        : null,
    previous: input.hasPrevious
      ? {
          translateY: -stackOffset(height, previousScale, previousPeek),
          scale: previousScale,
          opacity: 0.9 + 0.1 * previousProgress,
          contentOpacity: doomContentOpacity(previousProgress),
        }
      : null,
  };
}
