/**
 * phase5-profit-reports.test.js
 * Tests Phase 5: Stock Valuation, Monthly Purchases, Supplier Price Trends,
 * Gross Profit Reporting (excluding pre-feature/untracked sales), and Configurable Alerts.
 */

'use strict';

const assert = require('assert');
const sqlite = require('../src/services/sqlite');
const batchService = require('../src/services/batchService');
const profitReportService = require('../src/services/profitReportService');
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
  console.log('🧪 PHASE 5: PROFIT REPORT, TRENDS & CONFIGURABLE ALERTS');
  console.log('======================================================\n');

  await test('Report is gated behind feature flag OFF by default', async () => {
    const { db, cleanup } = createTempOrgDb('phase5_flag_off');
    try {
      await sqlite.withDb(db, async () => {
        await assert.rejects(() => profitReportService.getBatchDashboardReport(), /disabled/i);
      });
    } finally {
      cleanup();
    }
  });

  await test('Calculates stock value, monthly purchases, supplier trends, profit, losses, alerts & excludes pre-feature sales', async () => {
    const { db, cleanup } = createTempOrgDb('phase5_reports');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
      db.prepare("INSERT INTO products (product_id, name, price, stock_qty, gst_rate) VALUES ('P1', 'Serum', 20000, 0, 18)").run();
      // Pre-feature historical invoice without batch allocations -> must NEVER invent profit
      db.prepare(
        "INSERT INTO documents (doc_id, doc_no, doc_type, customer_name, doc_date, status, total) VALUES ('OLD-INV', 'INV-0001', 'INVOICE', 'Legacy', '2026-10-01', 'PAID', 50000)"
      ).run();

      await sqlite.withDb(db, async () => {
        const sup = await batchService.createSupplier({ name: 'Global Pharma' });

        const b1 = await batchService.createPurchaseBatch({
          product_id: 'P1',
          supplier_id: sup.id,
          batch_no: 'GP-01',
          purchase_date: '2026-11-15',
          received_qty: '10',
          unit_cost: '100.00',
          mrp: '200.00',
          gst_rate: '18',
        });

        // Second purchase at +20% cost spike & near expiry
        const soonExpiry = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
        const b2 = await batchService.createPurchaseBatch({
          product_id: 'P1',
          supplier_id: sup.id,
          batch_no: 'GP-02',
          purchase_date: '2026-12-05',
          expiry_date: soonExpiry,
          received_qty: '5',
          unit_cost: '120.00',
          mrp: '200.00',
          gst_rate: '18',
        });

        // Sell 2 units from b2 (FEFO since b2 has expiry) at ₹129.80 incl 18% GST -> taxable = 259.60/1.18 = 220 (excl = 110/unit) -> GP = (110 - 120)*2 = -20.00 (negative margin)
        await batchService.allocateSaleBatches({
          doc_id: 'NEW-INV',
          product_id: 'P1',
          qty: '2',
          line_total: '259.60',
          gst_rate: '18',
        });

        // Damage 1 unit from b1 (cost 100.00)
        await batchService.recordBatchLoss({
          batch_id: b1.id,
          loss_type: 'DAMAGE',
          qty: '1',
          notes: 'Damaged unit',
        });

        await profitReportService.updateAlertConfig({
          expiry_warning_days: 15,
          price_spike_pct: '15.00',
          min_margin_pct: '5.00',
        });

        const report = await profitReportService.getBatchDashboardReport();

        // Remaining stock: b1=9 @ 100 = 900, b2=3 @ 120 = 360 -> Total Cost Value = 1260.00
        assert.strictEqual(report.stock_valuation.total_cost_value, '1260.00');
        assert.strictEqual(report.monthly_purchases.length, 2);
        assert.strictEqual(report.supplier_price_trends.length, 1);
        assert.strictEqual(report.supplier_price_trends[0].points.length, 2);

        // Profit excludes OLD-INV and counts only tracked NEW-INV (GP=-20.00, Loss=100.00, Net=-120.00)
        assert.strictEqual(report.profit_report.untracked_sales_count, 1);
        assert.strictEqual(report.profit_report.gross_sales_profit, '-20.00');
        assert.strictEqual(report.profit_report.total_losses, '100.00');
        assert.strictEqual(report.profit_report.net_gross_profit, '-120.00');

        // Alerts triggered: EXPIRING_SOON (7d <= 15d), PRICE_SPIKE (+20% >= 15%), LOW_MARGIN (-9.09% < 5%)
        const alertTypes = new Set(report.alerts.map((a) => a.type));
        assert(alertTypes.has('EXPIRING_SOON'), 'Expected EXPIRING_SOON alert');
        assert(alertTypes.has('PRICE_SPIKE'), 'Expected PRICE_SPIKE alert');
        assert(alertTypes.has('LOW_MARGIN'), 'Expected LOW_MARGIN alert');

        // Verify role-based redaction hides all cost & profit figures when canViewFinancials = false
        const restricted = await profitReportService.getBatchDashboardReport({ canViewFinancials: false });
        assert.strictEqual(restricted.cost_restricted, true);
        assert.strictEqual(restricted.stock_valuation.total_cost_value, null);
        assert.strictEqual(restricted.profit_report, null);
        assert.strictEqual(restricted.price_changes.length, 0);
        assert.strictEqual(restricted.batch_stock[0].unit_cost, null);
        assert(restricted.alerts.every((a) => a.type !== 'PRICE_SPIKE' && a.type !== 'LOW_MARGIN'));

        await assert.rejects(
          () => batchService.getPriceChanges({ canViewFinancials: false }),
          /financial visibility permission/i
        );
      });
    } finally {
      cleanup();
    }
  });
}

run();
