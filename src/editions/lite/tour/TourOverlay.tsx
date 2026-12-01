/**
 * The look of a tour: a dimmed backdrop with a cut-out around the real element, and a speech bubble next to it.
 *
 * The overlay measures the target on every frame (cheap: one getBoundingClientRect) so the bubble follows scrolling,
 * resizing, the app zoom, rotation and any layout shift, and never leaves the viewport (see placement.ts).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { docsUrl, openDocs } from "./docs";
import { resolveTarget } from "./dom";
import { classifyTourKey } from "./keyboard";
import { TOUR_HIGHLIGHT_PAD, bubbleWidth, computePlacement, padBox, type Box, type Placement } from "./placement";
import type { TourStep } from "./types";

export interface TourOverlayProps {
  step: TourStep;
  tourTitle: string;
  /** Docs page for this step (the step's own, else the tour's). */
  docs?: string;
  stepIndex: number;
  stepCount: number;
  onPrev: () => void;
  onNext: () => void;
  /** Escape, a tap on the dimmed area, or "Pular tutorial". */
  onSkip: () => void;
  /** "Não mostrar novamente": ends the tour and turns every automatic tour off. */
  onNever: () => void;
  /** The target stayed missing for a while: the provider moves on or ends the tour. */
  onTargetLost: () => void;
}

const LOST_AFTER_MS = 1500;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

function viewportSize(): { width: number; height: number } {
  const root = document.documentElement;
  return { width: root.clientWidth || window.innerWidth, height: window.innerHeight || root.clientHeight };
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && !["button", "checkbox", "radio", "submit"].includes((target as HTMLInputElement).type));
}

