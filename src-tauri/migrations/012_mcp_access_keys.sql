PRAGMA foreign_keys = ON;

-- Personal keys for the MCP. Only a SHA-256 hash of each key is stored: the key itself is shown once, when it is made,
-- and never again. Local only: keys are never synchronised to another device or to any server.
CREATE TABLE IF NOT EXISTS mcp_access_keys (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  -- A name the person chose, to tell the keys apart ("Claude Desktop", "Codex no notebook").
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  -- 'read': only the read tools. 'write': the read tools and the ones that change the library (deletes still go to the trash).
  permission TEXT NOT NULL CHECK (permission IN ('read', 'write')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT,
  -- A revoked key stops working at once; it stays in the list so the person can see what was revoked.
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_mcp_access_keys_owner ON mcp_access_keys(owner_id, revoked_at);

INSERT OR REPLACE INTO local_schema_meta(key, value, updated_at) VALUES ('schema_version', '12', datetime('now'));
