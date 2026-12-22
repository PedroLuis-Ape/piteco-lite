import { EDITION_FEATURES } from "@/editions/features";
import { Fragment, useContext } from "react";
import "./wordSelection.css";
import { HOLD_MOVE_TOLERANCE, HoldToSelectContext, selectableWords, wordAtPoint, WordSelectionContext, type SelectableWord } from "../lib/wordSelection";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Layers3, Lightbulb, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { parseSemanticText, renderedSemanticText } from "@/lib/semanticText";
import { colorAt, renderNodesRange, withBold } from "./SemanticText";

export { withBold };
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTTS } from "@/features/study/hooks/useTTS";
import type { MergedHint } from "@/features/study/lib/glossaryMerge";
import { folderGlossaryIdentity } from "@/features/study/lib/folderGlossaryCompact";
import { armGlossaryDismissGuard } from "@/features/study/lib/glossaryDismissGuard";
import { CardGlossaryText } from "./CardGlossaryText";
import { getSpeechRate } from "./SpeechRateControl";
import {
  buildLayeredTextSegments,
  definitionsFromMergedHints,
  definitionsFromWordHints,
  prioritizeLayeredHintMatches,
  type LayeredHintMatch,
} from "@/features/study/lib/glossaryLayers";
import {
  buildGlossaryNoteTarget,
  GLOSSARY_NOTE_MAX_LENGTH,
  sanitizeGlossaryNote,
} from "@/features/study/lib/glossaryNote";
import { useInGameGlossaryNote } from "@/features/study/hooks/useInGameGlossaryNote";

interface InteractiveTextProps {
  text: string;
  wordHints?: unknown;
  mergedHints?: MergedHint[];
  className?: string;
  speakOnHintClick?: boolean;
  speakLang?: string;
  /** Lado físico do texto renderizado (A = termo, B = tradução). */
  side?: "A" | "B";
  /** Lite: a resposta que o aluno ainda não deu. Um significado igual a ela fica guardado até a resposta. */
  pendingAnswer?: string;
}

const normalize = (value: string) => folderGlossaryIdentity(value);

/**
 * 5s é somente a duração do preview por tap no mobile — nunca um timeout de
 * salvamento. Edição, hover e interação cancelam o auto-close.
 */
const NOTE_PREVIEW_MS = 5000;

