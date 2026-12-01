-- 021: where you stopped travels between your devices.
--
-- Until now the answers synced (study_progress_events) but the study SESSION did not: the open round, the position and
-- "Voltar para onde parou" lived on one device only, so a phone and a computer never resumed from each other. The session
-- row now syncs like the rest of the library (live, through the same change log). A session of a Reforço collection keeps
-- its own mirror (reinforcement_sessions, migration 018) and is left out here.
--
-- The app already picks the newest open session of a list (updated_at), so a row that arrives from the other device
-- simply becomes the one to continue. Additive only: one nullable column, three triggers, no data is changed except
-- the log entries that make the open sessions of a device already linked go up once.

ALTER TABLE study_sessions ADD COLUMN device_id TEXT;

CREATE TRIGGER IF NOT EXISTS sync_study_sessions_ai AFTER INSERT ON study_sessions
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
  AND NOT EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = NEW.list_id)
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('study_sessions', NEW.id, 'insert', strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE study_sessions SET device_id = (SELECT id FROM local_device LIMIT 1), updated_at = COALESCE(updated_at, strftime('%Y-%m-%d %H:%M:%f', 'now')) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_study_sessions_au AFTER UPDATE ON study_sessions
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
  AND NOT EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = NEW.list_id)
  AND (OLD.cards_order_json IS NOT NEW.cards_order_json OR OLD.current_index IS NOT NEW.current_index OR OLD.current_card_id IS NOT NEW.current_card_id OR OLD.completed IS NOT NEW.completed OR OLD.settings_json IS NOT NEW.settings_json OR OLD.snapshot_json IS NOT NEW.snapshot_json OR OLD.client_revision IS NOT NEW.client_revision OR OLD.last_activity_at IS NOT NEW.last_activity_at OR OLD.mode IS NOT NEW.mode OR OLD.list_id IS NOT NEW.list_id)
BEGIN
  INSERT INTO change_log (table_name, row_id, op, at, device_id)
  VALUES ('study_sessions', NEW.id, 'update', strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE study_sessions SET updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(OLD.updated_at), 0) + 1.0 / 86400000)), device_id = (SELECT id FROM local_device LIMIT 1) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_study_sessions_ad AFTER DELETE ON study_sessions
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
  AND NOT EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = OLD.list_id)
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id)
  VALUES ('study_sessions', OLD.id, 'delete', json_object('updated_at', OLD.updated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;

-- A device that already syncs sends the sessions still open once, so the other device can resume from them.
INSERT INTO change_log (table_name, row_id, op, at, device_id)
SELECT 'study_sessions', s.id, 'update', strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1)
FROM study_sessions s
WHERE s.completed = 0
  AND EXISTS (SELECT 1 FROM sync_state WHERE key = 'cloud_pushed_seq')
  AND NOT EXISTS (SELECT 1 FROM local_reinforcement_areas WHERE list_id = s.list_id);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '21', datetime('now'));
