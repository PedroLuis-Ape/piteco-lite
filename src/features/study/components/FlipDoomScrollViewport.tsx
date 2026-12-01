import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { currentMotionTier } from "@/lib/motionTier";
import {
  DOOM_AXIS_SLOPE_RATIO,
  DOOM_MINIMAL_SETTLE_MS,
  DOOM_STACK_SETTLE_MS,
  computeFlipDoomStackFrame,
  isFlipDoomTerminalNextGesture,
  resolveFlipDoomGesture,
} from "@/features/study/lib/flipDoomStack";
import { isGlossaryDismissGuardActive } from "@/features/study/lib/glossaryDismissGuard";

interface FlipDoomScrollViewportProps {
  enabled: boolean;
  cardKey: string;
  current: ReactNode;
  previous?: ReactNode;
  /** What the next card looks like, coming forward from behind. Without it, an empty card surface. */
  next?: ReactNode;
  ghostCount?: number;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  onReachEnd?: () => void;
  className?: string;
}

type DragAxis = "vertical" | "horizontal" | null;

/**
 * Gesto reconhecido cedo: 4px de movimento ja decidem o eixo, e um gesto
 * levemente diagonal conta como vertical (polegar humano nao sobe reto).
 */
const AXIS_LOCK_PX = 4;
const COMMIT_FALLBACK_MS = 320;
const GHOST_SURFACE_CLASS =
  "pointer-events-none absolute left-0 right-0 origin-top rounded-lg border border-border bg-gradient-to-b from-card via-card/95 to-muted/80 shadow-[0_20px_40px_-22px_rgba(0,0,0,0.95)]";
/** The silhouette of a card waiting behind: its surface, border and shadow, never its content. */
const GHOST_FACE_CLASS =
  "absolute inset-0 rounded-lg border border-border bg-gradient-to-b from-card via-card/95 to-muted/80 shadow-[0_20px_40px_-22px_rgba(0,0,0,0.95)]";
/** Blur estatico na silhueta: profundidade sem pagar `filter` em cada frame. O conteudo nunca e borrado. */
const GHOST_ONE_STATIC_STYLE = { filter: "blur(1px)" } as const;
const GHOST_TWO_STATIC_STYLE = { filter: "blur(2px)" } as const;

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[role='dialog'], [data-radix-popper-content-wrapper]")) return true;
  if (target.closest('[data-doom-scroll-drag-through="true"]')) return false;
  if (
    target.closest(
      "button, a, input, textarea, select, [role='button'], [role='menuitem'], [role='slider'], [role='switch'], [contenteditable='true'], [data-no-doom-scroll='true']",
    )
  ) {
    return true;
  }

  const scrollViewport = target.closest<HTMLElement>("[data-radix-scroll-area-viewport]");
  return Boolean(scrollViewport && scrollViewport.scrollHeight > scrollViewport.clientHeight + 2);
}

