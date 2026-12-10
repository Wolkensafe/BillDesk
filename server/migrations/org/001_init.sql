-- 001_init.sql (Organization Database Migration)
-- STRICT tables with integer paise for all monetary columns

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE IF NOT EXISTS products (
  product_id  TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL DEFAULT 'pcs',
  price       INTEGER NOT NULL DEFAULT 0, -- price in integer paise
  stock_qty   REAL NOT NULL DEFAULT 0,
  min_stock   REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  hsn_code    TEXT NOT NULL DEFAULT '',
  gst_rate    REAL NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE IF NOT EXISTS customers (
  customer_id      TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  phone            TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  address          TEXT NOT NULL DEFAULT '',
  gstin            TEXT NOT NULL DEFAULT '',
  billing_address  TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  state            TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE IF NOT EXISTS documents (
  doc_id           TEXT PRIMARY KEY,
  doc_no           TEXT NOT NULL UNIQUE,
  doc_type         TEXT NOT NULL CHECK(doc_type IN ('INVOICE','ESTIMATE','MEMO')),
  customer_name    TEXT NOT NULL,
  doc_date         TEXT NOT NULL,
  tax_pct          REAL NOT NULL DEFAULT 0,
  discount_pct     REAL NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PAID','CANCELLED','CONVERTED')),
  total            INTEGER NOT NULL DEFAULT 0, -- total in integer paise
  customer_id      TEXT NOT NULL DEFAULT '',
  customer_gstin   TEXT NOT NULL DEFAULT '',
  billing_address  TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  place_of_supply  TEXT NOT NULL DEFAULT '',
  terms            TEXT NOT NULL DEFAULT '',
  due_date         TEXT NOT NULL DEFAULT '',
  tax_type         TEXT NOT NULL DEFAULT 'INTRA_STATE' CHECK(tax_type IN ('INTRA_STATE','INTER_STATE')),
  cgst             INTEGER NOT NULL DEFAULT 0, -- cgst in integer paise
  sgst             INTEGER NOT NULL DEFAULT 0, -- sgst in integer paise
  igst             INTEGER NOT NULL DEFAULT 0, -- igst in integer paise
  balance_due      INTEGER NOT NULL DEFAULT 0  -- balance_due in integer paise
) STRICT;

CREATE TABLE IF NOT EXISTS document_items (
  id           TEXT PRIMARY KEY,
  doc_id       TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  product_id   TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL DEFAULT '',
  qty          REAL NOT NULL DEFAULT 0,
  unit_price   INTEGER NOT NULL DEFAULT 0, -- unit_price in integer paise
  line_total   INTEGER NOT NULL DEFAULT 0, -- line_total in integer paise
  description  TEXT NOT NULL DEFAULT '',
  hsn_code     TEXT NOT NULL DEFAULT '',
  gst_rate     REAL NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE IF NOT EXISTS stock_movements (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  doc_id     TEXT NOT NULL DEFAULT '',
  qty_change REAL NOT NULL DEFAULT 0,
  reason     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sequences (
  doc_type TEXT PRIMARY KEY CHECK(doc_type IN ('INVOICE','ESTIMATE','MEMO')),
  next_no  INTEGER NOT NULL DEFAULT 1 CHECK(next_no >= 1)
) STRICT;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_documents_customer ON documents(customer_id);
CREATE INDEX IF NOT EXISTS idx_documents_date ON documents(doc_date);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_document_items_doc ON document_items(doc_id);
CREATE INDEX IF NOT EXISTS idx_document_items_prod ON document_items(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_doc ON stock_movements(doc_id);
