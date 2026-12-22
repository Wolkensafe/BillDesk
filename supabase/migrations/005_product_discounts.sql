-- supabase/migrations/005_product_discounts.sql
-- Adds default product-wise discount percentage to products

BEGIN;

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS discount_pct numeric NOT NULL DEFAULT 0;

COMMIT;
