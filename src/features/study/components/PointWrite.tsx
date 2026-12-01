import { EDITION_FEATURES } from "@/editions/features";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { judgePointWrite } from "../lib/pointWrite";
import { SemanticText } from "./SemanticText";

export interface PointWriteProps {
  /** The text of the face being viewed (formatting markers are ignored). The answer is the face itself. */
  expected: string;
  /** The language label of this face, for the field's name ("English", "Português"). */
  label: string;
  /** A new card closes the box: the writing belongs to one card. */
  cardKey: string;
  /** Opened or closed: the card pauses what it was doing (the sequence) and gives the keyboard to the field. */
  onOpenChange?: (open: boolean) => void;
  /** The existing Flip result/navigation flow, called once when the learner finishes this card. */
  onFinalize: () => void;
  className?: string;
}

type Verdict = "idle" | "wrong" | "correct";

/** Phones: the card is small and the keyboard takes half the screen, so the writing docks at the bottom instead. */
const SHEET_QUERY = "(max-width: 639px)";
const wantsSheet = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(SHEET_QUERY).matches;

/** How much of the layout viewport the on-screen keyboard covers (0 when it is closed or the WebView resizes for it). */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !viewport) { setInset(0); return; }
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => { viewport.removeEventListener("resize", update); viewport.removeEventListener("scroll", update); };
  }, [active]);
  return inset;
}

/**
 * Escrita pontual: the pencil opens the writing field immediately. Each exact spelling adds one auxiliary repetition,
 * clears the field and keeps focus; the learner can repeat without a limit. Wrong spellings show feedback but do not
 * count or move the card. Only the learner's explicit finalization calls the existing card result/navigation flow,
 * once. Canceling closes the exercise without changing study progress.
 *
 * Layout: on a computer the box sits at the bottom of the card face. On a phone it docks at the bottom of the screen
 * (above the keyboard), repeats the text to write and keeps the card face in view above it, so nothing is covered.
 *
 * One shared component for every way of studying a card in Flip (gamified, extended, scrolling, normal, layers,
 * Reforço, attention points). Enter confirms and Escape cancels. While the field has focus, session shortcuts are blocked
 * by the global router. Suggestions, auto-correction and auto-capitalisation stay off for spelling practice.
 */
