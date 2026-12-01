PRAGMA foreign_keys = ON;

/*
 * Recovery namespace (same tables as the Personal migration 003; comments differ only).
 */
CREATE TABLE IF NOT EXISTS recovery_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recovery_rows (
  table_name TEXT NOT NULL,
  source_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  source_owner_id TEXT,
  row_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (table_name, source_id)
);

CREATE INDEX IF NOT EXISTS idx_recovery_rows_owner_table
  ON recovery_rows(owner_id, table_name);

CREATE TABLE IF NOT EXISTS account_glossary (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  original_text TEXT NOT NULL,
  translated_text TEXT,
  note TEXT,
  side TEXT,
  is_active INTEGER,
  institution_id TEXT,
  lang_a TEXT,
  lang_b TEXT,
  created_at TEXT,
  updated_at TEXT,
  row_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS folder_glossary (
  id TEXT PRIMARY KEY NOT NULL,
  folder_id TEXT,
  owner_id TEXT NOT NULL,
  original_text TEXT NOT NULL,
  primary_translation TEXT,
  alternative_translations TEXT,
  note TEXT,
  side TEXT,
  source_language TEXT,
  target_language TEXT,
  is_active INTEGER,
  created_at TEXT,
  updated_at TEXT,
  row_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS list_glossary (
  id TEXT PRIMARY KEY NOT NULL,
  list_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  original_text TEXT NOT NULL,
  translated_text TEXT,
  note TEXT,
  side TEXT,
  is_active INTEGER,
  created_at TEXT,
  updated_at TEXT,
  row_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_account_glossary_owner ON account_glossary(owner_id, is_active);
CREATE INDEX IF NOT EXISTS idx_folder_glossary_folder ON folder_glossary(owner_id, folder_id, is_active);
CREATE INDEX IF NOT EXISTS idx_list_glossary_list ON list_glossary(owner_id, list_id, is_active);

INSERT OR REPLACE INTO recovery_meta(key, value_json)
VALUES ('recovery_schema_version', '1');
