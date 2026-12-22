/** The one place a card row is born in the local database: the screens, the importer, layered cards and the MCP. */

export interface CardRowWriter {
  execute(query: string, values?: unknown[]): Promise<unknown>;
}

export interface LocalCardRow {
  id: string;
  list_id: string;
  owner_id: string;
  term: string;
  translation: string;
  /** Layers share their principal's group. A plain card is its own group. */
  status_group_uid?: string | null;
  parent_card_id?: string | null;
  layer_index?: number | null;
  hint?: string | null;
  image_url_a?: string | null;
  image_url_b?: string | null;
  audio_path_a?: string | null;
  audio_path_b?: string | null;
  example_text?: string | null;
  example_translation?: string | null;
  short_explanation?: string | null;
  detailed_explanation?: string | null;
  usage_notes?: string | null;
  common_mistakes?: string | null;
  note_text?: string | null;
  word_hints_json?: string | null;
  accepted_answers_en_json?: string | null;
  accepted_answers_pt_json?: string | null;
}

const OPTIONAL_COLUMNS = [
  "parent_card_id", "layer_index", "hint", "image_url_a", "image_url_b", "audio_path_a", "audio_path_b", "example_text", "example_translation",
  "short_explanation", "detailed_explanation", "usage_notes", "common_mistakes", "note_text", "word_hints_json", "accepted_answers_en_json", "accepted_answers_pt_json",
] as const;

const COLUMNS = ["id", "list_id", "owner_id", "term", "translation", "status_group_uid", ...OPTIONAL_COLUMNS];
const placeholders = (row: number) => `(${COLUMNS.map((_, index) => `$${row * COLUMNS.length + index + 1}`).join(", ")})`;
const insertCards = (count: number) => `INSERT INTO flashcards (${COLUMNS.join(", ")}) VALUES ${Array.from({ length: count }, (_, row) => placeholders(row)).join(", ")}`;
const INSERT_CARD = insertCards(1);
/** Each statement crosses from the page to the native side, which costs far more than the row itself. */
const CARDS_PER_STATEMENT = 50;
const INSERT_CARDS = insertCards(CARDS_PER_STATEMENT);

export function assertCardHasBothSides(term: string | null | undefined, translation: string | null | undefined): void {
  if (!term?.trim()) throw new Error("Um card precisa de frente.");
  if (!translation?.trim()) throw new Error(`O card "${term.trim()}" precisa de verso.`);
}

const cardValues = (row: LocalCardRow) => [
  row.id, row.list_id, row.owner_id, row.term, row.translation, row.status_group_uid ?? row.id,
  ...OPTIONAL_COLUMNS.map((column) => row[column] ?? null),
];

export async function insertLocalCard(writer: CardRowWriter, row: LocalCardRow): Promise<string> {
  assertCardHasBothSides(row.term, row.translation);
  await writer.execute(INSERT_CARD, cardValues(row));
  return row.id;
}

/** Many cards in their order, for an import. Run it inside a transaction: a failure can leave the first statements done. */
export async function insertLocalCards(writer: CardRowWriter, rows: readonly LocalCardRow[]): Promise<void> {
  for (const row of rows) assertCardHasBothSides(row.term, row.translation);
  for (let from = 0; from < rows.length; from += CARDS_PER_STATEMENT) {
    const part = rows.slice(from, from + CARDS_PER_STATEMENT);
    await writer.execute(part.length === CARDS_PER_STATEMENT ? INSERT_CARDS : insertCards(part.length), part.flatMap(cardValues));
  }
}

/** A word hint is tied to the side its text is on, so it has to follow the text when the sides are swapped. */
export function flipWordHintSides(json: string | null | undefined): string | null {
  if (!json?.trim()) return json ?? null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return json;
  }
  if (!Array.isArray(parsed)) return json;
  return JSON.stringify(parsed.map((hint) => (hint && typeof hint === "object" ? { ...hint, side: (hint as { side?: string }).side === "B" ? "A" : "B" } : hint)));
}
