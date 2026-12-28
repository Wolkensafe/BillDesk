-- 004_batch_costing_addon.sql (Organization Database Additive Migration)
-- Adds batch-wise purchase cost, multiple MRP, price change tracking,
-- idempotency keys, and gross profit allocation ledger as an ADD-ON.
-- Monetary/decimal columns are stored as canonical decimal TEXT strings
-- manipulated exclusively via server/src/utils/decimal.js (never JS floats).

CREATE TABLE IF NOT EXISTS suppliers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL DEFAULT '',
  email      TEXT NOT NULL DEFAULT '',
  gstin      TEXT NOT NULL DEFAULT '',
  address    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS inventory_batches (
  id              TEXT PRIMARY KEY,
  product_id      TEXT NOT NULL,
  supplier_id     TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  batch_no        TEXT NOT NULL DEFAULT '',
  purchase_ref    TEXT NOT NULL DEFAULT '',
  purchase_date   TEXT NOT NULL,
  received_qty    TEXT NOT NULL DEFAULT '0',
  remaining_qty   TEXT NOT NULL DEFAULT '0',
  unit_cost       TEXT NOT NULL DEFAULT '0.0000', -- unit landed cost excl. claimable GST
  mrp             TEXT NOT NULL DEFAULT '0.00',   -- batch MRP incl. GST
  gst_rate        TEXT NOT NULL DEFAULT '0.00',
  expiry_date     TEXT,                           -- nullable YYYY-MM-DD
  is_opening      INTEGER NOT NULL DEFAULT 0 CHECK(is_opening IN (0, 1)),
  idempotency_key TEXT,
  notes           TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS batch_allocations (
  id                     TEXT PRIMARY KEY,
  doc_id                 TEXT NOT NULL DEFAULT '',
  doc_item_id            TEXT NOT NULL DEFAULT '',
  batch_id               TEXT NOT NULL REFERENCES inventory_batches(id),
  product_id             TEXT NOT NULL,
  allocation_type        TEXT NOT NULL CHECK(allocation_type IN ('SALE','RETURN','CANCEL_RESTORE','DAMAGE','EXPIRY','RECONCILE_OFF_FLAG')),
  qty                    TEXT NOT NULL DEFAULT '0',
  unit_cost              TEXT NOT NULL DEFAULT '0.0000',
  mrp                    TEXT NOT NULL DEFAULT '0.00',
  selling_price_excl_gst TEXT NOT NULL DEFAULT '0.0000',
  selling_price_incl_gst TEXT NOT NULL DEFAULT '0.00',
  gst_rate               TEXT NOT NULL DEFAULT '0.00',
  gross_profit           TEXT NOT NULL DEFAULT '0.0000',
  idempotency_key        TEXT,
  notes                  TEXT NOT NULL DEFAULT '',
  created_at             TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS batch_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  operation       TEXT NOT NULL,
  response_json   TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS batch_alert_configs (
  id                  TEXT PRIMARY KEY,
  expiry_warning_days INTEGER NOT NULL DEFAULT 30,
  price_spike_pct     TEXT NOT NULL DEFAULT '10.00',
  min_margin_pct      TEXT NOT NULL DEFAULT '5.00',
  updated_at          TEXT NOT NULL
) STRICT;

-- Additive nullable columns on existing tables (zero behavior change when flag is OFF)
ALTER TABLE stock_movements ADD COLUMN batch_id TEXT;
ALTER TABLE stock_movements ADD COLUMN movement_type TEXT;
ALTER TABLE document_items ADD COLUMN batch_id TEXT;

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_batches_idem ON inventory_batches(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_batches_fifo ON inventory_batches(product_id, expiry_date, purchase_date, created_at);
CREATE INDEX IF NOT EXISTS idx_batches_supplier ON inventory_batches(supplier_id);
CREATE INDEX IF NOT EXISTS idx_alloc_doc ON batch_allocations(doc_id);
CREATE INDEX IF NOT EXISTS idx_alloc_batch ON batch_allocations(batch_id);
CREATE INDEX IF NOT EXISTS idx_alloc_product ON batch_allocations(product_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_alloc_idem ON batch_allocations(idempotency_key, batch_id, allocation_type) WHERE idempotency_key IS NOT NULL;
