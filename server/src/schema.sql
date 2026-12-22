-- BillDesk SQLite Schema
-- Maps 1:1 from TAB_SCHEMAS in sheetService.js
-- Run via: node server/src/migrate.js

CREATE TABLE IF NOT EXISTS settings (
  org_id TEXT NOT NULL DEFAULT 'default',
  key    TEXT NOT NULL,
  value  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (org_id, key)
);

CREATE TABLE IF NOT EXISTS products (
  org_id      TEXT NOT NULL DEFAULT 'default',
  product_id  TEXT NOT NULL,
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL DEFAULT 'pcs',
  price       REAL NOT NULL DEFAULT 0,
  stock_qty   REAL NOT NULL DEFAULT 0,
  min_stock   REAL NOT NULL DEFAULT 0,
  description TEXT DEFAULT '',
  hsn_code     TEXT DEFAULT '',
  gst_rate     REAL NOT NULL DEFAULT 0,
  discount_pct REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, product_id)
);

CREATE TABLE IF NOT EXISTS customers (
  org_id           TEXT NOT NULL DEFAULT 'default',
  customer_id      TEXT NOT NULL,
  name             TEXT NOT NULL,
  phone            TEXT DEFAULT '',
  email            TEXT DEFAULT '',
  address          TEXT DEFAULT '',
  gstin            TEXT DEFAULT '',
  billing_address  TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  state            TEXT DEFAULT '',
  PRIMARY KEY (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS documents (
  org_id           TEXT NOT NULL DEFAULT 'default',
  doc_id           TEXT PRIMARY KEY,
  doc_no           TEXT NOT NULL,
  doc_type         TEXT NOT NULL CHECK(doc_type IN ('INVOICE','ESTIMATE','MEMO')),
  customer_name    TEXT NOT NULL,
  doc_date         TEXT NOT NULL,
  tax_pct          REAL NOT NULL DEFAULT 0,
  discount_pct     REAL NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'PENDING',
  total            REAL NOT NULL DEFAULT 0,
  customer_id      TEXT DEFAULT '',
  customer_gstin   TEXT DEFAULT '',
  billing_address  TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  place_of_supply  TEXT DEFAULT '',
  terms            TEXT DEFAULT '',
  due_date         TEXT DEFAULT '',
  tax_type         TEXT DEFAULT 'INTRA_STATE',
  cgst             REAL DEFAULT 0,
  sgst             REAL DEFAULT 0,
  igst             REAL DEFAULT 0,
  balance_due      REAL DEFAULT 0,
  UNIQUE (org_id, doc_no)
);

CREATE TABLE IF NOT EXISTS document_items (
  org_id       TEXT NOT NULL DEFAULT 'default',
  id           TEXT PRIMARY KEY,
  doc_id       TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  product_id   TEXT DEFAULT '',
  product_name TEXT DEFAULT '',
  qty          REAL NOT NULL DEFAULT 0,
  unit_price   REAL NOT NULL DEFAULT 0,
  line_total   REAL NOT NULL DEFAULT 0,
  description     TEXT DEFAULT '',
  hsn_code        TEXT DEFAULT '',
  gst_rate        REAL NOT NULL DEFAULT 0,
  discount_pct    REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_movements (
  org_id     TEXT NOT NULL DEFAULT 'default',
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  doc_id     TEXT DEFAULT '',
  qty_change REAL NOT NULL DEFAULT 0,
  reason     TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sequences (
  org_id   TEXT NOT NULL DEFAULT 'default',
  doc_type TEXT NOT NULL,
  next_no  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (org_id, doc_type)
);

CREATE TABLE IF NOT EXISTS organizations (
  org_id                TEXT PRIMARY KEY,
  org_name              TEXT NOT NULL,
  username              TEXT DEFAULT '',
  contact_name          TEXT DEFAULT '',
  email                 TEXT NOT NULL,
  phone                 TEXT DEFAULT '',
  logo                  TEXT DEFAULT '',
  address               TEXT DEFAULT '',
  gstin                 TEXT DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  approval_token        TEXT DEFAULT '',
  created_at            TEXT NOT NULL,
  approved_at           TEXT DEFAULT '',
  rejected_at           TEXT DEFAULT '',
  rejection_reason      TEXT DEFAULT '',
  spreadsheet_id        TEXT DEFAULT '',
  user_id               TEXT DEFAULT '',
  phone_alias           TEXT DEFAULT '',
  password_hash         TEXT NOT NULL DEFAULT '',
  must_change_password  INTEGER NOT NULL DEFAULT 1,
  current_session_token TEXT DEFAULT '',
  password_changed_at   TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS roles (
  role_id     TEXT PRIMARY KEY,
  org_id      TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_system   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id          TEXT PRIMARY KEY,
  role_id     TEXT NOT NULL,
  module_key  TEXT NOT NULL,
  action_key  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS org_members (
  member_id            TEXT PRIMARY KEY,
  org_id               TEXT NOT NULL,
  role_id              TEXT NOT NULL,
  employee_id          TEXT NOT NULL DEFAULT '',
  name                 TEXT NOT NULL,
  email                TEXT NOT NULL DEFAULT '',
  phone                TEXT NOT NULL DEFAULT '',
  password_hash        TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'ACTIVE',
  must_change_password INTEGER NOT NULL DEFAULT 1,
  created_at           TEXT NOT NULL,
  last_login_at        TEXT,
  session_token        TEXT DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_org_members_employee_id ON org_members(org_id, employee_id) WHERE employee_id != '';
CREATE INDEX IF NOT EXISTS idx_org_members_session_token ON org_members(session_token) WHERE session_token != '';
