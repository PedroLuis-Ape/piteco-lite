import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { getPerfSettings } from "@/lib/performanceSettings";
import {
  hasTitleOverflow,
  resolveTitlePresentation,
  type DesktopTitleBehavior,
  type MobileTitleBehavior,
  type MobileTitleLines,
} from "./scrollingTitleBehavior";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface ScrollingTitleProps {
  text: string;
  children?: ReactNode;
  className?: string;
  /** Mobile may wrap into one or two lines; hidden overflow stays readable on long press. */
  mobileBehavior?: MobileTitleBehavior;
  mobileLines?: MobileTitleLines;
  desktopBehavior?: DesktopTitleBehavior;
  desktopLines?: MobileTitleLines;
  /** Set false when this label is inside an already focusable row or button. */
  focusable?: boolean;
}

/**
 * Shared navigation label: measures real clipping, scrolls only while hovered
 * or keyboard-focused, and offers the full label in a delayed tooltip. Touch
 * users can long-press the clipped label to read it without activating its row.
 */
export function ScrollingTitle({
  text,
  children,
  className,
  mobileBehavior = "truncate",
  mobileLines = 1,
  desktopBehavior = "truncate",
  desktopLines = 1,
  focusable = true,
}: ScrollingTitleProps) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchTooltipTimerRef = useRef<number | null>(null);
  const touchTooltipUntilRef = useRef(0);
  const longPressActivatedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const [overflows, setOverflows] = useState(false);
  const [overflowDistance, setOverflowDistance] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const isMobile = useIsMobile();
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => getPerfSettings().reduceMotion);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const label = textRef.current;
    if (!container || !label) return;

    const nextOverflow = hasTitleOverflow({
      scrollWidth: label.scrollWidth,
      clientWidth: container.clientWidth,
      scrollHeight: label.scrollHeight,
      clientHeight: container.clientHeight,
    });
    const nextDistance = Math.max(0, label.scrollWidth - container.clientWidth);

    setOverflows((current) => current === nextOverflow ? current : nextOverflow);
    setOverflowDistance((current) => Math.abs(current - nextDistance) < 1 ? current : nextDistance);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setPrefersReducedMotion(media.matches || getPerfSettings().reduceMotion);
    syncPreference();
    if (media.addEventListener) media.addEventListener("change", syncPreference);
    else media.addListener(syncPreference);

    return () => {
      if (media.removeEventListener) media.removeEventListener("change", syncPreference);
      else media.removeListener(syncPreference);
    };
  }, []);

  useEffect(() => {
    measure();
    const container = containerRef.current;
    const label = textRef.current;
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(measure);
    if (container) observer.observe(container);
    if (label) observer.observe(label);
    let cancelled = false;
    if (document.fonts?.ready) void document.fonts.ready.then(() => { if (!cancelled) measure(); });
    return () => { cancelled = true; observer.disconnect(); };
  }, [measure, text, isMobile, mobileBehavior, mobileLines, desktopBehavior, desktopLines]);

  useEffect(() => () => {
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    if (touchTooltipTimerRef.current !== null) window.clearTimeout(touchTooltipTimerRef.current);
  }, []);

  const showTouchTooltip = useCallback(() => {
    touchTooltipUntilRef.current = Date.now() + 2400;
    setTooltipOpen(true);
    if (touchTooltipTimerRef.current !== null) window.clearTimeout(touchTooltipTimerRef.current);
    touchTooltipTimerRef.current = window.setTimeout(() => {
      touchTooltipUntilRef.current = 0;
      touchTooltipTimerRef.current = null;
      setTooltipOpen(false);
    }, 2400);
  }, []);

  const handleTooltipOpenChange = useCallback((open: boolean) => {
    if (!open && Date.now() < touchTooltipUntilRef.current) return;
    setTooltipOpen(open);
  }, []);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  }, []);

  const presentation = resolveTitlePresentation({
    isMobile,
    mobileBehavior,
    mobileLines,
    desktopBehavior,
    desktopLines,
    overflows,
    prefersReducedMotion,
    isHovered,
  });
  const shouldAnimate = presentation.animate && overflowDistance > 0;
  const durationSeconds = Math.min(18, Math.max(3, 2.2 + overflowDistance / 52));
  const textStyle: CSSProperties = {
    "--marquee-offset": `${-overflowDistance}px`,
    "--marquee-duration": `${durationSeconds}s`,
    animation: shouldAnimate ? "marquee-pause var(--marquee-duration) linear 1 both" : undefined,
    transition: shouldAnimate ? "none" : "transform 260ms ease-out",
  } as CSSProperties;

  const content = (
    <span
      ref={containerRef}
      data-mobile-behavior={mobileBehavior}
      data-overflowing={overflows ? "true" : "false"}
      data-animating={shouldAnimate ? "true" : "false"}
      data-wrap={presentation.wrap ? "true" : "false"}
      className={cn(
        "block min-w-0 overflow-hidden",
        presentation.wrap ? "whitespace-normal" : "whitespace-nowrap",
        presentation.wrap && (presentation.lines === 2 ? "line-clamp-2" : "line-clamp-1"),
        className,
      )}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setIsHovered(false);
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch" || !overflows) return;
        clearLongPressTimer();
        longPressActivatedRef.current = false;
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          longPressActivatedRef.current = true;
          suppressClickRef.current = true;
          showTouchTooltip();
        }, 450);
      }}
      onPointerUp={(event) => {
        if (event.pointerType !== "touch") return;
        clearLongPressTimer();
        if (longPressActivatedRef.current) {
          window.setTimeout(() => {
            suppressClickRef.current = false;
            longPressActivatedRef.current = false;
          }, 0);
        }
      }}
      onPointerCancel={(event) => {
        if (event.pointerType !== "touch") return;
        clearLongPressTimer();
        longPressActivatedRef.current = false;
        suppressClickRef.current = false;
        touchTooltipUntilRef.current = 0;
        setTooltipOpen(false);
      }}
      onContextMenu={(event) => {
        if (!longPressActivatedRef.current) return;
        event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      tabIndex={overflows && focusable ? 0 : undefined}
      role={overflows && focusable ? "group" : undefined}
      aria-label={overflows ? text : undefined}
    >
      <span
        ref={textRef}
        className={cn(
          "inline-block",
          shouldAnimate && "scrolling-title-marquee",
          presentation.wrap && "w-full break-words align-top",
          !shouldAnimate && !presentation.wrap && "truncate max-w-full",
        )}
        style={textStyle}
      >
        {children ?? text}
      </span>
    </span>
  );

  if (!presentation.showFullTextTooltip) return content;

  return (
    <Tooltip open={tooltipOpen} onOpenChange={handleTooltipOpenChange}>
      <TooltipTrigger asChild>{content}</TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="pointer-events-none max-h-[40vh] max-w-[min(24rem,calc(100vw-1rem))] overflow-y-auto whitespace-normal break-words [overflow-wrap:anywhere]"
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
