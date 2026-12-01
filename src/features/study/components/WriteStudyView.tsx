import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { StudyCardDeck } from "./StudyCardDeck";
import { getBalancedDirection, type RuntimeDirection } from "@/features/study/lib/runtimeStudySchedule";
import { resolveShortcutAction } from "@/features/study/lib/keyboardDispatch";
import { useShortcutMap } from "@/hooks/useKeyboardShortcuts";
import { useResolvedStudyGlossaryHints } from "@/features/study/hooks/useResolvedStudyGlossaryHints";

const LazyWriteStudyView = lazy(() =>
  import("./WriteStudyView.impl").then((module) => ({ default: module.WriteStudyView }))
);

type WriteStudyViewProps = ComponentProps<typeof LazyWriteStudyView> & { studyType?: string };

function findActionButton(root: HTMLElement, label: string): HTMLButtonElement | null {
  return Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find((button) =>
    button.textContent?.trim().toLocaleLowerCase().includes(label),
  ) ?? null;
}

function setStyle(element: HTMLElement | null, property: string, value: string) {
  element?.style.setProperty(property, value);
}

function clearStyle(element: HTMLElement | null, properties: string[]) {
  properties.forEach((property) => element?.style.removeProperty(property));
}

export const WriteStudyView = (props: WriteStudyViewProps) => {
  const cardKey = props.flashcardId || `${props.front}:${props.back}`;
  const rewriteLayerKey = `${props.rewriteSnapshotScope ?? "local"}|${props.flashcardId ?? "card"}|${props.front}|${props.back}`;
  const direction = getBalancedDirection(cardKey, props.direction as RuntimeDirection);
  const boundaryRef = useRef<HTMLDivElement>(null);
  const submitLockedRef = useRef(false);
  const submitUnlockTimerRef = useRef(0);
  const navigationLockedRef = useRef(false);
  const shortcuts = useShortcutMap();
  const glossaryHints = useResolvedStudyGlossaryHints({
    front: props.front,
    back: props.back,
    wordHints: props.wordHintsA,
    mergedHintsA: props.mergedHintsA,
    mergedHintsB: props.mergedHintsB,
    langA: props.langA,
    langB: props.langB,
    studyType: props.studyType,
  });

  useEffect(() => {
    submitLockedRef.current = false;
    navigationLockedRef.current = false;
    window.clearTimeout(submitUnlockTimerRef.current);
    return () => window.clearTimeout(submitUnlockTimerRef.current);
  }, [cardKey, direction]);

  useLayoutEffect(() => {
    const root = boundaryRef.current;
    if (!root) return;

    const media = window.matchMedia("(max-width: 639px)");
    let animationFrame = 0;
    let disposed = false;

    // Layout-only: este efeito NÃO cria, move ou remove a tradução do modo
    // Reescrever (renderizada declarativamente em WriteStudyView.impl.tsx).
    const applyLayout = () => {
      const skipButton = findActionButton(root, "pular");
      const hintButton = findActionButton(root, "dica");
      const correctButton = findActionButton(root, "corrigir");
      const row = skipButton?.parentElement ?? null;
      const dock = row?.parentElement ?? null;
      const labels = [
        skipButton?.querySelector<HTMLElement>("span") ?? null,
        hintButton?.querySelector<HTMLElement>("span") ?? null,
      ];

      if (media.matches && skipButton && hintButton && correctButton && row && dock) {
        setStyle(dock, "position", "static");
        setStyle(dock, "bottom", "auto");
        setStyle(dock, "width", "100%");
        setStyle(dock, "max-width", "100%");
        setStyle(dock, "min-width", "0");
        setStyle(dock, "overflow", "visible");
        setStyle(dock, "z-index", "20");

        setStyle(row, "display", "grid");
        setStyle(row, "grid-template-columns", "minmax(4.25rem, .85fr) minmax(4rem, .8fr) minmax(0, 1.8fr)");
        setStyle(row, "align-items", "stretch");
        setStyle(row, "width", "100%");
        setStyle(row, "min-width", "0");
        setStyle(row, "gap", ".5rem");

        [skipButton, hintButton, correctButton].forEach((button) => {
          setStyle(button, "display", "inline-flex");
          setStyle(button, "width", "100%");
          setStyle(button, "min-width", "0");
          setStyle(button, "height", "3rem");
          setStyle(button, "min-height", "3rem");
          setStyle(button, "padding-inline", ".5rem");
          setStyle(button, "justify-content", "center");
        });

        labels.forEach((label) => {
          setStyle(label, "display", "inline");
          setStyle(label, "margin-left", ".375rem");
          setStyle(label, "font-size", ".75rem");
        });
        return;
      }

      clearStyle(dock, ["position", "bottom", "width", "max-width", "min-width", "overflow", "z-index"]);
      clearStyle(row, ["display", "grid-template-columns", "align-items", "width", "min-width", "gap"]);
      [skipButton, hintButton, correctButton].forEach((button) => {
        clearStyle(button, ["display", "width", "min-width", "height", "min-height", "padding-inline", "justify-content"]);
      });
      labels.forEach((label) => clearStyle(label, ["display", "margin-left", "font-size"]));
    };

    const scheduleLayoutSync = () => {
      if (disposed) return;
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(applyLayout);
    };

    const observer = new MutationObserver(scheduleLayoutSync);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: ["class"],
    });
    media.addEventListener("change", scheduleLayoutSync);
    scheduleLayoutSync();

    return () => {
      disposed = true;
      observer.disconnect();
      media.removeEventListener("change", scheduleLayoutSync);
      window.cancelAnimationFrame(animationFrame);
    };
  }, [rewriteLayerKey, direction]);

  const runOnce = (action: () => void) => {
    if (navigationLockedRef.current) return;
    navigationLockedRef.current = true;
    action();
  };

  const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) return;

    const action = resolveShortcutAction(
      event.nativeEvent,
      shortcuts,
      { mode: "write", flowMode: "continuous", hasFeedback: false },
      { typing: true },
    );
    if (action !== "confirm" && action !== "skip") return;
    if (event.target instanceof HTMLTextAreaElement && event.key === "Enter" && event.shiftKey) return;

    event.preventDefault();
    event.stopPropagation();
    const label = action === "confirm" ? "corrigir" : "pular";
    findActionButton(event.currentTarget, label)?.click();
  };

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button) return;

    const buttonLabel = button.textContent?.toLocaleLowerCase() ?? "";
    // Qualquer ação que devolve o aluno ao campo de resposta reabre os dois
    // gates imediatamente (inclui "Reescrever agora", do fluxo Reescrita).
    if (buttonLabel.includes("tentar corrigir") || buttonLabel.includes("reescrever agora")) {
      submitLockedRef.current = false;
      navigationLockedRef.current = false;
      window.clearTimeout(submitUnlockTimerRef.current);
      return;
    }
    if (!buttonLabel.includes("corrigir")) return;

    const value = boundaryRef.current
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
      ?.value.trim();
    if (!value) return;

    if (submitLockedRef.current) {
      // Somente o duplo-clique/duplo-Enter imediato é descartado.
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // A fresh submission is a new attempt, even when the engine immediately
    // presents the same card again after an error in mastery mode. O gate é
    // temporário para nunca deixar "Corrigir" permanentemente inerte.
    submitLockedRef.current = true;
    navigationLockedRef.current = false;
    window.clearTimeout(submitUnlockTimerRef.current);
    submitUnlockTimerRef.current = window.setTimeout(() => {
      submitLockedRef.current = false;
    }, 700);
  };

  return (
    <StudyCardDeck
      cardKey={cardKey}
      density="compact"
      swipeNavigation={{
        onPrevious: props.onPrevious,
        canGoPrevious: props.canGoPrevious,
        canGoNext: false,
      }}
    >
      <div
        ref={boundaryRef}
        data-write-study-boundary="true"
        onKeyDownCapture={handleKeyDownCapture}
        onClickCapture={handleClickCapture}
      >
        <Suspense fallback={<div className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">Preparando modo Escrita...</div>}>
          <LazyWriteStudyView
            key={rewriteLayerKey}
            {...props}
            mergedHintsA={glossaryHints.mergedHintsA}
            mergedHintsB={glossaryHints.mergedHintsB}
            direction={direction}
            onCorrect={() => runOnce(props.onCorrect)}
            onIncorrect={() => runOnce(props.onIncorrect)}
            onSkip={() => runOnce(props.onSkip)}
          />
        </Suspense>
      </div>
    </StudyCardDeck>
  );
};