const InteractiveTextFull = ({
  text = "",
  wordHints,
  mergedHints,
  className,
  speakOnHintClick = false,
  speakLang,
  side = "A",
}: InteractiveTextProps) => {
  const { speak } = useTTS();
  const safeText = typeof text === "string" ? text : String(text ?? "");
  // The card being practised can send its words to Reforço de Palavras (see WordSelectionContext). Only the text that
  // is exactly one side of that card takes part, so an example or an explanation is never mistaken for the card.
  const selection = useContext(WordSelectionContext);
  const selectable = selection !== null && safeText.trim().length > 0 && safeText === selection.cardText[side];
  const holdDelay = useContext(HoldToSelectContext);
  const selecting = selectable && selection.active;
  const textRoot = useRef<HTMLSpanElement>(null);
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const held = useRef(false);
  const endPress = useCallback(() => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }, []);
  useEffect(() => endPress, [endPress]);
  const selectableText = useMemo(() => (selectable ? selectableWords(safeText, side) : null), [selectable, safeText, side]);
  const selectedHere = useMemo(
    () => new Set(selecting && selection?.side === side ? selection.offsets : []),
    [selecting, selection?.side, selection?.offsets, side],
  );

  // Word translations are core learning content. Performance presets may reduce
  // animations and decoration, but they must never turn valid glossary data into
  // plain, non-interactive text.
  const definitions = useMemo(() => {
    if (!FEATURE_FLAGS.word_hints_enabled) return [];
    return mergedHints
      ? definitionsFromMergedHints(mergedHints)
      : definitionsFromWordHints(wordHints);
  }, [mergedHints, wordHints]);

  // Colour tags are formatting, not words: the glossary and the segments work on the clean text, and the colours are
  // put back on each piece afterwards. Text without colour tags takes the old path unchanged.
  const colored = useMemo(
    () => (safeText.includes("[color=") ? { text: renderedSemanticText(safeText).text, nodes: parseSemanticText(safeText) } : null),
    [safeText],
  );
  const segments = useMemo(
    () => buildLayeredTextSegments(colored ? colored.text : safeText, definitions),
    [colored, safeText, definitions],
  );
  const handleHintActivate = useCallback((clickedValue: string) => {
    if (!speakOnHintClick) return;
    const rate = getSpeechRate();
    speak(clickedValue, {
      langOverride: speakLang,
      rate,
      mode: rate === 0.5 ? "word-by-word" : "natural",
    });
  }, [speakOnHintClick, speakLang, speak]);

  return (
    <span
      ref={textRoot}
      className={cn(selectable && "piteco-selectable-text", className)}
      data-card-text-side={side}
      data-word-selecting={selecting ? "true" : undefined}
      onContextMenu={selectable ? (event) => { if (held.current || press.current || selecting) event.preventDefault(); } : undefined}
      onPointerDownCapture={selectable ? (event) => {
        // In selection mode a tap marks a word; a hold is only how the mode starts.
        if (selecting) { held.current = false; return; }
        if (holdDelay === null) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        held.current = false;
        endPress();
        const x = event.clientX;
        const y = event.clientY;
        press.current = {
          x,
          y,
          timer: setTimeout(() => {
            press.current = null;
            const root = textRoot.current;
            if (!root || !selectableText || !selection) return;
            const word = wordAtPoint(root, x, y, selectableText.words, selectableText.text);
            if (!word) return;
            held.current = true;
            navigator.vibrate?.(12);
            selection.begin(side, word.offset);
          }, holdDelay),
        };
      } : undefined}
      onPointerMoveCapture={selectable ? (event) => {
        // A real finger movement is scrolling: it cancels the hold.
        const begun = press.current;
        if (begun && Math.hypot(event.clientX - begun.x, event.clientY - begun.y) > HOLD_MOVE_TOLERANCE) endPress();
      } : undefined}
      onPointerUpCapture={selectable ? endPress : undefined}
      onPointerCancelCapture={selectable ? endPress : undefined}
      onPointerLeave={selectable ? endPress : undefined}
      onClickCapture={selectable ? (event) => {
        // The click that ends a hold must not also flip the card or open the glossary.
        if (held.current) { event.preventDefault(); event.stopPropagation(); held.current = false; }
      } : undefined}
      onClick={selecting ? (event) => event.stopPropagation() : undefined}
    >
      {selecting && selectableText && selection ? (
        <SelectableWords
          text={selectableText.text}
          words={selectableText.words}
          selected={selectedHere}
          onToggle={(offset) => selection.toggle(side, offset)}
        />
      ) : (
        segments.map((segment, index) => (
        segment.matches.length > 0 ? (
          colored ? (
            <span
              key={`hint-${segment.startIndex}-${segment.endIndex}-${index}`}
              style={colorAt(colored.nodes, segment.startIndex)}
              className={colorAt(colored.nodes, segment.startIndex) ? "font-semibold" : undefined}
            >
              <LayeredHintToken value={segment.value} matches={segment.matches} side={side} onActivate={handleHintActivate} />
            </span>
          ) : (
            <LayeredHintToken
              key={`hint-${segment.startIndex}-${segment.endIndex}-${index}`}
              value={segment.value}
              matches={segment.matches}
              side={side}
              onActivate={handleHintActivate}
            />
          )
        ) : (
          <span key={`plain-${segment.startIndex}-${segment.endIndex}-${index}`}>
            {colored ? renderNodesRange(colored.nodes, segment.startIndex, segment.endIndex) : withBold(segment.value)}
          </span>
        )
        ))
      )}
    </span>
  );
};

