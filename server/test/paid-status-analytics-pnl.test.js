/**
 * Tests that marking an invoice PAID vs PENDING immediately updates
 * paid/pending revenue and profit metrics in Analytics and P&L reports.
 */

'use strict';

const assert = require('assert');
const sqlite = require('../src/services/sqlite');
const productService = require('../src/services/productService');
const documentService = require('../src/services/documentService');
const batchService = require('../src/services/batchService');
const analyticsService = require('../src/services/analyticsService');
const profitReportService = require('../src/services/profitReportService');
const { createTempOrgDb } = require('./helpers/tempDb');

async function runTests() {
  console.log('\n🧪 RUNNING PAID STATUS -> ANALYTICS & P&L TESTS\n');

  const { db, cleanup } = createTempOrgDb('paid_status_sync_test');

  try {
    db.prepare("INSERT INTO settings (key, value) VALUES ('batch_costing_enabled', 'true')").run();
    db.prepare("INSERT INTO settings (key, value) VALUES ('org_state', 'Haryana')").run();

    await sqlite.withDb(db, async () => {
      const product = await productService.createProduct({
        product_id: 'PRD-SYNC-1',
        name: 'Sync Widget',
        unit: 'pcs',
        price: 118,
        stock_qty: 0,
        min_stock: 2,
        gst_rate: 18,
      });

      const batch = await batchService.createPurchaseBatch({
        product_id: product.product_id,
        batch_no: 'B-SYNC-1',
        purchase_date: '2026-12-20',
        received_qty: '10',
        unit_cost: '70.00',
        mrp: '118.00',
        gst_rate: '18',
      });

      // Create PENDING invoice for 2 units (₹118 * 2 = ₹236 incl 18% GST -> ₹200 excl GST; COGS = ₹140; GP = ₹60)
      const inv = await documentService.createDocument({
        doc_type: 'INVOICE',
        customer_name: 'Acme Client',
        place_of_supply: 'Haryana',
        status: 'PENDING',
        items: [
          {
            product_id: product.product_id,
            product_name: product.name,
            qty: 2,
            unit_price: 118,
            gst_rate: 18,
            batch_id: batch.id,
          },
        ],
      });

      assert.strictEqual(inv.status, 'PENDING');

      // 1. Before PAID: Analytics & P&L should report amount under Pending
      const analyticsPending = await analyticsService.getAnalyticsSummary();
      assert.strictEqual(analyticsPending.totalSales, 236);
      assert.strictEqual(analyticsPending.paidSales, 0);
      assert.strictEqual(analyticsPending.pendingSales, 236);
      assert.strictEqual(analyticsPending.paidInvoicesCount, 0);
      assert.strictEqual(analyticsPending.pendingInvoicesCount, 1);

      const pnlPending = await profitReportService.getBatchDashboardReport();
      assert.strictEqual(pnlPending.profit_report.gross_sales_profit, '60.00');
      assert.strictEqual(pnlPending.profit_report.paid_sales_profit, '0.00');
      assert.strictEqual(pnlPending.profit_report.pending_sales_profit, '60.00');
      assert.strictEqual(pnlPending.profit_report.paid_billed_total, '0.00');
      assert.strictEqual(pnlPending.profit_report.pending_billed_total, '236.00');
      console.log('  ✅ PENDING invoice reflected accurately in Analytics & P&L');

      // 2. Mark invoice PAID -> Analytics & P&L immediately move amounts to Paid
      const markedPaid = await documentService.updateDocumentStatus(inv.doc_id, 'PAID');
      assert.strictEqual(markedPaid.status, 'PAID');
      assert.strictEqual(markedPaid.balance_due, 0);

      const analyticsPaid = await analyticsService.getAnalyticsSummary();
      assert.strictEqual(analyticsPaid.totalSales, 236);
      assert.strictEqual(analyticsPaid.paidSales, 236);
      assert.strictEqual(analyticsPaid.pendingSales, 0);
      assert.strictEqual(analyticsPaid.paidInvoicesCount, 1);
      assert.strictEqual(analyticsPaid.pendingInvoicesCount, 0);

      const pnlPaid = await profitReportService.getBatchDashboardReport();
      assert.strictEqual(pnlPaid.profit_report.gross_sales_profit, '60.00');
      assert.strictEqual(pnlPaid.profit_report.paid_sales_profit, '60.00');
      assert.strictEqual(pnlPaid.profit_report.pending_sales_profit, '0.00');
      assert.strictEqual(pnlPaid.profit_report.paid_billed_total, '236.00');
      assert.strictEqual(pnlPaid.profit_report.pending_billed_total, '0.00');
      console.log('  ✅ PAID invoice immediately reflected in Analytics & P&L');

      // 3. Toggle back to PENDING -> reverts cleanly
      const markedPendingAgain = await documentService.updateDocumentStatus(inv.doc_id, 'PENDING');
      assert.strictEqual(markedPendingAgain.status, 'PENDING');
      assert.strictEqual(markedPendingAgain.balance_due, 236);

      const analyticsReverted = await analyticsService.getAnalyticsSummary();
      assert.strictEqual(analyticsReverted.paidSales, 0);
      assert.strictEqual(analyticsReverted.pendingSales, 236);
      const pnlReverted = await profitReportService.getBatchDashboardReport();
      assert.strictEqual(pnlReverted.profit_report.paid_sales_profit, '0.00');
      assert.strictEqual(pnlReverted.profit_report.pending_sales_profit, '60.00');
      console.log('  ✅ Reverting PAID -> PENDING updates Analytics & P&L cleanly');
    });

    console.log('\n🎉 ALL PAID STATUS ANALYTICS & P&L TESTS PASSED!\n');
  } finally {
    cleanup();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST RUN FAILED:\n', err);
  process.exit(1);
});
