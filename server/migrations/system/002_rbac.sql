-- 002_rbac.sql (System Database Migration)
-- Adds roles, role permissions, and organization members for RBAC.

-- Roles defined per organization
CREATE TABLE IF NOT EXISTS roles (
  role_id    TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_system  INTEGER NOT NULL DEFAULT 0 CHECK(is_system IN (0, 1)),
  created_at TEXT NOT NULL
) STRICT;

-- Permission grants: each row = one (role, module, action) triple
CREATE TABLE IF NOT EXISTS role_permissions (
  id          TEXT PRIMARY KEY,
  role_id     TEXT NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
  module_key  TEXT NOT NULL,
  action_key  TEXT NOT NULL
) STRICT;

-- Members within an organization (beyond the org owner in `organizations`)
CREATE TABLE IF NOT EXISTS org_members (
  member_id       TEXT PRIMARY KEY,
  org_id          TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
  role_id         TEXT NOT NULL REFERENCES roles(role_id),
  employee_id     TEXT NOT NULL DEFAULT '',
  name            TEXT NOT NULL,
  email           TEXT NOT NULL DEFAULT '',
  phone           TEXT NOT NULL DEFAULT '',
  password_hash   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DISABLED')),
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK(must_change_password IN (0, 1)),
  created_at      TEXT NOT NULL,
  last_login_at   TEXT,
  session_token   TEXT DEFAULT ''
) STRICT;

-- Indexes for fast lookups
CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_org_name ON roles(org_id, name);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permissions_unique ON role_permissions(role_id, module_key, action_key);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON org_members(org_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_org_members_employee_id ON org_members(org_id, employee_id) WHERE employee_id != '';
CREATE INDEX IF NOT EXISTS idx_org_members_session_token ON org_members(session_token) WHERE session_token != '';
CREATE INDEX IF NOT EXISTS idx_org_members_email ON org_members(org_id, email);
CREATE INDEX IF NOT EXISTS idx_org_members_role ON org_members(role_id);
