-- Reforço: domain is a separate workflow from capture, meaning preparation,
-- and the existing active/inactive flags. A signal never changes practice;
-- only `confirmed` is excluded from new study decks.
CREATE TABLE reinforcement_mastery (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES local_reinforcement_points(id) ON DELETE CASCADE,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('word', 'sentence')),
  institution_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('active', 'signaled', 'confirmed')),
  signaled_at TEXT,
  cancelled_at TEXT,
  confirmed_at TEXT,
  reactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  device_id TEXT,
  UNIQUE (owner_id, item_kind, item_id)
);
CREATE INDEX reinforcement_mastery_scope ON reinforcement_mastery(owner_id, institution_id, item_kind, state, item_id);

-- This immutable-by-contract event stream preserves the history independently
-- on every device. Content snapshots keep the audit readable if a source card
-- is later moved to trash or an old reinforcement point is migrated.
CREATE TABLE reinforcement_mastery_events (
  id TEXT PRIMARY KEY NOT NULL,
  operation_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('word', 'sentence')),
  institution_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('signal', 'cancel_signal', 'confirm', 'reactivate', 'undo')),
  previous_state TEXT NOT NULL CHECK (previous_state IN ('active', 'signaled', 'confirmed')),
  next_state TEXT NOT NULL CHECK (next_state IN ('active', 'signaled', 'confirmed')),
  content_text TEXT NOT NULL,
  translation_text TEXT,
  actor TEXT NOT NULL CHECK (actor IN ('manual', 'mcp')),
  authorization_text TEXT,
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  device_id TEXT,
  UNIQUE (owner_id, operation_id, item_kind, item_id)
);
CREATE INDEX reinforcement_mastery_events_item ON reinforcement_mastery_events(owner_id, item_kind, item_id, occurred_at DESC, id);
CREATE INDEX reinforcement_mastery_events_scope ON reinforcement_mastery_events(owner_id, institution_id, item_kind, occurred_at DESC);

-- These are later sync tables with hand-written triggers, like the existing
-- local reinforcement tables. Remote application sets applying_remote first,
-- so a received row never echoes back into the upload log.
CREATE TRIGGER reinforcement_mastery_sync_insert AFTER INSERT ON reinforcement_mastery
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery', NEW.id, 'insert', json_object('id', NEW.id), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;
CREATE TRIGGER reinforcement_mastery_sync_update AFTER UPDATE ON reinforcement_mastery
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
 AND (OLD.state IS NOT NEW.state OR OLD.signaled_at IS NOT NEW.signaled_at OR OLD.cancelled_at IS NOT NEW.cancelled_at OR OLD.confirmed_at IS NOT NEW.confirmed_at OR OLD.reactivated_at IS NOT NEW.reactivated_at)
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery', NEW.id, 'update', json_object('state', NEW.state, 'signaled_at', NEW.signaled_at, 'cancelled_at', NEW.cancelled_at, 'confirmed_at', NEW.confirmed_at, 'reactivated_at', NEW.reactivated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;
CREATE TRIGGER reinforcement_mastery_sync_delete AFTER DELETE ON reinforcement_mastery
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery', OLD.id, 'delete', json_object('updated_at', OLD.updated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;

CREATE TRIGGER reinforcement_mastery_events_sync_insert AFTER INSERT ON reinforcement_mastery_events
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery_events', NEW.id, 'insert', json_object('id', NEW.id), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;
CREATE TRIGGER reinforcement_mastery_events_sync_update AFTER UPDATE ON reinforcement_mastery_events
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery_events', NEW.id, 'update', json_object('id', NEW.id), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;
CREATE TRIGGER reinforcement_mastery_events_sync_delete AFTER DELETE ON reinforcement_mastery_events
WHEN COALESCE((SELECT origin FROM local_reinforcement_write_gate WHERE id = 1), '') <> 'remote'
BEGIN
  INSERT INTO change_log(table_name, row_id, op, changed, at, device_id)
  VALUES ('reinforcement_mastery_events', OLD.id, 'delete', json_object('updated_at', OLD.updated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '28', datetime('now'));
