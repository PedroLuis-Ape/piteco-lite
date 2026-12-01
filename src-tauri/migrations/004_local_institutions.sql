PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#6366f1',
  icon TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE folders ADD COLUMN institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL;
ALTER TABLE lists ADD COLUMN institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_institutions_owner ON institutions(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_folders_owner_institution ON folders(owner_id, institution_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_lists_owner_institution ON lists(owner_id, institution_id, deleted_at);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '4', datetime('now'));
