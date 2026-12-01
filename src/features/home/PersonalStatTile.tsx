import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { StickerTone } from "@/lib/stickerTone";

/**
 * A number of the personal Home (points, streak, lists) as a sticker: an emoji, the number alone, and one short word
 * under it on a phone (the full name and a hint from sm up). The number never carries its unit, so "3 dias" no
 * longer breaks across lines in a third of a phone screen (the owner, 16/11/2026).
 */
export function PersonalStatTile({ tone, emoji, value, unit, label, hint, loading }: {
  tone: StickerTone;
  emoji: string;
  value: number | string;
  /** One short word under the number on a phone: "pontos", "dias seguidos", "listas". */
  unit: string;
  /** The full name from sm up: "Pontos da semana". */
  label: string;
  hint?: string;
  loading?: boolean;
}) {
  return (
    <Card className="stat-tile flex h-full flex-col border-0 p-3 sm:p-4" data-sticker={tone}>
      <span aria-hidden="true" className="text-2xl leading-none sm:text-[1.75rem]">{emoji}</span>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-14" />
      ) : (
        <p className="mt-2 text-3xl font-bold leading-none tracking-tight tabular-nums">{value}</p>
      )}
      <p className="mt-1 text-xs font-semibold leading-snug sm:hidden">{unit}</p>
      <p className="mt-1 hidden text-sm font-semibold leading-snug sm:block">{label}</p>
      {hint && !loading ? <p className="mt-1 hidden text-xs leading-snug text-muted-foreground sm:block">{hint}</p> : null}
    </Card>
  );
}
