PRAGMA foreign_keys = ON;

-- An institution can be deleted with everything in it and brought back whole: it goes to the trash like folders,
-- lists and cards do. Its dictionary stays where it is, so restoring the institution returns the dictionary too.
ALTER TABLE institutions ADD COLUMN deleted_at TEXT;

CREATE INDEX IF NOT EXISTS idx_institutions_owner_live ON institutions(owner_id, deleted_at);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '8', datetime('now'));
