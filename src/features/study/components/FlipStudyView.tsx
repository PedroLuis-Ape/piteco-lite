import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listIdFromPath, isPublicListPath } from "@/lib/listRoute";
import { useListPrimarySide } from "@/lib/useListPrimarySide";
import { primarySideToDirection } from "@/lib/primarySideDirection";
import { isSideAgnosticStudyType } from "@/features/study/lib/studyTypeConfig";
import { getMixedFlipSlotMode, isMixedStudySession } from "@/features/study/lib/runtimeStudySchedule";
import { StudyCardDeck } from "./StudyCardDeck";
import { FitText } from "./FitText";
import { useMotionTier } from "@/contexts/PerformanceContext";
import { DOOM_HOLD_DELAY_MS, HoldToSelectContext } from "../lib/wordSelection";
import { FlipDoomScrollViewport } from "./FlipDoomScrollViewport";
import { MixedSlotActivity } from "./MixedSlotActivity";
import type { WriteSessionSettings } from "@/features/study/lib/writeActivityMode";
import { useStudyImageSource } from "@/features/study/hooks/useStudyImageSource";

const LazyFlipStudyView = lazy(() =>
  import("./FlipStudyView.impl").then((module) => ({ default: module.FlipStudyView }))
);

/** Card vizinho entregue pelo Study: o viewport nunca redescobre a fila. */
export interface FlipDoomNeighborCard {
  id: string;
  term: string;
  translation: string;
  image_url_a?: string | null;
  image_url_b?: string | null;
}

type FlipStudyViewProps = ComponentProps<typeof LazyFlipStudyView> & {
  /** Configurações de escrita para o slot "write" das sessões mistas. */
  writeSettings?: WriteSessionSettings;
  /** General/open study does not assign semantic meaning to physical A/B sides. */
  studyType?: string;
  /** The session alternates sides card by card, so "main side" and "first in this session" would say nothing true. */
  sessionDirectionMixed?: boolean;
  /**
   * Preferências de sessão controladas pelo Study (dono único). Elas saíram da
   * superfície do jogo: o card não divide espaço com configuração.
   */
  doomScrollPreference?: boolean;
  /**
   * Passar do último card no Doom Scroll termina a atividade como nos outros modos (a mesma tela de conclusão).
   * Sem ele, o próprio Doom mostra o cartão "Você chegou ao fim".
   */
  onDoomReachEnd?: () => void;
  entryAudioPreference?: boolean;
  /** Ação canônica de navegação/skip do Study para o gesto vertical. */
  onDoomNext?: () => void;
  canDoomGoNext?: boolean;
  /** O card atual é o último: a seta para frente vira "Concluir". */
  isLastCard?: boolean;
  /** Vizinho imediato entregue pelo engine; o viewport não redescobre a fila. */
  doomPreviousCard?: FlipDoomNeighborCard;
  /** The card after this one, which comes forward from behind when this one is pushed away. */
  doomNextCard?: FlipDoomNeighborCard;
  /** Quantos ghosts a pilha pode exibir (0..2). */
  doomNextDepth?: number;
  /** Reinicia a mesma sessão quando o usuário chega ao fim do Doom Scroll. */
  onDoomRestart?: () => void | Promise<void>;
  doomRestarting?: boolean;
};

function StudyModeFallback() {
  return (
    <div className="flex min-h-64 w-full items-center justify-center text-sm text-muted-foreground">
      Preparando modo Flip...
    </div>
  );
}

function useMobileFlipViewport(): boolean {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 639px)").matches : false,
  );

  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  return mobile;
}

