PRAGMA foreign_keys = ON;

-- Piteco Math: materials written by the AI, boards, practice attempts and drafts. Each row is one document, keyed by the
-- same name the app uses ("math:v1:board:<id>", "math:v1:attempt:<id>", ...), with the document as JSON. The table
-- travels between the owner's devices (SYNC_TABLES in scripts/syncTriggers.mjs), so a board started on the PC opens on
-- the phone. rc.43 kept these documents in app_preferences, which never travels: the app moves them here on first use
-- (src/features/math/mathStore.ts), through ordinary inserts, so the move itself is sent to the cloud.
-- The triggers at the end are GENERATED (scripts/syncTriggers.mjs --write-math) and must not be edited by hand.

CREATE TABLE IF NOT EXISTS math_documents (
  id TEXT PRIMARY KEY NOT NULL CHECK (id LIKE 'math:v1:%'),
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('material', 'board', 'attempt', 'draft')),
  body_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  deleted_at TEXT,
  device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_math_documents_kind ON math_documents(owner_id, kind, deleted_at, updated_at);

-- GENERATED TRIGGERS: everything below is written by scripts/syncTriggers.mjs --write-math. Do not edit by hand.

CREATE TRIGGER IF NOT EXISTS sync_math_documents_ai AFTER INSERT ON math_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('math_documents', NEW.id, 'insert', (SELECT json_group_object(k, v) FROM (SELECT 'id' AS k, CASE WHEN typeof(NEW."id") = 'text' AND length(NEW."id") > 50000 THEN '$large:' || length(NEW."id") ELSE NEW."id" END AS v UNION ALL SELECT 'owner_id' AS k, CASE WHEN typeof(NEW."owner_id") = 'text' AND length(NEW."owner_id") > 50000 THEN '$large:' || length(NEW."owner_id") ELSE NEW."owner_id" END AS v UNION ALL SELECT 'kind' AS k, CASE WHEN typeof(NEW."kind") = 'text' AND length(NEW."kind") > 50000 THEN '$large:' || length(NEW."kind") ELSE NEW."kind" END AS v UNION ALL SELECT 'body_json' AS k, CASE WHEN typeof(NEW."body_json") = 'text' AND length(NEW."body_json") > 50000 THEN '$large:' || length(NEW."body_json") ELSE NEW."body_json" END AS v UNION ALL SELECT 'created_at' AS k, CASE WHEN typeof(NEW."created_at") = 'text' AND length(NEW."created_at") > 50000 THEN '$large:' || length(NEW."created_at") ELSE NEW."created_at" END AS v UNION ALL SELECT 'updated_at' AS k, CASE WHEN typeof(NEW."updated_at") = 'text' AND length(NEW."updated_at") > 50000 THEN '$large:' || length(NEW."updated_at") ELSE NEW."updated_at" END AS v UNION ALL SELECT 'deleted_at' AS k, CASE WHEN typeof(NEW."deleted_at") = 'text' AND length(NEW."deleted_at") > 50000 THEN '$large:' || length(NEW."deleted_at") ELSE NEW."deleted_at" END AS v UNION ALL SELECT 'device_id' AS k, CASE WHEN typeof(NEW."device_id") = 'text' AND length(NEW."device_id") > 50000 THEN '$large:' || length(NEW."device_id") ELSE NEW."device_id" END AS v)), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE math_documents SET device_id = (SELECT id FROM local_device LIMIT 1), updated_at = COALESCE(updated_at, strftime('%Y-%m-%d %H:%M:%f', 'now')) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_math_documents_au AFTER UPDATE ON math_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1' AND (OLD."id" IS NOT NEW."id" OR OLD."owner_id" IS NOT NEW."owner_id" OR OLD."kind" IS NOT NEW."kind" OR OLD."body_json" IS NOT NEW."body_json" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."deleted_at" IS NOT NEW."deleted_at")
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('math_documents', NEW.id, 'update', (SELECT json_group_object(k, v) FROM (SELECT 'id' AS k, CASE WHEN typeof(NEW."id") = 'text' AND length(NEW."id") > 50000 THEN '$large:' || length(NEW."id") ELSE NEW."id" END AS v WHERE OLD."id" IS NOT NEW."id" UNION ALL SELECT 'owner_id' AS k, CASE WHEN typeof(NEW."owner_id") = 'text' AND length(NEW."owner_id") > 50000 THEN '$large:' || length(NEW."owner_id") ELSE NEW."owner_id" END AS v WHERE OLD."owner_id" IS NOT NEW."owner_id" UNION ALL SELECT 'kind' AS k, CASE WHEN typeof(NEW."kind") = 'text' AND length(NEW."kind") > 50000 THEN '$large:' || length(NEW."kind") ELSE NEW."kind" END AS v WHERE OLD."kind" IS NOT NEW."kind" UNION ALL SELECT 'body_json' AS k, CASE WHEN typeof(NEW."body_json") = 'text' AND length(NEW."body_json") > 50000 THEN '$large:' || length(NEW."body_json") ELSE NEW."body_json" END AS v WHERE OLD."body_json" IS NOT NEW."body_json" UNION ALL SELECT 'created_at' AS k, CASE WHEN typeof(NEW."created_at") = 'text' AND length(NEW."created_at") > 50000 THEN '$large:' || length(NEW."created_at") ELSE NEW."created_at" END AS v WHERE OLD."created_at" IS NOT NEW."created_at" UNION ALL SELECT 'deleted_at' AS k, CASE WHEN typeof(NEW."deleted_at") = 'text' AND length(NEW."deleted_at") > 50000 THEN '$large:' || length(NEW."deleted_at") ELSE NEW."deleted_at" END AS v WHERE OLD."deleted_at" IS NOT NEW."deleted_at")), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE math_documents SET updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(OLD.updated_at), 0) + 1.0 / 86400000)), device_id = (SELECT id FROM local_device LIMIT 1) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_math_documents_ad AFTER DELETE ON math_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('math_documents', OLD.id, 'delete', json_object('updated_at', OLD.updated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '15', datetime('now'));
