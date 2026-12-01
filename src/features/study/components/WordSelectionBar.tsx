import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { BookmarkPlus, Rows3, Text, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface WordSelectionBarProps {
  open: boolean;
  words: string[];
  saving: boolean;
  sentence: { available: boolean; saved: boolean };
  onWords: () => void;
  onExpression: () => void;
  onSentence: () => void;
  onCancel: () => void;
}

/**
 * The actions of selection mode, at the bottom of the screen where a thumb reaches them, above the phone's safe area.
 * Not a dialog: the card stays visible, and nothing is saved until a button is pressed.
 */
export function WordSelectionBar({ open, words, saving, sentence, onWords, onExpression, onSentence, onCancel }: WordSelectionBarProps) {
  const bar = useRef<HTMLDivElement>(null);
  // The bar covers the bottom of the screen: the page gets that much room below, and the card text is scrolled above
  // the bar, so every word of it can still be tapped (on a small phone the text would otherwise sit under the bar).
  useLayoutEffect(() => {
    const element = bar.current;
    if (!open || !element || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const place = () => {
      const height = element.getBoundingClientRect().height;
      root.style.setProperty("--piteco-word-bar-height", `${Math.ceil(height)}px`);
      const text = document.querySelector<HTMLElement>('[data-word-selecting="true"]');
      const box = text?.getBoundingClientRect();
      const limit = window.innerHeight - height - 8;
      if (box && box.bottom > limit) window.scrollBy({ top: Math.min(box.bottom - limit, Math.max(0, box.top - 8)) });
    };
    root.classList.add("piteco-word-bar-open");
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.classList.remove("piteco-word-bar-open");
      root.style.removeProperty("--piteco-word-bar-height");
    };
  }, [open]);
  if (!open || typeof document === "undefined") return null;
  const count = words.length;
  return createPortal(
    <div
      ref={bar}
      role="region"
      aria-label="Seleção para o reforço"
      data-word-selection-bar="true"
      className="fixed inset-x-0 bottom-0 z-[70] border-t border-primary/30 bg-background/95 shadow-[0_-10px_30px_rgba(0,0,0,0.28)] backdrop-blur"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="mx-auto w-full max-w-3xl space-y-2 px-3 pt-3">
        <p className="min-w-0 text-sm leading-snug" role="status" aria-live="polite">
          {count === 0 ? (
            <span className="text-muted-foreground">Toque nas palavras do card para marcar.</span>
          ) : (
            <>
              <span className="font-semibold">{count} {count === 1 ? "palavra marcada" : "palavras marcadas"}:</span>{" "}
              <span className="break-words">{words.join(" · ")}</span>
            </>
          )}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button type="button" className="min-h-11 gap-1.5" disabled={count === 0 || saving} onClick={onWords}>
            <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {count > 1 ? "Palavras separadas" : "Salvar palavra"}
          </Button>
          <Button type="button" variant="secondary" className="min-h-11 gap-1.5" disabled={count < 2 || saving} onClick={onExpression}>
            <Text className="h-4 w-4 shrink-0" aria-hidden="true" />
            Como expressão
          </Button>
          {sentence.available ? (
            <Button type="button" variant="outline" className="min-h-11 gap-1.5" disabled={sentence.saved || saving} onClick={onSentence}>
              <Rows3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {sentence.saved ? "Frase já salva" : "Frase inteira"}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="min-h-11 gap-1.5" onClick={onCancel}>
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            Cancelar
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
