import { useNavigate } from "react-router-dom";
import { foldWord } from "@/local/wordLookup";
import { useWordCheck } from "./useWordCheck";

/** More than this many words is a sentence: only a copy of the whole sentence counts as "already exists". */
const MAX_WORDS_FOR_SOFT_HINT = 5;

/**
 * Under the box where a card is written: says, as the person types, that this word is already in the library, and where.
 * A common word, or one that only shows up inside other sentences, gets a quiet note instead of a warning.
 */
export function WordExistsHint({ text, label }: { text: string; label?: string }) {
  const navigate = useNavigate();
  const { verdict } = useWordCheck(text);
  if (!verdict || verdict.status === "nova") return null;
  const words = foldWord(text).split(" ").length;
  const isSentence = words > MAX_WORDS_FOR_SOFT_HINT;
  if (isSentence && verdict.status !== "ja_existe") return null;
  if (verdict.common && verdict.status !== "ja_existe") return null;

  const warn = verdict.status === "ja_existe" && !verdict.common;
  const places = [...new Set(verdict.matches.filter((match) => match.kind === "term").map((match) => match.place))];
  const shown = places.slice(0, 2).join(" · ");
  return (
    <p role="status" className={`mt-1 text-xs ${warn ? "font-medium text-warning" : "text-muted-foreground"}`} data-word-hint={verdict.status}>
      {warn
        ? `${label ? `${label}: ` : ""}já existe em ${places.length} ${places.length === 1 ? "lugar" : "lugares"}: ${shown}${places.length > 2 ? ` e mais ${places.length - 2}` : ""}. `
        : `${verdict.summary} `}
      <button
        type="button"
        className="font-semibold underline underline-offset-2"
        onClick={() => navigate(`/words?q=${encodeURIComponent(text.trim())}`)}
      >
        Ver
      </button>
    </p>
  );
}
