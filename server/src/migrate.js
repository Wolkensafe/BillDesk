/**
 * migrate.js — Apply SQLite schema and optionally seed demo data.
 *
 * Usage:
 *   node server/src/migrate.js            # apply schema only
 *   node server/src/migrate.js --seed     # apply schema + insert demo seed data
 */

'use strict';

const path = require('path');
const fs   = require('fs');
const db   = require('./db');

// ── 1. Apply Schema ───────────────────────────────────────────────────────────
const schemaPath = path.join(__dirname, 'schema.sql');
const schema = fs.readFileSync(schemaPath, 'utf8');
db.exec(schema);
console.log('✅ SQLite schema applied (all 8 tables).');

// ── 2. Optional Seed ─────────────────────────────────────────────────────────
if (!process.argv.includes('--seed')) {
  console.log('ℹ️  Run with --seed to insert demo data.');
  process.exit(0);
}

const { INITIAL_DATA } = require('./services/mockData');

// Helper: build a dynamic INSERT OR IGNORE statement
function buildInsert(table, obj) {
  const cols = Object.keys(obj).filter(k => k !== '_rowIndex');
  const placeholders = cols.map(() => '?').join(', ');
  const sql = `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`;
  const vals = cols.map(c => obj[c]);
  return { sql, vals };
}

const insertTable = (tableName, rows) => {
  if (!rows || rows.length === 0) return;
  const insert = db.transaction((items) => {
    for (const row of items) {
      const { sql, vals } = buildInsert(tableName, row);
      db.prepare(sql).run(...vals);
    }
  });
  insert(rows);
  console.log(`  ↳ Seeded ${rows.length} rows into '${tableName}'`);
};

console.log('\n📦 Seeding demo data...');
insertTable('settings',    INITIAL_DATA.settings);
insertTable('products',    INITIAL_DATA.products);
insertTable('customers',   INITIAL_DATA.customers);
insertTable('sequences',   INITIAL_DATA.sequences || [
  { doc_type: 'INVOICE',  next_no: 1 },
  { doc_type: 'ESTIMATE', next_no: 1 },
  { doc_type: 'MEMO',     next_no: 1 },
]);

// Documents and items (skip _rowIndex)
const cleanDoc = (d) => {
  const { _rowIndex, ...rest } = d;
  return rest;
};

const docs = (INITIAL_DATA.documents || []).map(cleanDoc);
insertTable('documents', docs);

const items = (INITIAL_DATA.document_items || []).map(cleanDoc);
insertTable('document_items', items);

const movements = (INITIAL_DATA.stock_movements || []).map(cleanDoc);
insertTable('stock_movements', movements);

console.log('\n✅ Seed complete. BillDesk demo data is ready.');
process.exit(0);
