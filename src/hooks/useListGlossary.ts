import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { GlossaryTransferEntry } from "@/features/study/lib/glossaryTransfer";
import type { AccountGlossaryEntry } from "@/features/study/lib/accountGlossaryTypes";
import {
  addFolderGlossaryEntry,
  deleteFolderGlossaryEntries,
  importFolderGlossary,
  updateFolderGlossaryEntry,
} from "@/features/study/lib/folderGlossaryApi";
import {
  loadListGlossaryRuntime,
  type ListGlossaryRuntimeSource,
} from "@/features/study/lib/listGlossaryRuntime";
import { loadAccountGlossaryForList } from "@/features/study/lib/accountGlossaryApi";
import { isDesktopLocalRuntime } from "@/local";
import { getPerfSettings } from "@/lib/performanceSettings";
import { composeEffectiveGlossary } from "@/features/study/lib/effectiveGlossaryRuntime";
import {
  publishFolderGlossaryRefresh,
  subscribeFolderGlossaryRefresh,
} from "@/features/study/lib/folderGlossaryRefresh";
import {
  clearPendingClassGlossaryContext,
  loadClassGlossaryForList,
  readPendingClassGlossaryContext,
} from "@/features/classroom/lib/classGlossary";
import { resolveGlossaryReadiness } from "@/features/study/lib/glossaryReadiness";
import { LIBRARY_CHANGE_SIGNAL_KEY } from "@/features/library/libraryChangeSignal";

/**
 * Aquece o cache do glossário efetivo enquanto o usuário ainda está na lista.
 *
 * A ideia é que, na maioria dos casos, o primeiro card já abra com o glossário
 * resolvido — em vez de aparecer "completo" com 3 palavras e ganhar o resto
 * alguns segundos depois.
 */
export async function prefetchListGlossary(
  queryClient: QueryClient,
  listId: string | undefined,
): Promise<void> {
  // "Pré-carregamento" off: the glossary is read when the study opens, not while the list page is on screen.
  if (!listId || !getPerfSettings().prefetching) return;
  const turmaId = resolvePendingTurmaId();
  try {
    await queryClient.prefetchQuery({
      queryKey: buildListGlossaryQueryKey(listId, turmaId),
      queryFn: () => loadListGlossaryContext({
        listId,
        turmaId,
        turmaIsExplicit: Boolean(explicitTurmaIdFromLocation()),
      }),
      staleTime: 60_000,
    });
  } catch {
    // Prefetch é otimização: falhar aqui nunca pode atrapalhar a navegação.
  }
}

export interface GlossaryEntry extends AccountGlossaryEntry {
  list_id?: string;
}

export type GlossaryInsert = Pick<GlossaryEntry, "original_text" | "translated_text" | "side"> & {
  list_id?: string;
  note?: string;
  is_active?: boolean;
};

export interface GlossaryImportResult {
  inserted: number;
  updated: number;
  skipped: number;
}

/**
 * Readiness do glossário efetivo.
 *
 * - `loading`: ainda resolvendo camadas; a ausência de entradas aqui NÃO
 *   significa "não existe tradução".
 * - `ready` / `empty`: resolução terminou; `empty` é ausência real.
 * - `degraded`: terminou, mas alguma camada opcional falhou (ou caiu em
 *   fallback). O resultado pode estar incompleto.
 */
export type ListGlossaryStatus = "idle" | "loading" | "ready" | "empty" | "degraded" | "error";
export type ScopedGlossaryRuntimeSource = ListGlossaryRuntimeSource | "class-glossary";

export const FOLDER_GLOSSARY_QUERY_KEY = ["folder-glossary"] as const;

const EMPTY_GLOSSARY: GlossaryEntry[] = [];

function explicitTurmaIdFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("guest") === "true") return null;
  return params.get("turma");
}

/**
 * Mesma resolução de contexto usada pela query e pelo prefetch, para que a
 * chave de cache seja idêntica nas duas pontas.
 */
export function resolvePendingTurmaId(): string | null {
  return explicitTurmaIdFromLocation() || readPendingClassGlossaryContext();
}

