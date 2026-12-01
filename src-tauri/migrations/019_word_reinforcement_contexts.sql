-- Word reinforcement as a capture list, not as cards (owner, 2026-11-24).
-- A word or expression captured in practice is one point; every place it was captured is one context (the sentence, the
-- form found, the activity, when). Generating material is a separate step done later by an AI through the MCP, so a point
-- has a processing state ("awaiting_material" / "material_generated") that says nothing about whether it was learned, and
-- the cards the AI made for it. All of it lives in columns of the point row, so the existing sync carries it unchanged
-- (rows travel whole; a device without these columns keeps the columns it knows).
ALTER TABLE local_reinforcement_points ADD COLUMN entry_kind TEXT NOT NULL DEFAULT 'word' CHECK (entry_kind IN ('word', 'expression'));
ALTER TABLE local_reinforcement_points ADD COLUMN contexts_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE local_reinforcement_points ADD COLUMN processing_state TEXT NOT NULL DEFAULT 'awaiting_material' CHECK (processing_state IN ('awaiting_material', 'material_generated'));
ALTER TABLE local_reinforcement_points ADD COLUMN processed_at TEXT;
ALTER TABLE local_reinforcement_points ADD COLUMN materials_json TEXT NOT NULL DEFAULT '[]';

-- The words captured before this version keep the one context they had: the sentence of the card they came from.
UPDATE local_reinforcement_points
SET
  entry_kind = CASE WHEN instr(trim(word_text), ' ') > 0 THEN 'expression' ELSE 'word' END,
  contexts_json = COALESCE((
    SELECT json_array(json_object(
      'sentence', CASE WHEN local_reinforcement_points.word_side = 'B' THEN c.translation ELSE c.term END,
      'translation', CASE WHEN local_reinforcement_points.word_side = 'B' THEN c.term ELSE c.translation END,
      'side', local_reinforcement_points.word_side,
      'form', local_reinforcement_points.word_text,
      'source_card_id', c.id,
      'source_list_id', local_reinforcement_points.source_list_id,
      'activity', NULL,
      'captured_at', local_reinforcement_points.created_at
    ))
    FROM flashcards c WHERE c.id = local_reinforcement_points.source_card_id
  ), '[]')
WHERE word_text IS NOT NULL;

CREATE INDEX IF NOT EXISTS local_reinforcement_points_source ON local_reinforcement_points(source_card_id);
CREATE INDEX IF NOT EXISTS local_reinforcement_points_state ON local_reinforcement_points(list_id, processing_state);
CREATE INDEX IF NOT EXISTS local_reinforcement_members_source ON local_reinforcement_members(source_card_id);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '19', datetime('now'));
