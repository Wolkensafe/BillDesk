-- supabase/migrations/003_add_org_id_filtering.sql
-- Adds org_id column and per-organization constraints/indexes to all business tables
-- so every query and mutation is strictly scoped to the logged-in organization.

BEGIN;

-- 1. settings: add org_id and make primary key (org_id, key)
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
ALTER TABLE public.settings DROP CONSTRAINT IF EXISTS settings_pkey;
ALTER TABLE public.settings ADD PRIMARY KEY (org_id, key);
CREATE INDEX IF NOT EXISTS idx_settings_org_id ON public.settings(org_id);

-- 2. products: add org_id and scope uniqueness per organization
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_product_id_fkey;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_pkey;
ALTER TABLE public.products ADD PRIMARY KEY (org_id, product_id);
CREATE INDEX IF NOT EXISTS idx_products_org_id ON public.products(org_id);

-- 3. customers: add org_id and scope uniqueness per organization
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_pkey;
ALTER TABLE public.customers ADD PRIMARY KEY (org_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_customers_org_id ON public.customers(org_id);

-- 4. documents: add org_id and replace global doc_no uniqueness with per-org (org_id, doc_no)
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_doc_no_key;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS uq_documents_org_doc_no;
ALTER TABLE public.documents ADD CONSTRAINT uq_documents_org_doc_no UNIQUE (org_id, doc_no);
CREATE INDEX IF NOT EXISTS idx_documents_org_id ON public.documents(org_id);

-- 5. document_items: add org_id
ALTER TABLE public.document_items ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
CREATE INDEX IF NOT EXISTS idx_document_items_org_id ON public.document_items(org_id);

-- 6. stock_movements: add org_id
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
CREATE INDEX IF NOT EXISTS idx_stock_movements_org_id ON public.stock_movements(org_id);

-- 7. sequences: add org_id and make primary key (org_id, doc_type)
ALTER TABLE public.sequences ADD COLUMN IF NOT EXISTS org_id text NOT NULL DEFAULT 'default';
ALTER TABLE public.sequences DROP CONSTRAINT IF EXISTS sequences_pkey;
ALTER TABLE public.sequences ADD PRIMARY KEY (org_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_sequences_org_id ON public.sequences(org_id);

COMMIT;
