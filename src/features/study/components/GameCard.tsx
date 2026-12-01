import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The parts every study game shares, so the games look like one app on Windows and on a phone: the prompt card
 * with a header row (what it is on the left, the tools on the right, never on top of the text), the one line saying
 * what to do, and the answers as big lettered cards.
 */

/** The background of every prompt card. */
export const GAME_PROMPT_CARD_CLASS = "rounded-2xl bg-gradient-to-br from-card to-primary/10";

/** The row at the top of a prompt card. It wraps on a narrow phone instead of letting the parts overlap. */
export function GameCardHeader({ badge, actions, className }: { badge?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", className)} data-game-card-header="true">
      <div className="min-w-0">{badge}</div>
      {actions ? <div className="ml-auto flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>{actions}</div> : null}
    </div>
  );
}

type BadgeTone = "primary" | "amber" | "muted";

const BADGE_TONES: Record<BadgeTone, string> = {
  primary: "bg-primary/15 text-primary",
  amber: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  muted: "bg-muted text-muted-foreground",
};

/** What the card holds: the language of the prompt, or the kind of exercise. */
export function GameBadge({ children, tone = "primary" }: { children: ReactNode; tone?: BadgeTone }) {
  return <span className={cn("inline-flex max-w-full items-center truncate rounded-full px-3 py-1 text-sm font-semibold", BADGE_TONES[tone])}>{children}</span>;
}

/** The one line that says what to do: small on a phone, never in capitals. */
export function GameTask({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-pretty break-words text-xs text-muted-foreground sm:text-sm", className)} data-exercise-task="true">{children}</p>;
}

export const GAME_OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * Short answers sit two by two, on a phone too; long ones take the whole width on every screen, so a sentence is
 * never broken into two lines just to fit a column.
 */
export function gameOptionsGridClass(options: readonly string[]): string {
  // Two by two only when every answer fits half a phone without breaking a word in the middle ("passeng-er").
  const longest = Math.max(0, ...options.map((option) => option.length));
  const columns = longest <= 8 ? "grid-cols-2" : longest <= 14 ? "grid-cols-1 min-[440px]:grid-cols-2" : "grid-cols-1";
  return cn("grid gap-2.5 sm:gap-3", columns);
}

export type GameOptionState = "idle" | "right" | "wrong" | "dim";

/** One answer as a big lettered card, coloured after the answer. */
export function GameOptionCard({ letter, children, state, onClick, className, textClassName }: { letter: string; children: ReactNode; state: GameOptionState; onClick: () => void; className?: string; textClassName?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state !== "idle"}
      data-option-state={state}
      className={cn(
        "flex min-h-[3.5rem] w-full items-center gap-2.5 rounded-2xl border bg-card px-3 py-2.5 text-left shadow-sm transition-colors sm:min-h-[4.5rem] sm:gap-3 sm:px-5 sm:py-3",
        state === "idle" && "hover:border-primary hover:bg-primary/5 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        state === "right" && "border-2 border-emerald-500 bg-emerald-500/10",
        state === "wrong" && "border-2 border-destructive bg-destructive/10",
        state === "dim" && "opacity-45",
        className,
      )}
    >
      <span className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:h-9 sm:w-9",
        state === "right" ? "bg-emerald-500 text-white" : state === "wrong" ? "bg-destructive text-destructive-foreground" : "bg-primary/15 text-primary",
      )}>{letter}</span>
      <span className={cn("min-w-0 text-balance break-words text-lg font-semibold leading-tight sm:text-xl", textClassName)}>{children}</span>
    </button>
  );
}
