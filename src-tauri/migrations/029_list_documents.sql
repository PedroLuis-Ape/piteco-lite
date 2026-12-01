PRAGMA foreign_keys = ON;

-- List-level PDF associations: content bytes remain in study-documents/ and are never copied into SQLite.
CREATE TABLE list_documents (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  file_name TEXT NOT NULL CHECK(length(file_name) BETWEEN 1 AND 240),
  mime TEXT NOT NULL DEFAULT 'application/pdf' CHECK(mime='application/pdf'),
  byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 8 AND 52428800),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  updated_at TEXT,
  deleted_at TEXT,
  device_id TEXT
);
CREATE UNIQUE INDEX list_documents_active_hash ON list_documents(list_id,sha256) WHERE deleted_at IS NULL;
CREATE INDEX list_documents_scope ON list_documents(owner_id,list_id,deleted_at,created_at,id);
CREATE INDEX list_documents_hash ON list_documents(owner_id,sha256,deleted_at);

-- Per-device queue. `requested=0` on remote metadata prevents downloading an entire library at startup.
CREATE TABLE document_transfer_queue (
  owner_id TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  direction TEXT NOT NULL CHECK(direction IN ('upload','download')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','done','failed','obsolete')),
  requested INTEGER NOT NULL DEFAULT 0 CHECK(requested IN (0,1)),
  attempt INTEGER NOT NULL DEFAULT 0,
  next_attempt_ms INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  lease_token TEXT,
  lease_until_ms INTEGER NOT NULL DEFAULT 0,
  upload_session_url TEXT,
  upload_offset INTEGER NOT NULL DEFAULT 0,
  verified_at_ms INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  PRIMARY KEY(owner_id,sha256,direction)
);
CREATE INDEX document_transfer_ready ON document_transfer_queue(owner_id,direction,state,requested,next_attempt_ms);

-- Reading position is device-local; the document association and file itself synchronize separately.
CREATE TABLE list_document_read_state (
  document_id TEXT NOT NULL REFERENCES list_documents(id) ON DELETE CASCADE,
  sha256 TEXT NOT NULL,
  page INTEGER NOT NULL DEFAULT 1 CHECK(page >= 1),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  PRIMARY KEY(document_id,sha256)
);

-- GENERATED SYNC TRIGGERS:

CREATE TRIGGER IF NOT EXISTS sync_list_documents_ai AFTER INSERT ON list_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('list_documents', NEW.id, 'insert', (SELECT json_group_object(k, v) FROM (SELECT 'id' AS k, CASE WHEN typeof(NEW."id") = 'text' AND length(NEW."id") > 50000 THEN '$large:' || length(NEW."id") ELSE NEW."id" END AS v UNION ALL SELECT 'owner_id' AS k, CASE WHEN typeof(NEW."owner_id") = 'text' AND length(NEW."owner_id") > 50000 THEN '$large:' || length(NEW."owner_id") ELSE NEW."owner_id" END AS v UNION ALL SELECT 'list_id' AS k, CASE WHEN typeof(NEW."list_id") = 'text' AND length(NEW."list_id") > 50000 THEN '$large:' || length(NEW."list_id") ELSE NEW."list_id" END AS v UNION ALL SELECT 'sha256' AS k, CASE WHEN typeof(NEW."sha256") = 'text' AND length(NEW."sha256") > 50000 THEN '$large:' || length(NEW."sha256") ELSE NEW."sha256" END AS v UNION ALL SELECT 'file_name' AS k, CASE WHEN typeof(NEW."file_name") = 'text' AND length(NEW."file_name") > 50000 THEN '$large:' || length(NEW."file_name") ELSE NEW."file_name" END AS v UNION ALL SELECT 'mime' AS k, CASE WHEN typeof(NEW."mime") = 'text' AND length(NEW."mime") > 50000 THEN '$large:' || length(NEW."mime") ELSE NEW."mime" END AS v UNION ALL SELECT 'byte_size' AS k, CASE WHEN typeof(NEW."byte_size") = 'text' AND length(NEW."byte_size") > 50000 THEN '$large:' || length(NEW."byte_size") ELSE NEW."byte_size" END AS v UNION ALL SELECT 'created_at' AS k, CASE WHEN typeof(NEW."created_at") = 'text' AND length(NEW."created_at") > 50000 THEN '$large:' || length(NEW."created_at") ELSE NEW."created_at" END AS v UNION ALL SELECT 'updated_at' AS k, CASE WHEN typeof(NEW."updated_at") = 'text' AND length(NEW."updated_at") > 50000 THEN '$large:' || length(NEW."updated_at") ELSE NEW."updated_at" END AS v UNION ALL SELECT 'deleted_at' AS k, CASE WHEN typeof(NEW."deleted_at") = 'text' AND length(NEW."deleted_at") > 50000 THEN '$large:' || length(NEW."deleted_at") ELSE NEW."deleted_at" END AS v UNION ALL SELECT 'device_id' AS k, CASE WHEN typeof(NEW."device_id") = 'text' AND length(NEW."device_id") > 50000 THEN '$large:' || length(NEW."device_id") ELSE NEW."device_id" END AS v)), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE list_documents SET device_id = (SELECT id FROM local_device LIMIT 1), updated_at = COALESCE(updated_at, strftime('%Y-%m-%d %H:%M:%f', 'now')) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_list_documents_au AFTER UPDATE ON list_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1' AND (OLD."id" IS NOT NEW."id" OR OLD."owner_id" IS NOT NEW."owner_id" OR OLD."list_id" IS NOT NEW."list_id" OR OLD."sha256" IS NOT NEW."sha256" OR OLD."file_name" IS NOT NEW."file_name" OR OLD."mime" IS NOT NEW."mime" OR OLD."byte_size" IS NOT NEW."byte_size" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."deleted_at" IS NOT NEW."deleted_at")
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('list_documents', NEW.id, 'update', (SELECT json_group_object(k, v) FROM (SELECT 'id' AS k, CASE WHEN typeof(NEW."id") = 'text' AND length(NEW."id") > 50000 THEN '$large:' || length(NEW."id") ELSE NEW."id" END AS v WHERE OLD."id" IS NOT NEW."id" UNION ALL SELECT 'owner_id' AS k, CASE WHEN typeof(NEW."owner_id") = 'text' AND length(NEW."owner_id") > 50000 THEN '$large:' || length(NEW."owner_id") ELSE NEW."owner_id" END AS v WHERE OLD."owner_id" IS NOT NEW."owner_id" UNION ALL SELECT 'list_id' AS k, CASE WHEN typeof(NEW."list_id") = 'text' AND length(NEW."list_id") > 50000 THEN '$large:' || length(NEW."list_id") ELSE NEW."list_id" END AS v WHERE OLD."list_id" IS NOT NEW."list_id" UNION ALL SELECT 'sha256' AS k, CASE WHEN typeof(NEW."sha256") = 'text' AND length(NEW."sha256") > 50000 THEN '$large:' || length(NEW."sha256") ELSE NEW."sha256" END AS v WHERE OLD."sha256" IS NOT NEW."sha256" UNION ALL SELECT 'file_name' AS k, CASE WHEN typeof(NEW."file_name") = 'text' AND length(NEW."file_name") > 50000 THEN '$large:' || length(NEW."file_name") ELSE NEW."file_name" END AS v WHERE OLD."file_name" IS NOT NEW."file_name" UNION ALL SELECT 'mime' AS k, CASE WHEN typeof(NEW."mime") = 'text' AND length(NEW."mime") > 50000 THEN '$large:' || length(NEW."mime") ELSE NEW."mime" END AS v WHERE OLD."mime" IS NOT NEW."mime" UNION ALL SELECT 'byte_size' AS k, CASE WHEN typeof(NEW."byte_size") = 'text' AND length(NEW."byte_size") > 50000 THEN '$large:' || length(NEW."byte_size") ELSE NEW."byte_size" END AS v WHERE OLD."byte_size" IS NOT NEW."byte_size" UNION ALL SELECT 'created_at' AS k, CASE WHEN typeof(NEW."created_at") = 'text' AND length(NEW."created_at") > 50000 THEN '$large:' || length(NEW."created_at") ELSE NEW."created_at" END AS v WHERE OLD."created_at" IS NOT NEW."created_at" UNION ALL SELECT 'deleted_at' AS k, CASE WHEN typeof(NEW."deleted_at") = 'text' AND length(NEW."deleted_at") > 50000 THEN '$large:' || length(NEW."deleted_at") ELSE NEW."deleted_at" END AS v WHERE OLD."deleted_at" IS NOT NEW."deleted_at")), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
  UPDATE list_documents SET updated_at = strftime('%Y-%m-%d %H:%M:%f', MAX(julianday('now'), COALESCE(julianday(OLD.updated_at), 0) + 1.0 / 86400000)), device_id = (SELECT id FROM local_device LIMIT 1) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS sync_list_documents_ad AFTER DELETE ON list_documents
WHEN (SELECT value FROM sync_state WHERE key = 'applying_remote') IS NOT '1'
BEGIN
  INSERT INTO change_log (table_name, row_id, op, changed, at, device_id) VALUES ('list_documents', OLD.id, 'delete', json_object('updated_at', OLD.updated_at), strftime('%Y-%m-%d %H:%M:%f', 'now'), (SELECT id FROM local_device LIMIT 1));
END;

-- DOCUMENT TRANSFER QUEUES:

CREATE TRIGGER list_documents_queue_local_ai AFTER INSERT ON list_documents
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1' AND NEW.deleted_at IS NULL
BEGIN
 INSERT INTO document_transfer_queue(owner_id,sha256,direction,state,requested)
 VALUES(NEW.owner_id,NEW.sha256,'upload','pending',1)
 ON CONFLICT(owner_id,sha256,direction) DO UPDATE SET state='pending',requested=1,next_attempt_ms=0,last_error=NULL
 WHERE document_transfer_queue.state IN ('done','failed','obsolete');
END;
CREATE TRIGGER list_documents_queue_remote_ai AFTER INSERT ON list_documents
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1' AND NEW.deleted_at IS NULL
BEGIN
 INSERT INTO document_transfer_queue(owner_id,sha256,direction,state,requested)
 VALUES(NEW.owner_id,NEW.sha256,'download','pending',0)
 ON CONFLICT(owner_id,sha256,direction) DO NOTHING;
END;
CREATE TRIGGER list_documents_queue_local_au AFTER UPDATE OF sha256,deleted_at ON list_documents
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1' AND OLD.sha256 IS NOT NEW.sha256 AND NEW.deleted_at IS NULL
BEGIN
 INSERT INTO document_transfer_queue(owner_id,sha256,direction,state,requested)
 VALUES(NEW.owner_id,NEW.sha256,'upload','pending',1)
 ON CONFLICT(owner_id,sha256,direction) DO UPDATE SET state='pending',requested=1,next_attempt_ms=0,last_error=NULL
 WHERE document_transfer_queue.state IN ('done','failed','obsolete');
END;
CREATE TRIGGER list_documents_queue_remote_au AFTER UPDATE OF sha256,deleted_at ON list_documents
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1' AND OLD.sha256 IS NOT NEW.sha256 AND NEW.deleted_at IS NULL
BEGIN
 INSERT INTO document_transfer_queue(owner_id,sha256,direction,state,requested)
 VALUES(NEW.owner_id,NEW.sha256,'download','pending',0)
 ON CONFLICT(owner_id,sha256,direction) DO NOTHING;
END;

INSERT OR REPLACE INTO local_schema_meta(key,value,updated_at) VALUES('schema_version','29',datetime('now'));
