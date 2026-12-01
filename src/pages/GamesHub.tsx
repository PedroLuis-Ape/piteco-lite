import { goBack } from "@/lib/navigationPolicy";
import { EDITION_FEATURES } from "@/editions/features";
import { useEffect, useMemo, useState } from "react";
import { isPersonalEdition } from "@/local/personalEdition";
import { CheckSquare, Mic, PenLine, Puzzle, RefreshCw, Shuffle } from "lucide-react";
import { useLocation, useMatch, useNavigate, useParams } from "react-router-dom";
import { hasInAppHistory } from "@/lib/safeBackNavigation";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { publicSupabase } from "@/integrations/supabase/publicClient";
import { Button } from "@/components/ui/button";
import { GameCardMotion } from "@/components/ape/GameCardMotion";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { buildBasePath, cn, isPortalPath } from "@/lib/utils";
import { useFavorites } from "@/hooks/useFavorites";
import { useStudyPreferences } from "@/hooks/useStudyPreferences";
import { useAuthUser } from "@/hooks/useAuthUser";
import { normalizeStudyMode, type StudyMode } from "@/features/study/lib/studyMode";
import { buildStudyLaunchSearchParams } from "@/features/study/lib/studyLaunchParams";
import {
  clearPendingClassGlossaryContext,
  isListAssignedToClass,
  readPendingClassGlossaryContext,
} from "@/features/classroom/lib/classGlossary";
import {
  GAME_MODE_VISUALS,
  type GameModeVisualKey,
} from "@/features/study/lib/gameModeVisuals";
import { ContextualHelp } from "@/features/help/components/ContextualHelp";
import { isModeAllowed, studyKindOf } from "@/features/study/lib/cardOrientation";
import { getLocalCollection, getLocalList, isDesktopLocalRuntime } from "@/local";
import { studyMaterialOf } from "@/local/itemRepository";
import { StudyMaterialChooser, cardsChosenFor, withCardsChosen } from "@/features/items/StudyMaterialChooser";

interface Collection {
  id: string;
  name: string;
  description?: string;
}

interface List {
  id: string;
  title: string;
  description?: string;
  folder_id?: string;
}

const gameOptions: Array<{
  mode: StudyMode | "multiple";
  visualKey: GameModeVisualKey;
  title: string;
  beta?: boolean;
  recommended?: boolean;
}> = [
  { mode: "flip", visualKey: "flip", title: "Virar Cartas" },
  { mode: "write", visualKey: "write", title: "Escrever" },
  { mode: "multiple", visualKey: "multiple", title: "Múltipla Escolha" },
  { mode: "unscramble", visualKey: "unscramble", title: "Desembaralhar" },
  { mode: "mixed", visualKey: "mixed", title: "Prática Mista", recommended: true },
  // The Lite has no pronunciation practice (src/editions/features.ts).
  ...(EDITION_FEATURES.pronunciation ? [{ mode: "pronunciation" as const, visualKey: "pronunciation" as GameModeVisualKey, title: "Prática de Pronúncia", beta: true }] : []),
];

const HUB_CONFIG_MODE_STORAGE_KEY = "piteco:games-hub-config-mode:v2";

function buildConfiguredModeKey(userId?: string): string {
  return `${HUB_CONFIG_MODE_STORAGE_KEY}:${userId || "anon"}`;
}

function readConfiguredMode(userId?: string): StudyMode {
  if (typeof window === "undefined") return "flip";
  try {
    return normalizeStudyMode(window.localStorage.getItem(buildConfiguredModeKey(userId)) || "flip");
  } catch {
    return "flip";
  }
}

function rememberConfiguredMode(mode: StudyMode, userId?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(buildConfiguredModeKey(userId), mode);
  } catch {
    // The mode still works for the current render when storage is unavailable.
  }
}

const MODE_LINE_ICONS = { flip: RefreshCw, write: PenLine, multiple: CheckSquare, unscramble: Puzzle, mixed: Shuffle, pronunciation: Mic } as const;

function ModeLineIcon({ mode }: { mode: keyof typeof MODE_LINE_ICONS }) {
  const Icon = MODE_LINE_ICONS[mode];
  return <Icon className="h-5 w-5" />;
}

