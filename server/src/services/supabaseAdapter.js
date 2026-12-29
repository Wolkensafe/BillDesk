/**
 * supabaseAdapter.js — Supabase Data Adapter for BillDesk.
 *
 * Provides a unified implementation matching the sheetService / data layer contract:
 *   - getRows, appendRow, appendRows, updateRow, deleteRow, nextNumber
 * Connects directly to Supabase via @supabase/supabase-js using server config.
 */

'use strict';

const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = require('../config/supabaseConfig');
const { getCurrentOrgId } = require('./sqlite');

const TENANT_SCOPED_TABLES = new Set([
  'settings',
  'products',
  'customers',
  'documents',
  'document_items',
  'stock_movements',
  'sequences',
]);

const UPSERT_CONFLICT_MAP = {
  settings: 'org_id,key',
  sequences: 'org_id,doc_type',
  products: 'org_id,product_id',
  customers: 'org_id,customer_id',
};

let client = null;
function getClient() {
  if (!client && SUPABASE_URL && SUPABASE_SECRET_KEY) {
    client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false },
    });
  }
  return client;
}

const TAB_SCHEMAS = {
  settings: ['key', 'value'],
  products: ['product_id', 'name', 'unit', 'price', 'stock_qty', 'min_stock', 'description', 'hsn_code', 'gst_rate', 'discount_pct'],
  customers: ['customer_id', 'name', 'phone', 'email', 'address', 'gstin', 'billing_address', 'shipping_address', 'state'],
  documents: [
    'doc_id',
    'doc_no',
    'doc_type',
    'customer_name',
    'doc_date',
    'tax_pct',
    'discount_pct',
    'status',
    'total',
    'customer_id',
    'customer_gstin',
    'billing_address',
    'shipping_address',
    'place_of_supply',
    'terms',
    'due_date',
    'tax_type',
    'cgst',
    'sgst',
    'igst',
    'balance_due',
  ],
  document_items: [
    'id',
    'doc_id',
    'product_id',
    'product_name',
    'qty',
    'unit_price',
    'line_total',
    'description',
    'hsn_code',
    'gst_rate',
    'discount_pct',
    'discount_amount',
  ],
  stock_movements: ['id', 'product_id', 'doc_id', 'qty_change', 'reason', 'created_at'],
  sequences: ['doc_type', 'next_no'],
  organizations: [
    'org_id',
    'org_name',
    'username',
    'contact_name',
    'email',
    'phone',
    'logo',
    'address',
    'gstin',
    'status',
    'approval_token',
    'created_at',
    'approved_at',
    'rejected_at',
    'rejection_reason',
    'spreadsheet_id',
    'user_id',
    'phone_alias',
    'password_hash',
    'must_change_password',
    'current_session_token',
    'password_changed_at',
  ],
};

const PRIMARY_KEYS = {
  settings: 'key',
  products: 'product_id',
  customers: 'customer_id',
  documents: 'doc_id',
  document_items: 'id',
  stock_movements: 'id',
  sequences: 'doc_type',
  organizations: 'org_id',
};

const PREFIX_MAP = {
  INVOICE: 'INV',
  ESTIMATE: 'EST',
  MEMO: 'MEMO',
};

function isConfigured() {
  return Boolean(
    SUPABASE_URL &&
    SUPABASE_SECRET_KEY &&
    !SUPABASE_URL.includes('your-project.supabase.co') &&
    SUPABASE_SECRET_KEY !== SUPABASE_PUBLISHABLE_KEY
  );
}

function cleanRow(obj) {
  if (!obj) return {};
  const { _rowIndex, ...clean } = obj;
  return clean;
}

/**
 * Read all rows from a table, strictly filtered by the logged-in organization's org_id.
 */
async function getRows(tabName) {
  const sb = getClient();
  if (!sb) return [];
  const orgId = getCurrentOrgId();

  let query = sb.from(tabName).select('*');
  if (TENANT_SCOPED_TABLES.has(tabName)) {
    query = query.eq('org_id', orgId);
  }

  const { data, error } = await query;
  if (error) {
    console.error(`[Supabase getRows Error] table: ${tabName}:`, error.message);
    throw error;
  }
  return (data || []).map((row, idx) => ({
    ...row,
    _rowIndex: idx + 2,
  }));
}

/**
 * Alias for getRows.
 */
async function readTab(tabName) {
  return getRows(tabName);
}

/**
 * Append or replace a row, scoped to the logged-in organization's org_id.
 */
async function appendRow(tabName, object) {
  const sb = getClient();
  if (!sb || !object) return null;
  const orgId = getCurrentOrgId();
  const clean = cleanRow(object);
  if (TENANT_SCOPED_TABLES.has(tabName)) {
    clean.org_id = orgId;
  }

  const conflictTarget = UPSERT_CONFLICT_MAP[tabName];
  const upsertOpts = conflictTarget ? { onConflict: conflictTarget } : undefined;
  let { data, error } = await sb.from(tabName).upsert([clean], upsertOpts).select();
  if (error && String(error.message || '').includes("Could not find the 'discount_pct'") && 'discount_pct' in clean) {
    const { discount_pct: _omit, ...fallbackClean } = clean;
    ({ data, error } = await sb.from(tabName).upsert([fallbackClean], upsertOpts).select());
  }
  if (error) {
    console.error(`[Supabase appendRow Error] table: ${tabName}:`, error.message);
    throw error;
  }
  return data && data[0] ? { ...clean, ...data[0], _rowIndex: 2 } : clean;
}

/**
 * Append multiple rows, scoped to the logged-in organization's org_id.
 */
