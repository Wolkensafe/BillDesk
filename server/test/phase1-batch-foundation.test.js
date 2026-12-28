/**
 * phase1-batch-foundation.test.js
 * Verifies Phase 1 deliverables:
 *   1. Exact decimal arithmetic (no floating-point drift)
 *   2. Feature flag OFF by default & kill-switch precedence
 *   3. Additive migration (004_batch_costing_addon.sql) preserves existing rows & schema
 */

'use strict';

const assert = require('assert');
const decimal = require('../src/utils/decimal');
const { isBatchCostingEnabled } = require('../src/utils/featureFlags');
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
  console.log('🧪 PHASE 1: DECIMAL, FEATURE FLAG & MIGRATION TESTS');
  console.log('======================================================\n');

  await test('Decimal arithmetic avoids binary floating-point drift (0.1 + 0.2 = 0.3000)', () => {
    assert.strictEqual(decimal.add('0.1', '0.2', 4), '0.3000');
    assert.strictEqual(decimal.sub('19.99', '10.05', 2), '9.94');
    assert.strictEqual(decimal.mul('33.3333', '3', 4), '99.9999');
    assert.strictEqual(decimal.div('100', '3', 4), '33.3333');
    // Gross profit = (selling_price_excl_gst - unit_cost) * qty
    const gp = decimal.mul(decimal.sub('125.40', '98.15', 4), '7', 4);
    assert.strictEqual(gp, '190.7500');
  });

  await test('percentChange computes exact % and returns null when no previous cost exists', () => {
    assert.strictEqual(decimal.percentChange('120', null), null);
    assert.strictEqual(decimal.percentChange('120', ''), null);
    assert.strictEqual(decimal.percentChange('120', '0'), null);
    assert.strictEqual(decimal.percentChange('115.00', '100.00'), '15.00');
    assert.strictEqual(decimal.percentChange('90.00', '100.00'), '-10.00');
  });

  await test('Batch costing feature flag is strictly OFF by default', () => {
    const prevEnv = process.env.ENABLE_BATCH_COSTING;
    try {
      delete process.env.ENABLE_BATCH_COSTING;
      assert.strictEqual(isBatchCostingEnabled(), false);
      assert.strictEqual(isBatchCostingEnabled({}), false);
      assert.strictEqual(isBatchCostingEnabled({ batch_costing_enabled: 'false' }), false);
      assert.strictEqual(isBatchCostingEnabled({ batch_costing_enabled: 'true' }), true);

      // Kill switch overrides org setting
      process.env.ENABLE_BATCH_COSTING = 'false';
      assert.strictEqual(isBatchCostingEnabled({ batch_costing_enabled: 'true' }), false);

      process.env.ENABLE_BATCH_COSTING = 'true';
      assert.strictEqual(isBatchCostingEnabled({}), true);
      assert.strictEqual(isBatchCostingEnabled({ batch_costing_enabled: 'false' }), false);
    } finally {
      if (prevEnv === undefined) delete process.env.ENABLE_BATCH_COSTING;
      else process.env.ENABLE_BATCH_COSTING = prevEnv;
    }
  });

  await test('Additive org migration 004 creates batch tables and nullable columns without breaking existing tables', () => {
    const { db, cleanup } = createTempOrgDb('phase1_batch');
    try {
      // Insert an existing product & document without any batch fields
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty) VALUES ('P1', 'Widget', 10000, 10)").run();
      db.prepare(
        "INSERT INTO documents (doc_id, doc_no, doc_type, customer_name, doc_date, status, total) VALUES ('d1', 'INV-0001', 'INVOICE', 'Walk-in', '2026-12-28', 'PENDING', 10000)"
      ).run();
      db.prepare(
        "INSERT INTO document_items (id, doc_id, product_id, product_name, qty, unit_price, line_total) VALUES ('i1', 'd1', 'P1', 'Widget', 1, 10000, 10000)"
      ).run();

      const item = db.prepare('SELECT * FROM document_items WHERE id = ?').get('i1');
      assert.strictEqual(item.batch_id, null);

      const smCols = db.pragma('table_info(stock_movements)').map((c) => c.name);
      assert(smCols.includes('batch_id'));
      assert(smCols.includes('movement_type'));
    } finally {
      cleanup();
    }
  });
}

run();