function modalDialogOpen(bubble: Element | null): boolean {
  return Array.from(document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')).some((dialog) => !bubble?.contains(dialog));
}

const ARROW_CLASS: Record<string, string> = {
  bottom: "-top-[7px] border-l border-t",
  top: "-bottom-[7px] border-b border-r",
  right: "-left-[7px] border-b border-l",
  left: "-right-[7px] border-r border-t",
};

export function TourOverlay({ step, tourTitle, docs, stepIndex, stepCount, onPrev, onNext, onSkip, onNever, onTargetLost }: TourOverlayProps) {
  const titleId = useId();
  const bodyId = useId();
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const elementRef = useRef<Element | null>(null);
  const lostSince = useRef<number | null>(null);
  const [target, setTarget] = useState<Box | null>(null);
  const [viewport, setViewport] = useState(viewportSize);
  const [bubbleHeight, setBubbleHeight] = useState(0);
  const [docsFailed, setDocsFailed] = useState(false);
  const onLost = useRef(onTargetLost);
  onLost.current = onTargetLost;

  const hasTarget = step.target !== undefined;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === stepCount - 1;

  // Each step: forget the previous element and the previous link problem, bring the target into view.
  useEffect(() => {
    setDocsFailed(false);
    lostSince.current = null;
    elementRef.current = resolveTarget(step.target);
    const element = elementRef.current;
    if (element) {
      try {
        element.scrollIntoView({ block: "center", inline: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      } catch {
        element.scrollIntoView();
      }
    }
  }, [step]);

  // Follow the target and the viewport on every frame.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      let element = elementRef.current;
      if (hasTarget && (!element || !element.isConnected || !resolveTarget(() => element))) {
        element = resolveTarget(step.target);
        elementRef.current = element;
      }
      if (hasTarget && !element) {
        lostSince.current ??= performance.now();
        if (performance.now() - lostSince.current > LOST_AFTER_MS) {
          lostSince.current = null;
          onLost.current();
        }
        setTarget((previous) => (previous === null ? previous : null));
      } else {
        lostSince.current = null;
        const next = element ? boxOf(element) : null;
        setTarget((previous) => (sameBox(previous, next) ? previous : next));
      }
      const size = viewportSize();
      setViewport((previous) => (previous.width === size.width && previous.height === size.height ? previous : size));
      const height = bubbleRef.current?.getBoundingClientRect().height ?? 0;
      setBubbleHeight((previous) => (Math.abs(previous - height) < 0.5 ? previous : height));
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [hasTarget, step]);

  // Keys: the tour handles Escape and the arrows; every other key stays away from the screen behind (the study
  // screen has letter and space shortcuts). Capture phase on window: this runs before any of them.
  const handlers = useRef({ onPrev, onNext, onSkip });
  handlers.current = { onPrev, onNext, onSkip };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const bubble = bubbleRef.current;
      const action = classifyTourKey({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        inBubble: !!bubble && event.target instanceof Node && bubble.contains(event.target),
        editable: isEditable(event.target),
        modalBehind: modalDialogOpen(bubble),
      });
      if (action === "pass") return;
      event.stopPropagation();
      if (action === "allow") return;
      event.stopImmediatePropagation();
      if (event.type !== "keydown") {
        if (action !== "swallow") event.preventDefault();
        return;
      }
      event.preventDefault();
      if (action === "close") handlers.current.onSkip();
      else if (action === "next") handlers.current.onNext();
      else if (action === "prev") handlers.current.onPrev();
      else if (action === "trap" && bubble) {
        const focusable = Array.from(bubble.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])"));
        if (focusable.length === 0) return;
        const index = focusable.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (index <= 0 ? focusable.length - 1 : index - 1) : (index === -1 || index === focusable.length - 1 ? 0 : index + 1);
        focusable[next].focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("keypress", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("keypress", onKey, true);
    };
  }, []);

  // Focus: into the bubble on each step once it is drawn (unless a dialog of the screen owns focus), restored when
  // the tour ends.
  const focusedStep = useRef<TourStep | null>(null);
  const measured = bubbleHeight > 0;
  useEffect(() => {
    if (!measured || focusedStep.current === step) return;
    focusedStep.current = step;
    if (modalDialogOpen(bubbleRef.current)) return;
    nextRef.current?.focus({ preventScroll: true });
  }, [step, measured]);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  const placement: Placement = computePlacement({
    target: hasTarget ? target : null,
    bubble: { width: bubbleWidth(viewport.width), height: bubbleHeight },
    viewport,
    preferred: step.placement ?? "bottom",
  });
  const hole = hasTarget && target ? padBox(target, TOUR_HIGHLIGHT_PAD) : null;
  const arrowClass = placement.arrow !== null ? ARROW_CLASS[placement.side] : undefined;
  const arrowStyle = placement.arrow === null ? undefined : placement.side === "top" || placement.side === "bottom"
    ? { left: placement.arrow - 6 }
    : { top: placement.arrow - 6 };

  const stop = useCallback((event: { stopPropagation: () => void }) => event.stopPropagation(), []);
  const docsPath = step.docs ?? docs;

  const openGuide = async () => {
    if (!docsPath) return;
    setDocsFailed(!(await openDocs(docsPath)));
  };

  return createPortal(
    <div data-tour-root="" className="pointer-events-auto [--tour-scrim:var(--foreground)] [--tour-alpha:0.55] dark:[--tour-scrim:var(--background)] dark:[--tour-alpha:0.8]" style={{ pointerEvents: "auto" }}>
      {/* The dimmed area: a tap here closes the tour. Pointer events stop here so a dialog behind never sees them. */}
      <div
        aria-hidden="true"
        data-tour-backdrop=""
        className="fixed inset-0 z-[2147483000]"
        style={hole ? undefined : { background: "hsl(var(--tour-scrim) / var(--tour-alpha))" }}
        onPointerDown={stop}
        onMouseDown={stop}
        onClick={(event) => {
          event.stopPropagation();
          onSkip();
        }}
      />
      {hole && (
        <div
          aria-hidden="true"
          data-tour-spotlight=""
          className="pointer-events-none fixed z-[2147483000] rounded-[10px] outline outline-2 outline-offset-0 outline-primary"
          // Inline on purpose: calm-ui.css removes every class-based "shadow-*" in the Lite.
          style={{ left: hole.left, top: hole.top, width: hole.width, height: hole.height, boxShadow: "0 0 0 100vmax hsl(var(--tour-scrim) / var(--tour-alpha))" }}
        />
      )}
      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-tour-bubble=""
        data-side={placement.side}
        className="fixed z-[2147483001] rounded-[14px] border border-border bg-card text-card-foreground motion-safe:animate-in motion-safe:fade-in-0"
        style={{ left: placement.left, top: placement.top, width: placement.width, visibility: measured ? "visible" : "hidden", boxShadow: "0 12px 32px -10px hsl(var(--foreground) / 0.45)" }}
        onPointerDown={stop}
        onMouseDown={stop}
        onClick={stop}
      >
        {arrowClass && <span aria-hidden="true" className={cn("absolute h-3 w-3 rotate-45 border-border bg-card", arrowClass)} style={arrowStyle} />}
        <div className="flex max-h-[calc(100dvh-24px)] flex-col gap-3 overflow-y-auto overscroll-contain p-4">
          <div className="space-y-1.5" aria-live="polite">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tourTitle}</p>
            <h2 id={titleId} className="text-base font-bold leading-snug">{step.title}</h2>
            <p id={bodyId} className="break-words text-sm leading-relaxed text-muted-foreground">{step.body}</p>
          </div>

          {docsPath && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => void openGuide()}
                className="min-h-11 rounded-md text-left text-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Ver instruções completas
              </button>
              {docsFailed && (
                <p className="break-all text-xs text-muted-foreground" role="status">
                  Não foi possível abrir o navegador. Endereço: <span className="select-all">{docsUrl(docsPath)}</span>
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium tabular-nums text-muted-foreground" aria-label={`Passo ${stepIndex + 1} de ${stepCount}`}>
              {stepIndex + 1} de {stepCount}
            </p>
            <div className="flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: Math.min(stepCount, 8) }, (_, dot) => (
                <span key={dot} className={cn("h-1.5 w-1.5 rounded-full", dot === Math.min(stepIndex, 7) ? "bg-primary" : "bg-muted-foreground/30")} />
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11 w-auto flex-1 sm:w-auto" onClick={onPrev} disabled={isFirst}>
              Anterior
            </Button>
            <Button ref={nextRef} type="button" className="min-h-11 w-auto flex-1 sm:w-auto" onClick={onNext}>
              {isLast ? "Concluir" : "Próximo"}
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="min-h-11 w-auto flex-1 px-2 text-xs text-muted-foreground sm:w-auto" onClick={onSkip}>
              Pular tutorial
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 w-auto flex-1 px-2 text-xs text-muted-foreground sm:w-auto" onClick={onNever}>
              Não mostrar novamente
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
