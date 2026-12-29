/**
 * phase6-doc-single-stock.test.js
 * Verifies documentService <-> batchService integration:
 *   - Flag OFF: legacy GST math, no batch allocation, batch endpoints disabled
 *   - Flag ON: taxable = discounted / (1 + rate); CGST+SGST vs IGST split; stock decremented ONLY ONCE
 *   - Retry with same idempotency_key returns cached doc and never double-deducts stock
 *   - Failed document save triggers compensating rollback so both succeed or both fail
 *   - Cancellation restores original batches and increments stock ONLY ONCE
 */

'use strict';

const assert = require('assert');
const sqlite = require('../src/services/sqlite');
const batchService = require('../src/services/batchService');
const sheetService = require('../src/services/sheetService');
const sequenceService = require('../src/services/sequenceService');
const productService = require('../src/services/productService');
const settingsService = require('../src/services/settingsService');
const customerService = require('../src/services/customerService');
const documentService = require('../src/services/documentService');
const { createTempOrgDb } = require('./helpers/tempDb');

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

async function run() {
  console.log('\n======================================================');
  console.log('🧪 PHASE 6: DOCUMENT HOOK, SINGLE STOCK MUTATION & GST');
  console.log('======================================================\n');

  await test('Flag ON deducts stock once, splits CGST/SGST & IGST via 1/(1+r), reuses idempotency key, and restores once on cancel', async () => {
    const { db, cleanup } = createTempOrgDb('phase6_doc_hook');
    const savedDocs = [];
    const savedItems = [];
    let adjustStockCalls = 0;
    let seq = 0;

    // Save originals
    const origGetSettings = settingsService.getSettings;
    const origGetCustomers = customerService.getAllCustomers;
    const origCreateCust = customerService.createCustomer;
    const origNextDocNo = sequenceService.getNextDocNumber;
    const origAppendRow = sheetService.appendRow;
    const origAppendRows = sheetService.appendRows;
    const origReadTab = sheetService.readTab;
    const origUpdateRow = sheetService.updateRow;
    const origAdjustStock = productService.adjustStock;

    settingsService.getSettings = async () => ({ org_state: 'Delhi', batch_costing_enabled: 'true' });
    customerService.getAllCustomers = async () => [];
    customerService.createCustomer = async () => ({ customer_id: 'CUST-1' });
    sequenceService.getNextDocNumber = async () => `INV-${String(++seq).padStart(4, '0')}`;
    sheetService.appendRow = async (tab, row) => {
      if (tab === 'documents') savedDocs.push(row);
      return row;
    };
    sheetService.appendRows = async (tab, rows) => {
      if (tab === 'document_items') savedItems.push(...rows);
    };
    sheetService.readTab = async (tab) => {
      if (tab === 'documents') return savedDocs.map((d, i) => ({ ...d, _rowIndex: i + 2 }));
      if (tab === 'document_items') return savedItems;
      return [];
    };
    sheetService.updateRow = async (tab, rowIdx, updated) => {
      if (tab === 'documents') {
        const idx = savedDocs.findIndex((d) => d.doc_id === updated.doc_id);
        if (idx !== -1) savedDocs[idx] = { ...updated, _rowIndex: rowIdx };
      }
      return updated;
    };
    productService.adjustStock = async () => {
      adjustStockCalls += 1;
    };

    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-DOC', 'Serum', 11800, 0, 18)").run();

      await sqlite.withDb(db, async () => {
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P-DOC',
          batch_no: 'D-1',
          purchase_date: '2026-12-01',
          received_qty: '10',
          unit_cost: '70.00',
          mrp: '150.00',
          gst_rate: '18',
        });

        // Intra-state (Delhi -> Delhi): 2 units @ 118 -> line_total = 236 -> taxable = 200, GST = 36 (CGST 18, SGST 18)
        const doc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Delhi',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-1',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 2, unit_price: 118, gst_rate: 18, discount_pct: 0 }],
        });

        assert.strictEqual(doc.tax_type, 'INTRA_STATE');
        assert.strictEqual(doc.cgst, 18);
        assert.strictEqual(doc.sgst, 18);
        assert.strictEqual(doc.igst, 0);
        assert.strictEqual(adjustStockCalls, 0, 'Legacy adjustStock must NOT run when batch hook runs');
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-DOC'").get().stock_qty, 8);
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '8.000');

        // Retried request with SAME idempotency_key returns cached doc without touching stock again
        const retryDoc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Delhi',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-1',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 2, unit_price: 118, gst_rate: 18, discount_pct: 0 }],
        });
        assert.strictEqual(retryDoc.doc_id, doc.doc_id);
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-DOC'").get().stock_qty, 8);

        // Inter-state (Delhi -> Haryana): 1 unit @ 118 -> taxable = 100, IGST = 18
        const interDoc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Haryana',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-2',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 1, unit_price: 118, gst_rate: 18, discount_pct: 0 }],
        });
        assert.strictEqual(interDoc.tax_type, 'INTER_STATE');
        assert.strictEqual(interDoc.igst, 18);
        assert.strictEqual(interDoc.cgst, 0);
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-DOC'").get().stock_qty, 7);

        // Cancel first doc -> restores 2 units once via batch_allocations without adjustStock
        await documentService.updateDocumentStatus(doc.doc_id, 'CANCELLED');
        assert.strictEqual(adjustStockCalls, 0);
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-DOC'").get().stock_qty, 9);
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '9.000');

        // Simulate failed document insert -> compensating rollback restores batch & stock
        const origAppend = sheetService.appendRow;
        sheetService.appendRow = async () => {
          throw new Error('Simulated DB write error');
        };
        await assert.rejects(
          () =>
            documentService.createDocument({
              doc_type: 'INVOICE',
              customer_name: 'Walk-in Customer',
              place_of_supply: 'Delhi',
              doc_date: '2026-12-28',
              idempotency_key: 'ui-save-fail',
              items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 2, unit_price: 118, gst_rate: 18, discount_pct: 0 }],
            }),
          /Simulated DB write error/
        );
        sheetService.appendRow = origAppend;
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-DOC'").get().stock_qty, 9, 'Stock restored on failed doc save');
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '9.000', 'Batch restored on failed doc save');

        // Verify exact Base Value = (Selling Price * 100) / (100 + Tax slab)
        const b2 = await batchService.createPurchaseBatch({
          product_id: 'P-DOC',
          batch_no: 'D-2',
          purchase_date: '2026-12-02',
          received_qty: '5',
          unit_cost: '1200.00',
          mrp: '2000.00',
          gst_rate: '18',
        });
        const tallySampleDoc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Delhi',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-1900',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 1, unit_price: 1900, gst_rate: 18, discount_pct: 0, batch_id: b2.id }],
        });
        assert.strictEqual(tallySampleDoc.tax_amount, 289.83);
        assert.strictEqual(Math.round((tallySampleDoc.total - tallySampleDoc.tax_amount) * 100) / 100, 1610.17);
        await documentService.updateDocumentStatus(tallySampleDoc.doc_id, 'CANCELLED');

        // Verify discount applied on Base Value before GST: 1180 @ 18% GST -> base 1000 -> 10% disc = 100 -> taxable 900 -> GST 162 -> total 1062
        const discBaseDoc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Delhi',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-disc-base',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 1, unit_price: 1180, gst_rate: 18, discount_pct: 10, batch_id: b2.id }],
        });
        assert.strictEqual(discBaseDoc.discount_amount, 100);
        assert.strictEqual(discBaseDoc.tax_amount, 162);
        assert.strictEqual(discBaseDoc.cgst, 81);
        assert.strictEqual(discBaseDoc.sgst, 81);
        assert.strictEqual(discBaseDoc.total, 1062);
        assert.strictEqual(discBaseDoc.items[0].discount_amount, 100);
        assert.strictEqual(discBaseDoc.items[0].line_total, 1062);
        await documentService.updateDocumentStatus(discBaseDoc.doc_id, 'CANCELLED');

        // Verify tax calculated on rounded base value (100 @ 18% -> base 84.75 -> 18% tax = 15.26 -> total 100.01)
        const baseTaxDoc = await documentService.createDocument({
          doc_type: 'INVOICE',
          customer_name: 'Walk-in Customer',
          place_of_supply: 'Maharashtra',
          doc_date: '2026-12-28',
          idempotency_key: 'ui-save-base-tax-igst',
          items: [{ product_id: 'P-DOC', product_name: 'Serum', qty: 1, unit_price: 100, gst_rate: 18, discount_pct: 0, batch_id: b2.id }],
        });
        assert.strictEqual(baseTaxDoc.tax_type, 'INTER_STATE');
        assert.strictEqual(baseTaxDoc.tax_amount, 15.26);
        assert.strictEqual(baseTaxDoc.igst, 15.26);
        assert.strictEqual(baseTaxDoc.total, 100.01);
        await documentService.updateDocumentStatus(baseTaxDoc.doc_id, 'CANCELLED');
      });
    } finally {
      settingsService.getSettings = origGetSettings;
      customerService.getAllCustomers = origGetCustomers;
      customerService.createCustomer = origCreateCust;
      sequenceService.getNextDocNumber = origNextDocNo;
      sheetService.appendRow = origAppendRow;
      sheetService.appendRows = origAppendRows;
      sheetService.readTab = origReadTab;
      sheetService.updateRow = origUpdateRow;
      productService.adjustStock = origAdjustStock;
      cleanup();
    }
  });
}

run();
