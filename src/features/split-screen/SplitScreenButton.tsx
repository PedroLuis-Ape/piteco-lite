import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Columns2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { isAndroidApp, listLaunchableApps, openBeside, orderApps, type LaunchableApp } from "./splitScreen";

/**
 * "Abrir app ao lado": a button for the phone that lists the installed apps and opens the chosen one beside the
 * Piteco, so a video or music plays in one half while the study goes on in the other. Renders nothing off Android.
 */
export function SplitScreenButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<LaunchableApp[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  const shown = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    const ordered = orderApps(apps ?? []);
    return query ? ordered.filter((app) => app.label.toLocaleLowerCase("pt-BR").includes(query)) : ordered;
  }, [apps, search]);

  if (!isAndroidApp()) return null;

  const start = async () => {
    setOpen(true);
    if (apps) return;
    setLoading(true);
    try {
      setApps(await listLaunchableApps());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui listar os apps do celular.");
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const choose = async (app: LaunchableApp) => {
    setOpen(false);
    setSearch("");
    try {
      const state = await openBeside(app);
      if (state === "fullscreen") {
        toast(`${app.label} abriu em tela cheia`, {
          description: "Este Android não divide sozinho. Abra Recentes, toque no ícone do Piteco e escolha Tela dividida.",
          duration: 12_000,
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Não consegui abrir ${app.label} ao lado.`);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn("w-auto shrink-0 text-muted-foreground", className)}
        aria-label="Abrir um app ao lado (tela dividida)"
        title="Abrir um app ao lado (tela dividida)"
        onClick={() => void start()}
        data-split-screen-button="true"
      >
        <Columns2 className="h-[18px] w-[18px]" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle>Abrir um app ao lado</SheetTitle>
            <SheetDescription>
              A tela se divide: o app escolhido de um lado e o Piteco do outro. Arraste a divisória para mudar o tamanho.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-3 space-y-3">
            <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar app" aria-label="Buscar app" />
            {loading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Lendo os apps do celular…</p>
            ) : shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum app encontrado.</p>
            ) : (
              <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {shown.map((app) => (
                  <li key={app.packageName}>
                    <button
                      type="button"
                      onClick={() => void choose(app)}
                      className="flex w-full flex-col items-center gap-1 rounded-xl p-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
                    >
                      {app.icon ? <img src={app.icon} alt="" className="h-11 w-11 rounded-xl" /> : <span className="h-11 w-11 rounded-xl bg-muted" aria-hidden="true" />}
                      <span className="line-clamp-2 w-full break-words text-[11px] leading-tight">{app.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
