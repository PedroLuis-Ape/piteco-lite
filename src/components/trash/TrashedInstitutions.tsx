import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Building2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useInstitution } from "@/contexts/InstitutionContext";
import { listTrashedLocalInstitutions, restoreLocalInstitution, type TrashedInstitution } from "@/local";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

const since = (stamp: string) => {
  try {
    return `apagada ${formatDistanceToNow(new Date(stamp.replace(" ", "T") + "Z"), { addSuffix: true, locale: ptBR })}`;
  } catch {
    return "apagada recentemente";
  }
};

/** Institutions that were deleted: restoring one brings back everything that went with it. */
export function TrashedInstitutions() {
  const { userId } = useAuth();
  const { reloadInstitutions } = useInstitution();
  const [items, setItems] = useState<TrashedInstitution[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setItems(await listTrashedLocalInstitutions(userId).catch(() => []));
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  if (items.length === 0) return null;

  const restore = async (item: TrashedInstitution) => {
    if (!userId) return;
    setBusy(item.id);
    try {
      const result = await restoreLocalInstitution(userId, item.id);
      toast.success(result.renamed ? `Instituição restaurada como “${result.name}”.` : `Instituição “${result.name}” restaurada.`);
      await reloadInstitutions();
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui restaurar a instituição.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mb-6" aria-label="Instituições apagadas">
      <h2 className="mb-2 px-1 text-sm font-semibold">Instituições apagadas</h2>
      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10">
              <Building2 className="h-5 w-5 text-destructive" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">Instituição</Badge>
                <span className="text-[11px] text-muted-foreground">
                  {item.folders.toLocaleString("pt-BR")} {item.folders === 1 ? "pasta" : "pastas"} · {item.lists.toLocaleString("pt-BR")} {item.lists === 1 ? "lista" : "listas"} · {since(item.deleted_at)}
                </span>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-auto shrink-0"
              disabled={busy === item.id}
              onClick={() => void restore(item)}
              aria-label={`Restaurar a instituição ${item.name}`}
            >
              <RotateCcw className="mr-1.5 h-4 w-4" />
              Restaurar
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
