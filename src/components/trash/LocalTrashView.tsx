import { useCallback, useEffect, useMemo, useState } from "react";
import { EDITION_FEATURES } from "@/editions/features";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BookOpenCheck, CreditCard, FileText, Folder, RotateCcw, Search, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { TrashedInstitutions } from "@/components/trash/TrashedInstitutions";
import { useInstitution } from "@/contexts/InstitutionContext";
import { invalidateFlashcardDerivedState } from "@/features/cards/lib/derivedStateInvalidation";
import { parseSqliteTimestamp } from "@/local/sqliteTime";
import { listTrashOverview, restoreTrashEntry, type TrashEntry, type TrashEntryType } from "@/local/trashRepository";

const PAGE = 60;

const KINDS: Array<{ type: TrashEntryType; label: string; one: string; icon: typeof Folder }> = [
  { type: "folder", label: "Pastas", one: "Pasta", icon: Folder },
  { type: "list", label: "Listas", one: "Lista", icon: FileText },
  { type: "flashcard", label: "Cards", one: "Card", icon: CreditCard },
  // Rules belong to Estudo avançado, which the Lite does not have.
  ...(EDITION_FEATURES.advancedStudy ? [{ type: "rule" as const, label: "Regras", one: "Regra", icon: BookOpenCheck }] : []),
];
const kindOf = (type: TrashEntryType) => KINDS.find((kind) => kind.type === type) ?? KINDS[0];

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function deletedWhen(value: string): { relative: string; exact: string } {
  const time = parseSqliteTimestamp(value);
  if (!Number.isFinite(time)) return { relative: "apagado", exact: value };
  return {
    relative: `apagado ${formatDistanceToNow(time, { addSuffix: true, locale: ptBR })}`,
    exact: new Date(time).toLocaleString("pt-BR"),
  };
}

function comesBackWith(entry: TrashEntry): string | null {
  if (entry.type === "folder") {
    const parts = [entry.lists ? plural(entry.lists, "lista", "listas") : null, entry.cards ? plural(entry.cards, "card", "cards") : null].filter(Boolean);
    return parts.length ? `Volta com ${parts.join(" e ")}` : null;
  }
  if (entry.type === "list" && entry.cards) return `Volta com ${plural(entry.cards, "card", "cards")}`;
  return null;
}

/**
 * The trash of the personal edition: everything that can come back, from every institution, by kind, with search.
 * Nothing here expires and nothing is deleted for good (see trashRepository).
 */
export function LocalTrashView() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { selectedInstitution } = useInstitution();
  const [entries, setEntries] = useState<TrashEntry[] | null>(null);
  const [kind, setKind] = useState<TrashEntryType | "all">("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEntries(await listTrashOverview());
    } catch (error) {
      setEntries([]);
      toast.error(`Não consegui ler a lixeira: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setShown(PAGE); }, [kind, query]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: entries?.length ?? 0 };
    for (const entry of entries ?? []) result[entry.type] = (result[entry.type] ?? 0) + 1;
    return result;
  }, [entries]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("pt-BR");
    return (entries ?? []).filter((entry) => (kind === "all" || entry.type === kind)
      && (!needle || `${entry.title} ${entry.where ?? ""}`.toLocaleLowerCase("pt-BR").includes(needle)));
  }, [entries, kind, query]);

  const restore = async (entry: TrashEntry) => {
    setBusy(`${entry.type}:${entry.id}`);
    try {
      await restoreTrashEntry(entry, selectedInstitution?.id ?? null);
      invalidateFlashcardDerivedState(queryClient);
      void queryClient.invalidateQueries();
      toast.success(`Restaurado: ${entry.title}`);
      await load();
    } catch (error) {
      toast.error(`Não restaurei: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto min-h-screen w-full max-w-3xl bg-background px-4 py-6">
      <div className="mb-5 flex items-start gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="h-10 w-10 shrink-0" aria-label="Voltar" title="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">Lixeira</h1>
          <p className="text-sm text-muted-foreground">
            Nada aqui expira: fica guardado até você restaurar. Cada pasta e lista volta com o que estava dentro dela.
          </p>
        </div>
      </div>

      <TrashedInstitutions />

      {entries === null ? (
        <LoadingSpinner message="Carregando lixeira..." />
      ) : (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar na lixeira: nome, palavra ou onde estava" className="pl-9" aria-label="Buscar na lixeira" />
          </div>

          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Tipo do que foi apagado">
            {[{ type: "all" as const, label: "Tudo" }, ...KINDS].map((item) => (
              <Button key={item.type} type="button" size="sm" className="w-auto" variant={kind === item.type ? "default" : "outline"} aria-pressed={kind === item.type} onClick={() => setKind(item.type)}>
                {item.label} <span className="ml-1 tabular-nums opacity-80">{counts[item.type] ?? 0}</span>
              </Button>
            ))}
          </div>

          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <Trash2 className="mb-3 h-12 w-12 opacity-30" aria-hidden="true" />
              <p className="text-sm">{query.trim() ? "Nada na lixeira com esse nome." : "Nada deste tipo na lixeira."}</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {visible.slice(0, shown).map((entry) => {
                const { icon: Icon, one } = kindOf(entry.type);
                const when = deletedWhen(entry.deleted_at);
                const extra = comesBackWith(entry);
                const key = `${entry.type}:${entry.id}`;
                return (
                  <li key={key} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 sm:px-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-primary" aria-hidden="true">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">{entry.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">{one}</Badge>
                        {entry.where && <span className="break-words">em {entry.where}</span>}
                        <span title={when.exact}>{when.relative}</span>
                      </div>
                      {extra && <p className="mt-1 text-xs font-semibold text-foreground/80">{extra}</p>}
                    </div>
                    <Button type="button" size="sm" variant="outline" className="w-auto shrink-0 gap-1.5" disabled={busy !== null} onClick={() => void restore(entry)} aria-label={`Restaurar ${entry.title}`}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{busy === key ? "Restaurando…" : "Restaurar"}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}

          {visible.length > shown && (
            <div className="mt-4 flex justify-center">
              <Button type="button" variant="outline" className="w-auto" onClick={() => setShown((count) => count + PAGE)}>
                Mostrar mais ({visible.length - shown} restantes)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