export function buildListGlossaryQueryKey(
  listId: string | undefined,
  turmaId: string | null,
) {
  return [
    ...FOLDER_GLOSSARY_QUERY_KEY,
    "list",
    listId ?? "none",
    turmaId ? `turma:${turmaId}` : "folder",
  ] as const;
}

async function loadListGlossaryContext(input: {
  listId: string;
  turmaId: string | null;
  turmaIsExplicit: boolean;
}) {
  // Desktop offline: turmas são remotas; o glossário efetivo vem do SQLite.
  if (input.turmaId && !isDesktopLocalRuntime()) {
    // Turma e glossário global são camadas independentes: começar as duas
    // juntas evita somar as latências antes do primeiro card.
    const [classOutcome, accountOutcome] = await Promise.allSettled([
      loadClassGlossaryForList({
        turmaId: input.turmaId,
        listId: input.listId,
      }),
      loadAccountGlossaryForList(input.listId),
    ]);
    if (classOutcome.status === "rejected") throw classOutcome.reason;
    const classResult = classOutcome.value;

    if (classResult.assigned) {
      const accountGlossary: AccountGlossaryEntry[] = accountOutcome.status === "fulfilled"
        ? accountOutcome.value
        : [];
      const recoveredFrom: string[] = accountOutcome.status === "fulfilled"
        ? []
        : [`glossário global: ${accountOutcome.reason instanceof Error
          ? accountOutcome.reason.message
          : String(accountOutcome.reason)}`];
      clearPendingClassGlossaryContext(input.turmaId);
      return {
        folderId: classResult.storageFolderId ?? undefined,
        glossary: composeEffectiveGlossary(accountGlossary, classResult.glossary),
        source: "class-glossary" as const,
        recoveredFrom,
        incomplete: accountOutcome.status === "rejected",
      };
    }

    clearPendingClassGlossaryContext(input.turmaId);
    if (input.turmaIsExplicit) {
      return {
        folderId: undefined,
        glossary: EMPTY_GLOSSARY,
        source: "class-glossary" as const,
        recoveredFrom: [],
      };
    }
  }

  return loadListGlossaryRuntime(input.listId);
}

/**
 * Deduplica o aviso de glossário entre instâncias do hook.
 *
 * O hook pode estar montado em mais de uma tela ao mesmo tempo (Study e a
 * própria lista, por exemplo). Cada instância tinha o seu próprio ref de
 * "já avisei", então o mesmo erro gerava dois toasts idênticos empilhados.
 */
let lastGlossaryErrorToastMessage = "";
let lastGlossaryErrorToastAt = 0;
const GLOSSARY_ERROR_TOAST_WINDOW_MS = 5_000;

function recentGlossaryErrorToast(message: string): boolean {
  const now = Date.now();
  const recent = message === lastGlossaryErrorToastMessage
    && now - lastGlossaryErrorToastAt < GLOSSARY_ERROR_TOAST_WINDOW_MS;
  lastGlossaryErrorToastMessage = message;
  lastGlossaryErrorToastAt = now;
  return recent;
}

export interface UseListGlossaryOptions {
  /**
   * Hold the load back (the glossary stays "pending", never "empty") until the caller
   * releases it. Study uses this so a large glossary is not parsed and merged while the
   * first card is still being prepared.
   */
  deferStart?: boolean;
}

