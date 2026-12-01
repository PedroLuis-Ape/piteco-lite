import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The play button of the Windows edition: the same button in every study mode, in the header row of the card (see
 * GameCard), so it never sits on top of the text. On a phone it is the speaker icon; on a wider screen it says Ouvir.
 */
export function ListenButton({
  onClick,
  label = "Ouvir",
  className,
}: {
  onClick: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("listen-button h-10 w-10 shrink-0 gap-1.5 rounded-xl px-0 sm:w-auto sm:px-3", className)}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Volume2 className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">Ouvir</span>
    </Button>
  );
}
