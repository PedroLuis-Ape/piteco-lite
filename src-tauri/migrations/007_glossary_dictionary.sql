PRAGMA foreign_keys = ON;

-- The account glossary becomes the one dictionary of each institution. What it holds today stays here untouched,
-- beside the folder and list glossaries, which are no longer read.
CREATE TABLE IF NOT EXISTS legacy_account_glossary AS SELECT * FROM account_glossary;

ALTER TABLE account_glossary ADD COLUMN kind TEXT NOT NULL DEFAULT 'translation' CHECK (kind IN ('translation', 'concept'));

CREATE INDEX IF NOT EXISTS idx_account_glossary_institution ON account_glossary(owner_id, institution_id, is_active);

-- The dictionary needs rules SQL cannot express, so the app builds it the next time it opens the database.
INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at)
SELECT 'glossary_dictionary_pending', '1', datetime('now')
WHERE EXISTS (SELECT 1 FROM account_glossary) OR EXISTS (SELECT 1 FROM folder_glossary) OR EXISTS (SELECT 1 FROM list_glossary);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '7', datetime('now'));
