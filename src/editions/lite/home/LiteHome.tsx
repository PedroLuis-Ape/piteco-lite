/**
 * Início of the Piteco Lite (spec 3.1, "tela inicial simplificada").
 *
 * The Personal home's look (welcome banner with the mascot, the three stat stickers, the resume card, recent folders
 * and lists) without anything the Lite does not have: no Reforço, no store, no classes, no profile page, no search.
 * What the student came to do comes first: continue (only with a practice in progress), create cards, import, or
 * create with an AI. The numbers and the recent lists come after.
 */
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, PenLine, Play, Sparkles, Upload } from "lucide-react";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { ApeCardFolder } from "@/components/ape/ApeCardFolder";
import { ApeCardList } from "@/components/ape/ApeCardList";
import { ApeSectionTitle } from "@/components/ape/ApeSectionTitle";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonalStatTile } from "@/features/home/PersonalStatTile";
import { buildStudyResumeRoute } from "@/features/study/lib/studyResumeRoute";
import { useHomeData } from "@/hooks/useHomeData";
import { useLatestStudyResume } from "@/hooks/useLatestStudyResume";
import { loadStudyActivity } from "@/local/studyActivity";
import pitecoMascot from "@/assets/piteco-logo.png";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia!";
  if (hour < 18) return "Boa tarde!";
  return "Boa noite!";
}

const START_ACTIONS = [
  { label: "Criar flashcards", description: "Escreva a frente e o verso e comece a estudar", icon: PenLine, path: "/create" },
  { label: "Importar material", description: "Escolha o arquivo da aula ou cole o texto", icon: Upload, path: "/import" },
  { label: "Criar com IA", description: "Copie um pedido pronto, use na sua IA e cole a resposta aqui", icon: Sparkles, path: "/import?ia=1" },
] as const;