const GamesHub = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingTurmaId] = useState(() => readPendingClassGlossaryContext());
  const [configuredMode, setConfiguredMode] = useState<StudyMode>("flip");

  const isListRoute = Boolean(useMatch("/list/:id/*") || useMatch("/portal/list/:id/*"));
  const onPortal = isPortalPath(location.pathname);
  const readClient = onPortal ? publicSupabase : supabase;
  const isPrivateList = isListRoute && !isPortalPath(location.pathname);
  const explicitTurmaId = useMemo(
    () => new URLSearchParams(location.search).get("turma"),
    [location.search],
  );
  const candidateTurmaId = explicitTurmaId || pendingTurmaId;

  const { user: currentUser } = useAuthUser();
  const userId = currentUser?.id;
  useEffect(() => {
    if (currentUser === undefined) return;
    setConfiguredMode(readConfiguredMode(userId));
  }, [currentUser, userId]);
  const { effectivePreset, updateForCurrentScope } = useStudyPreferences(userId, {
    listId: isPrivateList ? id : undefined,
    gameMode: configuredMode,
    persistScope: isPrivateList ? "list" : "global",
    canPersistList: isPrivateList,
  });

  const { data: list, isLoading: listLoading } = useQuery({
    queryKey: ["gameshub-list", onPortal ? "public" : "private", id],
    queryFn: async () => {
      if (isDesktopLocalRuntime() && isPrivateList) {
        const localList = await getLocalList("local-admin", id!);
        if (!localList) return null;
        return {
          id: localList.id,
          title: localList.title,
          description: localList.description ?? undefined,
          folder_id: localList.folder_id ?? undefined,
          study_type: localList.study_type ?? undefined,
        } satisfies List & { study_type?: string };
      }
      const { data, error } = await readClient
        .from("lists")
        .select("id, title, description, folder_id")
        .eq("id", id!)
        .is("deleted_at", null)
        .single();
      if (error) throw error;
      return data as List;
    },
    enabled: !!id && isListRoute,
    staleTime: 5 * 60_000,
  });

  const classContextQuery = useQuery({
    queryKey: ["gameshub-class-context", candidateTurmaId, id],
    queryFn: () => isListAssignedToClass(candidateTurmaId as string, id as string),
    enabled: Boolean(candidateTurmaId && id && isListRoute),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const activeTurmaId = classContextQuery.data ? candidateTurmaId : null;

  useEffect(() => {
    if (!pendingTurmaId || classContextQuery.isLoading) return;
    clearPendingClassGlossaryContext(pendingTurmaId);
  }, [classContextQuery.isLoading, pendingTurmaId]);

  const { data: collection, isLoading: collectionLoading } = useQuery({
    queryKey: ["gameshub-collection", onPortal ? "public" : "private", id],
    queryFn: async () => {
      if (isDesktopLocalRuntime()) {
        const localCollection = await getLocalCollection("local-admin", id!);
        if (!localCollection) return null;
        return {
          id: localCollection.id,
          name: localCollection.name,
          description: localCollection.description ?? undefined,
        } satisfies Collection;
      }
      const { data, error } = await readClient
        .from("collections")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data as Collection | null;
    },
    enabled: !!id && !isListRoute,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (isListRoute && !listLoading && !list && id) toast.error("Lista não encontrada");
    if (!isListRoute && !collectionLoading && !collection && id) toast.error("Coleção não encontrada");
  }, [isListRoute, listLoading, list, collectionLoading, collection, id]);

  const loading = isListRoute ? listLoading : collectionLoading;

  const favoritesScope = useMemo(() => {
    if (!id) return undefined;
    return isListRoute ? { listId: id } : { collectionId: id };
  }, [id, isListRoute]);

  const favoritesQuery = useFavorites(userId, "flashcard", favoritesScope);
  const favorites = favoritesQuery.data ?? [];
  const favoritesCount = favorites.length;
  const favoritesSyncing = favoritesQuery.isLoading
    || favoritesQuery.isFetching
    || favoritesQuery.isPlaceholderData;
  const favoritesMutating = useIsMutating({
    predicate: (mutation) => {
      const keyParts = mutation.options.mutationKey as unknown[] | undefined;
      const key = Array.isArray(keyParts) ? String(keyParts[0] ?? "") : "";
      return key.startsWith("favorite") || key.startsWith("red");
    },
  }) > 0;
  const favoritesBusy = favoritesSyncing || favoritesMutating;

  // Escopo visível do switch no momento do clique. O tile clicado precisa abrir
  // exatamente com o deck que o usuário vê marcado, sem depender do preset
  // antigo daquele modo nem de `setConfiguredMode` concluir.
  const visibleScope: "all" | "favorites" =
    effectivePreset.scope === "favorites" ? "favorites" : "all";

  const startGame = (rawMode: StudyMode | "multiple") => {
    if (!id) return;
    if (candidateTurmaId && classContextQuery.isLoading) {
      toast.info("Confirmando o contexto da turma antes de iniciar...");
      return;
    }
    if (favoritesBusy) {
      toast.info("Sincronizando seus favoritos antes de iniciar...");
      return;
    }

    const launchScope = visibleScope;

    const mode = normalizeStudyMode(rawMode);
    rememberConfiguredMode(mode, userId);
    setConfiguredMode(mode);

    const kind = isListRoute ? "list" : "collection";
    const basePath = buildBasePath(location.pathname, kind, id);
    const params = buildStudyLaunchSearchParams(
      mode,
      activeTurmaId && isListRoute ? activeTurmaId : undefined,
      { scope: launchScope },
    );

    const route = mode === "mixed" ? "mixed-study" : "study";
    navigate(`${basePath}/${route}?${params.toString()}`);
  };

  const handleBack = () => {
    if (hasInAppHistory()) {
      // The step before the hub (the folder, the Home...), skipping other visits to this same hub.
      goBack(navigate, { fallback: list?.folder_id ? `/folder/${list.folder_id}` : "/folders", skip: (path) => path.split("?")[0] === location.pathname });
    } else if (collection) {
      navigate(`/collection/${collection.id}`);
    } else if (list) {
      if (EDITION_FEATURES.webSurfaces && activeTurmaId) navigate(`/turmas/${activeTurmaId}`);
      else if (onPortal && list.folder_id) navigate(`/portal/folder/${list.folder_id}`);
      else if (list.folder_id) navigate(`/folder/${list.folder_id}`);
      else navigate(onPortal ? "/portal" : "/folders");
    } else {
      navigate(onPortal ? "/portal" : "/folders");
    }
  };

  // A list of the personal edition can hold different materials: the rules (read or practised) and the cards.
  // Whatever way the person comes in, a list with rules asks first which one to study, every time.
  const asksMaterial = EDITION_FEATURES.advancedStudy && isPrivateList && isPersonalEdition() && Boolean(id);
  const { data: material, isPending: materialPending } = useQuery({ queryKey: ["study-material", id], queryFn: () => studyMaterialOf(id!), enabled: asksMaterial });
  // No flash of the games hub before the choice: wait for what the list holds.
  if (asksMaterial && materialPending && !cardsChosenFor(location.search)) return <div className="min-h-dvh bg-background" aria-busy="true" />;
  if (EDITION_FEATURES.advancedStudy && isPrivateList && id && material && material.rules > 0 && !cardsChosenFor(location.search)) {
    return (
      <StudyMaterialChooser
        listTitle={list?.title ?? null}
        material={material}
        onCards={() => navigate({ search: withCardsChosen(location.search) }, { replace: true })}
        onRules={() => navigate(`/list/${id}/itens`)}
        onSequence={() => navigate(`/list/${id}/sequencia`)}
        onEdit={() => navigate(`/list/${id}`)}
        onBack={handleBack}
      />
    );
  }

  return (
    <div className="ape-content-safe-bottom min-h-screen bg-background">
      <div className="container mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Button variant="ghost" size="sm" onClick={handleBack} className="mb-3 sm:mb-4">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>

        <div className="mb-4 sm:mb-6">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold">Hub de jogos</h1>
            <ContextualHelp entryId="study.choose-mode" />
          </div>
          {loading ? (
            <Skeleton className="mt-2 h-4 w-48" />
          ) : (
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
              {isListRoute ? list?.title : collection?.name}
            </p>
          )}
          {activeTurmaId && (
            <p className="mt-2 text-xs font-medium text-primary">
              Glossário e contexto desta turma serão usados na sessão.
            </p>
          )}
        </div>

        <div className="mx-auto max-w-6xl space-y-4">
          {userId && (
            <div className="flex items-center justify-between rounded-lg border bg-card/95 p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 text-yellow-500" />
                <Label htmlFor="favorites-only" className="cursor-pointer">
                  <span className="font-medium">Estudar apenas favoritos</span>
                  <p className="text-xs text-muted-foreground">
                    {favoritesSyncing
                      ? "Atualizando favoritos..."
                      : favoritesCount > 0
                        ? `${favoritesCount} cards marcados como favorito`
                        : "Nenhum favorito nesta lista; o jogo usará todos sem apagar sua preferência."}
                  </p>
                </Label>
              </div>
              <Switch
                id="favorites-only"
                disabled={favoritesBusy}
                checked={effectivePreset.scope === "favorites"}
                onCheckedChange={(value) => updateForCurrentScope({ scope: value ? "favorites" : "all" })}
              />
            </div>
          )}

          <div className={isPersonalEdition() ? "grid-adaptive gap-3 [--grid-min:12rem] max-[359px]:grid-cols-1 min-[360px]:max-sm:grid-cols-2" : "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"}>
            {gameOptions.filter(({ mode }) => isModeAllowed(studyKindOf((list as { study_type?: string } | null | undefined)?.study_type), mode)).map(({ mode, visualKey, title, beta, recommended }) => {
              const visual = isPersonalEdition() ? { ...GAME_MODE_VISUALS[visualKey], assetSrc: undefined } : GAME_MODE_VISUALS[visualKey];
              return (
                <GameCardMotion
                  key={mode}
                  type="button"
                  onClick={() => startGame(mode)}
                  aria-label={`${title}: ${visual.description}`}
                  data-motion-surface="game-card"
                  data-motion-game={visualKey}
                  data-recommended={recommended ? "true" : undefined}
                  className={cn(
                    "group relative flex min-h-[10.5rem] flex-col items-center gap-1.5 rounded-xl border p-3 text-center shadow-sm sm:min-h-[15.5rem] sm:gap-2 sm:justify-center sm:p-4",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    recommended && !isPersonalEdition() && "border-primary/60 ring-2 ring-primary/15",
                    isPersonalEdition() ? "min-h-[9rem] justify-center bg-card hover:bg-muted" : visual.cardClass,
                  )}
                >
                  {recommended && (
                    <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[9px] font-extrabold tracking-wide text-primary-foreground shadow-sm">
                      RECOMENDADO
                    </span>
                  )}
                  {beta && (
                    <span data-calm={isPersonalEdition()} className="absolute right-2 top-2 rounded-full bg-red-600 data-[calm=true]:bg-muted data-[calm=true]:text-muted-foreground px-2 py-0.5 text-[9px] font-extrabold tracking-wide text-white shadow-sm">
                      BETA
                    </span>
                  )}
                  <div className="flex w-full min-w-0 flex-col items-center gap-2">
                    <div className={isPersonalEdition() ? "flex w-full items-center justify-center pt-2" : "flex h-[4.5rem] w-full items-center justify-center sm:h-32 md:h-36"}>
                      {isPersonalEdition() ? (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-foreground" aria-hidden="true" data-motion-icon="game-card">
                          <ModeLineIcon mode={visualKey} />
                        </span>
                      ) : visual.assetSrc ? (
                        <img
                          src={visual.assetSrc}
                          alt={visual.assetAlt ?? ""}
                          aria-hidden="true"
                          data-motion-icon="game-card"
                          className="pointer-events-none max-h-full max-w-full select-none object-contain"
                          width={visual.assetWidth}
                          height={visual.assetHeight}
                          loading="lazy"
                          decoding="async"
                          draggable="false"
                        />
                      ) : (
                        <span
                          className={cn(
                            "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-2xl shadow-sm",
                            visual.tileClass,
                          )}
                          aria-hidden="true"
                          data-motion-icon="game-card"
                          title={visual.emojiLabel}
                        >
                          {visual.emoji}
                        </span>
                      )}
                    </div>
                    <span className="min-w-0 sm:max-w-[9rem]">
                      <span className="block text-sm font-semibold leading-tight">{title}</span>
                      <span className="mt-1 block line-clamp-2 text-xs leading-snug text-muted-foreground">
                        {visual.description}
                      </span>
                    </span>
                  </div>
                </GameCardMotion>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default GamesHub;
