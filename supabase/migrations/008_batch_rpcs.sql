-- supabase/migrations/008_batch_rpcs.sql
-- Transactional row-locked Postgres RPCs for atomic batch operations.
-- Ensures concurrent sales cannot oversell a batch, decimal arithmetic is exact,
-- and retried requests with an idempotency_key are never double-processed.

BEGIN;

-- 1. Create purchase batch & atomically increment products.stock_qty
CREATE OR REPLACE FUNCTION public.rpc_create_purchase_batch(
  p_org_id text,
  p_batch_id text,
  p_product_id text,
  p_supplier_id text,
  p_batch_no text,
  p_purchase_ref text,
  p_purchase_date date,
  p_received_qty numeric,
  p_unit_cost numeric,
  p_mrp numeric,
  p_gst_rate numeric,
  p_expiry_date date,
  p_notes text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cached jsonb;
  v_product record;
  v_result jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT response_json INTO v_cached
    FROM public.batch_idempotency
    WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_cached;
    END IF;
  END IF;

  IF p_received_qty <= 0 THEN
    RAISE EXCEPTION 'Received quantity must be greater than zero.';
  END IF;
  IF p_unit_cost < 0 OR p_mrp < 0 THEN
    RAISE EXCEPTION 'Cost and MRP cannot be negative.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE org_id = p_org_id AND product_id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product % not found in inventory.', p_product_id;
  END IF;

  INSERT INTO public.inventory_batches (
    id, org_id, product_id, supplier_id, batch_no, purchase_ref, purchase_date,
    received_qty, remaining_qty, unit_cost, mrp, gst_rate, expiry_date, is_opening,
    idempotency_key, notes
  ) VALUES (
    p_batch_id, p_org_id, p_product_id, NULLIF(p_supplier_id, ''), COALESCE(p_batch_no, ''),
    COALESCE(p_purchase_ref, ''), COALESCE(p_purchase_date, CURRENT_DATE),
    p_received_qty, p_received_qty, p_unit_cost, p_mrp, COALESCE(p_gst_rate, 0),
    p_expiry_date, false, NULLIF(p_idempotency_key, ''), COALESCE(p_notes, '')
  );

  UPDATE public.products
  SET stock_qty = stock_qty + p_received_qty
  WHERE org_id = p_org_id AND product_id = p_product_id;

  INSERT INTO public.stock_movements (id, org_id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
  VALUES (
    gen_random_uuid()::text, p_org_id, p_product_id, COALESCE(NULLIF(p_purchase_ref, ''), p_batch_id),
    p_received_qty, format('Purchase batch %s (+%s)', COALESCE(NULLIF(p_batch_no, ''), p_batch_id), p_received_qty),
    p_batch_id, 'PURCHASE_BATCH', now()::text
  );

  v_result := jsonb_build_object(
    'id', p_batch_id,
    'product_id', p_product_id,
    'received_qty', p_received_qty,
    'remaining_qty', p_received_qty,
    'unit_cost', p_unit_cost,
    'mrp', p_mrp
  );

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    INSERT INTO public.batch_idempotency (org_id, idempotency_key, operation, response_json)
    VALUES (p_org_id, p_idempotency_key, 'PURCHASE_BATCH', v_result)
    ON CONFLICT (org_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

-- 2. Create opening batch for existing stock WITHOUT changing products.stock_qty
CREATE OR REPLACE FUNCTION public.rpc_create_opening_batch(
  p_org_id text,
  p_batch_id text,
  p_product_id text,
  p_batch_no text,
  p_purchase_date date,
  p_qty numeric,
  p_unit_cost numeric,
  p_mrp numeric,
  p_gst_rate numeric,
  p_expiry_date date,
  p_notes text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cached jsonb;
  v_product record;
  v_batched_qty numeric;
  v_unbatched numeric;
  v_result jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT response_json INTO v_cached
    FROM public.batch_idempotency
    WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_cached;
    END IF;
  END IF;

  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Opening batch quantity must be greater than zero.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE org_id = p_org_id AND product_id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product % not found in inventory.', p_product_id;
  END IF;

  SELECT COALESCE(SUM(remaining_qty), 0) INTO v_batched_qty
  FROM public.inventory_batches
  WHERE org_id = p_org_id AND product_id = p_product_id;

  v_unbatched := v_product.stock_qty - v_batched_qty;
  IF p_qty > v_unbatched THEN
    RAISE EXCEPTION 'Opening batch qty (%) exceeds unbatched stock (%) for %.', p_qty, v_unbatched, p_product_id;
  END IF;

  INSERT INTO public.inventory_batches (
    id, org_id, product_id, supplier_id, batch_no, purchase_ref, purchase_date,
    received_qty, remaining_qty, unit_cost, mrp, gst_rate, expiry_date, is_opening,
    idempotency_key, notes
  ) VALUES (
    p_batch_id, p_org_id, p_product_id, NULL, COALESCE(NULLIF(p_batch_no, ''), 'OPENING'),
    'OPENING', COALESCE(p_purchase_date, CURRENT_DATE),
    p_qty, p_qty, p_unit_cost, p_mrp, COALESCE(p_gst_rate, 0),
    p_expiry_date, true, NULLIF(p_idempotency_key, ''), COALESCE(p_notes, 'Opening stock batch')
  );

  v_result := jsonb_build_object(
    'id', p_batch_id,
    'product_id', p_product_id,
    'received_qty', p_qty,
    'remaining_qty', p_qty,
    'is_opening', true,
    'stock_qty_unchanged', v_product.stock_qty
  );

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    INSERT INTO public.batch_idempotency (org_id, idempotency_key, operation, response_json)
    VALUES (p_org_id, p_idempotency_key, 'OPENING_BATCH', v_result)
    ON CONFLICT (org_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

-- 3. Atomically allocate batches for a sale line (FEFO if expiry exists, else FIFO, or manual batch_id)
CREATE OR REPLACE FUNCTION public.rpc_allocate_sale_batches(
  p_org_id text,
  p_doc_id text,
  p_doc_item_id text,
  p_product_id text,
  p_qty numeric,
  p_selling_price_excl_gst numeric,
  p_selling_price_incl_gst numeric,
  p_gst_rate numeric,
  p_preferred_batch_id text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cached jsonb;
  v_product record;
  v_batch record;
  v_has_expiry boolean;
  v_needed numeric := p_qty;
  v_take numeric;
  v_profit numeric;
  v_alloc_id text;
  v_allocs jsonb := '[]'::jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT response_json INTO v_cached
    FROM public.batch_idempotency
    WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_cached;
    END IF;
  END IF;

  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Sale allocation quantity must be positive.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE org_id = p_org_id AND product_id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product % not found.', p_product_id;
  END IF;

  IF v_product.stock_qty < p_qty THEN
    RAISE EXCEPTION 'Insufficient product stock for %. Available: %, requested: %.', p_product_id, v_product.stock_qty, p_qty;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.inventory_batches
    WHERE org_id = p_org_id AND product_id = p_product_id AND remaining_qty > 0 AND expiry_date IS NOT NULL
  ) INTO v_has_expiry;

  FOR v_batch IN
    SELECT *
    FROM public.inventory_batches
    WHERE org_id = p_org_id
      AND product_id = p_product_id
      AND remaining_qty > 0
      AND (p_preferred_batch_id IS NULL OR p_preferred_batch_id = '' OR id = p_preferred_batch_id)
    ORDER BY
      CASE WHEN v_has_expiry THEN expiry_date END ASC NULLS LAST,
      purchase_date ASC,
      created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_needed <= 0;

    IF v_batch.mrp > 0 AND p_selling_price_incl_gst > v_batch.mrp THEN
      RAISE EXCEPTION 'Selling price (%) exceeds batch MRP (%) for batch %.', p_selling_price_incl_gst, v_batch.mrp, COALESCE(NULLIF(v_batch.batch_no, ''), v_batch.id);
    END IF;

    v_take := LEAST(v_needed, v_batch.remaining_qty);
    v_profit := ROUND((p_selling_price_excl_gst - v_batch.unit_cost) * v_take, 4);
    v_alloc_id := gen_random_uuid()::text;

    UPDATE public.inventory_batches
    SET remaining_qty = remaining_qty - v_take
    WHERE id = v_batch.id;

    INSERT INTO public.batch_allocations (
      id, org_id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
      qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
      gross_profit, idempotency_key
    ) VALUES (
      v_alloc_id, p_org_id, p_doc_id, COALESCE(p_doc_item_id, ''), v_batch.id, p_product_id, 'SALE',
      v_take, v_batch.unit_cost, v_batch.mrp, p_selling_price_excl_gst, p_selling_price_incl_gst,
      COALESCE(p_gst_rate, 0), v_profit, NULLIF(p_idempotency_key, '')
    );

    v_allocs := v_allocs || jsonb_build_object(
      'allocation_id', v_alloc_id,
      'batch_id', v_batch.id,
      'qty', v_take,
      'unit_cost', v_batch.unit_cost,
      'mrp', v_batch.mrp,
      'gross_profit', v_profit
    );

    v_needed := v_needed - v_take;
  END LOOP;

  IF v_needed > 0 THEN
    RAISE EXCEPTION 'Insufficient batch stock for % (short by %). Create purchase or opening batches first.', p_product_id, v_needed;
  END IF;

  UPDATE public.products
  SET stock_qty = stock_qty - p_qty
  WHERE org_id = p_org_id AND product_id = p_product_id;

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    INSERT INTO public.batch_idempotency (org_id, idempotency_key, operation, response_json)
    VALUES (p_org_id, p_idempotency_key, 'SALE_ALLOCATE', v_allocs)
    ON CONFLICT (org_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_allocs;
END;
$$;

-- 4. Restore batches on return or document cancellation
CREATE OR REPLACE FUNCTION public.rpc_restore_batches_for_doc(
  p_org_id text,
  p_doc_id text,
  p_restore_type text, -- 'RETURN' or 'CANCEL_RESTORE'
  p_items jsonb,       -- NULL for full doc restore; array of { product_id, qty } for partial return
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cached jsonb;
  v_alloc record;
  v_item record;
  v_already_restored numeric;
  v_available_to_restore numeric;
  v_remaining_to_restore numeric;
  v_take numeric;
  v_profit_rev numeric;
  v_restored jsonb := '[]'::jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT response_json INTO v_cached
    FROM public.batch_idempotency
    WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_cached;
    END IF;
  END IF;

  IF p_items IS NULL THEN
    -- Full document restoration
    FOR v_alloc IN
      SELECT * FROM public.batch_allocations
      WHERE org_id = p_org_id AND doc_id = p_doc_id AND allocation_type = 'SALE'
      ORDER BY created_at DESC
    LOOP
      SELECT COALESCE(SUM(ABS(qty)), 0) INTO v_already_restored
      FROM public.batch_allocations
      WHERE org_id = p_org_id AND doc_id = p_doc_id AND batch_id = v_alloc.batch_id
        AND allocation_type IN ('RETURN', 'CANCEL_RESTORE');

      v_available_to_restore := v_alloc.qty - v_already_restored;
      IF v_available_to_restore > 0 THEN
        UPDATE public.inventory_batches
        SET remaining_qty = remaining_qty + v_available_to_restore
        WHERE id = v_alloc.batch_id AND org_id = p_org_id;

        UPDATE public.products
        SET stock_qty = stock_qty + v_available_to_restore
        WHERE org_id = p_org_id AND product_id = v_alloc.product_id;

        v_profit_rev := ROUND(-(v_alloc.selling_price_excl_gst - v_alloc.unit_cost) * v_available_to_restore, 4);

        INSERT INTO public.batch_allocations (
          id, org_id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
          qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
          gross_profit, idempotency_key
        ) VALUES (
          gen_random_uuid()::text, p_org_id, p_doc_id, v_alloc.doc_item_id, v_alloc.batch_id, v_alloc.product_id,
          p_restore_type, -v_available_to_restore, v_alloc.unit_cost, v_alloc.mrp,
          v_alloc.selling_price_excl_gst, v_alloc.selling_price_incl_gst, v_alloc.gst_rate,
          v_profit_rev, NULLIF(p_idempotency_key, '')
        );

        v_restored := v_restored || jsonb_build_object('batch_id', v_alloc.batch_id, 'product_id', v_alloc.product_id, 'qty', v_available_to_restore);
      END IF;
    END LOOP;
  ELSE
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id text, qty numeric)
    LOOP
      v_remaining_to_restore := v_item.qty;
      FOR v_alloc IN
        SELECT * FROM public.batch_allocations
        WHERE org_id = p_org_id AND doc_id = p_doc_id AND product_id = v_item.product_id AND allocation_type = 'SALE'
        ORDER BY created_at DESC
      LOOP
        EXIT WHEN v_remaining_to_restore <= 0;
        SELECT COALESCE(SUM(ABS(qty)), 0) INTO v_already_restored
        FROM public.batch_allocations
        WHERE org_id = p_org_id AND doc_id = p_doc_id AND batch_id = v_alloc.batch_id
          AND product_id = v_item.product_id AND allocation_type IN ('RETURN', 'CANCEL_RESTORE');

        v_available_to_restore := v_alloc.qty - v_already_restored;
        IF v_available_to_restore > 0 THEN
          v_take := LEAST(v_remaining_to_restore, v_available_to_restore);
          UPDATE public.inventory_batches SET remaining_qty = remaining_qty + v_take WHERE id = v_alloc.batch_id AND org_id = p_org_id;
          UPDATE public.products SET stock_qty = stock_qty + v_take WHERE org_id = p_org_id AND product_id = v_item.product_id;

          v_profit_rev := ROUND(-(v_alloc.selling_price_excl_gst - v_alloc.unit_cost) * v_take, 4);
          INSERT INTO public.batch_allocations (
            id, org_id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
            qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
            gross_profit, idempotency_key
          ) VALUES (
            gen_random_uuid()::text, p_org_id, p_doc_id, v_alloc.doc_item_id, v_alloc.batch_id, v_item.product_id,
            p_restore_type, -v_take, v_alloc.unit_cost, v_alloc.mrp,
            v_alloc.selling_price_excl_gst, v_alloc.selling_price_incl_gst, v_alloc.gst_rate,
            v_profit_rev, NULLIF(p_idempotency_key, '')
          );

          v_restored := v_restored || jsonb_build_object('batch_id', v_alloc.batch_id, 'product_id', v_item.product_id, 'qty', v_take);
          v_remaining_to_restore := v_remaining_to_restore - v_take;
        END IF;
      END LOOP;
      IF v_remaining_to_restore > 0 THEN
        RAISE EXCEPTION 'Return qty exceeds remaining sold qty for product %.', v_item.product_id;
      END IF;
    END LOOP;
  END IF;

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    INSERT INTO public.batch_idempotency (org_id, idempotency_key, operation, response_json)
    VALUES (p_org_id, p_idempotency_key, p_restore_type, v_restored)
    ON CONFLICT (org_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_restored;
END;
$$;

-- 5. Record DAMAGE or EXPIRY loss on a batch
CREATE OR REPLACE FUNCTION public.rpc_record_batch_loss(
  p_org_id text,
  p_batch_id text,
  p_loss_type text, -- 'DAMAGE' or 'EXPIRY'
  p_qty numeric,
  p_notes text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cached jsonb;
  v_batch record;
  v_loss_value numeric;
  v_result jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT response_json INTO v_cached
    FROM public.batch_idempotency
    WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_cached;
    END IF;
  END IF;

  IF p_loss_type NOT IN ('DAMAGE', 'EXPIRY') THEN
    RAISE EXCEPTION 'Loss type must be DAMAGE or EXPIRY.';
  END IF;
  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Loss quantity must be greater than zero.';
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = p_batch_id AND org_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch % not found.', p_batch_id;
  END IF;
  IF v_batch.remaining_qty < p_qty THEN
    RAISE EXCEPTION 'Insufficient batch remaining qty (% < %).', v_batch.remaining_qty, p_qty;
  END IF;

  v_loss_value := ROUND(-(v_batch.unit_cost * p_qty), 4);

  UPDATE public.inventory_batches SET remaining_qty = remaining_qty - p_qty WHERE id = p_batch_id;
  UPDATE public.products SET stock_qty = GREATEST(0, stock_qty - p_qty) WHERE org_id = p_org_id AND product_id = v_batch.product_id;

  INSERT INTO public.batch_allocations (
    id, org_id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
    qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
    gross_profit, idempotency_key, notes
  ) VALUES (
    gen_random_uuid()::text, p_org_id, '', '', p_batch_id, v_batch.product_id, p_loss_type,
    p_qty, v_batch.unit_cost, v_batch.mrp, 0, 0, v_batch.gst_rate,
    v_loss_value, NULLIF(p_idempotency_key, ''), COALESCE(p_notes, '')
  );

  INSERT INTO public.stock_movements (id, org_id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
  VALUES (
    gen_random_uuid()::text, p_org_id, v_batch.product_id, p_batch_id, -p_qty,
    format('%s write-off (-%s)', p_loss_type, p_qty), p_batch_id, p_loss_type, now()::text
  );

  v_result := jsonb_build_object(
    'batch_id', p_batch_id,
    'product_id', v_batch.product_id,
    'loss_type', p_loss_type,
    'qty', p_qty,
    'loss_amount', ABS(v_loss_value)
  );

  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    INSERT INTO public.batch_idempotency (org_id, idempotency_key, operation, response_json)
    VALUES (p_org_id, p_idempotency_key, p_loss_type, v_result)
    ON CONFLICT (org_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

COMMIT;
