-- 001_init.sql (System Database Migration)
-- STRICT tables for organizations and sessions

CREATE TABLE IF NOT EXISTS organizations (
  org_id                TEXT PRIMARY KEY,
  org_name              TEXT NOT NULL,
  username              TEXT NOT NULL DEFAULT '',
  contact_name          TEXT NOT NULL DEFAULT '',
  email                 TEXT NOT NULL UNIQUE,
  phone                 TEXT NOT NULL DEFAULT '',
  logo                  TEXT NOT NULL DEFAULT '',
  address               TEXT NOT NULL DEFAULT '',
  gstin                 TEXT NOT NULL DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK(status IN ('PENDING_APPROVAL','APPROVED','REJECTED')),
  approval_token        TEXT NOT NULL DEFAULT '',
  created_at            TEXT NOT NULL,
  approved_at           TEXT,
  rejected_at           TEXT,
  rejection_reason      TEXT,
  spreadsheet_id        TEXT NOT NULL DEFAULT '',
  user_id               TEXT NOT NULL DEFAULT '',
  phone_alias           TEXT NOT NULL DEFAULT '',
  password_hash         TEXT NOT NULL,
  must_change_password  INTEGER NOT NULL DEFAULT 1 CHECK(must_change_password IN (0, 1)),
  current_session_token TEXT NOT NULL DEFAULT '',
  password_changed_at   TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_organizations_status ON organizations(status);
CREATE INDEX IF NOT EXISTS idx_organizations_approval_token ON organizations(approval_token);
CREATE INDEX IF NOT EXISTS idx_sessions_org ON sessions(org_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
