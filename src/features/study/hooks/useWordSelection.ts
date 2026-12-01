import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { captureLocalWords, undoLocalWordCapture } from "@/local/reinforcementRepository";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { selectableWords, type WordSelectionController } from "../lib/wordSelection";
import type { WordReinforcementSide } from "../lib/wordReinforcement";
import type { WordSelectionBarProps } from "../components/WordSelectionBar";

type Card = { id: string; term: string; translation: string };

const IDLE = { active: false, side: null, offsets: [] as number[] };

interface Options {
  owner: string | undefined;
  card: Card | undefined;
  /** Whether this screen may send words to Reforço de Palavras. */
  enabled: boolean;
  /** The practice the words come from (game mode), kept with each capture. */
  activity: string | null;
  /** Saving the whole card to Reforço de Frases, through the screen's own reinforcement toggle. */
  sentence: { available: boolean; saved: boolean; save: () => void };
}

/** Selection mode of the card being practised, and the bar that saves it. See WordSelectionContext. */
export function useWordSelection({ owner, card, enabled, activity, sentence }: Options): {
  controller: WordSelectionController | null;
  bar: WordSelectionBarProps;
} {
  const cache = useQueryClient();
  // One state, so a tap updates mode, side and words together (updaters stay pure under StrictMode).
  const [selection, setSelection] = useState<{ active: boolean; side: WordReinforcementSide | null; offsets: number[] }>(IDLE);
  const { active, side, offsets } = selection;
  const [saving, setSaving] = useState(false);
  const allowed = enabled && Boolean(owner && card) && isDesktopLocalRuntime();

  const cancel = useCallback(() => setSelection(IDLE), []);

  // A new card, or the screen losing the right to save, ends the selection: offsets belong to one card.
  const cardId = card?.id;
  useEffect(() => { cancel(); }, [cardId, allowed, cancel]);

  const begin = useCallback((nextSide: WordReinforcementSide, offset: number) => {
    setSelection({ active: true, side: nextSide, offsets: [offset] });
  }, []);

  const toggle = useCallback((nextSide: WordReinforcementSide, offset: number) => {
    setSelection((current) => {
      if (current.side !== nextSide) return { active: true, side: nextSide, offsets: [offset] };
      const offsetsNow = current.offsets.includes(offset)
        ? current.offsets.filter((item) => item !== offset)
        : [...current.offsets, offset].sort((a, b) => a - b);
      return { active: true, side: nextSide, offsets: offsetsNow };
    });
  }, []);

  const select = useCallback((nextSide: WordReinforcementSide, chosen: number[]) => {
    setSelection({ active: true, side: nextSide, offsets: [...new Set(chosen)].sort((a, b) => a - b) });
  }, []);

  const start = useCallback(() => setSelection({ active: true, side: null, offsets: [] }), []);

  // Escape leaves selection mode before any game shortcut sees it.
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // A dialog or menu open on top closes first; the selection waits for the next Escape.
      if (typeof document !== "undefined" && document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, cancel]);

  const cardText = useMemo(() => ({ A: card?.term ?? "", B: card?.translation ?? "" }), [card?.term, card?.translation]);
  const words = useMemo(() => {
    if (!side) return [];
    const { words: all } = selectableWords(cardText[side], side);
    return offsets.flatMap((offset) => all.filter((item) => item.offset === offset).map((item) => item.word));
  }, [cardText, offsets, side]);

  const refresh = useCallback(() => {
    void cache.invalidateQueries({ queryKey: ["word-reinforcement"] });
    void cache.invalidateQueries({ queryKey: ["reinforcement-words"] });
    void cache.invalidateQueries({ queryKey: ["word-collection"] });
  }, [cache]);

  const savingRef = useRef(false);
  const cardIdRef = useRef(card?.id ?? null);
  cardIdRef.current = card?.id ?? null;
  const saveWords = useCallback(async (as: "words" | "expression") => {
    if (!owner || !card || !side || !offsets.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await captureLocalWords(owner, card.id, { side, offsets, as, activity });
      // If the card changed while saving, a selection already started on the new card is left alone.
      if (cardIdRef.current === card.id) cancel();
      refresh();
      const changed = result.saved.some((item) => item.created || item.context_added);
      const first = result.saved[0]?.text ?? "";
      const message = !changed
        ? "Já estava no Reforço de Palavras"
        : as === "expression" && words.length > 1
          ? `Expressão “${first}” no Reforço de Palavras`
          : result.saved.length === 1
            ? `“${first}” no Reforço de Palavras`
            : `${result.saved.length} palavras no Reforço de Palavras`;
      toast.success(message, {
        duration: 5000,
        ...(changed ? {
          action: {
            label: "Desfazer",
            onClick: () => {
              void undoLocalWordCapture(owner, result.undo)
                .then(() => { refresh(); toast("Desfeito."); })
                .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Não consegui desfazer."));
            },
          },
        } : {}),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui salvar no reforço.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [activity, cancel, card, offsets, owner, refresh, side, words.length]);

  const controller = useMemo<WordSelectionController | null>(() => (allowed ? {
    cardText, active, side, offsets, begin, toggle, select, start, cancel,
  } : null), [active, allowed, begin, cancel, cardText, offsets, select, side, start, toggle]);

  return {
    controller,
    bar: {
      open: allowed && active,
      words,
      saving,
      sentence: { available: sentence.available, saved: sentence.saved },
      onWords: () => void saveWords("words"),
      onExpression: () => void saveWords("expression"),
      onSentence: () => { sentence.save(); cancel(); },
      onCancel: cancel,
    },
  };
}
