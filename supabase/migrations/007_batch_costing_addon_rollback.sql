-- supabase/migrations/007_batch_costing_addon_rollback.sql
-- Reverses 007_batch_costing_addon.sql and 008_batch_rpcs.sql cleanly
-- without touching any core BillDesk tables or existing business data.

BEGIN;

DROP FUNCTION IF EXISTS public.rpc_record_batch_loss(text, text, text, numeric, text, text);
DROP FUNCTION IF EXISTS public.rpc_restore_batches_for_doc(text, text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.rpc_allocate_sale_batches(text, text, text, text, numeric, numeric, numeric, numeric, text, text);
DROP FUNCTION IF EXISTS public.rpc_create_opening_batch(text, text, text, text, date, numeric, numeric, numeric, numeric, date, text, text);
DROP FUNCTION IF EXISTS public.rpc_create_purchase_batch(text, text, text, text, text, text, date, numeric, numeric, numeric, numeric, date, text, text);

ALTER TABLE public.document_items DROP COLUMN IF EXISTS batch_id;
ALTER TABLE public.stock_movements DROP COLUMN IF EXISTS movement_type;
ALTER TABLE public.stock_movements DROP COLUMN IF EXISTS batch_id;

DROP TABLE IF EXISTS public.batch_alert_configs;
DROP TABLE IF EXISTS public.batch_idempotency;
DROP TABLE IF EXISTS public.batch_allocations;
DROP TABLE IF EXISTS public.inventory_batches;
DROP TABLE IF EXISTS public.suppliers;

COMMIT;