export function useListGlossary(listId?: string, options: UseListGlossaryOptions = {}) {
  const queryClient = useQueryClient();
  const lastReportedErrorRef = useRef<unknown>(null);
  const explicitTurmaId = explicitTurmaIdFromLocation();
  const pendingTurmaId = useMemo(
    () => resolvePendingTurmaId(),
    // Recalculado por lista: o contexto de turma pode ser definido logo antes
    // de abrir o Study, e a chave precisa bater com a do prefetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [explicitTurmaId, listId],
  );
  const queryKey = useMemo(
    () => buildListGlossaryQueryKey(listId, pendingTurmaId),
    [listId, pendingTurmaId],
  );
  const invalidate = () => queryClient.invalidateQueries({ queryKey, exact: true });

  const query = useQuery({
    queryKey,
    queryFn: () => loadListGlossaryContext({
      listId: listId as string,
      turmaId: pendingTurmaId,
      turmaIsExplicit: Boolean(explicitTurmaId),
    }),
    enabled: Boolean(listId) && !options.deferStart,
    staleTime: 60_000,
    // `"always"` refazia a leitura cara em TODA montagem, mesmo com cache fresco
    // e mesmo quando a invalidação explícita (import/edição) já cobre o caso.
    // O padrão revalida quando o cache está velho e mantém a invalidação ativa.
    refetchOnMount: true,
  });

  const folderId = query.data?.folderId;
  const source = query.data?.source as ScopedGlossaryRuntimeSource | undefined;
  const recoveredFrom = query.data?.recoveredFrom ?? [];
  const glossary = (query.data?.glossary ?? EMPTY_GLOSSARY) as GlossaryEntry[];
  const activeGlossary = useMemo(
    () => glossary.every((entry) => entry.is_active)
      ? glossary
      : glossary.filter((entry) => entry.is_active),
    [glossary],
  );
  // "Parcial" só quando uma camada que deveria contribuir ficou ausente.
  // Usar `recoveredFrom.length > 0` marcava como parcial um resultado que veio
  // completo por um fallback (v2 falhou, v1 entregou tudo), oferecendo um
  // "recarregar" desnecessário justamente no caminho de recuperação.
  const degraded = Boolean(query.data?.incomplete);
  // Derivação pura e testada: `isPending` sozinho define "ainda não resolvido".
  // Ver src/features/study/lib/glossaryReadiness.ts.
  const readiness = resolveGlossaryReadiness({
    hasList: Boolean(listId),
    isPending: query.isPending,
    isError: Boolean(query.isError),
    activeCount: activeGlossary.length,
    degraded,
  });
  const effectiveReady = readiness.effectiveReady;
  const status = readiness.status as ListGlossaryStatus;

  useEffect(() => {
    if (!query.error) {
      lastReportedErrorRef.current = null;
      return;
    }
    if (lastReportedErrorRef.current === query.error) return;
    lastReportedErrorRef.current = query.error;
    const message = query.error instanceof Error
      ? query.error.message
      : "Não foi possível carregar o glossário desta lista.";
    // O ref acima deduplica re-renders da MESMA instância. Duas telas podem
    // montar este hook para a mesma lista, e cada instância tem o próprio ref —
    // na página pública isso aparecia como dois toasts idênticos empilhados.
    // A janela curta por mensagem resolve o caso entre instâncias.
    if (recentGlossaryErrorToast(message)) return;
    toast.error(message, {
      description: "Os dados não foram apagados. Tente recarregar a lista.",
    });
  }, [query.error]);

  useEffect(() => {
    if (!import.meta.env.DEV || recoveredFrom.length === 0) return;
    console.warn("[GlossaryRuntime] leitura recuperada por fallback", {
      listId,
      folderId,
      source,
      recoveredFrom,
      loadedEntries: activeGlossary.length,
    });
  }, [activeGlossary.length, folderId, listId, recoveredFrom, source]);

  useEffect(() => subscribeFolderGlossaryRefresh((report) => {
    if (!folderId || report.folderId !== folderId) return;
    void queryClient.invalidateQueries({
      queryKey,
      exact: true,
      refetchType: "active",
    });
  }), [folderId, queryClient, queryKey]);

  // A global account-glossary import may happen in another tab while Study is
  // already open. Realtime is not guaranteed to deliver every mutation to the
  // browser, so the lightweight local signal also invalidates the active game
  // query and makes the next card use the same glossary authority as /glossary.
  useEffect(() => {
    if (!listId) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LIBRARY_CHANGE_SIGNAL_KEY) return;
      void queryClient.invalidateQueries({
        queryKey,
        exact: true,
        refetchType: "active",
      });
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [listId, queryClient, queryKey]);

  const requireFolder = () => {
    if (!folderId) throw new Error("Abra uma lista vinculada a um glossário editável.");
    return folderId;
  };

  const announceEdit = () => {
    if (!folderId) return;
    publishFolderGlossaryRefresh({
      folderId,
      syncedAt: new Date().toISOString(),
      source: "edit",
    });
  };

  const addEntry = useMutation({
    mutationFn: async ({ list_id: _listId, ...entry }: GlossaryInsert) => {
      await addFolderGlossaryEntry(requireFolder(), {
        term: entry.original_text,
        translation: entry.translated_text,
        side: entry.side,
        note: entry.note ?? null,
        active: entry.is_active ?? true,
      });
    },
    onSuccess: () => {
      void invalidate();
      announceEdit();
      toast.success(source === "class-glossary"
        ? "Entrada adicionada ao glossário da turma."
        : "Entrada adicionada ao glossário da pasta.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateEntry = useMutation({
    mutationFn: async ({ id, translated_text, ...fields }: Partial<GlossaryEntry> & { id: string }) => {
      await updateFolderGlossaryEntry(id, {
        original_text: fields.original_text,
        primary_translation: translated_text,
        note: fields.note,
        side: fields.side,
        is_active: fields.is_active,
      });
    },
    onSuccess: () => {
      void invalidate();
      announceEdit();
      toast.success(source === "class-glossary"
        ? "Entrada atualizada no glossário da turma."
        : "Entrada atualizada no glossário da pasta.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: string) => deleteFolderGlossaryEntries([id]),
    onSuccess: () => {
      void invalidate();
      announceEdit();
      toast.success(source === "class-glossary"
        ? "Entrada removida do glossário da turma."
        : "Entrada removida do glossário da pasta.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateFolderGlossaryEntry(id, { is_active }),
    onSuccess: () => {
      void invalidate();
      announceEdit();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const bulkDelete = useMutation({
    mutationFn: deleteFolderGlossaryEntries,
    onSuccess: () => {
      void invalidate();
      announceEdit();
      toast.success(source === "class-glossary"
        ? "Entradas removidas do glossário da turma."
        : "Entradas removidas do glossário da pasta.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const bulkSwapTerms = useMutation({
    mutationFn: async (ids: string[]) => {
      const selectedIds = new Set(ids);
      for (const entry of glossary.filter((item) => selectedIds.has(item.id))) {
        await updateFolderGlossaryEntry(entry.id, {
          original_text: entry.translated_text,
          primary_translation: entry.original_text,
          side: entry.side === "A" ? "B" : "A",
        });
      }
    },
    onSuccess: () => {
      void invalidate();
      announceEdit();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const importEntries = useMutation({
    mutationFn: async (entries: GlossaryTransferEntry[]): Promise<GlossaryImportResult> => {
      const currentFolderId = requireFolder();
      const result = await importFolderGlossary(
        currentFolderId,
        entries.map((entry) => ({
          term: entry.original_text,
          translation: entry.translated_text,
          note: entry.note ?? null,
          side: entry.side,
          active: entry.is_active ?? true,
        })),
        "merge",
        false,
      );
      return {
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
      };
    },
    onSuccess: (result) => {
      void invalidate();
      if (folderId) {
        publishFolderGlossaryRefresh({
          folderId,
          syncedAt: new Date().toISOString(),
          source: "import",
        });
      }
      toast.success(source === "class-glossary"
        ? `Glossário da turma: ${result.inserted} nova(s), ${result.updated} alterada(s).`
        : `Glossário da pasta: ${result.inserted} nova(s), ${result.updated} alterada(s).`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return {
    glossary,
    activeGlossary,
    folderId,
    status,
    /** Resolução inicial terminou: `status` já é confiável. */
    effectiveReady,
    /** Alguma camada opcional falhou/caiu em fallback. */
    degraded,
    source,
    recoveredFrom,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
    addEntry,
    updateEntry,
    deleteEntry,
    toggleActive,
    bulkDelete,
    bulkSwapTerms,
    importEntries,
  };
}
