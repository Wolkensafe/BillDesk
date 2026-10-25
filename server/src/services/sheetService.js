/**
 * sheetService.js — SQLite Database Adapter for BillDesk.
 *
 * Replaces the Google Sheets / In-Memory dual mode with a high-performance,
 * local SQLite implementation backed by better-sqlite3.
 * Preserves the exact public API so existing controllers and services continue to work.
 */

'use strict';

const db = require('../db');

const TAB_SCHEMAS = {
  settings: ['key', 'value'],
  products: ['product_id', 'name', 'unit', 'price', 'stock_qty', 'min_stock', 'description', 'hsn_code', 'gst_rate'],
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

/**
 * SQLite is always configured and active.
 */
function isConfigured() {
  return true;
}

/**
 * Read all rows from a table.
 * Attaches a virtual _rowIndex (starting at 2) for backwards compatibility.
 */
async function readTab(tabName) {
  const stmt = db.prepare(`SELECT * FROM ${tabName}`);
  const rows = stmt.all();
  return rows.map((row, idx) => ({
    ...row,
    _rowIndex: idx + 2,
  }));
}

/**
 * Alias for readTab
 */
async function getRows(tabName) {
  return readTab(tabName);
}

/**
 * Append or replace a row in the table.
 */
async function appendRow(tabName, object) {
  if (!object) return;
  const { _rowIndex, ...cleanObj } = object;
  const cols = Object.keys(cleanObj);
  if (cols.length === 0) return;

  const placeholders = cols.map(() => '?').join(', ');
  const sql = `INSERT OR REPLACE INTO ${tabName} (${cols.join(', ')}) VALUES (${placeholders})`;
  const vals = cols.map((c) => cleanObj[c]);
  return db.prepare(sql).run(...vals);
}

/**
 * Batch append rows within a single transaction.
 */
async function appendRows(tabName, objects) {
  if (!objects || objects.length === 0) return;

  const insertTx = db.transaction((rows) => {
    for (const obj of rows) {
      const { _rowIndex, ...cleanObj } = obj;
      const cols = Object.keys(cleanObj);
      if (cols.length === 0) continue;
      const placeholders = cols.map(() => '?').join(', ');
      const sql = `INSERT OR REPLACE INTO ${tabName} (${cols.join(', ')}) VALUES (${placeholders})`;
      const vals = cols.map((c) => cleanObj[c]);
      db.prepare(sql).run(...vals);
    }
  });

  insertTx(objects);
}

/**
 * Update a row in the table.
 * Supports both signatures:
 *   updateRow(tabName, rowIndex, object)
 *   updateRow(tabName, keyCol, keyVal, object)
 */
async function updateRow(tabName, arg2, arg3, arg4) {
  let keyCol;
  let keyVal;
  let object;

  if (arg4 !== undefined) {
    // updateRow(tabName, keyCol, keyVal, object)
    keyCol = arg2;
    keyVal = arg3;
    object = arg4;
  } else {
    // updateRow(tabName, rowIndex, object)
    const rowIndex = arg2;
    object = arg3;
    keyCol = PRIMARY_KEYS[tabName] || 'id';

    if (object && object[keyCol] !== undefined) {
      keyVal = object[keyCol];
    } else {
      const rows = await readTab(tabName);
      const match = rows.find((r) => r._rowIndex === rowIndex);
      if (match && match[keyCol] !== undefined) {
        keyVal = match[keyCol];
      }
    }
  }

  if (!object) return;
  const { _rowIndex, ...cleanObj } = object;

  if (!keyCol || keyVal === undefined) {
    return appendRow(tabName, cleanObj);
  }

  const cols = Object.keys(cleanObj).filter((c) => c !== keyCol);
  if (cols.length === 0) return;

  const setClause = cols.map((c) => `${c} = ?`).join(', ');
  const sql = `UPDATE ${tabName} SET ${setClause} WHERE ${keyCol} = ?`;
  const vals = [...cols.map((c) => cleanObj[c]), keyVal];

  const info = db.prepare(sql).run(...vals);
  if (info.changes === 0) {
    // Row not found, insert instead
    return appendRow(tabName, { ...cleanObj, [keyCol]: keyVal });
  }
  return info;
}

/**
 * Delete a row by primary key or specified column.
 */
async function deleteRow(tabName, keyCol, keyVal) {
  const col = keyCol || PRIMARY_KEYS[tabName] || 'id';
  const sql = `DELETE FROM ${tabName} WHERE ${col} = ?`;
  return db.prepare(sql).run(keyVal);
}

/**
 * Atomically increment sequence for doc_type and return formatted document number.
 */
async function nextNumber(docType) {
  const normalizedType = String(docType).toUpperCase().trim();
  const prefix = PREFIX_MAP[normalizedType] || normalizedType;

  const getAndIncrement = db.transaction(() => {
    const row = db.prepare('SELECT next_no FROM sequences WHERE doc_type = ?').get(normalizedType);
    let currentNo = 1;
    if (row) {
      currentNo = parseInt(row.next_no, 10) || 1;
      db.prepare('UPDATE sequences SET next_no = ? WHERE doc_type = ?').run(currentNo + 1, normalizedType);
    } else {
      db.prepare('INSERT INTO sequences (doc_type, next_no) VALUES (?, ?)').run(normalizedType, 2);
    }
    return currentNo;
  });

  const num = getAndIncrement();
  const paddedNo = String(num).padStart(4, '0');
  return `${prefix}-${paddedNo}`;
}

function invalidateCache() {
  // SQLite queries are direct and fast; no cache invalidation needed.
}

module.exports = {
  isConfigured,
  TAB_SCHEMAS,
  PRIMARY_KEYS,
  readTab,
  getRows,
  appendRow,
  appendRows,
  updateRow,
  deleteRow,
  nextNumber,
  invalidateCache,
};
