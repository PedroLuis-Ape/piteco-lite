-- Reforço de Vocabulário as a living collection of each institution (owner, 2026-11-26).
-- The word area of an institution (local_reinforcement_areas, kind word_reinforcement) is the collection: its words
-- (points), their meaning to be confirmed, their flashcard groups (cards of the area's own list, linked by
-- local_reinforcement_members, with layers) and the list that is played. A point now has a life cycle:
--   pending   : captured or typed, its meaning not yet confirmed by the owner; never played;
--   confirmed : the owner confirmed the meaning; waiting for its cards (an AI prepares them over the MCP); never played;
--   active    : its cards are ready and it is played;
--   inactive  : prepared, kept, but out of practice for now.
-- Removing from the reinforcement stays what it was (active = 0, its copies to the trash): the owner's own act.
-- An AI may propose a meaning (proposed_*), never confirm it. All of it lives in columns of the point row, so the
-- existing sync carries it unchanged (rows travel whole; a device without these columns keeps the ones it knows).
ALTER TABLE local_reinforcement_points ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'active', 'inactive'));
ALTER TABLE local_reinforcement_points ADD COLUMN status_changed_at TEXT;
ALTER TABLE local_reinforcement_points ADD COLUMN proposed_meaning TEXT;
ALTER TABLE local_reinforcement_points ADD COLUMN proposed_note TEXT;
ALTER TABLE local_reinforcement_points ADD COLUMN proposed_at TEXT;

-- What exists keeps working as it did, nothing is removed:
--  - whole cards (Reforço de Frases) and words that already have live cards in their collection are played: active;
--  - a word whose meaning the owner wrote is confirmed;
--  - every other word waits for the owner's confirmation.
UPDATE local_reinforcement_points
SET
  status = CASE
    WHEN list_id IN (SELECT list_id FROM local_reinforcement_areas WHERE kind = 'reinforcement') THEN 'active'
    WHEN EXISTS (
      SELECT 1 FROM local_reinforcement_members m JOIN flashcards c ON c.id = m.card_id AND c.deleted_at IS NULL
      WHERE m.point_id = local_reinforcement_points.id
    ) THEN 'active'
    WHEN translation_text IS NOT NULL AND trim(translation_text) <> '' THEN 'confirmed'
    ELSE 'pending'
  END,
  status_changed_at = strftime('%Y-%m-%d %H:%M:%f', 'now');

CREATE INDEX IF NOT EXISTS local_reinforcement_points_status ON local_reinforcement_points(list_id, status, active);
CREATE INDEX IF NOT EXISTS local_reinforcement_members_point ON local_reinforcement_members(point_id, position);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '20', datetime('now'));