function isOverlayOpen(): boolean {
  if (typeof document === "undefined") return false;
  // Enquanto o Glossario esta consumindo a propria interacao de dismiss, o
  // gesto pertence a ele — nao ao Doom Scroll.
  if (isGlossaryDismissGuardActive(document)) return true;
  return Boolean(
    document.querySelector(
      '[role="dialog"][data-state="open"], [data-glossary-sheet="true"][data-state="open"], [data-glossary-popover="true"][data-state="open"], [data-word-selection-bar="true"]',
    ),
  );
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The system setting stops the slide; Leve shortens it; Alto and Equilibrado keep the full settle. */
function settleDuration(): number {
  if (prefersReducedMotion()) return 0;
  return currentMotionTier() === "minimal" ? DOOM_MINIMAL_SETTLE_MS : DOOM_STACK_SETTLE_MS;
}

export function FlipDoomScrollViewport({
  enabled,
  cardKey,
  current,
  previous,
  next,
  ghostCount = 2,
  canGoPrevious = true,
  canGoNext = true,
  onPrevious,
  onNext,
  onReachEnd,
  className,
}: FlipDoomScrollViewportProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  /** No do flashcard: so ele se move; 1x, Play e ferramentas ficam fixos. */
  const cardRef = useRef<HTMLElement | null>(null);
  const cardBoxRef = useRef({ top: 0, height: 1 });
  const surfaceRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<HTMLDivElement>(null);
  const ghostOneRef = useRef<HTMLDivElement>(null);
  const ghostTwoRef = useRef<HTMLDivElement>(null);
  /** The content of the cards that can come forward, shown only as they reach the front. */
  const nextContentRef = useRef<HTMLDivElement>(null);
  const previousContentRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const stageHeightRef = useRef(1);
  const startRef = useRef<{
    x: number;
    y: number;
    at: number;
    pointerId: number;
    baseOffset: number;
    source: "touch" | "pointer";
  } | null>(null);
  const axisRef = useRef<DragAxis>(null);
  const animationRef = useRef<number | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const commitTimerRef = useRef<number | null>(null);
  const consumedClickRef = useRef(false);
  const isDraggingRef = useRef(false);
  const pendingMeasureRef = useRef(false);

  const ghostConfigRef = useRef({ ghostCount, hasPrevious: Boolean(previous) });
  ghostConfigRef.current = {
    ghostCount: canGoNext ? ghostCount : 0,
    hasPrevious: canGoPrevious && Boolean(previous),
  };
  const callbacksRef = useRef({ canGoNext, canGoPrevious, onNext, onPrevious, onReachEnd });
  callbacksRef.current = { canGoNext, canGoPrevious, onNext, onPrevious, onReachEnd };

  const cancelAnimation = () => {
    if (animationRef.current === null) return;
    window.cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
  };

  const cancelDragFrame = () => {
    if (dragFrameRef.current === null) return;
    window.cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = null;
  };

  const clearCommitTimer = () => {
    if (commitTimerRef.current === null) return;
    window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = null;
  };

  /** Escreve o frame da pilha direto no DOM. Transform/opacity apenas. */
  const paint = (offset: number) => {
    const frame = computeFlipDoomStackFrame({
      offsetY: offset,
      stageHeight: stageHeightRef.current,
      ghostCount: ghostConfigRef.current.ghostCount,
      hasPrevious: ghostConfigRef.current.hasPrevious,
    });
    const currentNode = cardRef.current ?? currentRef.current;
    if (currentNode) {
      currentNode.style.transform = "translate3d(0, " + frame.current.translateY + "px, 0) scale(" + frame.current.scale + ")";
      currentNode.style.opacity = String(frame.current.opacity);
    }
    const ghostOne = ghostOneRef.current;
    if (ghostOne && frame.nextGhost) {
      ghostOne.style.transform = "translate3d(0, " + frame.nextGhost.translateY + "px, 0) scale(" + frame.nextGhost.scale + ")";
      ghostOne.style.opacity = String(frame.nextGhost.opacity);
    }
    const nextContent = nextContentRef.current;
    if (nextContent && frame.nextGhost) nextContent.style.opacity = String(frame.nextGhost.contentOpacity ?? 0);
    const ghostTwo = ghostTwoRef.current;
    if (ghostTwo && frame.nextGhostBack) {
      ghostTwo.style.transform = "translate3d(0, " + frame.nextGhostBack.translateY + "px, 0) scale(" + frame.nextGhostBack.scale + ")";
      ghostTwo.style.opacity = String(frame.nextGhostBack.opacity);
    }
    const previousNode = previousRef.current;
    if (previousNode && frame.previous) {
      previousNode.style.transform = "translate3d(0, " + frame.previous.translateY + "px, 0) scale(" + frame.previous.scale + ")";
      previousNode.style.opacity = String(frame.previous.opacity);
    }
    const previousContent = previousContentRef.current;
    if (previousContent && frame.previous) previousContent.style.opacity = String(frame.previous.contentOpacity ?? 0);
    return frame;
  };

  /** Ancora as camadas na caixa do card (nao na caixa da view inteira). */
  const applyLayerBox = () => {
    const box = cardBoxRef.current;
    const top = box.top + "px";
    const height = box.height + "px";
    for (const node of [previousRef.current, ghostOneRef.current, ghostTwoRef.current]) {
      if (!node) continue;
      node.style.top = top;
      node.style.height = height;
    }
  };

  /**
   * Mede a caixa do FLASHCARD e ancora a pilha nela. E o que mantem os
   * controles (1x, Play, ferramentas) parados enquanto so o card se move.
   */
  const measureStage = () => {
    const stage = stageRef.current;
    if (!stage) return;
    const card = stage.querySelector<HTMLElement>('[data-doom-card="true"]');
    cardRef.current = card;
    const stageRect = stage.getBoundingClientRect();
    const target = card ?? stage;
    const rect = target.getBoundingClientRect();
    const height = rect.height > 0 ? rect.height : stageRect.height;
    cardBoxRef.current = {
      top: Math.max(0, rect.top - stageRect.top),
      height: Math.max(1, height),
    };
    stageHeightRef.current = cardBoxRef.current.height;
    applyLayerBox();
  };

  /** Medicao adiada: nunca trocar a geometria no meio de um swipe. */
  const requestMeasure = () => {
    if (isDraggingRef.current) {
      pendingMeasureRef.current = true;
      return;
    }
    measureStage();
    paint(offsetRef.current);
  };

  const animateTo = (target: number, onComplete?: () => void) => {
    cancelAnimation();
    cancelDragFrame();
    const from = offsetRef.current;
    const duration = settleDuration();
    if (duration === 0 || Math.abs(target - from) < 0.5) {
      offsetRef.current = target;
      paint(target);
      onComplete?.();
      return;
    }
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      // Quintic ease-out: a firm push that settles softly, without overshoot (an overshoot would show the card behind).
      const eased = 1 - Math.pow(1 - progress, 5);
      const value = from + (target - from) * eased;
      offsetRef.current = value;
      paint(value);
      if (progress < 1) {
        animationRef.current = window.requestAnimationFrame(step);
        return;
      }
      animationRef.current = null;
      onComplete?.();
    };
    animationRef.current = window.requestAnimationFrame(step);
  };

  /**
   * Decide o eixo com tolerancia humana: um gesto levemente diagonal conta
   * como vertical, mas um gesto claramente horizontal nunca ativa o Doom.
   */
  const decideAxis = (dx: number, dy: number): DragAxis | null => {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < AXIS_LOCK_PX) return null;
    return absY >= absX * DOOM_AXIS_SLOPE_RATIO ? "vertical" : "horizontal";
  };

  const lockVertical = (pointerId?: number) => {
    axisRef.current = "vertical";
    isDraggingRef.current = true;
    const surface = surfaceRef.current;
    if (!surface || pointerId === undefined) return;
    try {
      surface.setPointerCapture(pointerId);
    } catch {
      // Pointer capture e otimizacao; o gesto segue sem ela.
    }
  };

  const applyDragPoint = () => {
    const start = startRef.current;
    const point = pendingPointRef.current;
    if (!start || !point) return;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (axisRef.current === null) {
      const axis = decideAxis(dx, dy);
      if (axis === "vertical") lockVertical(start.pointerId);
      else if (axis === "horizontal") axisRef.current = "horizontal";
    }
    if (axisRef.current !== "vertical") return;

    consumedClickRef.current = true;
    const height = stageHeightRef.current;
    const raw = start.baseOffset + dy;
    const clamped = Math.max(-height, Math.min(height, raw));
    const allowed = raw < 0
      ? (callbacksRef.current.canGoNext || Boolean(callbacksRef.current.onReachEnd))
      : callbacksRef.current.canGoPrevious;
    const value = allowed ? clamped : clamped * 0.2;
    offsetRef.current = value;
    paint(value);
  };

  const scheduleDragFrame = () => {
    if (dragFrameRef.current !== null) return;
    dragFrameRef.current = window.requestAnimationFrame(() => {
      dragFrameRef.current = null;
      applyDragPoint();
    });
  };

  const canStartGesture = (target: EventTarget | null) => {
    if (!enabled) return false;
    if (startRef.current) return false;
    if (isOverlayOpen() || isInteractiveTarget(target)) return false;
    return true;
  };

  const beginGesture = (input: {
    x: number;
    y: number;
    pointerId: number;
    source: "touch" | "pointer";
  }) => {
    // Se a navegacao anterior ainda esta concluindo, o gesto novo espera o
    // fim da animacao em vez de "agarrar" a pilha no meio do caminho.
    if (animationRef.current !== null) return false;
    cancelAnimation();
    cancelDragFrame();
    clearCommitTimer();
    measureStage();
    // Gesto sempre comeca do repouso: nenhum offset residual de um swipe
    // interrompido pode contaminar o proximo.
    offsetRef.current = 0;
    paint(0);
    startRef.current = {
      x: input.x,
      y: input.y,
      at: Date.now(),
      pointerId: input.pointerId,
      baseOffset: offsetRef.current,
      source: input.source,
    };
    pendingPointRef.current = { x: input.x, y: input.y };
    axisRef.current = null;
    consumedClickRef.current = false;
    isDraggingRef.current = false;
    return true;
  };

  const abortGesture = () => {
    startRef.current = null;
    axisRef.current = null;
    pendingPointRef.current = null;
    cancelDragFrame();
    isDraggingRef.current = false;
    if (pendingMeasureRef.current) {
      pendingMeasureRef.current = false;
      measureStage();
    }
    if (enabled) animateTo(0);
  };

  /** Resolve a navegacao do gesto (usado pelo toque e pelo ponteiro). */
  const commitGesture = (
    start: NonNullable<typeof startRef.current>,
    finalPoint?: { x: number; y: number },
  ) => {
    // Aplica a ULTIMA posicao do dedo antes de decidir: o frame pode nao ter
    // pintado ainda, e decidir pelo offset pintado fazia o swipe "nao pegar".
    if (finalPoint) pendingPointRef.current = finalPoint;
    applyDragPoint();
    const endPoint = pendingPointRef.current;
    const axis = axisRef.current;
    const callbacks = callbacksRef.current;
    startRef.current = null;
    axisRef.current = null;
    pendingPointRef.current = null;
    cancelDragFrame();
    isDraggingRef.current = false;
    if (pendingMeasureRef.current) {
      pendingMeasureRef.current = false;
      measureStage();
    }
    if (!enabled || axis !== "vertical") {
      if (axis === "vertical") animateTo(0);
      return;
    }

    const height = stageHeightRef.current;
    const dy = endPoint ? endPoint.y - start.y : offsetRef.current - start.baseOffset;
    const gestureInput = {
      dy,
      elapsedMs: Date.now() - start.at,
      viewportHeight: height,
      canGoNext: callbacks.canGoNext,
      canGoPrevious: callbacks.canGoPrevious,
    };
    const action = resolveFlipDoomGesture(gestureInput);

    if (!action) {
      if (
        callbacks.onReachEnd
        && isFlipDoomTerminalNextGesture(gestureInput)
      ) {
        animateTo(-height, () => callbacks.onReachEnd?.());
        return;
      }
      animateTo(0);
      return;
    }

    animateTo(action === "next" ? -height : height, () => {
      if (action === "next") callbacks.onNext?.();
      else callbacks.onPrevious?.();
      clearCommitTimer();
      commitTimerRef.current = window.setTimeout(() => {
        commitTimerRef.current = null;
        // Se o Study nao trocou de card (engine bloqueou a navegacao), a
        // superficie volta sozinha para o repouso.
        animateTo(0);
      }, COMMIT_FALLBACK_MS);
    });
  };

  const handlePointerDown = (event: globalThis.PointerEvent) => {
    // O toque tem caminho proprio (touch events), que consegue cancelar a
    // rolagem do browser; aqui ficam mouse e caneta.
    if (event.pointerType === "touch") return;
    if (!event.isPrimary || event.button > 0) return;
    if (!canStartGesture(event.target)) return;
    if (!beginGesture({
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      source: "pointer",
    })) return;
  };

  const handlePointerMove = (event: globalThis.PointerEvent) => {
    const start = startRef.current;
    if (!start || start.source !== "pointer" || event.pointerId !== start.pointerId) return;
    if (isOverlayOpen()) {
      abortGesture();
      return;
    }
    // Um unico paint por frame, sempre com a posicao mais recente.
    pendingPointRef.current = { x: event.clientX, y: event.clientY };
    scheduleDragFrame();
  };

  const finishGesture = (event: globalThis.PointerEvent) => {
    const start = startRef.current;
    if (!start || start.source !== "pointer" || event.pointerId !== start.pointerId) return;
    const surface = surfaceRef.current;
    if (surface && surface.hasPointerCapture(event.pointerId)) {
      try {
        surface.releasePointerCapture(event.pointerId);
      } catch {
        // Ignora falha de release: o gesto ja terminou.
      }
    }
    commitGesture(start, { x: event.clientX, y: event.clientY });
  };

  const handlePointerCancel = (event: globalThis.PointerEvent) => {
    const start = startRef.current;
    if (!start || start.source !== "pointer" || event.pointerId !== start.pointerId) return;
    abortGesture();
  };

  const handleTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    // A new finger on the screen means the last touch ended, even when its touchend never reached the document: a
    // touchend is lost when the element under the finger is removed (a long press turns the card words into marks).
    // Left open, that old gesture measured the next tap ("Salvar palavra", at the bottom) from the word above, as a
    // long drag down, and went back one card.
    if (startRef.current?.source === "touch") abortGesture();
    if (!canStartGesture(event.target)) return;
    beginGesture({ x: touch.clientX, y: touch.clientY, pointerId: -1, source: "touch" });
  };

  const handleTouchMove = (event: TouchEvent) => {
    const start = startRef.current;
    const touch = event.touches[0];
    if (!start || start.source !== "touch" || !touch) return;
    // Picking words (long press) or any sheet opened mid-gesture owns the touch: no card swipe.
    if (isOverlayOpen()) {
      abortGesture();
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (axisRef.current === null) {
      const axis = decideAxis(dx, dy);
      if (axis === "horizontal") axisRef.current = "horizontal";
      else if (axis === "vertical") lockVertical();
    }
    if (axisRef.current !== "vertical") return;

    // Non-passive + preventDefault no MESMO evento que reconhece o gesto:
    // sem isso o browser assume a rolagem vertical e mata o swipe.
    if (event.cancelable) event.preventDefault();
    pendingPointRef.current = { x: touch.clientX, y: touch.clientY };
    scheduleDragFrame();
  };

  const handleTouchEnd = (event: TouchEvent) => {
    const start = startRef.current;
    if (!start || start.source !== "touch") return;
    const touch = event.changedTouches[0];
    commitGesture(
      start,
      touch ? { x: touch.clientX, y: touch.clientY } : undefined,
    );
  };

  const handleTouchCancel = () => {
    const start = startRef.current;
    if (!start || start.source !== "touch") return;
    abortGesture();
  };

  /**
   * SUPERFICIE DE GESTO DE TELA INTEIRA.
   *
   * Os listeners vivem no document (capture), nao no retangulo do card: o
   * polegar pode comecar o swipe em qualquer area neutra do Study mobile.
   * Botoes, inputs, sheets e dialogs continuam donos da propria interacao
   * porque o pointerdown neles nunca inicia o gesto.
   */
  useEffect(() => {
    if (!enabled) return undefined;
    const handleClickCapture = (event: MouseEvent) => {
      if (!consumedClickRef.current) return;
      consumedClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("pointermove", handlePointerMove, true);
    document.addEventListener("pointerup", finishGesture, true);
    document.addEventListener("pointercancel", handlePointerCancel, true);
    // Toque: passive false no move para poder cancelar a rolagem do browser.
    document.addEventListener("touchstart", handleTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", handleTouchMove, { capture: true, passive: false });
    document.addEventListener("touchend", handleTouchEnd, { capture: true, passive: true });
    document.addEventListener("touchcancel", handleTouchCancel, { capture: true, passive: true });
    document.addEventListener("click", handleClickCapture, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerup", finishGesture, true);
      document.removeEventListener("pointercancel", handlePointerCancel, true);
      document.removeEventListener("touchstart", handleTouchStart, true);
      document.removeEventListener("touchmove", handleTouchMove, true);
      document.removeEventListener("touchend", handleTouchEnd, true);
      document.removeEventListener("touchcancel", handleTouchCancel, true);
      document.removeEventListener("click", handleClickCapture, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Handoff sem trava: quando o card muda, a pilha volta a identidade no
  // mesmo commit que renderiza o novo card, antes do browser pintar.
  useLayoutEffect(() => {
    cancelAnimation();
    cancelDragFrame();
    clearCommitTimer();
    offsetRef.current = 0;
    startRef.current = null;
    axisRef.current = null;
    pendingPointRef.current = null;
    isDraggingRef.current = false;
    pendingMeasureRef.current = false;
    consumedClickRef.current = false;
    measureStage();
    paint(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey, enabled]);

  // Nothing behind the current card can take focus or be reached by a screen reader.
  useEffect(() => {
    for (const node of [previousRef.current, ghostOneRef.current, ghostTwoRef.current]) node?.setAttribute("inert", "");
  });

  useEffect(() => () => {
    cancelAnimation();
    cancelDragFrame();
    clearCommitTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const handleResize = () => requestMeasure();
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    // O card real entra depois do lazy load e pode mudar de altura ao revelar
    // o verso; medir so no mount deixava a pilha com geometria desatualizada.
    let observer: ResizeObserver | null = null;
    const node = stageRef.current;
    if (node && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(handleResize);
      observer.observe(node);
    }
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  if (!enabled) return <>{current}</>;

  const showGhosts = canGoNext && ghostCount > 0;

  return (
    <div
      ref={surfaceRef}
      className={cn("relative w-full overflow-hidden overscroll-contain", className)}
      // Doom Scroll detem o gesto vertical por completo. Com pan-x o
      // compositor ainda conseguia iniciar a rolagem da pagina em parte das
      // tentativas, o touchmove deixava de ser cancelavel e o gesto morria.
      style={{ touchAction: "none" }}
      data-flip-doom-scroll="true"
      data-doom-scroll-enabled="true"
      data-doom-scroll-surface="true"
      data-doom-gesture-surface="fullscreen"
    >
      <div ref={stageRef} className="relative w-full">
        {/* The cards behind are silhouettes: hidden from screen readers and from focus (inert), and their content is
            transparent until the card reaches the front. */}
        {canGoPrevious && (
          <div
            ref={previousRef}
            aria-hidden="true"
            data-doom-previous="true"
            className="pointer-events-none absolute left-0 right-0 z-0 origin-top"
            style={{ willChange: "transform, opacity" }}
          >
            <div className={GHOST_FACE_CLASS} style={GHOST_ONE_STATIC_STYLE} />
            <div ref={previousContentRef} data-doom-content="previous" className="absolute inset-0" style={{ opacity: 0 }}>
              {previous}
            </div>
          </div>
        )}

        {showGhosts && ghostCount >= 2 && (
          <div
            ref={ghostTwoRef}
            aria-hidden="true"
            data-doom-ghost="2"
            className={cn(GHOST_SURFACE_CLASS, "z-0")}
            style={{ ...GHOST_TWO_STATIC_STYLE, willChange: "transform, opacity" }}
          />
        )}

        {showGhosts && (
          <div
            ref={ghostOneRef}
            aria-hidden="true"
            data-doom-ghost="1"
            className="pointer-events-none absolute left-0 right-0 z-0 origin-top"
            style={{ willChange: "transform, opacity" }}
          >
            <div className={GHOST_FACE_CLASS} style={GHOST_ONE_STATIC_STYLE} />
            {next ? (
              <div ref={nextContentRef} data-doom-content="next" className="absolute inset-0" style={{ opacity: 0 }}>
                {next}
              </div>
            ) : null}
          </div>
        )}

        <div ref={currentRef} className="relative z-10 will-change-transform">
          {current}
        </div>
      </div>
    </div>
  );
}
