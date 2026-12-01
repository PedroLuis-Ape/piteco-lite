-- What each import from the Super Importador did, so it can be undone after the app is closed and opened again: the
-- rows it created and the rows it changed, as they were before. Local to this computer: it is not synchronised (an undo
-- here changes the synchronised rows themselves, which carry the change to the other devices like any edit).
CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  -- What was imported: "estudo-avancado" today; the cards importer can use the same table later.
  kind TEXT NOT NULL,
  -- For the screen: the destinations and the counts.
  summary_json TEXT NOT NULL,
  -- For the undo: the ids it created and the rows it changed, before and after.
  undo_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  undone_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_import_batches_owner ON import_batches(owner_id, kind, created_at);
