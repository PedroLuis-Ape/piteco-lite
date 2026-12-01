import { Moon, Sun } from "lucide-react";
import { usePalette } from "@/hooks/usePalette";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { id: "claro", label: "Claro", Icon: Sun },
  { id: "escuro", label: "Escuro", Icon: Moon },
] as const;

/** Claro or Escuro, the two looks of the Windows edition. Compact is one button that changes to the other. */
export function ThemeSwitch({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { palette, setPalette } = usePalette();
  if (compact) {
    const next = palette === "claro" ? OPTIONS[1] : OPTIONS[0];
    return (
      <button
        type="button"
        onClick={() => setPalette(next.id)}
        aria-label={`Tema: mudar para ${next.label.toLowerCase()}`}
        title={`Mudar para o tema ${next.label.toLowerCase()}`}
        className={cn("flex h-10 w-10 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", className)}
      >
        <next.Icon className="h-5 w-5" aria-hidden="true" />
      </button>
    );
  }
  return (
    <div role="group" aria-label="Tema" className={cn("flex rounded-[10px] bg-muted p-[3px]", className)}>
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={palette === id}
          onClick={() => setPalette(id)}
          className={cn(
            "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-bold transition-colors",
            palette === id ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
