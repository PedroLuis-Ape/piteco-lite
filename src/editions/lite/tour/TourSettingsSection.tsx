/**
 * Ajustes > Tutoriais: the list of tours with their status, "Ver de novo" for each one, "Reiniciar todos" and the
 * switch for the automatic tours.
 */
import { useState } from "react";
import { ChevronDown, GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useOptionalTour } from "./TourProvider";
import type { TourListStatus } from "./types";

const STATUS_LABEL: Record<TourListStatus, string> = {
  new: "Ainda não visto",
  completed: "Visto",
  skipped: "Pulado",
  updated: "Tem novidade",
};

export function TourSettingsSection() {
  const tour = useOptionalTour();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [resetDone, setResetDone] = useState(false);
  const [expanded, setExpanded] = useState(false);
  if (!tour) return null;

  const replay = async (id: string, needs?: string) => {
    const started = await tour.start(id);
    setNotes((current) => ({ ...current, [id]: started ? "" : needs ?? "Abra a tela deste tutorial para vê-lo." }));
  };

  return (
    <section id="tutoriais" data-tour="settings-tutorials" aria-labelledby="lite-tours-title" className="rounded-[14px] border border-border bg-card p-4">
      <h2 id="lite-tours-title" className="flex items-center gap-2 text-sm font-bold">
        <GraduationCap className="h-4 w-4 text-primary" aria-hidden="true" />
        Tutoriais
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Na primeira vez que você abre cada tela, o app mostra um passo a passo curto. Aqui você revê qualquer um ou desliga os automáticos.
      </p>

      <div className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-[12px] border border-border px-3">
        <label htmlFor="lite-tours-auto" className="min-w-0 flex-1 cursor-pointer py-2 text-sm font-semibold">
          Mostrar tutoriais automáticos
          <span className="block text-xs font-normal text-muted-foreground">{tour.autoEnabled ? "Ligado" : "Desligado: só aparecem se você pedir"}</span>
        </label>
        <Switch id="lite-tours-auto" checked={tour.autoEnabled} onCheckedChange={tour.setAutoEnabled} />
      </div>

      <Button type="button" variant="outline" className="mt-3 min-h-11 w-full justify-between" aria-expanded={expanded} aria-controls="lite-tours-list" onClick={() => setExpanded((value) => !value)}>
        <span>{expanded ? "Esconder a lista de tutoriais" : `Ver a lista de tutoriais (${tour.tours.length})`}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </Button>

      <ul id="lite-tours-list" hidden={!expanded} className="mt-3 space-y-2">
        {tour.tours.map((entry) => {
          const status = tour.statusOf(entry.id);
          return (
            <li key={entry.id} className="rounded-[12px] border border-border p-3" data-tour-entry={entry.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{entry.title}</p>
                  <p className="text-xs text-muted-foreground">{entry.description}</p>
                </div>
                <Badge variant={status === "new" || status === "updated" ? "default" : "secondary"} className="shrink-0">{STATUS_LABEL[status]}</Badge>
              </div>
              <Button type="button" variant="outline" className="mt-2 min-h-11 w-full sm:w-auto" onClick={() => void replay(entry.id, entry.needs)}>
                {status === "new" ? "Ver agora" : "Ver de novo"}
              </Button>
              {notes[entry.id] ? <p className="mt-2 text-xs text-muted-foreground" role="status">{notes[entry.id]}</p> : null}
            </li>
          );
        })}
      </ul>

      <Button type="button" variant="ghost" className="mt-3 min-h-11" onClick={() => { tour.resetAll(); tour.setAutoEnabled(true); setNotes({}); setResetDone(true); }}>
        Reiniciar todos
      </Button>
      {resetDone ? <p className="text-xs text-muted-foreground" role="status">Pronto: todos os tutoriais voltam a aparecer, e os automáticos foram ligados.</p> : null}
    </section>
  );
}
