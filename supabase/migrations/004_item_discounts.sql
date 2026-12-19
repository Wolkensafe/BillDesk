-- supabase/migrations/004_item_discounts.sql
-- Adds per-product discount columns to document_items

BEGIN;

ALTER TABLE public.document_items ADD COLUMN IF NOT EXISTS discount_pct numeric NOT NULL DEFAULT 0;
ALTER TABLE public.document_items ADD COLUMN IF NOT EXISTS discount_amount numeric NOT NULL DEFAULT 0;

COMMIT;
