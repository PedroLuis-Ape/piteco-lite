/**
 * What the voice needs from the library's language metadata, read on this device and changed nowhere: the lists whose
 * languages are missing or contradictory, the card sides whose words look like another language than the one registered
 * (the voice follows the registered one; the owner decides whether the card is right), and the audios the old resolver
 * (rc.89 and before) stored in the wrong language. Those audios are no longer used by any card: removing them only frees
 * space, and only after the owner asks.
 */
import { openLocalDatabase } from "@/local/database";
import { cleanTextForTTS } from "./ttsText";
import { resolveDeckOrientation } from "./resolveDeckOrientation";
import { isNeuralLanguageSupported, legacyOverriddenLanguage, resolveTtsRequest } from "./resolveTtsRequest";
import { audioJobsForText, jobId } from "./audioJobs";
import { normalizeLangCode } from "./languages";

type Row = Record<string, string | number | null>;
const str = (value: Row[string] | undefined) => (value === null || value === undefined ? null : String(value));
const base = (language: string | null) => (language ? normalizeLangCode(language).split("-")[0] : null);

export interface ListLanguageIssue {
  listId: string;
  listTitle: string;
  folderTitle: string | null;
  langA: string | null;
  langB: string | null;
  /**
   * - missing-language: the list does not say the language of a side (the text then decides);
   * - deck-inverted: most cards are written the other way round, and studying already swaps the two languages;
   * - side-reads-as-other-language: the words on one side mostly read as another language than the one this side is
   *   registered with (after any swap), so the voice reads them with the wrong accent until the list is corrected.
   */
  problem: "missing-language" | "deck-inverted" | "side-reads-as-other-language";
  cards: number;
  side?: "A" | "B";
  /** For side-reads-as-other-language: the language registered, how many sides the detector was sure about, how many of
   * those read as another language, and which. */
  registered?: string;
  classified?: number;
  disagree?: number;
  looksLike?: string;
}

export interface SideLanguageSignal {
  cardId: string;
  listId: string;
  listTitle: string;
  side: "A" | "B";
  text: string;
  /** The language registered for this side (after the deck orientation, as a study session uses it). */
  registered: string;
  /** What the words alone look like. */
  signal: string;
}

export interface WrongLanguageAudio {
  cardId: string;
  listTitle: string;
  side: "A" | "B";
  text: string;
  registered: string;
  /** The language the old resolver gave the voice. */
  spokenAs: string;
}

export interface VoiceLanguageAudit {
  lists: number;
  cards: number;
  listIssues: ListLanguageIssue[];
  sideSignals: SideLanguageSignal[];
  sideSignalTotal: number;
  wrongLanguageAudio: WrongLanguageAudio[];
  wrongLanguageAudioTotal: number;
}

export interface AuditCardRow {
  id: string;
  term: string | null;
  translation: string | null;
  listId: string;
  listTitle: string;
  folderTitle: string | null;
  langA: string | null;
  langB: string | null;
}

const EXAMPLES = 200;
/** A side is judged only when the detector was sure about this many of its texts, and reported when half disagree. */
const MINIMUM_SIDES_TO_JUDGE = 5;
const SIDE_MISMATCH_RATIO = 0.5;

/**
 * The audit itself, on rows already read: no database, so it is tested and run on a copy of the library. It gives the
 * page a chance to draw every few hundred cards (a library has tens of thousands of sides).
 */
