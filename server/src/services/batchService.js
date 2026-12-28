/**
 * batchService.js — Add-on service for batch-wise purchase cost, multiple MRP,
 * price change tracking, batch allocation (FIFO / FEFO / manual), returns,
 * damage/expiry losses, and stock reconciliation.
 *
 * Strictly gated behind featureFlags.isBatchCostingEnabled() (OFF by default).
 * Uses exact BigInt fixed-point decimal math (utils/decimal.js) in JS/SQLite
 * and NUMERIC(14,4) + FOR UPDATE row locking RPCs in Supabase Postgres.
 */

'use strict';

const { v4: uuidv4 } = require('uuid');
const { createClient } = require('@supabase/supabase-js');
const {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SUPABASE_PUBLISHABLE_KEY,
} = require('../config/supabaseConfig');
const sqlite = require('./sqlite');
const decimal = require('../utils/decimal');
const { isBatchCostingEnabled } = require('../utils/featureFlags');

let sbClient = null;
function getSbClient() {
  if (!sbClient && SUPABASE_URL && SUPABASE_SECRET_KEY) {
    sbClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false },
    });
  }
  return sbClient;
}

/**
 * Determine whether to execute against Supabase Postgres or local SQLite.
 * If an explicit SQLite DB handle is bound via sqlite.withDb() or if only
 * a publishable key is present locally, execute against SQLite.
 */
function useSupabaseMode() {
  const db = sqlite.resolveDb();
  // Check if sqlite.withDb injected a custom test DB or if no real service role key is set
  const hasRealServiceKey =
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_SECRET_KEY) &&
    !SUPABASE_URL.includes('your-project.supabase.co') &&
    SUPABASE_SECRET_KEY !== SUPABASE_PUBLISHABLE_KEY;

  if (!hasRealServiceKey) return false;
  if (db && db.name === ':memory:') return false;
  return true;
}

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function getOrgSettingsMap() {
  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data } = await getSbClient()
      .from('settings')
      .select('key, value')
      .eq('org_id', orgId);
    const map = {};
    for (const row of data || []) {
      if (row.key) map[row.key] = row.value;
    }
    return map;
  }

  const db = sqlite.resolveDb();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) {
    if (row.key) map[row.key] = row.value;
  }
  return map;
}

async function getBatchStatus() {
  const settings = await getOrgSettingsMap();
  return {
    enabled: isBatchCostingEnabled(settings),
  };
}

async function assertBatchCostingEnabled() {
  const { enabled } = await getBatchStatus();
  if (!enabled) {
    throw httpError('Batch costing add-on is disabled.', 403);
  }
}

// ──────────────────────────────────────────────────────────────
//  SUPPLIERS
// ──────────────────────────────────────────────────────────────

async function listSuppliers() {
  await assertBatchCostingEnabled();
  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data, error } = await getSbClient()
      .from('suppliers')
      .select('*')
      .eq('org_id', orgId)
      .order('name', { ascending: true });
    if (error) throw httpError(error.message, 500);
    return data || [];
  }

  const db = sqlite.resolveDb();
  return db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all();
}

