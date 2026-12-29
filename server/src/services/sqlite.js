/**
 * sqlite.js — Multi-tenant SQLite Data Adapter for BillDesk.
 *
 * Implements the core data layer contracts:
 *   - getRows, appendRow, appendRows, updateRow, deleteRow, nextNumber
 *   - Automatic conversion between integer paise (in SQLite) and decimal rupees (in JS/API)
 *   - Whitelist validation of tables and columns against TAB_SCHEMAS
 *   - 100% parameterized queries
 *   - Atomic sequence generation via UPDATE ... RETURNING inside transactions
 *   - Tenant database resolution via AsyncLocalStorage (with read-only Guest Mode)
 */

'use strict';

const { AsyncLocalStorage } = require('async_hooks');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { getOrgDb, getDbDir, configureDb } = require('../db/connection');
const { migrateOrgDb } = require('../db/migrate');
const { rupeesToPaise, paiseToRupees, isMoneyColumn } = require('../utils/money');

const tenantStorage = new AsyncLocalStorage();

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
};

const PRIMARY_KEYS = {
  settings: 'key',
  products: 'product_id',
  customers: 'customer_id',
  documents: 'doc_id',
  document_items: 'id',
  stock_movements: 'id',
  sequences: 'doc_type',
};

const NUMERIC_COLUMNS = new Set([
  'price',
  'unit_price',
  'line_total',
  'total',
  'tax_pct',
  'discount_pct',
  'discount_amount',
  'stock_qty',
  'min_stock',
  'qty',
  'qty_change',
  'gst_rate',
  'cgst',
  'sgst',
  'igst',
  'balance_due',
  'next_no',
]);

const PREFIX_MAP = {
  INVOICE: 'INV',
  ESTIMATE: 'EST',
  MEMO: 'MEMO',
};

let guestDbInstance = null;

function getGuestDb() {
  if (guestDbInstance && guestDbInstance.open) {
    return guestDbInstance;
  }
  const dbDir = getDbDir();
  const demoDbPath = path.join(dbDir, 'orgs', 'demo.db');

  if (!fs.existsSync(demoDbPath)) {
    const { seedDemoDb } = require('../../scripts/seed-demo');
    seedDemoDb(demoDbPath);
  }

  const isReadOnly = process.env.NODE_ENV === 'production' || process.env.GUEST_DB_READONLY === 'true';
  guestDbInstance = new Database(demoDbPath, isReadOnly ? { readonly: true } : {});
  configureDb(guestDbInstance);
  if (!isReadOnly) {
    migrateOrgDb(guestDbInstance);
  }
  return guestDbInstance;
}

function resolveDb(overrideDb) {
  if (overrideDb) return overrideDb;
  const store = tenantStorage.getStore();
  if (store && store.db) return store.db;
  if (store && store.isGuest) {
    if (
      process.env.NODE_ENV !== 'production' &&
      store.orgId &&
      store.orgId !== 'default' &&
      store.orgId !== 'guest' &&
      /^[A-Za-z0-9_-]+$/.test(store.orgId)
    ) {
      return getOrgDb(store.orgId);
    }
    return getGuestDb();
  }
  if (store && store.orgId) return getOrgDb(store.orgId);
  if (process.env.DEFAULT_ORG_ID) return getOrgDb(process.env.DEFAULT_ORG_ID);
  return getGuestDb();
}

function runWithTenant(tenant, fn) {
  return tenantStorage.run(tenant, fn);
}

function getCurrentOrgId() {
  const store = tenantStorage.getStore();
  return (store && store.orgId) ? store.orgId : (process.env.DEFAULT_ORG_ID || 'default');
}

function withDb(db, fn) {
  return tenantStorage.run({ db }, fn);
}

function validateTable(tab) {
  if (!tab || typeof tab !== 'string') {
    throw new Error(`Invalid table name: '${tab}'`);
  }
  const cleanTab = tab.toLowerCase().trim();
  if (!TAB_SCHEMAS[cleanTab]) {
    throw new Error(`Unknown table '${cleanTab}'. Allowed tables: ${Object.keys(TAB_SCHEMAS).join(', ')}`);
  }
  return cleanTab;
}

function formatRowForApi(table, row, idx) {
  if (!row) return null;
  const cleanTab = validateTable(table);
  const formatted = {
    _rowIndex: typeof idx === 'number' ? idx + 2 : 2,
  };

  for (const col of TAB_SCHEMAS[cleanTab]) {
    const rawVal = row[col];
    if (isMoneyColumn(cleanTab, col)) {
      formatted[col] = paiseToRupees(rawVal);
    } else if (NUMERIC_COLUMNS.has(col)) {
      formatted[col] = typeof rawVal === 'number' ? rawVal : parseFloat(rawVal) || 0;
    } else {
      formatted[col] = rawVal !== undefined && rawVal !== null ? rawVal : '';
    }
  }

  return formatted;
}