export async function auditCardRows(rows: AuditCardRow[], yieldEvery = 200): Promise<VoiceLanguageAudit & { staleJobs: Array<{ text: string; language: string }> }> {
  const byList = new Map<string, AuditCardRow[]>();
  for (const row of rows) {
    const list = byList.get(row.listId);
    if (list) list.push(row);
    else byList.set(row.listId, [row]);
  }
  const listIssues: ListLanguageIssue[] = [];
  const sideSignals: SideLanguageSignal[] = [];
  const wrongLanguageAudio: WrongLanguageAudio[] = [];
  let sideSignalTotal = 0;
  let wrongLanguageAudioTotal = 0;
  const current = new Set<string>();
  const stale = new Map<string, { text: string; language: string }>();
  let seen = 0;

  for (const [listId, cards] of byList) {
    const first = cards[0];
    const issue = (problem: ListLanguageIssue["problem"]) => listIssues.push({ listId, listTitle: first.listTitle, folderTitle: first.folderTitle, langA: first.langA, langB: first.langB, problem, cards: cards.length });
    // Both sides in one language (Portuguese grammar) is a list choice the voice reads right: not reported.
    if (!first.langA || !first.langB) issue("missing-language");
    const orientation = first.langA && first.langB
      ? resolveDeckOrientation({ langA: first.langA, langB: first.langB, cards: cards.map((card) => ({ term: card.term ?? "", translation: card.translation ?? "" })) })
      : null;
    if (orientation?.inverted) issue("deck-inverted");
    const languageA = orientation?.langA ?? first.langA;
    const languageB = orientation?.langB ?? first.langB;
    const tally = { A: { classified: 0, disagree: 0, looks: new Map<string, number>() }, B: { classified: 0, disagree: 0, looks: new Map<string, number>() } };

    for (const card of cards) {
      if (++seen % yieldEvery === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      for (const [side, raw, registered] of [["A", card.term, languageA], ["B", card.translation, languageB]] as const) {
        const text = cleanTextForTTS(raw ?? "");
        if (!text || !registered) continue;
        for (const job of audioJobsForText(text, registered)) current.add(jobId(job));
        const resolved = resolveTtsRequest(text, { sideLanguage: registered });
        // Only the list's other language counts: the detector alone confuses close languages (Portuguese read as
        // French), and a side of an English/Portuguese list is either English or Portuguese.
        const other = base(side === "A" ? languageB : languageA);
        const alone = resolveTtsRequest(text);
        if (other && other !== base(registered) && alone.status === "identified" && alone.confidence !== "low" && alone.languageCode) {
          tally[side].classified += 1;
          if (alone.languageCode === other) {
            tally[side].disagree += 1;
            tally[side].looks.set(other, (tally[side].looks.get(other) ?? 0) + 1);
            sideSignalTotal += 1;
            if (sideSignals.length < EXAMPLES) sideSignals.push({ cardId: card.id, listId, listTitle: card.listTitle, side, text, registered, signal: other });
          }
        }
        const old = legacyOverriddenLanguage(text, { sideLanguage: registered });
        if (old && old !== resolved.languageCode) {
          wrongLanguageAudioTotal += 1;
          if (wrongLanguageAudio.length < EXAMPLES) wrongLanguageAudio.push({ cardId: card.id, listTitle: card.listTitle, side, text, registered, spokenAs: old });
          if (isNeuralLanguageSupported(old)) stale.set(jobId({ text, language: old }), { text, language: old });
        }
      }
    }
    for (const side of ["A", "B"] as const) {
      const { classified, disagree, looks } = tally[side];
      if (classified >= MINIMUM_SIDES_TO_JUDGE && disagree / classified >= SIDE_MISMATCH_RATIO) {
        const looksLike = [...looks.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
        listIssues.push({ listId, listTitle: first.listTitle, folderTitle: first.folderTitle, langA: first.langA, langB: first.langB, problem: "side-reads-as-other-language", cards: cards.length, side, registered: (side === "A" ? languageA : languageB) ?? undefined, classified, disagree, looksLike });
      }
    }
  }
  // An audio another card still uses (the same words on a side really in that language) is never removed.
  const staleJobs = [...stale.entries()].filter(([id]) => !current.has(id)).map(([, job]) => job);
  return { lists: byList.size, cards: rows.length, listIssues, sideSignals, sideSignalTotal, wrongLanguageAudio, wrongLanguageAudioTotal, staleJobs };
}

/** Every card of every list with voice on, with its list's languages. Read-only. */
export async function readAuditRows(): Promise<AuditCardRow[]> {
  const db = await openLocalDatabase();
  const rows = await db.select<Row[]>(
    `SELECT flashcards.id, flashcards.term, flashcards.translation, lists.id AS list_id, lists.title AS list_title,
            folders.title AS folder_title, lists.lang_a, lists.lang_b
     FROM flashcards JOIN lists ON lists.id = flashcards.list_id
     LEFT JOIN folders ON folders.id = lists.folder_id
     WHERE flashcards.deleted_at IS NULL AND lists.deleted_at IS NULL AND COALESCE(lists.tts_enabled, 1) <> 0
     ORDER BY lists.title, flashcards.created_at`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    term: str(row.term),
    translation: str(row.translation),
    listId: String(row.list_id),
    listTitle: str(row.list_title) ?? "",
    folderTitle: str(row.folder_title),
    langA: str(row.lang_a),
    langB: str(row.lang_b),
  }));
}

/** The cards whose side is exactly this text, for the voice diagnostics (the card id, its list and the side). */
export async function findCardsByText(text: string, limit = 5): Promise<Array<{ cardId: string; listTitle: string; side: "A" | "B"; langA: string | null; langB: string | null }>> {
  const raw = text.trim();
  if (!raw) return [];
  const db = await openLocalDatabase();
  const rows = await db.select<Row[]>(
    `SELECT flashcards.id, flashcards.term, lists.title AS list_title, lists.lang_a, lists.lang_b
     FROM flashcards JOIN lists ON lists.id = flashcards.list_id
     WHERE flashcards.deleted_at IS NULL AND lists.deleted_at IS NULL AND (trim(flashcards.term) = $1 OR trim(flashcards.translation) = $1)
     LIMIT ${Math.max(1, Math.min(20, limit))}`,
    [raw],
  );
  return rows.map((row) => ({
    cardId: String(row.id),
    listTitle: str(row.list_title) ?? "",
    side: str(row.term)?.trim() === raw ? "A" : "B",
    langA: str(row.lang_a),
    langB: str(row.lang_b),
  }));
}