function DoomAdjacentPreview({
  card,
  direction,
  labelA,
  labelB,
}: {
  card: FlipDoomNeighborCard | null;
  direction: string;
  labelA?: string;
  labelB?: string;
}) {
  const showBFirst = direction === "b-a";
  const preloaded = useStudyImageSource(card ? (showBFirst ? card.image_url_b : card.image_url_a) : null);
  if (!card) return null;
  const text = showBFirst ? card.translation : card.term;
  const label = showBFirst ? labelB : labelA;
  const imageUrl = preloaded.url;

  // Fills the flashcard's own box, with its look: what comes forward is the card that is about to be there.
  return (
    <Card className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-br from-card to-primary/10 px-3 pb-3 pt-2.5 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.9)] sm:px-6">
      <div className="flex w-full shrink-0 items-center">
        <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
          {label || (showBFirst ? "Definição" : "Termo")}
        </span>
      </div>
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center pt-2">
        {imageUrl && (
          <img
            src={imageUrl}
            alt=""
            className="mb-3 max-h-20 max-w-[70%] rounded-lg object-contain"
            loading="eager"
            decoding="async"
          />
        )}
        {/* The card that comes forward follows the same sizing as the card itself: whole words, never cut. */}
        <FitText measureKey={text} range="card" className="flex-1" textClassName="text-balance px-1 text-center font-semibold leading-snug sm:px-4">
          {text}
        </FitText>
      </div>
    </Card>
  );
}