async function appendRows(tabName, objects) {
  const sb = getClient();
  if (!sb || !objects || objects.length === 0) return;
  const orgId = getCurrentOrgId();
  const cleaned = objects.map((obj) => {
    const clean = cleanRow(obj);
    if (TENANT_SCOPED_TABLES.has(tabName)) {
      clean.org_id = orgId;
    }
    return clean;
  });

  const conflictTarget = UPSERT_CONFLICT_MAP[tabName];
  const upsertOpts = conflictTarget ? { onConflict: conflictTarget } : undefined;
  let { error } = await sb.from(tabName).upsert(cleaned, upsertOpts);
  if (error && String(error.message || '').includes("Could not find the 'discount_pct'") && cleaned.some((r) => 'discount_pct' in r)) {
    const fallbackCleaned = cleaned.map(({ discount_pct: _omit, ...rest }) => rest);
    ({ error } = await sb.from(tabName).upsert(fallbackCleaned, upsertOpts));
  }
  if (error) {
    console.error(`[Supabase appendRows Error] table: ${tabName}:`, error.message);
    throw error;
  }
}

/**
 * Append or upsert multiple table batches.
 */
async function appendRowsBatch(batches) {
  if (!Array.isArray(batches) || batches.length === 0) return;
  for (const { tab, rows } of batches) {
    if (rows && rows.length > 0) {
      await appendRows(tab, rows);
    }
  }
}

/**
 * Update a row in table.
 */
async function updateRow(tabName, arg2, arg3, arg4) {
  const sb = getClient();
  if (!sb) return null;

  let keyCol;
  let keyVal;
  let updates;

  if (arg4 !== undefined) {
    keyCol = arg2;
    keyVal = arg3;
    updates = arg4;
  } else {
    const rowIndex = arg2;
    updates = arg3;
    keyCol = PRIMARY_KEYS[tabName] || 'id';

    if (updates && updates[keyCol] !== undefined) {
      keyVal = updates[keyCol];
    } else {
      const rows = await getRows(tabName);
      const match = rows.find((r) => r._rowIndex === rowIndex);
      if (match && match[keyCol] !== undefined) {
        keyVal = match[keyCol];
      }
    }
  }

  const orgId = getCurrentOrgId();
  const clean = cleanRow(updates);
  if (TENANT_SCOPED_TABLES.has(tabName)) {
    clean.org_id = orgId;
  }
  if (!keyCol || keyVal === undefined) {
    return appendRow(tabName, clean);
  }

  let query = sb.from(tabName).update(clean).eq(keyCol, keyVal);
  if (TENANT_SCOPED_TABLES.has(tabName)) {
    query = query.eq('org_id', orgId);
  }
  let { data, error } = await query.select();
  if (error && String(error.message || '').includes("Could not find the 'discount_pct'") && 'discount_pct' in clean) {
    const { discount_pct: _omit, ...fallbackClean } = clean;
    let fallbackQuery = sb.from(tabName).update(fallbackClean).eq(keyCol, keyVal);
    if (TENANT_SCOPED_TABLES.has(tabName)) {
      fallbackQuery = fallbackQuery.eq('org_id', orgId);
    }
    ({ data, error } = await fallbackQuery.select());
  }
  if (error) {
    console.error(`[Supabase updateRow Error] table: ${tabName}:`, error.message);
    throw error;
  }
  return data && data[0] ? { ...clean, ...data[0] } : clean;
}

/**
 * Delete a row, strictly scoped to the logged-in organization's org_id.
 */
async function deleteRow(tabName, keyCol, keyVal) {
  const sb = getClient();
  if (!sb) return { success: false };
  const orgId = getCurrentOrgId();
  const col = keyCol || PRIMARY_KEYS[tabName] || 'id';
  let query = sb.from(tabName).delete().eq(col, keyVal);
  if (TENANT_SCOPED_TABLES.has(tabName)) {
    query = query.eq('org_id', orgId);
  }
  const { error } = await query;
  if (error) {
    console.error(`[Supabase deleteRow Error] table: ${tabName}:`, error.message);
    throw error;
  }
  return { success: true };
}

/**
 * Sequential document number generator, scoped per organization.
 */
async function nextNumber(docType) {
  const sb = getClient();
  const orgId = getCurrentOrgId();
  const normalizedType = String(docType).toUpperCase().trim();
  const prefix = PREFIX_MAP[normalizedType] || normalizedType;

  if (!sb) {
    return `${prefix}-0001`;
  }

  const { data: seq, error } = await sb
    .from('sequences')
    .select('*')
    .eq('doc_type', normalizedType)
    .eq('org_id', orgId)
    .single();

  let currentNo = 1;
  if (seq && !error) {
    currentNo = parseInt(seq.next_no, 10) || 1;
    await sb
      .from('sequences')
      .update({ next_no: currentNo + 1 })
      .eq('doc_type', normalizedType)
      .eq('org_id', orgId);
  } else {
    await sb
      .from('sequences')
      .upsert([{ org_id: orgId, doc_type: normalizedType, next_no: 2 }], { onConflict: 'org_id,doc_type' });
  }

  return `${prefix}-${String(currentNo).padStart(4, '0')}`;
}

function invalidateCache() {
  // direct queries — no client caching
}

module.exports = {
  isConfigured,
  readTab,
  getRows,
  appendRow,
  appendRows,
  appendRowsBatch,
  updateRow,
  deleteRow,
  nextNumber,
  invalidateCache,
  TAB_SCHEMAS,
  PRIMARY_KEYS,
};

