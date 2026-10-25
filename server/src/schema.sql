-- BillDesk SQLite Schema
-- Maps 1:1 from TAB_SCHEMAS in sheetService.js
-- Run via: node server/src/migrate.js

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS products (
  product_id  TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL DEFAULT 'pcs',
  price       REAL NOT NULL DEFAULT 0,
  stock_qty   REAL NOT NULL DEFAULT 0,
  min_stock   REAL NOT NULL DEFAULT 0,
  description TEXT DEFAULT '',
  hsn_code    TEXT DEFAULT '',
  gst_rate    REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  customer_id      TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  phone            TEXT DEFAULT '',
  email            TEXT DEFAULT '',
  address          TEXT DEFAULT '',
  gstin            TEXT DEFAULT '',
  billing_address  TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  state            TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS documents (
  doc_id           TEXT PRIMARY KEY,
  doc_no           TEXT NOT NULL UNIQUE,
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
  balance_due      REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS document_items (
  id           TEXT PRIMARY KEY,
  doc_id       TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  product_id   TEXT DEFAULT '',
  product_name TEXT DEFAULT '',
  qty          REAL NOT NULL DEFAULT 0,
  unit_price   REAL NOT NULL DEFAULT 0,
  line_total   REAL NOT NULL DEFAULT 0,
  description  TEXT DEFAULT '',
  hsn_code     TEXT DEFAULT '',
  gst_rate     REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  doc_id     TEXT DEFAULT '',
  qty_change REAL NOT NULL DEFAULT 0,
  reason     TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sequences (
  doc_type TEXT PRIMARY KEY,
  next_no  INTEGER NOT NULL DEFAULT 1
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
