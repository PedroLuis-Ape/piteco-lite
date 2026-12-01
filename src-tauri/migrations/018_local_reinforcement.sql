-- Automatic study collections use normal local lists so sessions and audio keep their IDs.
CREATE TABLE local_reinforcement_areas (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL UNIQUE REFERENCES lists(id) CHECK(list_id = id),
  folder_id TEXT NOT NULL UNIQUE REFERENCES folders(id),
  owner_id TEXT NOT NULL,
  institution_id TEXT REFERENCES institutions(id),
  kind TEXT NOT NULL CHECK (kind IN ('reinforcement', 'word_reinforcement'))
);
CREATE UNIQUE INDEX local_reinforcement_scope
  ON local_reinforcement_areas(owner_id, COALESCE(institution_id, ''), kind);

CREATE TABLE local_reinforcement_points (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES local_reinforcement_areas(id),
  source_card_id TEXT REFERENCES flashcards(id) ON DELETE SET NULL,
  source_list_id TEXT REFERENCES lists(id) ON DELETE SET NULL,
  identity_key TEXT NOT NULL,
  word_side TEXT CHECK (word_side IN ('A', 'B')),
  word_text TEXT,
  translation_text TEXT,
  glossary_entry_id TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  UNIQUE (list_id, identity_key)
);
CREATE TABLE local_reinforcement_members (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL UNIQUE REFERENCES flashcards(id) CHECK(card_id = id),
  point_id TEXT NOT NULL REFERENCES local_reinforcement_points(id),
  source_card_id TEXT REFERENCES flashcards(id) ON DELETE SET NULL,
  position INTEGER NOT NULL,
  UNIQUE (point_id, position)
);
CREATE TABLE local_reinforcement_notes (
  id TEXT PRIMARY KEY,
  point_id TEXT NOT NULL REFERENCES local_reinforcement_points(id),
  owner_id TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  UNIQUE (point_id, owner_id)
);
CREATE TABLE local_reinforcement_write_gate (id INTEGER PRIMARY KEY CHECK (id = 1), origin TEXT NOT NULL CHECK(origin IN ('local', 'remote')));

CREATE TRIGGER local_reinforcement_protect_folders_insert
BEFORE INSERT ON folders
WHEN (NEW.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_folders_update
BEFORE UPDATE ON folders
WHEN (OLD.system_kind IN ('reinforcement', 'word_reinforcement') OR NEW.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_folders_delete
BEFORE DELETE ON folders
WHEN (OLD.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_lists_insert
BEFORE INSERT ON lists
WHEN (NEW.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_lists_update
BEFORE UPDATE ON lists
WHEN (OLD.system_kind IN ('reinforcement', 'word_reinforcement') OR NEW.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_lists_delete
BEFORE DELETE ON lists
WHEN (OLD.system_kind IN ('reinforcement', 'word_reinforcement')) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_flashcards_insert
BEFORE INSERT ON flashcards
WHEN (EXISTS (SELECT 1 FROM lists WHERE id = NEW.list_id AND system_kind IN ('reinforcement', 'word_reinforcement'))) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_flashcards_update
BEFORE UPDATE ON flashcards
WHEN (EXISTS (SELECT 1 FROM lists WHERE id = OLD.list_id AND system_kind IN ('reinforcement', 'word_reinforcement')) OR EXISTS (SELECT 1 FROM lists WHERE id = NEW.list_id AND system_kind IN ('reinforcement', 'word_reinforcement'))) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

CREATE TRIGGER local_reinforcement_protect_flashcards_delete
BEFORE DELETE ON flashcards
WHEN (EXISTS (SELECT 1 FROM lists WHERE id = OLD.list_id AND system_kind IN ('reinforcement', 'word_reinforcement'))) AND NOT EXISTS (SELECT 1 FROM local_reinforcement_write_gate WHERE id = 1)
BEGIN
  SELECT RAISE(ABORT, 'Coleção de reforço é somente leitura.');
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '18', datetime('now'));

CREATE TRIGGER log_reinforcement_folders_insert AFTER INSERT ON folders
WHEN NEW.system_kind IN ('reinforcement','word_reinforcement') AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_folders', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_folders_update AFTER UPDATE ON folders
WHEN NEW.system_kind IN ('reinforcement','word_reinforcement') AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_folders', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_lists_insert AFTER INSERT ON lists
WHEN NEW.system_kind IN ('reinforcement','word_reinforcement') AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_lists', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_lists_update AFTER UPDATE ON lists
WHEN NEW.system_kind IN ('reinforcement','word_reinforcement') AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_lists', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_cards_insert AFTER INSERT ON flashcards
WHEN EXISTS (SELECT 1 FROM lists WHERE id = NEW.list_id AND system_kind IN ('reinforcement','word_reinforcement')) AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_cards', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_cards_update AFTER UPDATE ON flashcards
WHEN EXISTS (SELECT 1 FROM lists WHERE id = NEW.list_id AND system_kind IN ('reinforcement','word_reinforcement')) AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_cards', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_areas_insert AFTER INSERT ON local_reinforcement_areas
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_areas', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_areas_update AFTER UPDATE ON local_reinforcement_areas
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_areas', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_points_insert AFTER INSERT ON local_reinforcement_points
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_points', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_points_update AFTER UPDATE ON local_reinforcement_points
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_points', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_members_insert AFTER INSERT ON local_reinforcement_members
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_members', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_members_update AFTER UPDATE ON local_reinforcement_members
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_members', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_notes_insert AFTER INSERT ON local_reinforcement_notes
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_notes', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_local_reinforcement_notes_update AFTER UPDATE ON local_reinforcement_notes
WHEN 1 AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('local_reinforcement_notes', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_sessions_insert AFTER INSERT ON study_sessions
WHEN EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = NEW.list_id) AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_sessions', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER log_reinforcement_sessions_update AFTER UPDATE ON study_sessions
WHEN EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = NEW.list_id) AND COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('reinforcement_sessions', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f','now'), (SELECT id FROM local_device LIMIT 1));
END;
