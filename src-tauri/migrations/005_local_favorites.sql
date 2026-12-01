CREATE TABLE IF NOT EXISTS local_favorites (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('flashcard', 'list', 'folder')),
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(owner_id, resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_local_favorites_scope
  ON local_favorites(owner_id, resource_type, resource_id);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at)
VALUES ('schema_version', '5', datetime('now'));
