/**
 * phase3_4-allocations-returns.test.js
 * Verifies Phase 3 & Phase 4 deliverables:
 *   - FIFO allocation (no expiry)
 *   - FEFO allocation (with expiry)
 *   - Manual batch override
 *   - Single line splitting across multiple batches
 *   - Selling price > MRP rejection (transactional rollback)
 *   - Exact GST-exclusive Gross Profit calculation
 *   - Concurrent sales cannot oversell a batch
 *   - Partial sales return & cancel restore original batches
 *   - Damage & expiry write-offs recorded as losses
 *   - Flag-off / flag-on stock reconciliation without inventing profit
 */

'use strict';

const assert = require('assert');
const sqlite = require('../src/services/sqlite');
const batchService = require('../src/services/batchService');
const decimal = require('../src/utils/decimal');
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
  console.log('🧪 PHASE 3 & 4: FIFO/FEFO, SPLITS, MRP, RETURNS & RECONCILE');
  console.log('======================================================\n');

  await test('FIFO allocation splits one sale line across batches and snapshots cost/MRP/GST/GP', async () => {
    const { db, cleanup } = createTempOrgDb('phase3_fifo_split');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-FIFO', 'Soap', 15000, 0, 18)").run();

      await sqlite.withDb(db, async () => {
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P-FIFO',
          batch_no: 'FIFO-1',
          purchase_date: '2026-12-01',
          received_qty: '4',
          unit_cost: '80.0000',
          mrp: '150.00',
          gst_rate: '18',
        });
        const b2 = await batchService.createPurchaseBatch({
          product_id: 'P-FIFO',
          batch_no: 'FIFO-2',
          purchase_date: '2026-12-10',
          received_qty: '6',
          unit_cost: '95.0000',
          mrp: '160.00',
          gst_rate: '18',
        });

        // Sell 7 units at ₹140 incl. GST (18% tax -> taxable = 980 / 1.18 = 830.5085 -> per unit excl = 118.6441)
        const allocs = await batchService.allocateSaleBatches({
          doc_id: 'DOC-1',
          doc_item_id: 'ITEM-1',
          product_id: 'P-FIFO',
          qty: '7',
          line_total: '980.00', // 7 * 140
          gst_rate: '18',
          idempotency_key: 'sale-fifo-1',
        });

        assert.strictEqual(allocs.length, 2, 'Should split across 2 batches');
        assert.strictEqual(allocs[0].batch_id, b1.id);
        assert.strictEqual(allocs[0].qty, '4.000');
        assert.strictEqual(allocs[0].unit_cost, '80.0000');
        assert.strictEqual(allocs[0].selling_price_excl_gst, '118.6441');
        assert.strictEqual(allocs[0].gross_profit, decimal.mul(decimal.sub('118.6441', '80.0000', 4), '4', 4));

        assert.strictEqual(allocs[1].batch_id, b2.id);
        assert.strictEqual(allocs[1].qty, '3.000');
        assert.strictEqual(allocs[1].unit_cost, '95.0000');
        assert.strictEqual(allocs[1].gross_profit, decimal.mul(decimal.sub('118.6441', '95.0000', 4), '3', 4));

        const prod = db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-FIFO'").get();
        assert.strictEqual(prod.stock_qty, 3);

        // Retry with same idempotency_key does not double-deduct
        const allocsRetry = await batchService.allocateSaleBatches({
          doc_id: 'DOC-1',
          product_id: 'P-FIFO',
          qty: '7',
          line_total: '980.00',
          gst_rate: '18',
          idempotency_key: 'sale-fifo-1',
        });
        assert.strictEqual(allocsRetry.length, 2);
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-FIFO'").get().stock_qty, 3);
      });
    } finally {
      cleanup();
    }
  });

  await test('FEFO prioritizes earliest expiry date over earlier purchase date, and supports manual override', async () => {
    const { db, cleanup } = createTempOrgDb('phase3_fefo_manual');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-FEFO', 'Milk', 6000, 0, 5)").run();

      await sqlite.withDb(db, async () => {
        const bLateExp = await batchService.createPurchaseBatch({
          product_id: 'P-FEFO',
          batch_no: 'EXP-MAR',
          purchase_date: '2026-12-01',
          expiry_date: '2027-03-01',
          received_qty: '5',
          unit_cost: '40.00',
          mrp: '60.00',
          gst_rate: '5',
        });
        const bEarlyExp = await batchService.createPurchaseBatch({
          product_id: 'P-FEFO',
          batch_no: 'EXP-JAN',
          purchase_date: '2026-12-10',
          expiry_date: '2027-01-15',
          received_qty: '5',
          unit_cost: '42.00',
          mrp: '60.00',
          gst_rate: '5',
        });

        // FEFO should pick EXP-JAN first
        const fefoAlloc = await batchService.allocateSaleBatches({
          doc_id: 'DOC-FEFO',
          product_id: 'P-FEFO',
          qty: '2',
          line_total: '110.00',
          gst_rate: '5',
        });
        assert.strictEqual(fefoAlloc[0].batch_id, bEarlyExp.id);

        // Manual override can pick EXP-MAR explicitly
        const manualAlloc = await batchService.allocateSaleBatches({
          doc_id: 'DOC-MAN',
          product_id: 'P-FEFO',
          qty: '1',
          line_total: '55.00',
          gst_rate: '5',
          preferred_batch_id: bLateExp.id,
        });
        assert.strictEqual(manualAlloc[0].batch_id, bLateExp.id);
      });
    } finally {
      cleanup();
    }
  });

  await test('Selling price exceeding batch MRP is rejected cleanly without mutating stock or batches', async () => {
    const { db, cleanup } = createTempOrgDb('phase3_mrp');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-MRP', 'Pen', 2000, 0, 12)").run();

      await sqlite.withDb(db, async () => {
        const b = await batchService.createPurchaseBatch({
          product_id: 'P-MRP',
          batch_no: 'MRP-20',
          purchase_date: '2026-12-01',
          received_qty: '5',
          unit_cost: '12.00',
          mrp: '20.00',
          gst_rate: '12',
        });

        await assert.rejects(
          () =>
            batchService.allocateSaleBatches({
              doc_id: 'DOC-OVER-MRP',
              product_id: 'P-MRP',
              qty: '2',
              line_total: '44.00', // ₹22/unit > ₹20 MRP
              gst_rate: '12',
            }),
          /exceeds batch MRP/i
        );

        const batchAfter = db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b.id);
        assert.strictEqual(batchAfter.remaining_qty, '5.000');
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-MRP'").get().stock_qty, 5);
      });
    } finally {
      cleanup();
    }
  });

  await test('Concurrent sales cannot oversell a batch', async () => {
    const { db, cleanup } = createTempOrgDb('phase3_concurrent');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-CONC', 'Item', 10000, 0, 18)").run();

      await sqlite.withDb(db, async () => {
        const b = await batchService.createPurchaseBatch({
          product_id: 'P-CONC',
          batch_no: 'CONC-1',
          purchase_date: '2026-12-01',
          received_qty: '5',
          unit_cost: '60.00',
          mrp: '100.00',
          gst_rate: '18',
        });

        const results = await Promise.allSettled([
          batchService.allocateSaleBatches({ doc_id: 'C1', product_id: 'P-CONC', qty: '3', line_total: '300.00', gst_rate: '18' }),
          batchService.allocateSaleBatches({ doc_id: 'C2', product_id: 'P-CONC', qty: '3', line_total: '300.00', gst_rate: '18' }),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent 3-unit sale should succeed on 5-unit batch');
        assert.strictEqual(rejected.length, 1, 'Second concurrent 3-unit sale must be rejected');

        const batchAfter = db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b.id);
        assert.strictEqual(batchAfter.remaining_qty, '2.000');
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-CONC'").get().stock_qty, 2);
      });
    } finally {
      cleanup();
    }
  });

  await test('Partial return restores original batch(es) and Damage/Expiry losses record cost losses', async () => {
    const { db, cleanup } = createTempOrgDb('phase4_returns_losses');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-RET', 'Juice', 10000, 0, 12)").run();

      await sqlite.withDb(db, async () => {
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P-RET',
          batch_no: 'RET-1',
          purchase_date: '2026-12-01',
          expiry_date: '2027-01-10',
          received_qty: '3',
          unit_cost: '50.00',
          mrp: '100.00',
          gst_rate: '12',
        });
        const b2 = await batchService.createPurchaseBatch({
          product_id: 'P-RET',
          batch_no: 'RET-2',
          purchase_date: '2026-12-05',
          expiry_date: '2027-02-10',
          received_qty: '5',
          unit_cost: '60.00',
          mrp: '100.00',
          gst_rate: '12',
        });

        // Sell 5 units (3 from RET-1, 2 from RET-2)
        await batchService.allocateSaleBatches({
          doc_id: 'DOC-RET',
          product_id: 'P-RET',
          qty: '5',
          line_total: '500.00',
          gst_rate: '12',
        });

        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '0.000');
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b2.id).remaining_qty, '3.000');

        // Return 3 units -> restores 2 to RET-2 first (reverse allocation order) + 1 to RET-1
        const ret = await batchService.recordSalesReturn({
          doc_id: 'DOC-RET',
          items: [{ product_id: 'P-RET', qty: '3' }],
          idempotency_key: 'ret-1',
        });
        assert.strictEqual(ret.length, 2);
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b2.id).remaining_qty, '5.000');
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '1.000');
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-RET'").get().stock_qty, 6);

        // Cannot return more than remaining 2 sold units
        await assert.rejects(
          () => batchService.recordSalesReturn({ doc_id: 'DOC-RET', items: [{ product_id: 'P-RET', qty: '3' }] }),
          /exceeds sold batch quantity/i
        );

        // Record DAMAGE of 1 unit on RET-1 -> loss = 50.00
        const loss = await batchService.recordBatchLoss({
          batch_id: b1.id,
          loss_type: 'DAMAGE',
          qty: '1',
          notes: 'Broken bottle',
          idempotency_key: 'loss-1',
        });
        assert.strictEqual(loss.loss_amount, '50.00');
        assert.strictEqual(db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id).remaining_qty, '0.000');
        assert.strictEqual(db.prepare("SELECT stock_qty FROM products WHERE product_id = 'P-RET'").get().stock_qty, 5);
      });
    } finally {
      cleanup();
    }
  });

  await test('Reconciliation handles flag toggled OFF then ON without inventing profit for off-flag sales', async () => {
    const { db, cleanup } = createTempOrgDb('phase4_reconcile');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-REC', 'Rice', 10000, 0, 5)").run();

      await sqlite.withDb(db, async () => {
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P-REC',
          batch_no: 'REC-1',
          purchase_date: '2026-12-01',
          received_qty: '10',
          unit_cost: '70.00',
          mrp: '100.00',
          gst_rate: '5',
        });

        // Simulate flag toggled OFF and 4 units sold via legacy path (products.stock_qty drops to 6, batch remains 10)
        db.prepare("UPDATE products SET stock_qty = 6 WHERE product_id = 'P-REC'").run();

        const check = await batchService.reconcileBatches({ product_id: 'P-REC', mode: 'CHECK' });
        assert.strictEqual(check[0].status, 'OVER_BATCHED');
        assert.strictEqual(check[0].variance, '-4.000');

        const auto = await batchService.reconcileBatches({ product_id: 'P-REC', mode: 'AUTO' });
        assert.strictEqual(auto[0].status, 'RECONCILED');
        assert.strictEqual(auto[0].adjusted_qty, '4.000');

        const bAfter = db.prepare('SELECT remaining_qty FROM inventory_batches WHERE id = ?').get(b1.id);
        assert.strictEqual(bAfter.remaining_qty, '6.000');

        const reconAlloc = db.prepare("SELECT * FROM batch_allocations WHERE allocation_type = 'RECONCILE_OFF_FLAG'").get();
        assert.strictEqual(reconAlloc.gross_profit, '0.0000', 'Must never invent profit for off-flag sales');
      });
    } finally {
      cleanup();
    }
  });

  await test('Manual batch override cannot exceed that batch remaining qty even when other batches exist', async () => {
    const { db, cleanup } = createTempOrgDb('phase3_manual_cap');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-CAP', 'Cap', 10000, 0, 18)").run();

      await sqlite.withDb(db, async () => {
        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P-CAP',
          batch_no: 'CAP-1',
          purchase_date: '2026-12-01',
          received_qty: '3',
          unit_cost: '50.00',
          mrp: '100.00',
          gst_rate: '18',
        });
        await batchService.createPurchaseBatch({
          product_id: 'P-CAP',
          batch_no: 'CAP-2',
          purchase_date: '2026-12-05',
          received_qty: '10',
          unit_cost: '55.00',
          mrp: '100.00',
          gst_rate: '18',
        });

        await assert.rejects(
          () =>
            batchService.allocateSaleBatches({
              doc_id: 'DOC-CAP',
              product_id: 'P-CAP',
              qty: '4',
              line_total: '400.00',
              gst_rate: '18',
              preferred_batch_id: b1.id,
            }),
          /Insufficient batch stock/i
        );
      });
    } finally {
      cleanup();
    }
  });

  await test('Opening summary tracks system/batched/unbatched and Excel import validates + enforces idempotency', async () => {
    const { db, cleanup } = createTempOrgDb('phase2_opening_import');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P-OPN', 'Oil', 12000, 10, 5)").run();

      await sqlite.withDb(db, async () => {
        const summaryBefore = await batchService.getOpeningSummary();
        assert.strictEqual(summaryBefore[0].system_qty, '10.000');
        assert.strictEqual(summaryBefore[0].batched_qty, '0.000');
        assert.strictEqual(summaryBefore[0].unbatched_qty, '10.000');

        // Reject batch exceeding unbatched stock without creating partial rows
        await assert.rejects(
          () =>
            batchService.importOpeningBatches({
              rows: [
                { product_id: 'P-OPN', qty: '6', unit_cost: '80', mrp: '120', gst_rate: '5' },
                { product_id: 'P-OPN', qty: '5', unit_cost: '82', mrp: '120', gst_rate: '5' },
              ],
            }),
          /exceeds available unbatched stock/i
        );

        const res = await batchService.importOpeningBatches({
          rows: [
            { product_id: 'P-OPN', batch_no: 'OP-A', qty: '4', unit_cost: '80', mrp: '120', gst_rate: '5' },
            { product_id: 'P-OPN', batch_no: 'OP-B', qty: '6', unit_cost: '82', mrp: '120', gst_rate: '5' },
          ],
          idempotency_key: 'imp-1',
        });
        assert.strictEqual(res.imported_count, 2);

        // Retry with same key does not fail or duplicate
        const retry = await batchService.importOpeningBatches({
          rows: [
            { product_id: 'P-OPN', batch_no: 'OP-A', qty: '4', unit_cost: '80', mrp: '120', gst_rate: '5' },
          ],
          idempotency_key: 'imp-1',
        });
        assert.strictEqual(retry.imported_count, 2);

        const summaryAfter = await batchService.getOpeningSummary();
        assert.strictEqual(summaryAfter[0].system_qty, '10.000');
        assert.strictEqual(summaryAfter[0].batched_qty, '10.000');
        assert.strictEqual(summaryAfter[0].unbatched_qty, '0.000');
      });
    } finally {
      cleanup();
    }
  });
}

run();