function PointWriteImpl({ expected, label, cardKey, onOpenChange, onFinalize, className }: PointWriteProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(0);
  const [value, setValue] = useState("");
  const [verdict, setVerdict] = useState<Verdict>("idle");
  const [sheet, setSheet] = useState(false);
  const keyboard = useKeyboardInset(open && sheet);
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const face = useRef<HTMLElement | null>(null);
  const openRef = useRef(false);
  const finalizedRef = useRef(false);

  const change = (next: boolean) => {
    openRef.current = next;
    setOpen(next);
    onOpenChange?.(next);
    if (next) {
      finalizedRef.current = false;
      // The card face (the pencil's box) stays in view above the docked sheet.
      face.current = opener.current?.parentElement ?? null;
      setSheet(wantsSheet());
    } else { setDone(0); setValue(""); setVerdict("idle"); }
  };

  // The writing belongs to one card: a new card closes the box.
  useEffect(() => {
    if (openRef.current) change(false);
    else finalizedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey]);

  // Focus when the exercise opens and after every correct answer so the mobile keyboard can stay available.
  // In the card, the field scrolls into view; docked at the bottom, the card face does.
  useEffect(() => {
    if (!open) return;
    const show = () => (sheet ? face.current : field.current)?.scrollIntoView({ block: sheet ? "start" : "center", behavior: "smooth" });
    field.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(show, 250);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", show);
    return () => { window.clearTimeout(timer); viewport?.removeEventListener("resize", show); };
  }, [done, open, sheet]);

  const check = () => {
    const result = judgePointWrite(value, expected);
    if (result === "empty") return;
    if (result === "wrong") { setVerdict("wrong"); return; }

    setDone((count) => count + 1);
    setValue("");
    setVerdict("correct");
  };

  const finalize = () => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    change(false);
    onFinalize();
  };

  const swallow = { "data-no-card-swipe": "true", "data-no-doom-scroll": "true" } as const;

  if (!open) {
    return (
      <button
        ref={opener}
        type="button"
        {...swallow}
        onClick={(event) => { event.stopPropagation(); change(true); }}
        aria-label={`Praticar a escrita (${label})`}
        title="Praticar a escrita"
        data-point-write="open"
        className={cn(
          "absolute bottom-1.5 right-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground/70",
          "hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          className,
        )}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  }

  const body: ReactNode = (
    <>
      <p className="mb-1.5 flex min-h-6 items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">Escreva em {label}</span>
        <span data-point-write="progress" className="shrink-0 rounded-full bg-muted px-2 py-0.5 font-medium tabular-nums text-foreground">
          {done} {done === 1 ? "repetição correta" : "repetições corretas"}
        </span>
      </p>
      {/* Docked at the bottom, the card may be under the keyboard: the text to write is repeated here. */}
      {sheet ? (
        <p data-point-write="target" className="mb-2 line-clamp-3 break-words rounded-lg bg-muted/50 px-3 py-1.5 text-sm leading-snug">
          <SemanticText text={expected} />
        </p>
      ) : null}
      <textarea
        ref={field}
        value={value}
        rows={2}
        autoFocus
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-label={`Escreva o texto em ${label}`}
        onChange={(event) => { setValue(event.target.value); if (verdict !== "idle") setVerdict("idle"); }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") { event.preventDefault(); change(false); return; }
          if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); check(); }
        }}
        className={cn(
          "block min-h-[3.25rem] w-full resize-none rounded-lg border bg-background px-3 py-2 text-base leading-snug outline-none focus-visible:ring-2 focus-visible:ring-ring",
          verdict === "wrong" && "border-destructive",
          verdict === "correct" && "border-primary",
        )}
      />
      <div role="status" aria-live="polite" className="min-h-5 py-1 text-sm leading-tight">
        {verdict === "wrong" && <span className="text-destructive">Resposta incorreta. Corrija e tente novamente.</span>}
        {verdict === "correct" && <span className="font-medium text-primary">Certo. Escreva novamente ou finalize este card.</span>}
      </div>
      {/* One row: cancel, check, finish. Every target is at least 44 px. */}
      <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
        <button type="button" onClick={() => change(false)} className="flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium hover:bg-muted/60">Cancelar</button>
        <button type="button" onClick={check} disabled={!value.trim()} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-primary px-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> Conferir
        </button>
        <button type="button" data-point-write="finalize" onClick={finalize} className="flex min-h-11 items-center justify-center rounded-lg border border-primary/60 px-2 text-sm font-semibold text-primary hover:bg-primary/10">
          Finalizar
        </button>
      </div>
    </>
  );

  const box = (
    <div
      {...swallow}
      data-point-write="box"
      data-point-write-layout={sheet ? "sheet" : "card"}
      role="group"
      aria-label={`Escrita pontual (${label})`}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); change(false); } }}
      style={sheet ? { bottom: keyboard } : undefined}
      className={sheet
        ? "fixed inset-x-0 z-[70] max-h-[70dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-card px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 text-left shadow-[0_-8px_24px_rgba(0,0,0,0.25)]"
        : "absolute inset-x-2 bottom-2 z-20 max-h-[calc(100%-1rem)] overflow-y-auto rounded-xl border border-border bg-card p-2.5 text-left shadow-lg"}
    >
      {body}
    </div>
  );

  return sheet && typeof document !== "undefined" ? createPortal(box, document.body) : box;
}

/** Escrita Pontual is not part of the Lite edition (the Write game stays). */
export function PointWrite(props: PointWriteProps) {
  return EDITION_FEATURES.pointWriting ? <PointWriteImpl {...props} /> : null;
}