function prepareRowForDb(table, obj) {
  const cleanTab = validateTable(table);
  const allowedCols = new Set(TAB_SCHEMAS[cleanTab]);
  const row = {};

  for (const [key, value] of Object.entries(obj)) {
    if (key === '_rowIndex') continue;
    if (!allowedCols.has(key)) continue;

    if (isMoneyColumn(cleanTab, key)) {
      row[key] = rupeesToPaise(value);
    } else if (NUMERIC_COLUMNS.has(key)) {
      row[key] = value !== undefined && value !== null && value !== '' ? Number(value) : 0;
    } else {
      row[key] = value !== undefined && value !== null ? String(value) : '';
    }
  }

  return row;
}

/**
 * Reads all rows from a table, converting paise to rupees.
 * @param {string} tab Table name
 * @param {boolean|Object} [options] forceFresh boolean or options object with { db }
 * @returns {Promise<Array<Object>>}
 */
async function getRows(tab, options) {
  const cleanTab = validateTable(tab);
  const db = resolveDb(options && typeof options === 'object' ? options.db : null);

  const stmt = db.prepare(`SELECT * FROM ${cleanTab}`);
  const rows = stmt.all();
  return rows.map((r, i) => formatRowForApi(cleanTab, r, i));
}

/**
 * Appends a row object to a table.
 * Converts rupees to paise before writing.
 * @param {string} tab Table name
 * @param {Object} obj Data object
 * @param {Object} [options] Optional options with { db }
 * @returns {Promise<Object>}
 */
async function appendRow(tab, obj, options) {
  if (!obj) return null;
  const cleanTab = validateTable(tab);
  const db = resolveDb(options && options.db);

  const dbRow = prepareRowForDb(cleanTab, obj);
  const cols = Object.keys(dbRow);
  if (cols.length === 0) return null;

  const placeholders = cols.map(() => '?').join(', ');
  const sql = `INSERT OR REPLACE INTO ${cleanTab} (${cols.join(', ')}) VALUES (${placeholders})`;
  const vals = cols.map((c) => dbRow[c]);

  db.prepare(sql).run(...vals);
  return formatRowForApi(cleanTab, dbRow);
}

/**
 * Appends multiple rows inside a single transaction.
 * @param {string} tab Table name
 * @param {Array<Object>} objects Data objects
 * @param {Object} [options] Optional options with { db }
 */
async function appendRows(tab, objects, options) {
  if (!objects || objects.length === 0) return;
  const cleanTab = validateTable(tab);
  const db = resolveDb(options && options.db);

  const insertTx = db.transaction((rows) => {
    for (const obj of rows) {
      const dbRow = prepareRowForDb(cleanTab, obj);
      const cols = Object.keys(dbRow);
      if (cols.length === 0) continue;

      const placeholders = cols.map(() => '?').join(', ');
      const sql = `INSERT OR REPLACE INTO ${cleanTab} (${cols.join(', ')}) VALUES (${placeholders})`;
      const vals = cols.map((c) => dbRow[c]);
      db.prepare(sql).run(...vals);
    }
  });

  insertTx(objects);
}

/**
 * Appends or upserts multiple table batches inside a single SQLite transaction.
 * @param {Array<{ tab: string, rows: Array<Object> }>} batches Table batches
 * @param {Object} [options] Optional options with { db }
 */
async function appendRowsBatch(batches, options) {
  if (!Array.isArray(batches) || batches.length === 0) return;
  const db = resolveDb(options && options.db);

  const batchTx = db.transaction((items) => {
    for (const { tab, rows } of items) {
      if (!rows || rows.length === 0) continue;
      const cleanTab = validateTable(tab);
      const pk = PRIMARY_KEYS[cleanTab];

      for (const obj of rows) {
        const dbRow = prepareRowForDb(cleanTab, obj);
        const cols = Object.keys(dbRow);
        if (cols.length === 0) continue;

        const placeholders = cols.map(() => '?').join(', ');
        const updateCols = cols.filter((c) => c !== pk);
        const sql =
          pk && updateCols.length > 0
            ? `INSERT INTO ${cleanTab} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${pk}) DO UPDATE SET ${updateCols.map((c) => `${c} = excluded.${c}`).join(', ')}`
            : `INSERT OR REPLACE INTO ${cleanTab} (${cols.join(', ')}) VALUES (${placeholders})`;
        const vals = cols.map((c) => dbRow[c]);
        db.prepare(sql).run(...vals);
      }
    }
  });

  batchTx(batches);
}