async function createSupplier(data = {}) {
  await assertBatchCostingEnabled();
  const name = String(data.name || '').trim();
  if (!name) throw httpError('Supplier name is required.', 400);

  const supplier = {
    id: `sup_${uuidv4().slice(0, 12)}`,
    name,
    phone: String(data.phone || '').trim(),
    email: String(data.email || '').trim(),
    gstin: String(data.gstin || '').trim(),
    address: String(data.address || '').trim(),
    created_at: new Date().toISOString(),
  };

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: inserted, error } = await getSbClient()
      .from('suppliers')
      .insert([{ org_id: orgId, ...supplier }])
      .select()
      .single();
    if (error) throw httpError(error.message, 500);
    return inserted;
  }

  const db = sqlite.resolveDb();
  db.prepare(
    `INSERT INTO suppliers (id, name, phone, email, gstin, address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    supplier.id,
    supplier.name,
    supplier.phone,
    supplier.email,
    supplier.gstin,
    supplier.address,
    supplier.created_at
  );
  return supplier;
}

// ──────────────────────────────────────────────────────────────
//  PURCHASE BATCHES & OPENING BATCHES
// ──────────────────────────────────────────────────────────────

async function createPurchaseBatch(data = {}) {
  await assertBatchCostingEnabled();

  const productId = String(data.product_id || '').trim();
  if (!productId) throw httpError('product_id is required.', 400);

  const receivedQty = decimal.round3(data.received_qty ?? data.qty ?? '0');
  if (decimal.cmp(receivedQty, '0') <= 0) {
    throw httpError('Received quantity must be greater than zero.', 400);
  }

  const unitCost = decimal.round4(data.unit_cost ?? '0');
  const mrp = decimal.round2(data.mrp ?? '0');
  const gstRate = decimal.round2(data.gst_rate ?? '0');
  if (decimal.cmp(unitCost, '0') < 0 || decimal.cmp(mrp, '0') < 0 || decimal.cmp(gstRate, '0') < 0) {
    throw httpError('Cost, MRP, and GST rate cannot be negative.', 400);
  }

  const supplierId = data.supplier_id ? String(data.supplier_id).trim() : null;
  const batchNo = String(data.batch_no || '').trim();
  const purchaseRef = String(data.purchase_ref || '').trim();
  const purchaseDate = String(data.purchase_date || new Date().toISOString().split('T')[0]).trim();
  const expiryDate = data.expiry_date ? String(data.expiry_date).trim() : null;
  const notes = String(data.notes || '').trim();
  const idempotencyKey = data.idempotency_key ? String(data.idempotency_key).trim() : null;
  const batchId = `bat_${uuidv4().slice(0, 12)}`;
  const nowIso = new Date().toISOString();

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: rpcRes, error } = await getSbClient().rpc('rpc_create_purchase_batch', {
      p_org_id: orgId,
      p_batch_id: batchId,
      p_product_id: productId,
      p_supplier_id: supplierId,
      p_batch_no: batchNo,
      p_purchase_ref: purchaseRef,
      p_purchase_date: purchaseDate,
      p_received_qty: Number(receivedQty),
      p_unit_cost: Number(unitCost),
      p_mrp: Number(mrp),
      p_gst_rate: Number(gstRate),
      p_expiry_date: expiryDate,
      p_notes: notes,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw httpError(error.message, 400);
    return rpcRes;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotencyKey) {
      const existingIdem = db
        .prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?')
        .get(idempotencyKey);
      if (existingIdem) {
        return JSON.parse(existingIdem.response_json);
      }
    }

    const product = db.prepare('SELECT * FROM products WHERE product_id = ?').get(productId);
    if (!product) {
      throw httpError(`Product '${productId}' not found in inventory.`, 404);
    }

    // Look up most recent non-opening (or latest) batch cost for price change %
    const prevBatch = db
      .prepare(
        `SELECT unit_cost FROM inventory_batches
         WHERE product_id = ?
         ORDER BY purchase_date DESC, created_at DESC
         LIMIT 1`
      )
      .get(productId);

    const prevCost = prevBatch ? prevBatch.unit_cost : null;
    const priceChangePct = decimal.percentChange(unitCost, prevCost);

    const finalBatchNo = batchNo || `B-${purchaseDate.replace(/-/g, '')}-${batchId.slice(-4).toUpperCase()}`;
    db.prepare(
      `INSERT INTO inventory_batches (
        id, product_id, supplier_id, batch_no, purchase_ref, purchase_date,
        received_qty, remaining_qty, unit_cost, mrp, gst_rate, expiry_date, is_opening,
        idempotency_key, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      batchId,
      productId,
      supplierId,
      finalBatchNo,
      purchaseRef,
      purchaseDate,
      receivedQty,
      receivedQty,
      unitCost,
      mrp,
      gstRate,
      expiryDate,
      idempotencyKey,
      notes,
      nowIso
    );

    const nextStock = Number(decimal.add(String(product.stock_qty || 0), receivedQty, 3));
    db.prepare('UPDATE products SET stock_qty = ? WHERE product_id = ?').run(nextStock, productId);

    db.prepare(
      `INSERT INTO stock_movements (id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PURCHASE_BATCH', ?)`
    ).run(
      uuidv4(),
      productId,
      purchaseRef || batchId,
      Number(receivedQty),
      `Purchase batch ${finalBatchNo} (+${receivedQty})`,
      batchId,
      nowIso
    );

    const result = {
      id: batchId,
      product_id: productId,
      supplier_id: supplierId,
      batch_no: finalBatchNo,
      purchase_ref: purchaseRef,
      purchase_date: purchaseDate,
      received_qty: receivedQty,
      remaining_qty: receivedQty,
      unit_cost: unitCost,
      mrp,
      gst_rate: gstRate,
      expiry_date: expiryDate,
      is_opening: false,
      previous_cost: prevCost,
      price_change_pct: priceChangePct,
      stock_qty: nextStock,
      created_at: nowIso,
    };

    if (idempotencyKey) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, 'PURCHASE_BATCH', ?, ?)`
      ).run(idempotencyKey, JSON.stringify(result), nowIso);
    }

    return result;
  });

  return tx();
}

/**
 * Create an opening batch for existing stock WITHOUT changing products.stock_qty.
 */
async function createOpeningBatch(data = {}) {
  await assertBatchCostingEnabled();

  const productId = String(data.product_id || '').trim();
  if (!productId) throw httpError('product_id is required.', 400);

  const qty = decimal.round3(data.qty ?? data.received_qty ?? '0');
  if (decimal.cmp(qty, '0') <= 0) {
    throw httpError('Opening batch quantity must be greater than zero.', 400);
  }

  const unitCost = decimal.round4(data.unit_cost ?? '0');
  const mrp = decimal.round2(data.mrp ?? '0');
  const gstRate = decimal.round2(data.gst_rate ?? '0');
  if (decimal.cmp(unitCost, '0') < 0 || decimal.cmp(mrp, '0') < 0 || decimal.cmp(gstRate, '0') < 0) {
    throw httpError('Cost, MRP, and GST rate cannot be negative.', 400);
  }

  const batchNo = String(data.batch_no || 'OPENING').trim();
  const purchaseDate = String(data.purchase_date || new Date().toISOString().split('T')[0]).trim();
  const expiryDate = data.expiry_date ? String(data.expiry_date).trim() : null;
  const notes = String(data.notes || 'Opening stock batch').trim();
  const idempotencyKey = data.idempotency_key ? String(data.idempotency_key).trim() : null;
  const batchId = `bat_${uuidv4().slice(0, 12)}`;
  const nowIso = new Date().toISOString();

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: rpcRes, error } = await getSbClient().rpc('rpc_create_opening_batch', {
      p_org_id: orgId,
      p_batch_id: batchId,
      p_product_id: productId,
      p_batch_no: batchNo,
      p_purchase_date: purchaseDate,
      p_qty: Number(qty),
      p_unit_cost: Number(unitCost),
      p_mrp: Number(mrp),
      p_gst_rate: Number(gstRate),
      p_expiry_date: expiryDate,
      p_notes: notes,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw httpError(error.message, 400);
    return rpcRes;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotencyKey) {
      const existingIdem = db
        .prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?')
        .get(idempotencyKey);
      if (existingIdem) {
        return JSON.parse(existingIdem.response_json);
      }
    }

    const product = db.prepare('SELECT * FROM products WHERE product_id = ?').get(productId);
    if (!product) {
      throw httpError(`Product '${productId}' not found in inventory.`, 404);
    }

    const batches = db.prepare('SELECT remaining_qty FROM inventory_batches WHERE product_id = ?').all(productId);
    let batchedSum = '0.000';
    for (const b of batches) {
      batchedSum = decimal.add(batchedSum, b.remaining_qty, 3);
    }
    const unbatched = decimal.sub(String(product.stock_qty || 0), batchedSum, 3);
    if (decimal.cmp(qty, unbatched) > 0) {
      throw httpError(
        `Opening batch qty (${qty}) exceeds unbatched stock (${unbatched}) for '${productId}'.`,
        400
      );
    }

    db.prepare(
      `INSERT INTO inventory_batches (
        id, product_id, supplier_id, batch_no, purchase_ref, purchase_date,
        received_qty, remaining_qty, unit_cost, mrp, gst_rate, expiry_date, is_opening,
        idempotency_key, notes, created_at
      ) VALUES (?, ?, NULL, ?, 'OPENING', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      batchId,
      productId,
      batchNo,
      purchaseDate,
      qty,
      qty,
      unitCost,
      mrp,
      gstRate,
      expiryDate,
      idempotencyKey,
      notes,
      nowIso
    );

    const result = {
      id: batchId,
      product_id: productId,
      batch_no: batchNo,
      purchase_date: purchaseDate,
      received_qty: qty,
      remaining_qty: qty,
      unit_cost: unitCost,
      mrp,
      gst_rate: gstRate,
      expiry_date: expiryDate,
      is_opening: true,
      stock_qty_unchanged: product.stock_qty,
      created_at: nowIso,
    };

    if (idempotencyKey) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, 'OPENING_BATCH', ?, ?)`
      ).run(idempotencyKey, JSON.stringify(result), nowIso);
    }

    return result;
  });

  return tx();
}

// ──────────────────────────────────────────────────────────────
//  QUERY BATCHES & PRICE CHANGES
// ──────────────────────────────────────────────────────────────

async function listBatches({ product_id = null, include_empty = false, canViewFinancials = true } = {}) {
  await assertBatchCostingEnabled();
  const today = new Date().toISOString().split('T')[0];
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();

  let batches = [];
  let suppliersById = new Map();

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const sb = getSbClient();
    let q = sb.from('inventory_batches').select('*').eq('org_id', orgId);
    if (product_id) q = q.eq('product_id', product_id);
    if (!include_empty) q = q.gt('remaining_qty', 0);
    const { data, error } = await q.order('expiry_date', { ascending: true, nullsFirst: false }).order('purchase_date', { ascending: true });
    if (error) throw httpError(error.message, 500);
    batches = data || [];

    const { data: sups } = await sb.from('suppliers').select('id, name').eq('org_id', orgId);
    for (const s of sups || []) suppliersById.set(s.id, s.name);
  } else {
    const db = sqlite.resolveDb();
    let sql = 'SELECT * FROM inventory_batches WHERE 1=1';
    const params = [];
    if (product_id) {
      sql += ' AND product_id = ?';
      params.push(product_id);
    }
    sql += ' ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END ASC, expiry_date ASC, purchase_date ASC, created_at ASC';
    batches = db.prepare(sql).all(...params);
    if (!include_empty) {
      batches = batches.filter((b) => decimal.cmp(b.remaining_qty, '0') > 0);
    }

    const sups = db.prepare('SELECT id, name FROM suppliers').all();
    for (const s of sups) suppliersById.set(s.id, s.name);
  }

  return batches.map((b) => {
    const exp = b.expiry_date || null;
    let daysToExpiry = null;
    if (exp) {
      const diffMs = new Date(`${exp}T00:00:00Z`).getTime() - todayMs;
      daysToExpiry = Math.ceil(diffMs / 86400000);
    }
    let ageDays = 0;
    if (b.purchase_date) {
      const pMs = new Date(`${String(b.purchase_date).slice(0, 10)}T00:00:00Z`).getTime();
      if (!Number.isNaN(pMs)) {
        ageDays = Math.max(0, Math.floor((todayMs - pMs) / 86400000));
      }
    }
    return {
      id: b.id,
      product_id: b.product_id,
      supplier_id: b.supplier_id || null,
      supplier_name: b.supplier_id ? (suppliersById.get(b.supplier_id) || '') : '',
      batch_no: b.batch_no,
      purchase_ref: b.purchase_ref || '',
      purchase_date: b.purchase_date,
      age_days: ageDays,
      received_qty: decimal.round3(b.received_qty),
      remaining_qty: decimal.round3(b.remaining_qty),
      unit_cost: canViewFinancials ? decimal.round4(b.unit_cost) : null,
      mrp: decimal.round2(b.mrp),
      gst_rate: decimal.round2(b.gst_rate),
      expiry_date: exp,
      days_to_expiry: daysToExpiry,
      is_expired: daysToExpiry !== null && daysToExpiry < 0,
      is_opening: Boolean(b.is_opening),
      notes: b.notes || '',
      created_at: b.created_at,
    };
  });
}

async function getOpeningSummary() {
  await assertBatchCostingEnabled();

  let products = [];
  let batches = [];

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const sb = getSbClient();
    const [{ data: pData, error: pErr }, { data: bData, error: bErr }] = await Promise.all([
      sb.from('products').select('product_id, name, unit, stock_qty, gst_rate').eq('org_id', orgId),
      sb.from('inventory_batches').select('product_id, remaining_qty').eq('org_id', orgId),
    ]);
    if (pErr) throw httpError(pErr.message, 500);
    if (bErr) throw httpError(bErr.message, 500);
    products = pData || [];
    batches = bData || [];
  } else {
    const db = sqlite.resolveDb();
    products = db.prepare('SELECT product_id, name, unit, stock_qty, gst_rate FROM products').all();
    batches = db.prepare('SELECT product_id, remaining_qty FROM inventory_batches').all();
  }

  const batchedByProduct = new Map();
  for (const b of batches) {
    const prev = batchedByProduct.get(b.product_id) || '0.000';
    batchedByProduct.set(b.product_id, decimal.add(prev, String(b.remaining_qty || 0), 3));
  }

  return products
    .map((p) => {
      const systemQty = decimal.round3(String(p.stock_qty || 0));
      const batchedQty = batchedByProduct.get(p.product_id) || '0.000';
      const unbatchedQty = decimal.sub(systemQty, batchedQty, 3);
      return {
        product_id: p.product_id,
        name: p.name,
        unit: p.unit || 'pcs',
        gst_rate: decimal.round2(String(p.gst_rate || 0)),
        system_qty: systemQty,
        batched_qty: batchedQty,
        unbatched_qty: unbatchedQty,
      };
    })
    .sort((a, b) => decimal.cmp(b.unbatched_qty, a.unbatched_qty) || String(a.name).localeCompare(String(b.name)));
}

async function importOpeningBatches({ rows = [], idempotency_key = null } = {}) {
  await assertBatchCostingEnabled();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw httpError('Import file must contain at least one opening batch row.', 400);
  }

  const cleanIdem = idempotency_key ? String(idempotency_key).trim() : null;
  if (cleanIdem) {
    const cached = await getIdempotentResult(cleanIdem);
    if (cached) return cached;
  }

  const summary = await getOpeningSummary();
  const unbatchedRemaining = new Map();
  for (const s of summary) {
    unbatchedRemaining.set(s.product_id, s.unbatched_qty);
  }

  const errors = [];
  const normalizedRows = [];
  const today = new Date().toISOString().split('T')[0];

  rows.forEach((raw, idx) => {
    const rowNum = idx + 2; // Excel 1-indexed header + row
    const pid = String(raw.product_id || '').trim();
    if (!pid || !unbatchedRemaining.has(pid)) {
      errors.push(`Row ${rowNum}: Unknown product_id '${pid}'.`);
      return;
    }

    let qty;
    let unitCost;
    let mrp;
    let gstRate;
    try {
      qty = decimal.round3(raw.qty ?? raw.received_qty ?? '0');
      unitCost = decimal.round4(raw.unit_cost ?? '0');
      mrp = decimal.round2(raw.mrp ?? '0');
      gstRate = decimal.round2(raw.gst_rate ?? '0');
    } catch (e) {
      errors.push(`Row ${rowNum}: ${e.message}`);
      return;
    }

    if (decimal.cmp(qty, '0') <= 0) {
      errors.push(`Row ${rowNum} (${pid}): Quantity must be greater than zero.`);
      return;
    }
    if (decimal.cmp(unitCost, '0') < 0 || decimal.cmp(mrp, '0') < 0 || decimal.cmp(gstRate, '0') < 0) {
      errors.push(`Row ${rowNum} (${pid}): Cost, MRP, and GST rate cannot be negative.`);
      return;
    }

    const availUnbatched = unbatchedRemaining.get(pid);
    if (decimal.cmp(qty, availUnbatched) > 0) {
      errors.push(`Row ${rowNum} (${pid}): Opening qty (${qty}) exceeds available unbatched stock (${availUnbatched}).`);
      return;
    }

    const expiryDate = raw.expiry_date ? String(raw.expiry_date).trim() : null;
    if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      errors.push(`Row ${rowNum} (${pid}): Expiry date '${expiryDate}' must be YYYY-MM-DD.`);
      return;
    }
    const purchaseDate = raw.purchase_date ? String(raw.purchase_date).trim() : today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      errors.push(`Row ${rowNum} (${pid}): Purchase date '${purchaseDate}' must be YYYY-MM-DD.`);
      return;
    }

    unbatchedRemaining.set(pid, decimal.sub(availUnbatched, qty, 3));
    normalizedRows.push({
      product_id: pid,
      batch_no: String(raw.batch_no || `OPEN-${rowNum}`).trim(),
      purchase_date: purchaseDate,
      qty,
      unit_cost: unitCost,
      mrp,
      gst_rate: gstRate,
      expiry_date: expiryDate,
      notes: String(raw.notes || 'Excel opening stock import').trim(),
      idempotency_key: cleanIdem ? `${cleanIdem}:row:${idx}` : null,
    });
  });

  if (errors.length > 0) {
    throw httpError(`Import validation failed:\n${errors.join('\n')}`, 400);
  }

  const created = [];
  for (const r of normalizedRows) {
    const batch = await createOpeningBatch(r);
    created.push(batch);
  }

  const result = {
    imported_count: created.length,
    batches: created,
  };
  if (cleanIdem) {
    await saveIdempotentResult(cleanIdem, 'OPENING_IMPORT', result);
  }
  return result;
}

async function getIdempotentResult(idempotencyKey) {
  if (!idempotencyKey) return null;
  const cleanKey = String(idempotencyKey).trim();
  if (!cleanKey) return null;

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data } = await getSbClient()
      .from('batch_idempotency')
      .select('response_json')
      .eq('org_id', orgId)
      .eq('idempotency_key', cleanKey)
      .maybeSingle();
    return data?.response_json || null;
  }

  const db = sqlite.resolveDb();
  const row = db
    .prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?')
    .get(cleanKey);
  return row ? JSON.parse(row.response_json) : null;
}

async function saveIdempotentResult(idempotencyKey, operation, payload) {
  if (!idempotencyKey) return;
  const cleanKey = String(idempotencyKey).trim();
  if (!cleanKey) return;

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    await getSbClient()
      .from('batch_idempotency')
      .upsert(
        { org_id: orgId, idempotency_key: cleanKey, operation, response_json: payload },
        { onConflict: 'org_id,idempotency_key' }
      );
    return;
  }

  const db = sqlite.resolveDb();
  db.prepare(
    `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(cleanKey, operation, JSON.stringify(payload), new Date().toISOString());
}

