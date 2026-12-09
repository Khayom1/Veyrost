-- Candidate schema for a dedicated vault database. Not deployed.
-- Only an isolated server-side credential service may access this database.
-- Never use reusable workspace slot numbers as project identity.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS vault_projects (
 project_id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 deleted_at TEXT,
 UNIQUE(project_id,owner_id)
);
CREATE TABLE IF NOT EXISTS vault_credentials (
 project_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('development','staging','production')),
 name TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=1),
 key_id TEXT NOT NULL,
 iv TEXT NOT NULL,
 ciphertext TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(project_id,owner_id,environment,name),
 FOREIGN KEY(project_id,owner_id) REFERENCES vault_projects(project_id,owner_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS vault_audit (
 event_id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('create','rotate','delete','use','deny')),
 environment TEXT,
 name TEXT,
 created_at TEXT NOT NULL
);
