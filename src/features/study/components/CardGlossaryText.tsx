/**
 * The card text of the Lite: plain text whose words and expressions with a meaning stored in the card can be opened by
 * tap, click, Enter or Space. Works offline and reads nothing but the card (lib/cardGlossary.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTTS } from "@/features/study/hooks/useTTS";
import { meaningGivesAnswer, segmentCardGlossary, type CardGlossaryEntry } from "@/features/study/lib/cardGlossary";
import { armGlossaryDismissGuard } from "@/features/study/lib/glossaryDismissGuard";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { parseSemanticText } from "@/lib/semanticText";
import { cn } from "@/lib/utils";
import { renderNodesRange, withBold } from "./SemanticText";
import { getSpeechRate } from "./SpeechRateControl";

interface CardGlossaryTextProps {
  text: string;
  wordHints?: unknown;
  mergedHints?: MergedHint[];
  className?: string;
  /** Offers to hear the word (off when reading aloud is off for the list). */
  canSpeak?: boolean;
  speakLang?: string;
  side: "A" | "B";
  /** The answer the student still has to give. A meaning equal to it stays hidden until then. */
  pendingAnswer?: string;
}

export function CardGlossaryText({ text, wordHints, mergedHints, className, canSpeak = false, speakLang, side, pendingAnswer }: CardGlossaryTextProps) {
  // Colour and bold markers are formatting: the meanings are looked up in the text the student sees.
  const nodes = useMemo(() => parseSemanticText(text), [text]);
  const segments = useMemo(() => {
    const visible = nodes.map((node) => node.text).join("");
    return FEATURE_FLAGS.word_hints_enabled ? segmentCardGlossary(visible, { mergedHints, wordHints, side }) : [];
  }, [mergedHints, nodes, side, wordHints]);

  return (
    <span className={className} data-card-text-side={side}>
      {segments.some((segment) => segment.entries.length > 0)
        ? segments.map((segment) => (segment.entries.length > 0 ? (
          <GlossaryWord
            key={segment.startIndex}
            value={segment.value}
            entries={segment.entries}
            canSpeak={canSpeak}
            speakLang={speakLang}
            pendingAnswer={pendingAnswer}
          >
            {renderNodesRange(nodes, segment.startIndex, segment.endIndex)}
          </GlossaryWord>
        ) : (
          <span key={segment.startIndex}>{renderNodesRange(nodes, segment.startIndex, segment.endIndex)}</span>
        )))
        : withBold(text)}
    </span>
  );
}

function GlossaryWord({ value, entries, canSpeak, speakLang, pendingAnswer, children }: {
  value: string;
  entries: CardGlossaryEntry[];
  canSpeak: boolean;
  speakLang?: string;
  pendingAnswer?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { speak } = useTTS();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // A press outside only closes the meaning. Radix waits for the click of a touch, and by then the card behind has
  // already turned; closing here and swallowing the rest of the same press keeps the card as it is.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || contentRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      armGlossaryDismissGuard(document);
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const listen = () => {
    const rate = getSpeechRate();
    void speak(value, { langOverride: speakLang, rate, mode: rate === 0.5 ? "word-by-word" : "natural" });
  };
  // Enter and Space open the word; they must not also answer or turn the card.
  const keepKeyHere = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") event.stopPropagation();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          data-card-glossary-word="true"
          data-doom-scroll-drag-through="true"
          aria-label={`${value}: ver significado`}
          className={cn(
            "-mx-0.5 inline cursor-pointer rounded-sm border-0 border-b-2 border-dashed border-primary bg-transparent px-0.5 py-0 font-inherit text-inherit",
            "transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            open && "bg-primary/10",
          )}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={keepKeyHere}
          onKeyUp={keepKeyHere}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        data-card-glossary="true"
        aria-label={`Significado de ${value}`}
        side="bottom"
        sideOffset={8}
        collisionPadding={12}
        className="z-[80] w-[min(20rem,calc(100vw-1.5rem))] space-y-3 bg-background text-left text-base font-normal"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={keepKeyHere}
        onKeyUp={keepKeyHere}
      >
        {entries.map((entry, index) => {
          const visible = entry.meanings.filter((meaning) => !meaningGivesAnswer(meaning.text, pendingAnswer));
          return (
            <div key={entry.text} className={cn("space-y-1", index > 0 && "border-t pt-3")} data-card-glossary-entry={entry.text}>
              <div className="flex items-start justify-between gap-2">
                <p lang={speakLang} className="min-w-0 break-words pt-0.5 font-bold">{index === 0 ? value : entry.text}</p>
                {index === 0 && canSpeak && (
                  <button
                    type="button"
                    aria-label={`Ouvir ${value}`}
                    className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={listen}
                  >
                    <Volume2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {visible.map((meaning) => (
                <div key={meaning.text}>
                  <p className="break-words">{meaning.text}</p>
                  {meaning.note && <p className="break-words text-sm text-muted-foreground">{meaning.note}</p>}
                </div>
              ))}
              {visible.length < entry.meanings.length && (
                <p className="text-sm text-muted-foreground">Este significado é a resposta do card. Ele aparece depois que você responder ou virar o card.</p>
              )}
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
