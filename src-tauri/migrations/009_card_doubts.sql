PRAGMA foreign_keys = ON;

-- A doubt the student marks on a card while studying: "I am not sure this translation is right", "typo?".
-- It is a note ABOUT the card, kept apart from it, so it never changes what the card says and is gone with it.
-- The student reads them in the app and the AI reads them through the MCP; nothing here leaves the computer.
CREATE TABLE IF NOT EXISTS card_doubts (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('term', 'translation', 'typo', 'wrong', 'context', 'other')),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_card_doubts_status ON card_doubts(owner_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_card_doubts_card ON card_doubts(flashcard_id);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '9', datetime('now'));