async function getPriceChanges({ product_id = null, canViewFinancials = true } = {}) {
  await assertBatchCostingEnabled();
  if (!canViewFinancials) {
    throw httpError('Access denied: financial visibility permission required for cost and price change history.', 403);
  }

  let batches = [];
  let productsMap = new Map();
  let suppliersMap = new Map();

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const sb = getSbClient();
    let q = sb.from('inventory_batches').select('*').eq('org_id', orgId);
    if (product_id) q = q.eq('product_id', product_id);
    const { data, error } = await q.order('purchase_date', { ascending: true }).order('created_at', { ascending: true });
    if (error) throw httpError(error.message, 500);
    batches = data || [];

    const [{ data: prods }, { data: sups }] = await Promise.all([
      sb.from('products').select('product_id, name').eq('org_id', orgId),
      sb.from('suppliers').select('id, name').eq('org_id', orgId),
    ]);
    for (const p of prods || []) productsMap.set(p.product_id, p.name);
    for (const s of sups || []) suppliersMap.set(s.id, s.name);
  } else {
    const db = sqlite.resolveDb();
    let sql = 'SELECT * FROM inventory_batches WHERE 1=1';
    const params = [];
    if (product_id) {
      sql += ' AND product_id = ?';
      params.push(product_id);
    }
    sql += ' ORDER BY purchase_date ASC, created_at ASC';
    batches = db.prepare(sql).all(...params);
    for (const p of db.prepare('SELECT product_id, name FROM products').all()) {
      productsMap.set(p.product_id, p.name);
    }
    for (const s of db.prepare('SELECT id, name FROM suppliers').all()) {
      suppliersMap.set(s.id, s.name);
    }
  }

  const prevCostByProduct = new Map();
  const rows = [];

  for (const b of batches) {
    const prevCost = prevCostByProduct.has(b.product_id) ? prevCostByProduct.get(b.product_id) : null;
    const newCost = decimal.round4(b.unit_cost);
    const pct = decimal.percentChange(newCost, prevCost);

    rows.push({
      batch_id: b.id,
      batch_no: b.batch_no,
      product_id: b.product_id,
      product_name: productsMap.get(b.product_id) || b.product_id,
      supplier_id: b.supplier_id || null,
      supplier_name: b.supplier_id ? (suppliersMap.get(b.supplier_id) || '') : (b.is_opening ? 'Opening Stock' : ''),
      purchase_date: b.purchase_date,
      previous_cost: prevCost,
      new_cost: newCost,
      price_change_pct: pct,
      price_change_display: pct === null ? 'N/A' : `${decimal.cmp(pct, '0') > 0 ? '+' : ''}${pct}%`,
      mrp: decimal.round2(b.mrp),
      is_opening: Boolean(b.is_opening),
    });

    prevCostByProduct.set(b.product_id, newCost);
  }

  return rows.reverse(); // most recent price changes first
}

