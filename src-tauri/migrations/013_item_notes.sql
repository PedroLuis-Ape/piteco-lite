PRAGMA foreign_keys = ON;

-- Personal notes on a study rule: the "anotação" of the rules screen, kept next to the rule it is about.
-- Classed "later" in scripts/syncTriggers.mjs: it stays on this device until the sync of notes is decided.
CREATE TABLE IF NOT EXISTS item_notes (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES knowledge_items(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_item_notes_item ON item_notes(item_id, created_at);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '13', datetime('now'));