export default function LiteHome() {
  const navigate = useNavigate();
  const { recents, recentFolders, stats, loading } = useHomeData();
  const { resume } = useLatestStudyResume();
  const [opening, setOpening] = useState(false);
  const { data: activity, isLoading: activityLoading } = useQuery({
    queryKey: ["study-activity"],
    queryFn: () => loadStudyActivity(),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const lists = (Array.isArray(recents) ? recents.filter(Boolean) : []).filter((list) => typeof list?.id === "string").slice(0, 4);
  const folders = (Array.isArray(recentFolders) ? recentFolders.filter(Boolean) : []).slice(0, 3);
  const totalLists = Number(stats?.total_lists) || 0;
  const weeklyPoints = activity?.weeklyPoints ?? 0;
  const streakDays = activity?.streakDays ?? 0;
  const statsLoading = loading || activityLoading;
  const empty = !loading && totalLists === 0 && folders.length === 0;

  const resumeRoute = useMemo(
    () => (resume ? buildStudyResumeRoute({ path: resume.path, sessionId: resume.sessionId }) : null),
    [resume],
  );
  const percent = resume && resume.totalCards > 0 ? Math.min(100, Math.round((resume.progressCount / resume.totalCards) * 100)) : 0;
  // A double tap must not open two navigations or two sessions.
  const continueStudy = useCallback(() => {
    if (opening || !resumeRoute) return;
    setOpening(true);
    navigate(resumeRoute);
  }, [navigate, opening, resumeRoute]);

  return (
    <div className="ape-content-safe-bottom min-h-screen bg-background pb-24">
      <ApeAppBar title="Início" variant="home" showSearch={false} />
      <div className="page-wide space-y-6 px-4 pt-4 lg:px-8 xl:px-12">
        <Card className="welcome-banner border-0" data-tour="home-welcome">
          <CardContent className="relative p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-bold leading-tight sm:text-2xl">{greeting()}</h2>
                <p className="text-sm text-muted-foreground">
                  {empty ? "Crie o seu primeiro card ou importe o material da aula." : resume ? "Continue de onde parou ou crie cards novos." : "Escolha uma lista ou crie cards novos."}
                </p>
              </div>
              <img src={pitecoMascot} alt="" aria-hidden="true" className="helice-mascot" />
            </div>
          </CardContent>
        </Card>

        {resume && resumeRoute ? (
          <Card className="ape-interactive-card overflow-hidden border-border" data-sticker="leaf" data-resume-card="true">
            <CardContent className="p-5">
              <p className="mb-1 text-sm text-muted-foreground">Continuar estudando</p>
              <h3 className="mb-2 line-clamp-2 break-words text-base font-semibold">{resume.title || "Sua última prática"}</h3>
              {resume.totalCards > 0 && (
                <div className="mb-3 space-y-1">
                  <Progress value={percent} className="h-2" />
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {resume.progressCount} de {resume.totalCards} cards
                  </p>
                </div>
              )}
              <Button onClick={continueStudy} disabled={opening} className="ape-motion-button min-h-[44px] w-full sm:w-auto">
                <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                {opening ? "Abrindo…" : "Continuar"}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <section className="space-y-3" data-tour="home-start">
          <ApeSectionTitle>{empty ? "Para começar" : "Criar e importar"}</ApeSectionTitle>
          <div className="grid-adaptive items-stretch gap-2.5 sm:gap-3 [--grid-min:16rem]">
            {START_ACTIONS.map(({ label, description, icon: Icon, path }) => (
              <button
                key={path}
                type="button"
                onClick={() => navigate(path)}
                className="ape-interactive-card flex min-h-[44px] items-start gap-3 rounded-[14px] border border-border bg-card p-4 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-sm text-muted-foreground">{description}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <div data-motion-stagger data-tour="home-stats" className="grid grid-cols-3 gap-2 sm:gap-3 xl:gap-4">
          <PersonalStatTile tone="sun" emoji="⭐" value={weeklyPoints} unit="pontos" label="Pontos da semana" hint="1 por resposta, +1 se acertou. Desde segunda." loading={statsLoading} />
          <PersonalStatTile
            tone="tangerine"
            emoji="🔥"
            value={streakDays}
            unit={streakDays === 1 ? "dia" : "dias"}
            label={streakDays === 1 ? "Dia seguido" : "Dias seguidos"}
            hint={activity?.studiedToday ? "Você já estudou hoje." : streakDays > 0 ? "Estude hoje para não perder." : "Dias seguidos estudando."}
            loading={statsLoading}
          />
          <PersonalStatTile tone="blue" emoji="📋" value={totalLists} unit="listas" label="Listas" loading={loading} />
        </div>

        <div className="grid items-start gap-6 2xl:grid-cols-2" data-tour="home-recents">
          {(loading || folders.length > 0) && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <ApeSectionTitle>Pastas recentes</ApeSectionTitle>
                <Button variant="ghost" size="sm" onClick={() => navigate("/folders")} className="min-h-[36px] w-auto shrink-0 px-3 text-primary hover:text-primary">
                  Ver tudo
                  <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : (
                <div className="grid-adaptive items-start gap-2.5 sm:gap-3">
                  {folders.map((folder) => (
                    <ApeCardFolder
                      key={folder.id}
                      toneId={folder.id}
                      title={folder.title}
                      listCount={folder.list_count}
                      cardCount={folder.card_count}
                      emoji={folder.emoji}
                      onClick={() => navigate(`/folder/${folder.id}`)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {lists.length > 0 && !loading && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <ApeSectionTitle>Listas recentes</ApeSectionTitle>
                <Button variant="ghost" size="sm" onClick={() => navigate("/folders")} className="min-h-[36px] w-auto shrink-0 px-3 text-primary hover:text-primary">
                  Ver tudo
                  <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              <div className="grid-adaptive items-start gap-2.5 sm:gap-3 [--grid-min:22rem]">
                {lists.map((list) => (
                  <ApeCardList
                    key={list.id}
                    toneId={list.id}
                    title={list.title || "Lista sem nome"}
                    cardCount={Number(list.count) || 0}
                    badge={list.folder_name || "Sem pasta"}
                    emoji={list.emoji}
                    onClick={() => navigate(`/list/${list.id}`)}
                    onPlayClick={() => navigate(`/list/${list.id}/games`)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
