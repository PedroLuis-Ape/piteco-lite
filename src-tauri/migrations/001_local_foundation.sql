PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS local_schema_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT,
  first_name TEXT NOT NULL DEFAULT 'Usuário local',
  role TEXT NOT NULL DEFAULT 'admin',
  user_type TEXT,
  avatar_url TEXT,
  avatar_skin_id TEXT,
  mascot_skin_id TEXT,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  labels_a TEXT,
  labels_b TEXT,
  lang_a TEXT,
  lang_b TEXT,
  study_type TEXT,
  tts_enabled INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'private',
  system_kind TEXT,
  reference_id TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_folders_owner_parent ON folders(owner_id, parent_id, deleted_at);

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  lang TEXT,
  lang_a TEXT,
  lang_b TEXT,
  labels_a TEXT,
  labels_b TEXT,
  study_type TEXT,
  primary_side TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  tts_enabled INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'private',
  system_kind TEXT,
  reference_id TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_lists_owner_folder ON lists(owner_id, folder_id, deleted_at, order_index);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  term TEXT NOT NULL,
  translation TEXT NOT NULL,
  display_text TEXT,
  eval_text TEXT,
  hint TEXT,
  example_text TEXT,
  example_translation TEXT,
  detailed_explanation TEXT,
  short_explanation TEXT,
  note_text TEXT,
  usage_notes TEXT,
  common_mistakes TEXT,
  word_hints_json TEXT,
  accepted_answers_en_json TEXT,
  accepted_answers_pt_json TEXT,
  image_url_a TEXT,
  image_url_b TEXT,
  audio_url TEXT,
  audio_path_a TEXT,
  audio_path_b TEXT,
  status_group_uid TEXT,
  parent_card_id TEXT REFERENCES flashcards(id) ON DELETE SET NULL,
  layer_index INTEGER,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_flashcards_list ON flashcards(list_id, deleted_at, layer_index);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'private',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS collection_lists (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, list_id)
);

CREATE TABLE IF NOT EXISTS embedded_lists (
  list_id TEXT PRIMARY KEY NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS embedded_list_cards (
  embedded_list_id TEXT NOT NULL REFERENCES embedded_lists(list_id) ON DELETE CASCADE,
  flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  source_list_id TEXT REFERENCES lists(id) ON DELETE SET NULL,
  embedded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (embedded_list_id, flashcard_id)
);

CREATE TABLE IF NOT EXISTS folder_texts (
  id TEXT PRIMARY KEY NOT NULL,
  folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY NOT NULL,
  folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  provider TEXT,
  url TEXT,
  video_id TEXT,
  thumbnail_url TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_study_preferences (
  user_id TEXT PRIMARY KEY NOT NULL,
  direction TEXT,
  card_order TEXT,
  fast_mode INTEGER NOT NULL DEFAULT 0,
  game_mode TEXT,
  mode TEXT,
  play_mode TEXT,
  play_side TEXT,
  play_target TEXT,
  scope TEXT,
  study_flow_mode TEXT,
  write_activity_mode TEXT,
  write_correction_mode TEXT,
  write_rewrite_prompt_mode TEXT,
  write_rewrite_side TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  cards_order_json TEXT NOT NULL DEFAULT '[]',
  current_index INTEGER NOT NULL DEFAULT 0,
  current_card_id TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  settings_json TEXT NOT NULL DEFAULT '{}',
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  schema_version INTEGER NOT NULL DEFAULT 1,
  client_revision INTEGER NOT NULL DEFAULT 0,
  last_activity_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS study_progress_events (
  id TEXT PRIMARY KEY NOT NULL,
  operation_id TEXT UNIQUE,
  user_id TEXT NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  correct INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  mime_type TEXT,
  byte_size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(entity_type, entity_id, kind, relative_path)
);

CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS backup_manifests (
  id TEXT PRIMARY KEY NOT NULL,
  file_path TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  content_sha256 TEXT,
  byte_size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT
);

INSERT OR IGNORE INTO local_schema_meta(key, value) VALUES ('schema_version', '1');
INSERT OR IGNORE INTO profiles(id, first_name, role) VALUES ('local-admin', 'Usuário local', 'admin');

