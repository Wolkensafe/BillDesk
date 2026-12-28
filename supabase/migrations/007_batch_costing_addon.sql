-- supabase/migrations/007_batch_costing_addon.sql
-- Additive & reversible migration for batch-wise purchase cost, multiple MRP,
-- price change tracking, and gross profit reporting.
-- Do NOT execute automatically on production; review and apply explicitly.

BEGIN;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id         text PRIMARY KEY,
  org_id     text NOT NULL DEFAULT 'default',
  name       text NOT NULL,
  phone      text NOT NULL DEFAULT '',
  email      text NOT NULL DEFAULT '',
  gstin      text NOT NULL DEFAULT '',
  address    text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id              text PRIMARY KEY,
  org_id          text NOT NULL DEFAULT 'default',
  product_id      text NOT NULL,
  supplier_id     text REFERENCES public.suppliers(id) ON DELETE SET NULL,
  batch_no        text NOT NULL DEFAULT '',
  purchase_ref    text NOT NULL DEFAULT '',
  purchase_date   date NOT NULL,
  received_qty    numeric(14, 3) NOT NULL CHECK (received_qty >= 0),
  remaining_qty   numeric(14, 3) NOT NULL CHECK (remaining_qty >= 0 AND remaining_qty <= received_qty),
  unit_cost       numeric(14, 4) NOT NULL CHECK (unit_cost >= 0), -- landed cost excl. claimable GST
  mrp             numeric(14, 2) NOT NULL CHECK (mrp >= 0),
  gst_rate        numeric(5, 2) NOT NULL DEFAULT 0 CHECK (gst_rate >= 0),
  expiry_date     date,
  is_opening      boolean NOT NULL DEFAULT false,
  idempotency_key text,
  notes           text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.batch_allocations (
  id                     text PRIMARY KEY,
  org_id                 text NOT NULL DEFAULT 'default',
  doc_id                 text NOT NULL DEFAULT '',
  doc_item_id            text NOT NULL DEFAULT '',
  batch_id               text NOT NULL REFERENCES public.inventory_batches(id),
  product_id             text NOT NULL,
  allocation_type        text NOT NULL CHECK (allocation_type IN ('SALE','RETURN','CANCEL_RESTORE','DAMAGE','EXPIRY','RECONCILE_OFF_FLAG')),
  qty                    numeric(14, 3) NOT NULL,
  unit_cost              numeric(14, 4) NOT NULL,
  mrp                    numeric(14, 2) NOT NULL,
  selling_price_excl_gst numeric(14, 4) NOT NULL DEFAULT 0,
  selling_price_incl_gst numeric(14, 2) NOT NULL DEFAULT 0,
  gst_rate               numeric(5, 2) NOT NULL DEFAULT 0,
  gross_profit           numeric(14, 4) NOT NULL DEFAULT 0,
  idempotency_key        text,
  notes                  text NOT NULL DEFAULT '',
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.batch_idempotency (
  org_id          text NOT NULL DEFAULT 'default',
  idempotency_key text NOT NULL,
  operation       text NOT NULL,
  response_json   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.batch_alert_configs (
  org_id              text PRIMARY KEY,
  expiry_warning_days integer NOT NULL DEFAULT 30 CHECK (expiry_warning_days >= 0),
  price_spike_pct     numeric(6, 2) NOT NULL DEFAULT 10.00 CHECK (price_spike_pct >= 0),
  min_margin_pct      numeric(6, 2) NOT NULL DEFAULT 5.00,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Additive nullable columns on existing tables (no behavior change when flag is OFF)
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS batch_id text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS movement_type text;
ALTER TABLE public.document_items ADD COLUMN IF NOT EXISTS batch_id text;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_suppliers_org ON public.suppliers(org_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_batches_org_idem ON public.inventory_batches(org_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_batches_fifo ON public.inventory_batches(org_id, product_id, expiry_date ASC NULLS LAST, purchase_date ASC, created_at ASC) WHERE remaining_qty > 0;
CREATE INDEX IF NOT EXISTS idx_batches_supplier ON public.inventory_batches(org_id, supplier_id);
CREATE INDEX IF NOT EXISTS idx_alloc_org_doc ON public.batch_allocations(org_id, doc_id);
CREATE INDEX IF NOT EXISTS idx_alloc_org_batch ON public.batch_allocations(org_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_alloc_org_product ON public.batch_allocations(org_id, product_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_alloc_org_idem ON public.batch_allocations(org_id, idempotency_key, batch_id, allocation_type) WHERE idempotency_key IS NOT NULL;

-- Service-role RLS policies (consistent with 006_settings_rls_fix.sql)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'suppliers', 'inventory_batches', 'batch_allocations', 'batch_idempotency', 'batch_alert_configs'
  ]) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_service_all" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_service_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      tbl, tbl
    );
  END LOOP;
END $$;

COMMIT;