// ──────────────────────────────────────────────────────────────
//  PHASE 3: BILLING ALLOCATION (FIFO / FEFO / MANUAL / SPLIT)
// ──────────────────────────────────────────────────────────────

function computeLinePrices(item) {
  const qty = decimal.round3(item.qty || '0');
  if (decimal.cmp(qty, '0') <= 0) {
    throw httpError(`Quantity for '${item.product_name || item.product_id}' must be positive.`, 400);
  }
  const gstRate = decimal.round2(item.gst_rate ?? '0');

  // If caller explicitly passed selling_price_incl_gst and selling_price_excl_gst, use them directly
  if (item.selling_price_incl_gst !== undefined && item.selling_price_excl_gst !== undefined) {
    return {
      qty,
      gstRate,
      sellingPriceInclGst: decimal.round2(item.selling_price_incl_gst),
      sellingPriceExclGst: decimal.round4(item.selling_price_excl_gst),
    };
  }

  // Otherwise derive from BillDesk document line (net line_total after discount, inclusive of GST)
  const netLineTotal =
    item.line_total !== undefined
      ? decimal.round4(item.line_total)
      : decimal.mul(decimal.round4(item.unit_price || '0'), qty, 4);

  const sellingPriceInclGst = decimal.div(netLineTotal, qty, 2);
  // Inclusive GST extraction: taxable = discounted_price / (1 + GST_rate / 100); GST = price - taxable
  const gstMultiplier = decimal.add('1', decimal.div(gstRate, '100', 6), 6);
  const taxableTotal = decimal.div(netLineTotal, gstMultiplier, 4);
  const sellingPriceExclGst = decimal.div(taxableTotal, qty, 4);

  return {
    qty,
    gstRate,
    sellingPriceInclGst,
    sellingPriceExclGst,
  };
}

