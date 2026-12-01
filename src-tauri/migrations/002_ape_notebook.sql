PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ape_notebooks (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ape_notebooks_owner_updated
  ON ape_notebooks(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ape_sources (
  id TEXT PRIMARY KEY NOT NULL,
  notebook_id TEXT NOT NULL REFERENCES ape_notebooks(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'pdf', 'url', 'file')),
  title TEXT NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  relative_path TEXT,
  mime_type TEXT,
  byte_size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  source_url TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ape_sources_owner_notebook
  ON ape_sources(owner_id, notebook_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ape_source_chunks (
  id TEXT PRIMARY KEY NOT NULL,
  source_id TEXT NOT NULL REFERENCES ape_sources(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  page_number INTEGER,
  content_text TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(source_id, ordinal)
);

CREATE TABLE IF NOT EXISTS ape_notes (
  id TEXT PRIMARY KEY NOT NULL,
  notebook_id TEXT NOT NULL REFERENCES ape_notebooks(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES ape_sources(id) ON DELETE SET NULL,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ape_notes_owner_notebook
  ON ape_notes(owner_id, notebook_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ape_artifacts (
  id TEXT PRIMARY KEY NOT NULL,
  notebook_id TEXT NOT NULL REFERENCES ape_notebooks(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES ape_sources(id) ON DELETE SET NULL,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'audio', 'slides', 'mindmap', 'text', 'other')),
  title TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  mime_type TEXT,
  byte_size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ape_artifacts_owner_notebook
  ON ape_artifacts(owner_id, notebook_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ape_mcp_runs (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed')),
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ape_mcp_runs_owner_created
  ON ape_mcp_runs(owner_id, created_at DESC);
