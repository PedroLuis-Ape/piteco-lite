PRAGMA foreign_keys = ON;

-- Each institution is a study area with its own defaults, which new folders and lists start from.
ALTER TABLE institutions ADD COLUMN study_kind TEXT NOT NULL DEFAULT 'language' CHECK (study_kind IN ('language', 'knowledge'));
ALTER TABLE institutions ADD COLUMN lang_a TEXT;
ALTER TABLE institutions ADD COLUMN lang_b TEXT;
ALTER TABLE institutions ADD COLUMN tts_enabled INTEGER NOT NULL DEFAULT 1;

-- A list belongs to the institution of its folder. The column had drifted when folders moved.
UPDATE lists
SET institution_id = (SELECT folders.institution_id FROM folders WHERE folders.id = lists.folder_id)
WHERE folder_id IS NOT NULL;

-- Nothing live stays outside an institution. Rows already in the trash are left alone, and restoring one needs an institution.
CREATE TRIGGER folders_institution_required_insert BEFORE INSERT ON folders
WHEN NEW.institution_id IS NULL AND NEW.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'INSTITUTION_REQUIRED');
END;

CREATE TRIGGER folders_institution_required_update BEFORE UPDATE OF institution_id, deleted_at ON folders
WHEN NEW.institution_id IS NULL AND NEW.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'INSTITUTION_REQUIRED');
END;

CREATE TRIGGER lists_institution_required_insert BEFORE INSERT ON lists
WHEN NEW.folder_id IS NULL AND NEW.institution_id IS NULL AND NEW.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'INSTITUTION_REQUIRED');
END;

CREATE TRIGGER lists_institution_required_update BEFORE UPDATE OF folder_id, institution_id, deleted_at ON lists
WHEN NEW.folder_id IS NULL AND NEW.institution_id IS NULL AND NEW.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'INSTITUTION_REQUIRED');
END;

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '6', datetime('now'));
