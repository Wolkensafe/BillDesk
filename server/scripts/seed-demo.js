/**
 * seed-demo.js — Builds and seeds the demo organization SQLite database (demo.db).
 *
 * Used for Guest Mode: guest requests open demo.db in read-only mode so
 * visitors can browse existing data but cannot perform unauthorized writes.
 *
 * Usage:
 *   node server/scripts/seed-demo.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { configureDb, getDbDir } = require('../src/db/connection');
const { migrateOrgDb } = require('../src/db/migrate');
const INITIAL_DATA = {
  settings: [],
  products: [],
  customers: [],
  documents: [],
  document_items: [],
  stock_movements: [],
};
const { rupeesToPaise } = require('../src/utils/money');

function seedDemoDb(targetDbPath) {
  const dbDir = getDbDir();
  const orgsDir = path.join(dbDir, 'orgs');
  if (!fs.existsSync(orgsDir)) {
    fs.mkdirSync(orgsDir, { recursive: true });
  }

  const finalPath = targetDbPath || path.join(orgsDir, 'demo.db');

  // If already exists and open, remove old demo file for clean re-seed if called as script
  if (fs.existsSync(finalPath)) {
    try {
      fs.unlinkSync(finalPath);
    } catch (e) {}
  }

  const db = new Database(finalPath);
  configureDb(db);

  // Apply STRICT tables migration
  migrateOrgDb(db);

  console.log(`[Seed Demo] Building demo database at: ${finalPath}`);

  const seedTx = db.transaction(() => {
    // 1. Settings
    const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    for (const s of INITIAL_DATA.settings || []) {
      insertSetting.run(s.key, s.value || '');
    }

    // 2. Products (convert price in rupees -> integer paise)
    const insertProduct = db.prepare(`
      INSERT OR REPLACE INTO products (product_id, name, unit, price, stock_qty, min_stock, description, hsn_code, gst_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of INITIAL_DATA.products || []) {
      insertProduct.run(
        p.product_id,
        p.name,
        p.unit || 'pcs',
        rupeesToPaise(p.price),
        parseFloat(p.stock_qty) || 0,
        parseFloat(p.min_stock) || 0,
        p.description || '',
        p.hsn_code || '',
        parseFloat(p.gst_rate) || 0
      );
    }

    // 3. Customers
    const insertCustomer = db.prepare(`
      INSERT OR REPLACE INTO customers (customer_id, name, phone, email, address, gstin, billing_address, shipping_address, state)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of INITIAL_DATA.customers || []) {
      insertCustomer.run(
        c.customer_id,
        c.name,
        c.phone || '',
        c.email || '',
        c.address || '',
        c.gstin || '',
        c.billing_address || c.address || '',
        c.shipping_address || c.address || '',
        c.state || ''
      );
    }

    // 4. Documents (convert total, cgst, sgst, igst, balance_due -> integer paise)
    const insertDoc = db.prepare(`
      INSERT OR REPLACE INTO documents (
        doc_id, doc_no, doc_type, customer_name, doc_date, tax_pct, discount_pct, status, total,
        customer_id, customer_gstin, billing_address, shipping_address, place_of_supply,
        terms, due_date, tax_type, cgst, sgst, igst, balance_due
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of INITIAL_DATA.documents || []) {
      insertDoc.run(
        d.doc_id,
        d.doc_no,
        d.doc_type,
        d.customer_name,
        d.doc_date,
        parseFloat(d.tax_pct) || 0,
        parseFloat(d.discount_pct) || 0,
        ['PENDING', 'PAID', 'CANCELLED', 'CONVERTED'].includes(d.status) ? d.status : 'PENDING',
        rupeesToPaise(d.total),
        d.customer_id || '',
        d.customer_gstin || '',
        d.billing_address || '',
        d.shipping_address || '',
        d.place_of_supply || '',
        d.terms || '',
        d.due_date || '',
        ['INTRA_STATE', 'INTER_STATE'].includes(d.tax_type) ? d.tax_type : 'INTRA_STATE',
        rupeesToPaise(d.cgst),
        rupeesToPaise(d.sgst),
        rupeesToPaise(d.igst),
        rupeesToPaise(d.balance_due)
      );
    }

    // 5. Document Items (convert unit_price, line_total -> integer paise)
    const insertItem = db.prepare(`
      INSERT OR REPLACE INTO document_items (id, doc_id, product_id, product_name, qty, unit_price, line_total, description, hsn_code, gst_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of INITIAL_DATA.document_items || []) {
      insertItem.run(
        item.id,
        item.doc_id,
        item.product_id || '',
        item.product_name || '',
        parseFloat(item.qty) || 0,
        rupeesToPaise(item.unit_price),
        rupeesToPaise(item.line_total),
        item.description || '',
        item.hsn_code || '',
        parseFloat(item.gst_rate) || 0
      );
    }

    // 6. Stock Movements
    const insertMovement = db.prepare(`
      INSERT OR REPLACE INTO stock_movements (id, product_id, doc_id, qty_change, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const m of INITIAL_DATA.stock_movements || []) {
      insertMovement.run(
        m.id,
        m.product_id,
        m.doc_id || '',
        parseFloat(m.qty_change) || 0,
        m.reason || '',
        m.created_at || new Date().toISOString()
      );
    }

    // 7. Sequences
    const insertSeq = db.prepare('INSERT OR REPLACE INTO sequences (doc_type, next_no) VALUES (?, ?)');
    insertSeq.run('INVOICE', 2);
    insertSeq.run('ESTIMATE', 2);
    insertSeq.run('MEMO', 2);
  });

  seedTx();
  db.close();
  console.log('✅ Demo database seeded successfully.');
  return finalPath;
}

if (require.main === module) {
  seedDemoDb();
}

module.exports = {
  seedDemoDb,
};