function allocateLineInSqliteTx(db, params) {
  const {
    doc_id = '',
    doc_item_id = '',
    product_id,
    qty,
    sellingPriceExclGst,
    sellingPriceInclGst,
    gstRate,
    preferred_batch_id = null,
    idempotency_key = null,
    reason = '',
  } = params;

  const product = db.prepare('SELECT * FROM products WHERE product_id = ?').get(product_id);
  if (!product) {
    throw httpError(`Product '${product_id}' not found in inventory.`, 404);
  }

  if (decimal.cmp(String(product.stock_qty || 0), qty) < 0) {
    throw httpError(
      `Insufficient stock for '${product.name}'. Available: ${product.stock_qty}, requested: ${qty}.`,
      400
    );
  }

  const allProductBatches = db
    .prepare(
      `SELECT * FROM inventory_batches
       WHERE product_id = ?
       ORDER BY
         CASE WHEN ? IS NOT NULL AND ? != '' AND id = ? THEN 0 ELSE 1 END ASC,
         CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END ASC,
         expiry_date ASC,
         purchase_date ASC,
         created_at ASC`
    )
    .all(product_id, preferred_batch_id, preferred_batch_id, preferred_batch_id);

  // If manual batch override was given without splitting permission or batch doesn't exist
  if (preferred_batch_id) {
    const manualMatch = allProductBatches.find((b) => b.id === preferred_batch_id);
    if (!manualMatch) {
      throw httpError(`Selected batch '${preferred_batch_id}' not found for '${product_id}'.`, 404);
    }
  }

  let candidateBatches = allProductBatches.filter((b) => decimal.cmp(b.remaining_qty, '0') > 0);
  if (preferred_batch_id) {
    candidateBatches = candidateBatches.filter((b) => b.id === preferred_batch_id);
  }
  const nowIso = new Date().toISOString();
  let needed = qty;
  const allocations = [];

  for (const batch of candidateBatches) {
    if (decimal.cmp(needed, '0') <= 0) break;

    if (decimal.cmp(batch.mrp, '0') > 0 && decimal.cmp(sellingPriceInclGst, batch.mrp) > 0) {
      throw httpError(
        `Selling price (₹${sellingPriceInclGst}) exceeds batch MRP (₹${batch.mrp}) for batch ${batch.batch_no || batch.id}.`,
        400
      );
    }

    const take = decimal.min(needed, batch.remaining_qty, 3);
    const nextBatchRemaining = decimal.sub(batch.remaining_qty, take, 3);
    const unitProfit = decimal.sub(sellingPriceExclGst, batch.unit_cost, 4);
    const grossProfit = decimal.mul(unitProfit, take, 4);
    const allocId = `alloc_${uuidv4().slice(0, 12)}`;

    db.prepare('UPDATE inventory_batches SET remaining_qty = ? WHERE id = ?').run(nextBatchRemaining, batch.id);

    db.prepare(
      `INSERT INTO batch_allocations (
        id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
        qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
        gross_profit, idempotency_key, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      allocId,
      doc_id,
      doc_item_id,
      batch.id,
      product_id,
      take,
      batch.unit_cost,
      batch.mrp,
      sellingPriceExclGst,
      sellingPriceInclGst,
      gstRate,
      grossProfit,
      idempotency_key,
      '',
      nowIso
    );

    db.prepare(
      `INSERT INTO stock_movements (id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'SALE_BATCH', ?)`
    ).run(
      uuidv4(),
      product_id,
      doc_id,
      -Number(take),
      reason || `Batch ${batch.batch_no || batch.id} sale (-${take})`,
      batch.id,
      nowIso
    );

    allocations.push({
      id: allocId,
      doc_id,
      doc_item_id,
      batch_id: batch.id,
      batch_no: batch.batch_no,
      product_id,
      qty: take,
      unit_cost: batch.unit_cost,
      mrp: batch.mrp,
      selling_price_excl_gst: sellingPriceExclGst,
      selling_price_incl_gst: sellingPriceInclGst,
      gst_rate: gstRate,
      gross_profit: grossProfit,
    });

    needed = decimal.sub(needed, take, 3);
  }

  if (decimal.cmp(needed, '0') > 0) {
    throw httpError(
      `Insufficient batch stock for '${product.name}' (short by ${needed} units). Create purchase or opening batches first.`,
      400
    );
  }

  const nextProductStock = Number(decimal.sub(String(product.stock_qty || 0), qty, 3));
  db.prepare('UPDATE products SET stock_qty = ? WHERE product_id = ?').run(nextProductStock, product_id);

  return allocations;
}

async function allocateSaleBatches(data = {}) {
  await assertBatchCostingEnabled();
  const productId = String(data.product_id || '').trim();
  if (!productId) throw httpError('product_id is required.', 400);

  const { qty, gstRate, sellingPriceInclGst, sellingPriceExclGst } = computeLinePrices(data);
  const docId = String(data.doc_id || '').trim();
  const docItemId = String(data.doc_item_id || '').trim();
  const preferredBatchId = data.preferred_batch_id || data.batch_id || null;
  const idempotencyKey = data.idempotency_key ? String(data.idempotency_key).trim() : null;

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: rpcRes, error } = await getSbClient().rpc('rpc_allocate_sale_batches', {
      p_org_id: orgId,
      p_doc_id: docId,
      p_doc_item_id: docItemId,
      p_product_id: productId,
      p_qty: Number(qty),
      p_selling_price_excl_gst: Number(sellingPriceExclGst),
      p_selling_price_incl_gst: Number(sellingPriceInclGst),
      p_gst_rate: Number(gstRate),
      p_preferred_batch_id: preferredBatchId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw httpError(error.message, 400);
    return rpcRes;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotencyKey) {
      const existing = db.prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?').get(idempotencyKey);
      if (existing) return JSON.parse(existing.response_json);
    }

    const allocations = allocateLineInSqliteTx(db, {
      doc_id: docId,
      doc_item_id: docItemId,
      product_id: productId,
      qty,
      sellingPriceExclGst,
      sellingPriceInclGst,
      gstRate,
      preferred_batch_id: preferredBatchId,
      idempotency_key: idempotencyKey,
      reason: data.reason || '',
    });

    if (idempotencyKey) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, 'SALE_ALLOCATE', ?, ?)`
      ).run(idempotencyKey, JSON.stringify(allocations), new Date().toISOString());
    }

    return allocations;
  });

  return tx();
}