/** The card's words as buttons, in selection mode: a tap or Enter/Space marks or unmarks one. */
function SelectableWords({ text, words, selected, onToggle }: {
  text: string;
  words: SelectableWord[];
  selected: ReadonlySet<number>;
  onToggle: (offset: number) => void;
}) {
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const word of words) {
    if (word.visibleOffset > cursor) pieces.push(<Fragment key={`gap-${cursor}`}>{text.slice(cursor, word.visibleOffset)}</Fragment>);
    const on = selected.has(word.offset);
    pieces.push(
      <span
        key={`word-${word.offset}`}
        role="button"
        tabIndex={0}
        aria-pressed={on}
        aria-label={`${word.word}: ${on ? "desmarcar" : "marcar"} para o reforço`}
        data-word-offset={word.offset}
        className="piteco-word-token"
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); onToggle(word.offset); }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          onToggle(word.offset);
        }}
      >
        {word.word}
      </span>,
    );
    cursor = word.visibleOffset + word.word.length;
  }
  if (cursor < text.length) pieces.push(<Fragment key="gap-end">{text.slice(cursor)}</Fragment>);
  return <>{pieces}</>;
}

/**
 * A card can mark the part that matters with **asterisks** (the grammar examples do). That part is shown in bold, in
 * the app's main colour, and the asterisks disappear. Text without markers comes back unchanged.
 */

function uniqueTranslations(match: LayeredHintMatch) {
  const grouped = new Map<string, {
    text: string;
    note?: string;
    source: "global" | "manual";
  }>();

  for (const translation of match.translations) {
    const key = normalize(translation.text);
    if (!key) continue;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { ...translation });
      continue;
    }

    const notes = [existing.note, translation.note]
      .filter((note): note is string => Boolean(note?.trim()));
    const uniqueNotes = Array.from(new Map(
      notes.map((note) => [normalize(note), note.trim()]),
    ).values());

    grouped.set(key, {
      text: existing.text,
      note: uniqueNotes.join(" · ") || undefined,
      source: existing.source === "manual" || translation.source === "manual"
        ? "manual"
        : "global",
    });
  }

  return Array.from(grouped.values());
}

interface GlossaryNoteApi {
  canAnnotate: boolean;
  isSaving: boolean;
  /** true quando o card atual foi resolvido e o banco é autoritativo. */
  isAuthoritative: boolean;
  readNote: (target: ReturnType<typeof buildGlossaryNoteTarget>) => string;
  isReminder: (target: ReturnType<typeof buildGlossaryNoteTarget>) => boolean;
  saveNote: (target: ReturnType<typeof buildGlossaryNoteTarget>, note: string, reminderEnabled?: boolean) => Promise<void>;
}

function useGlossaryNoteApi(): GlossaryNoteApi {
  const { canAnnotate, isSaving, readNote, isReminder, saveNote, sourceCardId } = useInGameGlossaryNote();
  return {
    canAnnotate,
    isSaving,
    isAuthoritative: Boolean(sourceCardId),
    readNote,
    isReminder,
    saveNote,
  };
}