export const FlipStudyView = (props: FlipStudyViewProps) => {
  const listId = useMemo(() => listIdFromPath(window.location.pathname), []);
  const publicRoute = useMemo(() => isPublicListPath(window.location.pathname), []);
  const sideAgnosticStudy = isSideAgnosticStudyType(props.studyType);
  const { side } = useListPrimarySide(sideAgnosticStudy ? null : listId, publicRoute);
  const cardKey = props.flashcardId || `${props.front}:${props.back}`;
  const mixedSlotMode = isMixedStudySession() ? getMixedFlipSlotMode(cardKey) : null;
  const autoSpeakOnCardChange = props.entryAudioPreference ?? false;
  const doomScrollEnabled = props.doomScrollPreference ?? false;
  const [doomReachedEnd, setDoomReachedEnd] = useState(false);
  const mobileViewport = useMobileFlipViewport();
  const doomScrollActive = doomScrollEnabled && mobileViewport && !mixedSlotMode;
  const doomTerminalEnabled = props.studyFlowMode !== "mastery_rounds";
  // Leve: no stack of cards waiting behind, one surface less to draw while the finger moves.
  const motionTier = useMotionTier();
  const doomPreviousCard = props.doomPreviousCard ?? null;
  // A profundidade da pilha vem do engine; quando o Study não informa,
  // assumimos um ghost e nunca inventamos cards.
  const doomNextDepth = Math.max(
    0,
    Math.min(2, props.doomNextDepth ?? (props.canGoNext === false ? 0 : 1)),
  );
  const scheduledCardRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // O disparo do áudio de entrada é responsabilidade da view do Flip (contrato
    // de TTS), não de um clique simulado em botão do DOM.
    scheduledCardRef.current = cardKey;
  }, [cardKey]);

  useEffect(() => {
    // Qualquer troca real de card (ou saída do Doom Scroll) encerra o estado
    // terminal. Em decks de um único card, o botão de restart também limpa
    // explicitamente esse estado antes de reiniciar o engine.
    setDoomReachedEnd(false);
  }, [cardKey, doomScrollActive]);

  const handleDoomRestart = () => {
    setDoomReachedEnd(false);
    void props.onDoomRestart?.();
  };

  if (mixedSlotMode) {
    return (
      <MixedSlotActivity
        mode={mixedSlotMode}
        studyType={props.studyType}
        front={props.front}
        back={props.back}
        hint={props.hint}
        direction={props.direction}
        writeSettings={props.writeSettings}
        flashcardId={props.flashcardId}
        imageUrlA={props.imageUrlA}
        imageUrlB={props.imageUrlB}
        onChangeImage={props.onChangeImage}
        wordHintsA={props.wordHintsA}
        mergedHintsA={props.mergedHintsA}
        mergedHintsB={props.mergedHintsB}
        langA={props.langA}
        langB={props.langB}
        labelA={props.labelA}
        labelB={props.labelB}
        isFavorite={props.isFavorite}
        isRedListed={props.isRedListed}
        onToggleFavorite={props.onToggleFavorite}
        onToggleRedList={props.onToggleRedList}
        isSpecial={props.isSpecial}
        onToggleSpecial={props.onToggleSpecial}
        onCorrect={props.onKnew}
        onIncorrect={props.onDidntKnow}
        onPrevious={props.onPrevious}
        canGoPrevious={props.canGoPrevious}
        layerCount={props.layerCount}
        layersVisitedCount={props.layersVisitedCount}
        onOpenLayers={props.onOpenLayers}
      />
    );
  }

  const audioAvailable = props.ttsEnabled !== false;

  const flipView = (
    <Suspense fallback={<StudyModeFallback />}>
      <LazyFlipStudyView
        {...props}
        autoSpeakOnCardChange={autoSpeakOnCardChange && audioAvailable && !mixedSlotMode}
        hideNavigationControls={doomScrollActive}
      />
    </Suspense>
  );

  const doomEndScreen = (
    <Card
      data-doom-end-screen="true"
      className="flex min-h-[24rem] w-full flex-col items-center justify-center gap-5 px-6 py-10 text-center shadow-sm"
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
        <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
      </div>
      <div className="max-w-sm space-y-2">
        <h2 className="text-2xl font-bold">Você chegou ao fim</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Essa sequência terminou. Você pode jogar novamente desde o primeiro card.
        </p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={handleDoomRestart}
          disabled={!props.onDoomRestart || props.doomRestarting}
        >
          {props.doomRestarting
            ? <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            : <RotateCcw className="mr-2 h-5 w-5" />}
          {props.doomRestarting ? "Reiniciando..." : "Jogar novamente"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => setDoomReachedEnd(false)}
          disabled={props.doomRestarting}
        >
          Voltar ao último card
        </Button>
      </div>
    </Card>
  );

  const deck = doomScrollActive ? (
    doomReachedEnd ? doomEndScreen : (
      <HoldToSelectContext.Provider value={DOOM_HOLD_DELAY_MS}>
      <FlipDoomScrollViewport
        enabled
        cardKey={cardKey}
        current={flipView}
        previous={(
          <DoomAdjacentPreview
            card={doomPreviousCard}
            direction={props.direction}
            labelA={props.labelA}
            labelB={props.labelB}
          />
        )}
        next={props.doomNextCard ? (
          <DoomAdjacentPreview
            card={props.doomNextCard}
            direction={props.direction}
            labelA={props.labelA}
            labelB={props.labelB}
          />
        ) : undefined}
        ghostCount={motionTier === "minimal" ? 0 : doomNextDepth}
        canGoPrevious={props.canGoPrevious !== false && Boolean(props.onPrevious)}
        canGoNext={(props.canDoomGoNext ?? props.canGoNext) !== false}
        onPrevious={props.onPrevious}
        onNext={props.onDoomNext ?? props.onNext}
        onReachEnd={doomTerminalEnabled ? (props.onDoomReachEnd ?? (() => setDoomReachedEnd(true))) : undefined}
        className="pb-32"
      />
      </HoldToSelectContext.Provider>
    )
  ) : (
    <StudyCardDeck
      cardKey={cardKey}
      density={props.fastMode ? "regular" : "tall"}
      // Dono único de swipe no Flip clássico. O Doom Scroll preserva o motor
      // e troca apenas a superfície de navegação no mobile.
      swipeNavigation={{
        onNext: props.onNext,
        onPrevious: props.onPrevious,
        canGoNext: props.canGoNext,
        canGoPrevious: props.canGoPrevious,
      }}
    >
      {flipView}
    </StudyCardDeck>
  );

  const primaryLabel = side === "b" ? props.labelB : props.labelA;
  const sessionLabel = props.direction === "b-a" ? props.labelB : props.direction === "a-b" ? props.labelA : "Misto";
  const followsPrimary = props.direction === primarySideToDirection(side);

  return (
    <div ref={rootRef} className="w-full space-y-2">
      <div className="flex flex-wrap justify-center gap-2 text-[11px]">
        {listId && !sideAgnosticStudy && !props.sessionDirectionMixed && (
          <>
            <span className="rounded-full bg-primary/10 px-2 py-1 font-semibold text-primary">
              Principal: {primaryLabel}
            </span>
            {!followsPrimary && (
              <span className="rounded-full bg-amber-500/10 px-2 py-1 font-medium text-amber-700 dark:text-amber-300">
                Primeiro nesta sessão: {sessionLabel}
              </span>
            )}
          </>
        )}
      </div>
      {deck}
    </div>
  );
};