async function allocateSaleBatchesForDocument({ doc_id, doc_no, doc_type, items = [], idempotency_key = null }) {
  await assertBatchCostingEnabled();
  const label = doc_type === 'MEMO' ? 'Cash Memo' : 'Invoice';
  const reason = `${label} ${doc_no || doc_id}`;

  if (useSupabaseMode()) {
    const allAllocations = [];
    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      if (!item.product_id) continue;
      const lineIdem = idempotency_key ? `${idempotency_key}:item:${idx}` : null;
      const allocs = await allocateSaleBatches({
        ...item,
        doc_id,
        doc_item_id: item.id || '',
        preferred_batch_id: item.batch_id || null,
        idempotency_key: lineIdem,
        reason,
      });
      allAllocations.push(...(Array.isArray(allocs) ? allocs : []));
    }
    return allAllocations;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotency_key) {
      const existing = db.prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?').get(idempotency_key);
      if (existing) return JSON.parse(existing.response_json);
    }

    const allAllocations = [];
    for (const item of items) {
      if (!item.product_id) continue;
      const { qty, gstRate, sellingPriceInclGst, sellingPriceExclGst } = computeLinePrices(item);
      const allocs = allocateLineInSqliteTx(db, {
        doc_id,
        doc_item_id: item.id || '',
        product_id: item.product_id,
        qty,
        sellingPriceExclGst,
        sellingPriceInclGst,
        gstRate,
        preferred_batch_id: item.batch_id || null,
        reason,
      });
      allAllocations.push(...allocs);
    }

    if (idempotency_key) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, 'DOC_ALLOCATE', ?, ?)`
      ).run(idempotency_key, JSON.stringify(allAllocations), new Date().toISOString());
    }
    return allAllocations;
  });

  return tx();
}

// ──────────────────────────────────────────────────────────────
//  PHASE 4: RETURNS, CANCEL RESTORE, LOSSES & RECONCILIATION
// ──────────────────────────────────────────────────────────────

async function restoreBatchesForDoc({ doc_id, restore_type = 'CANCEL_RESTORE', items = null, idempotency_key = null, notes = '' }) {
  await assertBatchCostingEnabled();
  if (!doc_id) throw httpError('doc_id is required.', 400);

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: rpcRes, error } = await getSbClient().rpc('rpc_restore_batches_for_doc', {
      p_org_id: orgId,
      p_doc_id: doc_id,
      p_restore_type: restore_type,
      p_items: items,
      p_idempotency_key: idempotency_key,
    });
    if (error) throw httpError(error.message, 400);
    return rpcRes || [];
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotency_key) {
      const existing = db.prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?').get(idempotency_key);
      if (existing) return JSON.parse(existing.response_json);
    }

    const nowIso = new Date().toISOString();
    const restored = [];

    const restoreForProduct = (productId, targetQty) => {
      const saleAllocs = db
        .prepare(
          `SELECT * FROM batch_allocations
           WHERE doc_id = ? AND product_id = ? AND allocation_type = 'SALE'
           ORDER BY created_at DESC, rowid DESC`
        )
        .all(doc_id, productId);

      let remainingToRestore = targetQty;
      for (const alloc of saleAllocs) {
        if (remainingToRestore !== null && decimal.cmp(remainingToRestore, '0') <= 0) break;

        const prevRestoredRows = db
          .prepare(
            `SELECT qty FROM batch_allocations
             WHERE doc_id = ? AND batch_id = ? AND product_id = ? AND allocation_type IN ('RETURN', 'CANCEL_RESTORE')`
          )
          .all(doc_id, alloc.batch_id, productId);

        let alreadyRestored = '0.000';
        for (const r of prevRestoredRows) {
          const absQ = decimal.cmp(r.qty, '0') < 0 ? decimal.sub('0', r.qty, 3) : decimal.round3(r.qty);
          alreadyRestored = decimal.add(alreadyRestored, absQ, 3);
        }

        const availableToRestore = decimal.sub(alloc.qty, alreadyRestored, 3);
        if (decimal.cmp(availableToRestore, '0') <= 0) continue;

        const take =
          remainingToRestore === null ? availableToRestore : decimal.min(remainingToRestore, availableToRestore, 3);

        const batch = db.prepare('SELECT * FROM inventory_batches WHERE id = ?').get(alloc.batch_id);
        if (batch) {
          const nextRem = decimal.add(batch.remaining_qty, take, 3);
          db.prepare('UPDATE inventory_batches SET remaining_qty = ? WHERE id = ?').run(nextRem, batch.id);
        }

        const prod = db.prepare('SELECT stock_qty FROM products WHERE product_id = ?').get(productId);
        if (prod) {
          const nextStock = Number(decimal.add(String(prod.stock_qty || 0), take, 3));
          db.prepare('UPDATE products SET stock_qty = ? WHERE product_id = ?').run(nextStock, productId);
        }

        const profitPerUnit = decimal.sub(alloc.selling_price_excl_gst, alloc.unit_cost, 4);
        const profitRev = decimal.sub('0', decimal.mul(profitPerUnit, take, 4), 4);
        const negQty = decimal.sub('0', take, 3);

        db.prepare(
          `INSERT INTO batch_allocations (
            id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
            qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
            gross_profit, idempotency_key, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `alloc_${uuidv4().slice(0, 12)}`,
          doc_id,
          alloc.doc_item_id || '',
          alloc.batch_id,
          productId,
          restore_type,
          negQty,
          alloc.unit_cost,
          alloc.mrp,
          alloc.selling_price_excl_gst,
          alloc.selling_price_incl_gst,
          alloc.gst_rate,
          profitRev,
          idempotency_key,
          notes || '',
          nowIso
        );

        db.prepare(
          `INSERT INTO stock_movements (id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          uuidv4(),
          productId,
          doc_id,
          Number(take),
          notes || `${restore_type} for ${doc_id} (+${take})`,
          alloc.batch_id,
          restore_type,
          nowIso
        );

        restored.push({
          batch_id: alloc.batch_id,
          product_id: productId,
          qty: take,
          gross_profit_reversed: profitRev,
        });

        if (remainingToRestore !== null) {
          remainingToRestore = decimal.sub(remainingToRestore, take, 3);
        }
      }

      if (remainingToRestore !== null && decimal.cmp(remainingToRestore, '0') > 0) {
        throw httpError(`Return quantity exceeds sold batch quantity for '${productId}'.`, 400);
      }
    };

    if (!items || !Array.isArray(items)) {
      const productRows = db
        .prepare("SELECT DISTINCT product_id FROM batch_allocations WHERE doc_id = ? AND allocation_type = 'SALE'")
        .all(doc_id);
      for (const p of productRows) {
        restoreForProduct(p.product_id, null);
      }
    } else {
      for (const item of items) {
        const qty = decimal.round3(item.qty || '0');
        if (decimal.cmp(qty, '0') <= 0) {
          throw httpError('Return quantity must be greater than zero.', 400);
        }
        restoreForProduct(String(item.product_id).trim(), qty);
      }
    }

    if (idempotency_key) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(idempotency_key, restore_type, JSON.stringify(restored), nowIso);
    }

    return restored;
  });

  return tx();
}

async function recordSalesReturn({ doc_id, items, notes = '', idempotency_key = null }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw httpError('At least one return item with product_id and qty is required.', 400);
  }
  return restoreBatchesForDoc({
    doc_id,
    restore_type: 'RETURN',
    items,
    notes: notes || `Sales return for ${doc_id}`,
    idempotency_key,
  });
}

async function recordBatchLoss({ batch_id, loss_type, qty, notes = '', idempotency_key = null }) {
  await assertBatchCostingEnabled();
  const cleanType = String(loss_type || '').toUpperCase().trim();
  if (!['DAMAGE', 'EXPIRY'].includes(cleanType)) {
    throw httpError("loss_type must be 'DAMAGE' or 'EXPIRY'.", 400);
  }
  const cleanQty = decimal.round3(qty || '0');
  if (decimal.cmp(cleanQty, '0') <= 0) {
    throw httpError('Loss quantity must be greater than zero.', 400);
  }

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data: rpcRes, error } = await getSbClient().rpc('rpc_record_batch_loss', {
      p_org_id: orgId,
      p_batch_id: batch_id,
      p_loss_type: cleanType,
      p_qty: Number(cleanQty),
      p_notes: notes,
      p_idempotency_key: idempotency_key,
    });
    if (error) throw httpError(error.message, 400);
    return rpcRes;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    if (idempotency_key) {
      const existing = db.prepare('SELECT response_json FROM batch_idempotency WHERE idempotency_key = ?').get(idempotency_key);
      if (existing) return JSON.parse(existing.response_json);
    }

    const batch = db.prepare('SELECT * FROM inventory_batches WHERE id = ?').get(batch_id);
    if (!batch) throw httpError(`Batch '${batch_id}' not found.`, 404);
    if (decimal.cmp(batch.remaining_qty, cleanQty) < 0) {
      throw httpError(`Insufficient batch remaining qty (${batch.remaining_qty} < ${cleanQty}).`, 400);
    }

    const nextRem = decimal.sub(batch.remaining_qty, cleanQty, 3);
    const lossAmount = decimal.mul(batch.unit_cost, cleanQty, 4);
    const negLossProfit = decimal.sub('0', lossAmount, 4);
    const nowIso = new Date().toISOString();

    db.prepare('UPDATE inventory_batches SET remaining_qty = ? WHERE id = ?').run(nextRem, batch_id);

    const prod = db.prepare('SELECT stock_qty FROM products WHERE product_id = ?').get(batch.product_id);
    if (prod) {
      const nextStock = Number(decimal.max('0', decimal.sub(String(prod.stock_qty || 0), cleanQty, 3), 3));
      db.prepare('UPDATE products SET stock_qty = ? WHERE product_id = ?').run(nextStock, batch.product_id);
    }

    db.prepare(
      `INSERT INTO batch_allocations (
        id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
        qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
        gross_profit, idempotency_key, notes, created_at
      ) VALUES (?, '', '', ?, ?, ?, ?, ?, ?, '0.0000', '0.00', ?, ?, ?, ?, ?)`
    ).run(
      `alloc_${uuidv4().slice(0, 12)}`,
      batch_id,
      batch.product_id,
      cleanType,
      cleanQty,
      batch.unit_cost,
      batch.mrp,
      batch.gst_rate,
      negLossProfit,
      idempotency_key,
      notes,
      nowIso
    );

    db.prepare(
      `INSERT INTO stock_movements (id, product_id, doc_id, qty_change, reason, batch_id, movement_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uuidv4(),
      batch.product_id,
      batch_id,
      -Number(cleanQty),
      `${cleanType} write-off (-${cleanQty})${notes ? ': ' + notes : ''}`,
      batch_id,
      cleanType,
      nowIso
    );

    const result = {
      batch_id,
      product_id: batch.product_id,
      loss_type: cleanType,
      qty: cleanQty,
      loss_amount: decimal.round2(lossAmount),
      remaining_qty: nextRem,
    };

    if (idempotency_key) {
      db.prepare(
        `INSERT OR IGNORE INTO batch_idempotency (idempotency_key, operation, response_json, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(idempotency_key, cleanType, JSON.stringify(result), nowIso);
    }

    return result;
  });

  return tx();
}

/**
 * Reconcile batch totals against products.stock_qty (e.g. after flag was toggled off then on).
 * Never invents profit for off-flag sales (gross_profit = 0.0000).
 */
async function reconcileBatches({ product_id = null, mode = 'CHECK' } = {}) {
  await assertBatchCostingEnabled();
  const cleanMode = String(mode || 'CHECK').toUpperCase();

  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const sb = getSbClient();
    let pQuery = sb.from('products').select('product_id, name, stock_qty').eq('org_id', orgId);
    if (product_id) pQuery = pQuery.eq('product_id', product_id);
    const { data: prods } = await pQuery;

    let bQuery = sb.from('inventory_batches').select('*').eq('org_id', orgId).gt('remaining_qty', 0);
    if (product_id) bQuery = bQuery.eq('product_id', product_id);
    const { data: batches } = await bQuery.order('expiry_date', { ascending: true, nullsFirst: false }).order('purchase_date', { ascending: true });

    const byProd = new Map();
    for (const b of batches || []) {
      const list = byProd.get(b.product_id) || [];
      list.push(b);
      byProd.set(b.product_id, list);
    }

    const report = [];
    for (const p of prods || []) {
      const pBatches = byProd.get(p.product_id) || [];
      let batchedSum = '0.000';
      for (const b of pBatches) batchedSum = decimal.add(batchedSum, String(b.remaining_qty), 3);
      const stockQty = decimal.round3(String(p.stock_qty || 0));
      const variance = decimal.sub(stockQty, batchedSum, 3); // + = unbatched stock; - = batches exceed stock (off-flag sales)
      let adjusted = '0.000';

      if (cleanMode === 'AUTO' && decimal.cmp(variance, '0') < 0) {
        let toDeduct = decimal.sub('0', variance, 3);
        for (const b of pBatches) {
          if (decimal.cmp(toDeduct, '0') <= 0) break;
          const take = decimal.min(toDeduct, String(b.remaining_qty), 3);
          const nextRem = decimal.sub(String(b.remaining_qty), take, 3);
          await sb.from('inventory_batches').update({ remaining_qty: Number(nextRem) }).eq('id', b.id).eq('org_id', orgId);
          await sb.from('batch_allocations').insert([{
            id: `alloc_${uuidv4().slice(0, 12)}`,
            org_id: orgId,
            doc_id: 'RECONCILE',
            doc_item_id: '',
            batch_id: b.id,
            product_id: p.product_id,
            allocation_type: 'RECONCILE_OFF_FLAG',
            qty: Number(take),
            unit_cost: Number(b.unit_cost),
            mrp: Number(b.mrp),
            selling_price_excl_gst: 0,
            selling_price_incl_gst: 0,
            gst_rate: Number(b.gst_rate || 0),
            gross_profit: 0,
            notes: 'Reconciled off-flag stock reduction (no profit invented)',
          }]);
          adjusted = decimal.add(adjusted, take, 3);
          toDeduct = decimal.sub(toDeduct, take, 3);
        }
      }

      if (decimal.cmp(variance, '0') !== 0) {
        report.push({
          product_id: p.product_id,
          name: p.name,
          stock_qty: stockQty,
          batched_qty: batchedSum,
          variance,
          status: decimal.cmp(variance, '0') > 0 ? 'NEEDS_OPENING_BATCH' : (cleanMode === 'AUTO' ? 'RECONCILED' : 'OVER_BATCHED'),
          adjusted_qty: adjusted,
        });
      }
    }
    return report;
  }

  const db = sqlite.resolveDb();
  const tx = db.transaction(() => {
    let pSql = 'SELECT product_id, name, stock_qty FROM products';
    const params = [];
    if (product_id) {
      pSql += ' WHERE product_id = ?';
      params.push(product_id);
    }
    const prods = db.prepare(pSql).all(...params);
    const nowIso = new Date().toISOString();
    const report = [];

    for (const p of prods) {
      const pBatches = db
        .prepare(
          `SELECT * FROM inventory_batches
           WHERE product_id = ?
           ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END ASC, expiry_date ASC, purchase_date ASC, created_at ASC`
        )
        .all(p.product_id)
        .filter((b) => decimal.cmp(b.remaining_qty, '0') > 0);

      let batchedSum = '0.000';
      for (const b of pBatches) batchedSum = decimal.add(batchedSum, b.remaining_qty, 3);
      const stockQty = decimal.round3(String(p.stock_qty || 0));
      const variance = decimal.sub(stockQty, batchedSum, 3);
      let adjusted = '0.000';

      if (cleanMode === 'AUTO' && decimal.cmp(variance, '0') < 0) {
        let toDeduct = decimal.sub('0', variance, 3);
        for (const b of pBatches) {
          if (decimal.cmp(toDeduct, '0') <= 0) break;
          const take = decimal.min(toDeduct, b.remaining_qty, 3);
          const nextRem = decimal.sub(b.remaining_qty, take, 3);
          db.prepare('UPDATE inventory_batches SET remaining_qty = ? WHERE id = ?').run(nextRem, b.id);
          db.prepare(
            `INSERT INTO batch_allocations (
              id, doc_id, doc_item_id, batch_id, product_id, allocation_type,
              qty, unit_cost, mrp, selling_price_excl_gst, selling_price_incl_gst, gst_rate,
              gross_profit, notes, created_at
            ) VALUES (?, 'RECONCILE', '', ?, ?, 'RECONCILE_OFF_FLAG', ?, ?, ?, '0.0000', '0.00', ?, '0.0000', 'Reconciled off-flag stock reduction (no profit invented)', ?)`
          ).run(`alloc_${uuidv4().slice(0, 12)}`, b.id, p.product_id, take, b.unit_cost, b.mrp, b.gst_rate, nowIso);
          adjusted = decimal.add(adjusted, take, 3);
          toDeduct = decimal.sub(toDeduct, take, 3);
        }
      }

      if (decimal.cmp(variance, '0') !== 0) {
        report.push({
          product_id: p.product_id,
          name: p.name,
          stock_qty: stockQty,
          batched_qty: batchedSum,
          variance,
          status: decimal.cmp(variance, '0') > 0 ? 'NEEDS_OPENING_BATCH' : (cleanMode === 'AUTO' ? 'RECONCILED' : 'OVER_BATCHED'),
          adjusted_qty: adjusted,
        });
      }
    }
    return report;
  });

  return tx();
}

async function getAllocationsForDoc(doc_id) {
  await assertBatchCostingEnabled();
  if (useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data, error } = await getSbClient()
      .from('batch_allocations')
      .select('*')
      .eq('org_id', orgId)
      .eq('doc_id', doc_id)
      .order('created_at', { ascending: true });
    if (error) throw httpError(error.message, 500);
    return data || [];
  }
  const db = sqlite.resolveDb();
  return db.prepare('SELECT * FROM batch_allocations WHERE doc_id = ? ORDER BY created_at ASC').all(doc_id);
}

module.exports = {
  getBatchStatus,
  assertBatchCostingEnabled,
  useSupabaseMode,
  getSbClient,
  listSuppliers,
  createSupplier,
  createPurchaseBatch,
  createOpeningBatch,
  listBatches,
  getOpeningSummary,
  importOpeningBatches,
  getPriceChanges,
  getIdempotentResult,
  saveIdempotentResult,
  allocateSaleBatches,
  allocateSaleBatchesForDocument,
  restoreBatchesForDoc,
  recordSalesReturn,
  recordBatchLoss,
  reconcileBatches,
  getAllocationsForDoc,
};
