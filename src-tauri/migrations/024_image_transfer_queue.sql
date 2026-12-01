-- Local-only transfer work. File contents never enter this table.
-- Completed jobs remain as a small audit trail and can be requeued explicitly.
CREATE TABLE IF NOT EXISTS image_transfer_queue (
  owner_id TEXT NOT NULL,
  hash TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  direction TEXT NOT NULL CHECK (direction IN ('upload', 'download')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'running', 'done', 'obsolete')),
  attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  next_attempt_ms INTEGER NOT NULL DEFAULT 0,
  lease_until_ms INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  last_error TEXT,
  PRIMARY KEY (owner_id, hash, direction)
);
CREATE INDEX IF NOT EXISTS image_transfer_ready ON image_transfer_queue(owner_id, state, next_attempt_ms, lease_until_ms);
CREATE INDEX IF NOT EXISTS flashcards_image_ref_a ON flashcards(owner_id,image_url_a,id) WHERE deleted_at IS NULL AND image_url_a GLOB 'piteco-image:v1:*';
CREATE INDEX IF NOT EXISTS flashcards_image_ref_b ON flashcards(owner_id,image_url_b,id) WHERE deleted_at IS NULL AND image_url_b GLOB 'piteco-image:v1:*';
-- The reference is written by the editor/MCP/importer with the card itself. The trigger therefore commits the
-- transfer intent in the same SQLite transaction, even if the app closes immediately afterwards.
CREATE TRIGGER IF NOT EXISTS image_queue_card_insert AFTER INSERT ON flashcards
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1' BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'upload'
  FROM (SELECT NEW.image_url_a AS value UNION SELECT NEW.image_url_b)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_card_update AFTER UPDATE OF image_url_a,image_url_b ON flashcards
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1' BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'upload'
  FROM (SELECT NEW.image_url_a AS value WHERE NEW.image_url_a IS NOT OLD.image_url_a
        UNION SELECT NEW.image_url_b WHERE NEW.image_url_b IS NOT OLD.image_url_b)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL WHERE image_transfer_queue.state IN ('done','obsolete');
END;
INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '24', datetime('now'));