function GlossaryEntry({
  match,
  value,
  side,
  noteApi,
}: {
  match: LayeredHintMatch;
  value: string;
  side: "A" | "B";
  noteApi: GlossaryNoteApi;
}) {
  const translations = uniqueTranslations(match);
  const isExact = normalize(match.text) === normalize(value);
  const isExpression = /\s/u.test(match.text.trim());
  const target = useMemo(
    () => buildGlossaryNoteTarget(match, side, translations[0]?.text ?? match.text),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match, side, translations[0]?.text],
  );

  const personalNote = noteApi.isAuthoritative ? noteApi.readNote(target).trim() : "";

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPinned, setPreviewPinned] = useState(false);
  const [previewHovered, setPreviewHovered] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!isMobile) return;
    if (!previewOpen || previewPinned || previewHovered || editing) return;
    const timer = window.setTimeout(() => setPreviewOpen(false), NOTE_PREVIEW_MS);
    return () => window.clearTimeout(timer);
  }, [editing, isMobile, previewHovered, previewOpen, previewPinned]);

  const openEditor = useCallback(() => {
    // Editar cancela completamente o auto-close do preview.
    setPreviewOpen(false);
    setPreviewPinned(false);
    setPreviewHovered(false);
    setDraft(personalNote);
    setReminderEnabled(noteApi.isReminder(target));
    setError(null);
    setEditing(true);
  }, [personalNote]);

  const cancelEditor = useCallback(() => {
    setEditing(false);
    setDraft("");
    setError(null);
  }, []);

  const handleSave = useCallback(async () => {
    setError(null);
    try {
      await noteApi.saveNote(target, sanitizeGlossaryNote(draft), reminderEnabled);
      setEditing(false);
      setDraft("");
    } catch (saveError) {
      // Em erro o texto digitado é preservado para nova tentativa.
      setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar a anotação.");
    }
  }, [draft, noteApi, reminderEnabled, target]);

  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  return (
    <section
      data-glossary-entry="true"
      className="space-y-2.5 px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 break-words text-sm font-semibold leading-snug text-foreground sm:text-base">
          {match.expression ?? match.text}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {personalNote && (
            <button
              type="button"
              data-glossary-note-lightbulb="true"
              aria-label="Ver anotação de uso"
              title="Ver anotação de uso"
              aria-expanded={previewOpen}
              onPointerDown={stop}
              onClick={(event) => {
                event.stopPropagation();
                setPreviewHovered(false);
                if (isMobile) {
                  setPreviewPinned(false);
                  setPreviewOpen((current) => !current);
                  return;
                }
                setPreviewPinned(!(previewOpen && previewPinned));
                setPreviewOpen(true);
              }}
              onMouseEnter={() => {
                if (isMobile) return;
                setPreviewHovered(true);
                setPreviewOpen(true);
              }}
              onMouseLeave={() => {
                if (isMobile) return;
                setPreviewHovered(false);
                if (!previewPinned) setPreviewOpen(false);
              }}
              className={cn(
                "inline-flex h-11 w-11 items-center justify-center rounded-full text-amber-600 transition-colors hover:bg-amber-500/10 dark:text-amber-300",
                previewOpen && "bg-amber-500/15",
              )}
            >
              <Lightbulb className="h-4 w-4" />
            </button>
          )}
          <span className="rounded-full bg-muted px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground sm:text-[10px]">
            {match.scope === "contextual" ? "neste contexto" : isExpression || match.kind === "expression" ? "expressão" : isExact ? "significado base" : "relacionada"}
          </span>
        </span>
      </div>

      {previewOpen && personalNote && (
        <div
          data-glossary-note-preview="true"
          onPointerDown={stop}
          onClick={stop}
          onMouseEnter={() => { if (!isMobile) setPreviewHovered(true); }}
          onMouseLeave={() => { if (!isMobile) setPreviewHovered(false); }}
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              <Lightbulb className="h-3 w-3" />
              Anotação pessoal
            </span>
            <button
              type="button"
              aria-label="Fechar anotação"
              onClick={(event) => {
                event.stopPropagation();
                setPreviewOpen(false);
                setPreviewPinned(false);
              }}
              className="-mr-1 -mt-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {personalNote}
          </p>
        </div>
      )}

      <div className="space-y-2.5">
        {translations.map((translation) => {
          // A nota manual antiga só é ocultada quando a anotação canônica foi
          // realmente encontrada. Isso preserva cards legados ainda não migrados.
          const showNote = Boolean(translation.note)
            && !(personalNote && translation.source === "manual");
          return (
            <div key={normalize(translation.text)} className="min-w-0">
              <p className="break-words text-sm font-medium leading-relaxed sm:text-base">
                {translation.text}
              </p>
              {showNote && (
                <p className="mt-1 break-words text-xs italic leading-relaxed text-muted-foreground sm:text-sm">
                  {translation.note}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {noteApi.canAnnotate && !editing && (
        <button
          type="button"
          data-glossary-note-action="true"
          aria-label={personalNote ? "Editar anotação de uso" : "Adicionar anotação de uso"}
          onPointerDown={stop}
          onClick={(event) => {
            event.stopPropagation();
            openEditor();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <Lightbulb className="h-3.5 w-3.5" />
          {personalNote ? "Editar anotação" : "Adicionar anotação"}
        </button>
      )}

      {noteApi.canAnnotate && editing && (
        <div
          data-glossary-note-editor="true"
          onPointerDown={stop}
          onClick={stop}
          className="space-y-2"
        >
          <label
            htmlFor={`glossary-note-${match.key}`}
            className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground"
          >
            Anotação de uso
          </label>
          <Textarea
            id={`glossary-note-${match.key}`}
            value={draft}
            autoFocus
            rows={3}
            maxLength={GLOSSARY_NOTE_MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Como esta palavra é usada aqui?"
            className="min-h-[72px] w-full resize-y text-sm"
          />
          <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(event) => setReminderEnabled(event.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            Mostrar lembrete deste termo nas próximas ocorrências
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="min-h-11 rounded-xl"
              disabled={noteApi.isSaving}
              onClick={() => { void handleSave(); }}
            >
              Salvar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-11 rounded-xl"
              disabled={noteApi.isSaving}
              onClick={cancelEditor}
            >
              Cancelar
            </Button>
            <span className="ml-auto text-[10px] text-muted-foreground">
              {draft.length}/{GLOSSARY_NOTE_MAX_LENGTH}
            </span>
          </div>
          {error && (
            <p role="alert" className="text-xs text-destructive">{error}</p>
          )}
        </div>
      )}
    </section>
  );
}

function GlossaryPanel({
  value,
  matches,
  side,
  noteApi,
  mobile = false,
}: {
  value: string;
  matches: LayeredHintMatch[];
  side: "A" | "B";
  noteApi: GlossaryNoteApi;
  mobile?: boolean;
}) {
  const prioritized = prioritizeLayeredHintMatches(value, matches);
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? prioritized : prioritized.slice(0, 3);
  const hiddenCount = Math.max(0, prioritized.length - visible.length);

  return (
    <div
      className={cn(
        "flex min-h-0 w-full flex-col overflow-hidden bg-background",
        mobile ? "h-full" : "max-h-[min(24rem,calc(100dvh-2rem))]",
      )}
      data-testid="folder-glossary-panel"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-background px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">
            Glossário
          </p>
          <p className="truncate text-base font-semibold sm:text-lg">{value}</p>
        </div>
        {prioritized.length > 1 && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-medium text-primary sm:text-xs">
            <Layers3 className="h-3.5 w-3.5" />
            {prioritized.length} camadas
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain scroll-pb-4">
        {visible.map((match) => (
          <GlossaryEntry
            key={`${match.key}-${match.startIndex}-${match.endIndex}`}
            match={match}
            value={value}
            side={side}
            noteApi={noteApi}
          />
        ))}

        {hiddenCount > 0 && (
          <Button variant="ghost" onClick={() => setExpanded(true)} className="min-h-[44px] shrink-0">
            Mostrar mais ({hiddenCount})
          </Button>
        )}
      </div>
    </div>
  );
}

function LayeredHintToken({
  value,
  matches,
  side,
  onActivate,
}: {
  value: string;
  matches: LayeredHintMatch[];
  side: "A" | "B";
  onActivate?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selection = useContext(WordSelectionContext);
  const hintStart = matches[0]?.startIndex;
  const hintOffsets = selection && hintStart !== undefined
    ? selectableWords(selection.cardText[side], side).words
      .filter((word) => word.offset >= hintStart && word.offset < hintStart + value.length)
      .map((word) => word.offset)
    : [];
  const reinforceWord = selection && hintOffsets.length ? (
    <Button variant="outline" size="sm" className="m-2 min-h-11" onClick={(event) => {
      event.stopPropagation();
      setOpen(false);
      selection.select(side, hintOffsets);
    }}>{hintOffsets.length > 1 ? "Marcar expressão para o reforço" : "Marcar palavra para o reforço"}</Button>
  ) : null;
  const isMobile = useIsMobile();
  const noteApi = useGlossaryNoteApi();
  const layerCount = prioritizeLayeredHintMatches(value, matches).length;
  const sheetContentRef = useRef<HTMLDivElement>(null);

  /**
   * Dismiss do glossario mobile no PROPRIO `pointerdown`.
   *
   * O Radix (Dialog modal) usa `deferPointerDownOutside`, ou seja, no toque ele
   * so decide o "click fora" no evento `click`. Nesse instante o React ja
   * entregou o mesmo clique ao card atras (o overlay e um portal e o React
   * propaga pela arvore React), virando o card / acionando o jogo.
   *
   * Fechando aqui, antes do clique existir, e armando o guard que consome o
   * resto da interacao (pointerup, touchend, mouseup, touchmove e click), o
   * toque fora passa a fazer exatamente uma coisa: fechar o glossario.
   */
  useEffect(() => {
    if (!isMobile || !open) return undefined;
    const handlePointerDownCapture = (event: globalThis.PointerEvent) => {
      const content = sheetContentRef.current;
      const target = event.target as Element | null;
      if (!content || !target || content.contains(target)) return;
      // Camadas Radix abertas por dentro do painel (popover/tooltip/dialog)
      // continuam sendo interacao do glossario.
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"][data-state="open"]')) return;
      armGlossaryDismissGuard(document);
      setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDownCapture, true);
    return () => document.removeEventListener("pointerdown", handlePointerDownCapture, true);
  }, [isMobile, open]);

  const trigger = (
    <button
      type="button"
      data-doom-scroll-drag-through="true"
      className={cn(
        "inline cursor-pointer rounded-sm border-0 border-b-2 border-dashed border-primary/55 bg-transparent px-0.5 py-0 font-inherit text-inherit -mx-0.5",
        "transition-colors hover:border-primary hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        open && "border-primary bg-primary/10 text-primary",
        layerCount > 1 && "border-b-[3px] border-double",
      )}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onActivate?.(value);
      }}
      aria-label={`${value}: abrir ${layerCount} entrada${layerCount === 1 ? "" : "s"} do glossário da pasta`}
    >
      {value}
    </button>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          ref={sheetContentRef}
          side="bottom"
          data-glossary-sheet="true"
          className="z-[80] flex max-h-[min(86dvh,44rem)] w-full flex-col gap-0 overflow-hidden rounded-t-3xl border-t bg-background p-0 shadow-2xl [&>button.absolute]:hidden"
          onInteractOutside={(event) => {
            // Dismiss e nosso: fechamos explicitamente e armamos o guard para
            // consumir o pointerup/click desta MESMA interacao.
            event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            event.preventDefault();
            armGlossaryDismissGuard(document);
            setOpen(false);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onTouchStart={(event) => event.stopPropagation()}
          onTouchMove={(event) => event.stopPropagation()}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Glossário da pasta: {value}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-hidden">
            {reinforceWord}
            <GlossaryPanel value={value} matches={matches} side={side} noteApi={noteApi} mobile />
          </div>
          <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <SheetClose asChild>
              <Button variant="outline" className="min-h-[44px] w-full rounded-xl">
                <X className="mr-2 h-4 w-4" />
                Fechar
              </Button>
            </SheetClose>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        data-glossary-popover="true"
        side="bottom"
        align="center"
        sideOffset={8}
        collisionPadding={20}
        className="z-[80] flex w-[min(22rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] flex-col overflow-hidden bg-background p-0 shadow-xl"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        {reinforceWord}
            <GlossaryPanel value={value} matches={matches} side={side} noteApi={noteApi} />
      </PopoverContent>
    </Popover>
  );
}

/** The Lite edition shows only the meanings stored in the card: no folder glossary, no notes, no selection for Reforço. */
const LiteCardText = ({ text = "", wordHints, mergedHints, className, speakOnHintClick, speakLang, side = "A", pendingAnswer }: InteractiveTextProps) => (
  <CardGlossaryText
    text={typeof text === "string" ? text : String(text ?? "")}
    wordHints={wordHints}
    mergedHints={mergedHints}
    className={className}
    canSpeak={speakOnHintClick}
    speakLang={speakLang}
    side={side}
    pendingAnswer={pendingAnswer}
  />
);

export const InteractiveText = (props: InteractiveTextProps) =>
  EDITION_FEATURES.glossary ? <InteractiveTextFull {...props} /> : <LiteCardText {...props} />;
