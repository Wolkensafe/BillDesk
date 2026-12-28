/**
 * phase2-batches.test.js
 * Tests Phase 2 deliverables:
 *   - Flag OFF blocks all batch endpoints/services (403)
 *   - Suppliers CRUD
 *   - Purchase batch creation + stock_qty increment + stock_movements log
 *   - Idempotency key prevents duplicate purchase/opening batch processing
 *   - Opening batch creates batch without altering existing products.stock_qty, rejects excess
 *   - Price change % = (new - prev) / prev * 100, and null / N/A when no prior cost
 */

'use strict';

const assert = require('assert');
const sqlite = require('../src/services/sqlite');
const batchService = require('../src/services/batchService');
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
  console.log('🧪 PHASE 2: SUPPLIERS, BATCHES, OPENING & PRICE TRACKING');
  console.log('======================================================\n');

  await test('Flag OFF disables batch service calls cleanly', async () => {
    const { db, cleanup } = createTempOrgDb('phase2_flag_off');
    try {
      await sqlite.withDb(db, async () => {
        const status = await batchService.getBatchStatus();
        assert.strictEqual(status.enabled, false);
        await assert.rejects(() => batchService.listBatches(), /disabled/i);
        await assert.rejects(
          () => batchService.createPurchaseBatch({ product_id: 'P1', received_qty: 5, unit_cost: 100, mrp: 150 }),
          /disabled/i
        );
      });
    } finally {
      cleanup();
    }
  });

  await test('Purchase batch increments stock, tracks price change % (N/A on first), and enforces idempotency', async () => {
    const { db, cleanup } = createTempOrgDb('phase2_purchase');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('PRD-1', 'Widget', 15000, 0, 18)").run();

      await sqlite.withDb(db, async () => {
        const sup = await batchService.createSupplier({ name: 'Acme Traders', gstin: '07AAAAA0000A1Z5' });
        assert(sup.id);

        // First purchase: price_change_pct should be null (N/A)
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'PRD-1',
          supplier_id: sup.id,
          batch_no: 'B-001',
          purchase_date: '2026-12-01',
          received_qty: '10',
          unit_cost: '100.0000',
          mrp: '150.00',
          gst_rate: '18',
          idempotency_key: 'idem-p1',
        });
        assert.strictEqual(b1.price_change_pct, null);
        assert.strictEqual(b1.stock_qty, 10);

        // Retried request with same idempotency_key does NOT double-credit stock
        const b1Retry = await batchService.createPurchaseBatch({
          product_id: 'PRD-1',
          supplier_id: sup.id,
          batch_no: 'B-001',
          purchase_date: '2026-12-01',
          received_qty: '10',
          unit_cost: '100.0000',
          mrp: '150.00',
          gst_rate: '18',
          idempotency_key: 'idem-p1',
        });
        assert.strictEqual(b1Retry.id, b1.id);
        const prodAfterRetry = db.prepare("SELECT stock_qty FROM products WHERE product_id = 'PRD-1'").get();
        assert.strictEqual(prodAfterRetry.stock_qty, 10);

        // Second purchase at 125.00 (+25% change)
        const b2 = await batchService.createPurchaseBatch({
          product_id: 'PRD-1',
          supplier_id: sup.id,
          batch_no: 'B-002',
          purchase_date: '2026-12-10',
          received_qty: '5',
          unit_cost: '125.0000',
          mrp: '160.00',
          gst_rate: '18',
          idempotency_key: 'idem-p2',
        });
        assert.strictEqual(b2.price_change_pct, '25.00');
        assert.strictEqual(b2.stock_qty, 15);

        const changes = await batchService.getPriceChanges({ product_id: 'PRD-1' });
        assert.strictEqual(changes.length, 2);
        assert.strictEqual(changes[0].price_change_display, '+25.00%');
        assert.strictEqual(changes[1].price_change_display, 'N/A');
      });
    } finally {
      cleanup();
    }
  });

  await test('Opening batch attaches to existing stock without changing stock_qty and rejects exceeding unbatched stock', async () => {
    const { db, cleanup } = createTempOrgDb('phase2_opening');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('PRD-2', 'Bolt', 5000, 20, 12)").run();

      await sqlite.withDb(db, async () => {
        const op1 = await batchService.createOpeningBatch({
          product_id: 'PRD-2',
          batch_no: 'OPEN-1',
          purchase_date: '2026-11-01',
          qty: '12',
          unit_cost: '30.0000',
          mrp: '50.00',
          gst_rate: '12',
          idempotency_key: 'idem-op1',
        });
        assert.strictEqual(op1.is_opening, true);
        assert.strictEqual(op1.stock_qty_unchanged, 20);

        const prod = db.prepare("SELECT stock_qty FROM products WHERE product_id = 'PRD-2'").get();
        assert.strictEqual(prod.stock_qty, 20, 'Opening batch must not change current stock_qty');

        // Remaining unbatched stock is 8; attempting 9 must fail
        await assert.rejects(
          () =>
            batchService.createOpeningBatch({
              product_id: 'PRD-2',
              qty: '9',
              unit_cost: '32.00',
              mrp: '50.00',
            }),
          /exceeds unbatched stock/i
        );
      });
    } finally {
      cleanup();
    }
  });
}

run();
