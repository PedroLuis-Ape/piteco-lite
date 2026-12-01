-- Persist resumable upload state locally; file bytes remain in the native image store.
ALTER TABLE image_transfer_queue ADD COLUMN upload_session_url TEXT;
ALTER TABLE image_transfer_queue ADD COLUMN upload_offset INTEGER NOT NULL DEFAULT 0 CHECK (upload_offset >= 0);
ALTER TABLE image_transfer_queue ADD COLUMN verified_at_ms INTEGER NOT NULL DEFAULT 0 CHECK (verified_at_ms >= 0);

-- Remote metadata must produce download intent on this device without echoing an upload.
CREATE TRIGGER IF NOT EXISTS image_queue_card_remote_insert
AFTER INSERT ON flashcards
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1'
  AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'download'
  FROM (SELECT NEW.image_url_a AS value UNION SELECT NEW.image_url_b)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_card_remote_update
AFTER UPDATE OF image_url_a,image_url_b ON flashcards
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1'
  AND (OLD.image_url_a IS NOT NEW.image_url_a OR OLD.image_url_b IS NOT NEW.image_url_b)
  AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'download'
  FROM (SELECT NEW.image_url_a AS value WHERE NEW.image_url_a IS NOT OLD.image_url_a
        UNION SELECT NEW.image_url_b WHERE NEW.image_url_b IS NOT OLD.image_url_b)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_item_remote_insert
AFTER INSERT ON knowledge_items
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1'
  AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'download'
  FROM (SELECT CASE WHEN json_valid(NEW.fields_json) THEN COALESCE(json_extract(NEW.fields_json,'$.imagem'),json_extract(NEW.fields_json,'$.image')) END AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_item_remote_update
AFTER UPDATE OF fields_json ON knowledge_items
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1'
  AND OLD.fields_json IS NOT NEW.fields_json AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'download'
  FROM (SELECT CASE WHEN json_valid(NEW.fields_json) THEN COALESCE(json_extract(NEW.fields_json,'$.imagem'),json_extract(NEW.fields_json,'$.image')) END AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '26', datetime('now'));
