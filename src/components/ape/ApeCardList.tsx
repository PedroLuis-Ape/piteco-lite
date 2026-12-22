import { Play } from "lucide-react";
import { ScrollingTitle } from "@/components/ui/scrolling-title";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { prefetchListRouteChunks, prefetchStudyRouteChunks } from "@/lib/routeChunkPrefetch";
import { stickerToneFor } from "@/lib/stickerTone";

interface ApeCardListProps {
  title: string;
  referenceId?: string | null;
  subtitle?: string;
  cardCount?: number;
  language?: string;
  badge?: string;
  emoji?: string | null;
  onClick?: () => void;
  onPlayClick?: () => void;
  className?: string;
  /** Disable scroll reveal animation for performance in large lists */
  disableAnimation?: boolean;
  /** The list id: its colour band in the personal edition (src/lib/stickerTone.ts). */
  toneId?: string | null;
}

export function ApeCardList({
  title,
  referenceId,
  subtitle,
  cardCount,
  language,
  badge,
  emoji,
  onClick,
  onPlayClick,
  className,
  disableAnimation = false,
  toneId,
}: ApeCardListProps) {
  const revealRef = useScrollReveal<HTMLDivElement>({ disabled: disableAnimation });

  return (
    <div
      ref={disableAnimation ? undefined : revealRef}
      onClick={onClick}
      data-band={stickerToneFor(toneId ?? referenceId ?? title)}
      onPointerEnter={prefetchListRouteChunks}
      onFocus={prefetchListRouteChunks}
      onTouchStart={prefetchListRouteChunks}
      className={cn(
        "relative space-ui-list-card group card-3d ape-card-row rounded-2xl cursor-pointer select-none",
        "bg-card ape-interactive-card",
        "border border-border",
        "text-left shadow-sm",
        "md:hover:bg-primary/5",
        "active:scale-[0.98] active:shadow-sm active:translate-y-0",
        !disableAnimation && "scroll-reveal",
        disableAnimation && "opacity-100 translate-y-0",
        className,
      )}
    >
      {/* Two separate buttons, never one inside the other: a screen reader does not reach a button inside a button. */}
      <button
        type="button"
        aria-label={[title, cardCount !== undefined && `${cardCount} ${cardCount === 1 ? "card" : "cards"}`, badge].filter(Boolean).join(", ")}
        className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={(event) => {
          event.stopPropagation();
          onClick?.();
        }}
      />
      <div data-motion-icon="card" className="space-ui-card-icon relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-secondary/25 bg-secondary/20 shadow-sm transition-colors duration-200 group-hover:bg-secondary/30 sm:h-12 sm:w-12">
        <span aria-hidden className="text-xl leading-none transition-transform group-hover:scale-110 sm:text-2xl">
          {emoji?.trim() || "\u{1F3AE}"}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <ScrollingTitle
            text={title}
            className="ape-card-title min-w-0 flex-1"
            mobileBehavior="wrap"
            mobileLines={2}
            focusable={false}
          />
          {badge && (
            <Badge
              variant="secondary"
              title={badge}
              className="space-ui-card-badge hidden max-w-[9rem] shrink truncate text-xs 2xl:inline-flex"
            >
              {badge}
            </Badge>
          )}
        </div>
        {referenceId && <span className="mt-1 block truncate font-mono text-[11px] text-muted-foreground/80">{referenceId}</span>}
        {(subtitle || cardCount !== undefined || language || badge) && (
          <p className="mt-1 truncate text-[13px] text-muted-foreground">
            {[
              subtitle,
              cardCount !== undefined && `${cardCount} ${cardCount === 1 ? "card" : "cards"}`,
              language,
              badge,
            ].filter(Boolean).join(" • ")}
          </p>
        )}
      </div>

      {onPlayClick && (
        <Button
          variant="ghost"
          size="icon"
          className="space-ui-play-button relative z-10 h-9 w-9 shrink-0 rounded-xl hover:bg-primary/10 hover:text-primary sm:h-10 sm:w-10"
          onPointerEnter={prefetchStudyRouteChunks}
          onFocus={prefetchStudyRouteChunks}
          onTouchStart={prefetchStudyRouteChunks}
          onClick={(event) => {
            event.stopPropagation();
            onPlayClick();
          }}
          aria-label={`Estudar ${title}`}
        >
          <Play className="h-4 w-4 fill-current" />
        </Button>
      )}
    </div>
  );
}
