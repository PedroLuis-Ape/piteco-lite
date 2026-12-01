-- Rule images use the same immutable, content-addressed files and transfer queue as card sides.
-- Keep bytes outside SQLite; sync only fields_json metadata through the existing change_log.
CREATE TABLE IF NOT EXISTS legacy_image_migration_failures (
  owner_id TEXT NOT NULL,
  source_table TEXT NOT NULL CHECK (source_table IN ('flashcards','knowledge_items')),
  row_id TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('image_url_a','image_url_b','imagem','image')),
  error_code TEXT NOT NULL,
  PRIMARY KEY (owner_id,source_table,row_id,slot)
);

CREATE INDEX IF NOT EXISTS knowledge_items_study_image_ref
  ON knowledge_items(owner_id, CASE WHEN json_valid(fields_json) THEN COALESCE(json_extract(fields_json, '$.imagem'), json_extract(fields_json, '$.image')) END, id)
  WHERE deleted_at IS NULL AND json_valid(fields_json)
    AND CASE WHEN json_valid(fields_json) THEN COALESCE(json_extract(fields_json, '$.imagem'), json_extract(fields_json, '$.image')) END GLOB 'piteco-image:v1:*';

CREATE TRIGGER IF NOT EXISTS image_queue_item_insert
AFTER INSERT ON knowledge_items
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1'
  AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'upload'
  FROM (SELECT CASE WHEN json_valid(NEW.fields_json) THEN COALESCE(json_extract(NEW.fields_json,'$.imagem'),json_extract(NEW.fields_json,'$.image')) END AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

-- Queue rule images already content-addressed before this schema existed.
INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
SELECT DISTINCT owner_id,substr(value,17,64),
  CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
  'upload'
FROM (
  SELECT owner_id,deleted_at,
    CASE WHEN json_valid(fields_json) THEN COALESCE(json_extract(fields_json,'$.imagem'),json_extract(fields_json,'$.image')) END AS value
  FROM knowledge_items
)
WHERE deleted_at IS NULL AND value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
  AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
  AND substr(value,82) IN ('jpeg','png','webp','gif')
ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL
  WHERE image_transfer_queue.state IN ('done','obsolete');

CREATE TRIGGER IF NOT EXISTS image_queue_item_clear_migration_failure
AFTER UPDATE OF fields_json ON knowledge_items
WHEN OLD.fields_json IS NOT NEW.fields_json
BEGIN
  DELETE FROM legacy_image_migration_failures
  WHERE owner_id=NEW.owner_id AND source_table='knowledge_items' AND row_id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS image_queue_card_clear_migration_failure_a
AFTER UPDATE OF image_url_a ON flashcards
WHEN OLD.image_url_a IS NOT NEW.image_url_a
BEGIN
  DELETE FROM legacy_image_migration_failures
  WHERE owner_id=NEW.owner_id AND source_table='flashcards' AND row_id=NEW.id AND slot='image_url_a';
END;

CREATE TRIGGER IF NOT EXISTS image_queue_card_clear_migration_failure_b
AFTER UPDATE OF image_url_b ON flashcards
WHEN OLD.image_url_b IS NOT NEW.image_url_b
BEGIN
  DELETE FROM legacy_image_migration_failures
  WHERE owner_id=NEW.owner_id AND source_table='flashcards' AND row_id=NEW.id AND slot='image_url_b';
END;

CREATE TRIGGER IF NOT EXISTS image_queue_item_update
AFTER UPDATE OF fields_json,deleted_at ON knowledge_items
WHEN (SELECT value FROM sync_state WHERE key='applying_remote') IS NOT '1'
  AND (OLD.fields_json IS NOT NEW.fields_json OR OLD.deleted_at IS NOT NEW.deleted_at)
  AND NEW.deleted_at IS NULL
BEGIN
  INSERT INTO image_transfer_queue(owner_id,hash,mime,direction)
  SELECT NEW.owner_id,substr(value,17,64),
    CASE substr(value,82) WHEN 'jpeg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'gif' THEN 'image/gif' END,
    'upload'
  FROM (SELECT CASE WHEN json_valid(NEW.fields_json) THEN COALESCE(json_extract(NEW.fields_json,'$.imagem'),json_extract(NEW.fields_json,'$.image')) END AS value)
  WHERE value LIKE 'piteco-image:v1:%' AND substr(value,81,1)=':'
    AND length(substr(value,17,64))=64 AND substr(value,17,64) NOT GLOB '*[^0-9a-f]*'
    AND substr(value,82) IN ('jpeg','png','webp','gif')
  ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL
    WHERE image_transfer_queue.state IN ('done','obsolete');
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '25', datetime('now'));