/**
 * Updates a row where keyColumn equals keyValue, or merges updates using primary key.
 * @param {string} tab Table name
 * @param {string|number} arg2 Key column name or rowIndex
 * @param {any} arg3 Key value or updates object
 * @param {Object} [arg4] Updates object (when 4 arguments passed)
 * @param {Object} [options] Optional options with { db }
 */
async function updateRow(tab, arg2, arg3, arg4, options) {
  const cleanTab = validateTable(tab);
  const db = resolveDb(options && options.db);

  let keyCol;
  let keyVal;
  let updates;

  if (arg4 !== undefined) {
    // updateRow(tab, keyCol, keyVal, updates)
    keyCol = arg2;
    keyVal = arg3;
    updates = arg4;
  } else {
    // updateRow(tab, rowIndex, updates)
    const rowIndex = arg2;
    updates = arg3;
    keyCol = PRIMARY_KEYS[cleanTab] || 'id';

    if (updates && updates[keyCol] !== undefined) {
      keyVal = updates[keyCol];
    } else {
      const rows = await getRows(cleanTab, { db });
      const match = rows.find((r) => r._rowIndex === rowIndex);
      if (match && match[keyCol] !== undefined) {
        keyVal = match[keyCol];
      }
    }
  }

  if (!keyCol || keyVal === undefined) {
    return appendRow(cleanTab, updates, { db });
  }

  // Fetch existing row to merge partial updates
  const existingRaw = db.prepare(`SELECT * FROM ${cleanTab} WHERE ${keyCol} = ?`).get(keyVal);
  if (!existingRaw) {
    // If not found, insert
    return appendRow(cleanTab, { ...updates, [keyCol]: keyVal }, { db });
  }

  const existingApi = formatRowForApi(cleanTab, existingRaw);
  const merged = { ...existingApi, ...updates };
  const dbRow = prepareRowForDb(cleanTab, merged);

  const updateCols = Object.keys(dbRow).filter((c) => c !== keyCol);
  if (updateCols.length > 0) {
    const setClause = updateCols.map((c) => `${c} = ?`).join(', ');
    const sql = `UPDATE ${cleanTab} SET ${setClause} WHERE ${keyCol} = ?`;
    const vals = [...updateCols.map((c) => dbRow[c]), keyVal];
    db.prepare(sql).run(...vals);
  }

  return formatRowForApi(cleanTab, dbRow);
}

/**
 * Deletes a row where keyColumn equals keyValue.
 * @param {string} tab Table name
 * @param {string} keyColumn Column to match
 * @param {any} keyValue Value to delete
 * @param {Object} [options] Optional options with { db }
 */
async function deleteRow(tab, keyColumn, keyValue, options) {
  const cleanTab = validateTable(tab);
  const db = resolveDb(options && options.db);

  const col = keyColumn || PRIMARY_KEYS[cleanTab] || 'id';
  const allowedCols = new Set(TAB_SCHEMAS[cleanTab]);
  if (!allowedCols.has(col)) {
    throw new Error(`Invalid column '${col}' for table '${cleanTab}'`);
  }

  const sql = `DELETE FROM ${cleanTab} WHERE ${col} = ?`;
  const info = db.prepare(sql).run(keyValue);
  return { success: true, deleted: info.changes > 0 };
}

/**
 * Atomically generates next sequential document number using UPDATE ... RETURNING inside a transaction.
 * @param {string} docType Document type (INVOICE, ESTIMATE, MEMO)
 * @param {Object} [options] Optional options with { db }
 * @returns {Promise<string>}
 */
async function nextNumber(docType, options) {
  const normalizedType = String(docType || 'INVOICE').toUpperCase().trim();
  const prefix = PREFIX_MAP[normalizedType] || normalizedType;
  const db = resolveDb(options && options.db);

  const getNextTx = db.transaction(() => {
    const updateStmt = db.prepare(
      'UPDATE sequences SET next_no = next_no + 1 WHERE doc_type = ? RETURNING next_no - 1 AS assigned_no'
    );
    const updated = updateStmt.get(normalizedType);
    if (updated && updated.assigned_no !== undefined) {
      return updated.assigned_no;
    }

    db.prepare('INSERT INTO sequences (doc_type, next_no) VALUES (?, 2)').run(normalizedType);
    return 1;
  });

  const assignedNo = getNextTx();
  const paddedNo = String(assignedNo).padStart(4, '0');
  return `${prefix}-${paddedNo}`;
}

function invalidateCache() {
  // No-op for interface compliance
}

module.exports = {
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
  withDb,
  runWithTenant,
  getCurrentOrgId,
  resolveDb,
  validateTable,
};
