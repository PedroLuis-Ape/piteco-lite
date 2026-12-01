-- One shared study-image reference belongs to the list; bytes stay in the
-- existing content-addressed store and transfer queue, never copied per card.
ALTER TABLE lists ADD COLUMN study_image_ref TEXT;
CREATE INDEX IF NOT EXISTS lists_study_image_ref_idx ON lists(owner_id,study_image_ref,id) WHERE deleted_at IS NULL;

-- Existing list sync sends complete rows, so log the field change and stamp it
-- with the same logical clock used by the other synchronized records.
CREATE TRIGGER IF NOT EXISTS sync_list_study_image_au
AFTER UPDATE OF study_image_ref ON lists
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1'
  AND OLD.study_image_ref IS NOT NEW.study_image_ref
BEGIN
  INSERT INTO change_log (table_name,row_id,op,changed,at,device_id)
  VALUES ('lists',NEW.id,'update',json_object('study_image_ref',NEW.study_image_ref),strftime('%Y-%m-%d %H:%M:%f','now'),(SELECT id FROM local_device LIMIT 1));
  UPDATE lists SET updated_at=strftime('%Y-%m-%d %H:%M:%f',MAX(julianday('now'),COALESCE(julianday(OLD.updated_at),0)+1.0/86400000)),device_id=(SELECT id FROM local_device LIMIT 1) WHERE id=NEW.id;
END;

-- Local association changes enqueue an upload. Remote metadata queues only a
-- download and cannot echo back into the metadata sync stream.
CREATE TRIGGER IF NOT EXISTS image_queue_list_local_insert
AFTER INSERT ON lists
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1' AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,'upload'
  FROM (SELECT NEW.study_image_ref AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':' AND length(substr(value,17,64))=64
    AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*' AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_list_local_update
AFTER UPDATE OF study_image_ref ON lists
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1'
  AND OLD.study_image_ref IS NOT NEW.study_image_ref AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,'upload'
  FROM (SELECT NEW.study_image_ref AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':' AND length(substr(value,17,64))=64
    AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*' AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_list_remote_insert
AFTER INSERT ON lists
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1' AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,'download'
  FROM (SELECT NEW.study_image_ref AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':' AND length(substr(value,17,64))=64
    AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*' AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

CREATE TRIGGER IF NOT EXISTS image_queue_list_remote_update
AFTER UPDATE OF study_image_ref ON lists
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS '1'
  AND OLD.study_image_ref IS NOT NEW.study_image_ref AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,'download'
  FROM (SELECT NEW.study_image_ref AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':' AND length(substr(value,17,64))=64
    AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*' AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
    lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

INSERT OR REPLACE INTO local_schema_meta(key,value,updated_at) VALUES ('schema_version','27',datetime('now'));
