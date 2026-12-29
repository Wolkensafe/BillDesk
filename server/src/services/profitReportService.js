/**
 * profitReportService.js — Gross Profit, Stock Valuation, Monthly Purchases,
 * Supplier Price Trends, Price Change Table, and Configurable Alerts.
 *
 * Rules:
 *   - Strictly gated behind batchService.assertBatchCostingEnabled().
 *   - Never invents profit figures for sales made before this add-on or while the flag was OFF.
 *   - Uses exact decimal math (utils/decimal.js).
 */

'use strict';

const sqlite = require('./sqlite');
const batchService = require('./batchService');
const documentService = require('./documentService');
const decimal = require('../utils/decimal');

const DEFAULT_ALERT_CONFIG = {
  expiry_warning_days: 30,
  price_spike_pct: '10.00',
  min_margin_pct: '5.00',
};

async function getAlertConfig() {
  await batchService.assertBatchCostingEnabled();
  if (batchService.useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { data } = await batchService
      .getSbClient()
      .from('batch_alert_configs')
      .select('*')
      .eq('org_id', orgId)
      .maybeSingle();
    if (!data) return { ...DEFAULT_ALERT_CONFIG };
    return {
      expiry_warning_days: Number(data.expiry_warning_days ?? 30),
      price_spike_pct: decimal.round2(data.price_spike_pct ?? '10.00'),
      min_margin_pct: decimal.round2(data.min_margin_pct ?? '5.00'),
    };
  }

  const db = sqlite.resolveDb();
  const row = db.prepare("SELECT * FROM batch_alert_configs WHERE id = 'default'").get();
  if (!row) return { ...DEFAULT_ALERT_CONFIG };
  return {
    expiry_warning_days: Number(row.expiry_warning_days ?? 30),
    price_spike_pct: decimal.round2(row.price_spike_pct ?? '10.00'),
    min_margin_pct: decimal.round2(row.min_margin_pct ?? '5.00'),
  };
}

async function updateAlertConfig(data = {}) {
  await batchService.assertBatchCostingEnabled();
  const expiryDays = Math.max(0, parseInt(data.expiry_warning_days ?? 30, 10) || 0);
  const spikePct = decimal.round2(data.price_spike_pct ?? '10.00');
  const marginPct = decimal.round2(data.min_margin_pct ?? '5.00');
  const nowIso = new Date().toISOString();

  if (batchService.useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const { error } = await batchService
      .getSbClient()
      .from('batch_alert_configs')
      .upsert(
        {
          org_id: orgId,
          expiry_warning_days: expiryDays,
          price_spike_pct: Number(spikePct),
          min_margin_pct: Number(marginPct),
          updated_at: nowIso,
        },
        { onConflict: 'org_id' }
      );
    if (error) throw new Error(error.message);
  } else {
    const db = sqlite.resolveDb();
    db.prepare(
      `INSERT OR REPLACE INTO batch_alert_configs (id, expiry_warning_days, price_spike_pct, min_margin_pct, updated_at)
       VALUES ('default', ?, ?, ?, ?)`
    ).run(expiryDays, spikePct, marginPct, nowIso);
  }

  return {
    expiry_warning_days: expiryDays,
    price_spike_pct: spikePct,
    min_margin_pct: marginPct,
  };
}

async function getBatchDashboardReport({ canViewFinancials = true } = {}) {
  await batchService.assertBatchCostingEnabled();

  const [batches, priceChanges, alertConfig, reconciliation, allDocuments] = await Promise.all([
    batchService.listBatches({ include_empty: true, canViewFinancials }),
    canViewFinancials ? batchService.getPriceChanges({ canViewFinancials: true }) : Promise.resolve([]),
    getAlertConfig(),
    batchService.reconcileBatches({ mode: 'CHECK' }),
    documentService.getAllDocuments().catch(() => []),
  ]);

  let allocations = [];
  const productsMap = new Map();
  const docStatusMap = new Map();
  const activeSalesDocs = (allDocuments || []).filter((d) => {
    const type = String(d.doc_type || '').toUpperCase();
    const status = String(d.status || '').toUpperCase();
    if (type === 'INVOICE' || type === 'MEMO') {
      docStatusMap.set(d.doc_id, { ...d, doc_type: type, status });
      return status !== 'CANCELLED';
    }
    return false;
  });

  let paidBilledTotal = '0.00';
  let pendingBilledTotal = '0.00';
  let paidInvoicesCount = 0;
  let pendingInvoicesCount = 0;
  for (const d of activeSalesDocs) {
    const totalStr = decimal.round2(String(d.total || '0'));
    if (d.doc_type === 'MEMO' || d.status === 'PAID') {
      paidBilledTotal = decimal.add(paidBilledTotal, totalStr, 2);
      if (d.doc_type === 'INVOICE') paidInvoicesCount += 1;
    } else {
      const pendStr = decimal.round2(String(d.balance_due !== undefined ? d.balance_due : (d.total || '0')));
      pendingBilledTotal = decimal.add(pendingBilledTotal, pendStr, 2);
      if (d.doc_type === 'INVOICE') pendingInvoicesCount += 1;
    }
  }

  if (batchService.useSupabaseMode()) {
    const orgId = sqlite.getCurrentOrgId();
    const sb = batchService.getSbClient();
    const [{ data: allocRows }, { data: prodRows }] = await Promise.all([
      sb.from('batch_allocations').select('*').eq('org_id', orgId).order('created_at', { ascending: false }),
      sb.from('products').select('product_id, name, unit').eq('org_id', orgId),
    ]);
    allocations = allocRows || [];
    for (const p of prodRows || []) productsMap.set(p.product_id, p);
  } else {
    const db = sqlite.resolveDb();
    allocations = db.prepare('SELECT * FROM batch_allocations ORDER BY created_at DESC').all();
    for (const p of db.prepare('SELECT product_id, name, unit FROM products').all()) {
      productsMap.set(p.product_id, p);
    }
  }
  const trackedDocIds = new Set(allocations.filter((a) => a.allocation_type === 'SALE').map((a) => a.doc_id));
  const untrackedSalesCount = activeSalesDocs.filter((d) => !trackedDocIds.has(d.doc_id)).length;

  // 1. Stock Value at Cost & MRP (active batches)
  let totalCostStockValue = '0.00';
  let totalMrpStockValue = '0.00';
  let totalBatchedUnits = '0.000';
  const activeBatches = [];

  for (const b of batches) {
    if (decimal.cmp(b.remaining_qty, '0') > 0) {
      const costVal = decimal.mul(b.remaining_qty, b.unit_cost, 2);
      const mrpVal = decimal.mul(b.remaining_qty, b.mrp, 2);
      totalCostStockValue = decimal.add(totalCostStockValue, costVal, 2);
      totalMrpStockValue = decimal.add(totalMrpStockValue, mrpVal, 2);
      totalBatchedUnits = decimal.add(totalBatchedUnits, b.remaining_qty, 3);
      const prod = productsMap.get(b.product_id);
      activeBatches.push({
        ...b,
        product_name: prod?.name || b.product_id,
        unit: prod?.unit || 'pcs',
        cost_value: costVal,
        mrp_value: mrpVal,
      });
    }
  }

  // 2. Monthly Purchases (non-opening batches grouped by YYYY-MM)
  const monthlyMap = new Map();
  for (const b of batches) {
    if (b.is_opening) continue;
    const month = String(b.purchase_date || '').slice(0, 7) || 'Unknown';
    const prev = monthlyMap.get(month) || { month, batch_count: 0, total_qty: '0.000', total_cost: '0.00' };
    prev.batch_count += 1;
    prev.total_qty = decimal.add(prev.total_qty, b.received_qty, 3);
    prev.total_cost = decimal.add(prev.total_cost, decimal.mul(b.received_qty, b.unit_cost, 2), 2);
    monthlyMap.set(month, prev);
  }
  const monthlyPurchases = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // 3. Supplier Price Trends
  const supplierTrendMap = new Map();
  const chronologicalBatches = [...batches].sort((a, b) => String(a.purchase_date).localeCompare(String(b.purchase_date)));
  for (const b of chronologicalBatches) {
    if (b.is_opening || !b.supplier_id) continue;
    const key = `${b.supplier_id}::${b.product_id}`;
    const prod = productsMap.get(b.product_id);
    const entry = supplierTrendMap.get(key) || {
      supplier_id: b.supplier_id,
      supplier_name: b.supplier_name || b.supplier_id,
      product_id: b.product_id,
      product_name: prod?.name || b.product_id,
      points: [],
    };
    entry.points.push({
      date: b.purchase_date,
      batch_no: b.batch_no,
      unit_cost: b.unit_cost,
      mrp: b.mrp,
    });
    supplierTrendMap.set(key, entry);
  }
  const supplierPriceTrends = Array.from(supplierTrendMap.values());

  // 4. Gross Profit Report (strictly from batch_allocations; excludes RECONCILE_OFF_FLAG)
  let grossSalesProfit = '0.00';
  let paidSalesProfit = '0.00';
  let pendingSalesProfit = '0.00';
  let totalLosses = '0.00';
  let totalRevenueExclGst = '0.00';
  let totalCogs = '0.00';
  const profitByProduct = new Map();

  for (const a of allocations) {
    const type = String(a.allocation_type || '');
    if (type === 'RECONCILE_OFF_FLAG') continue; // never invent profit for off-flag sales

    const pid = a.product_id;
    const prod = productsMap.get(pid);
    const prodEntry = profitByProduct.get(pid) || {
      product_id: pid,
      product_name: prod?.name || pid,
      sold_qty: '0.000',
      revenue_excl_gst: '0.00',
      cogs: '0.00',
      gross_profit: '0.00',
      loss_amount: '0.00',
    };

    if (type === 'DAMAGE' || type === 'EXPIRY') {
      const lossAbs = decimal.round2(
        decimal.cmp(String(a.gross_profit), '0') < 0 ? decimal.sub('0', String(a.gross_profit), 2) : String(a.gross_profit)
      );
      totalLosses = decimal.add(totalLosses, lossAbs, 2);
      prodEntry.loss_amount = decimal.add(prodEntry.loss_amount, lossAbs, 2);
    } else if (type === 'SALE' || type === 'RETURN' || type === 'CANCEL_RESTORE') {
      // Note: RETURN and CANCEL_RESTORE store negative qty and negative gross_profit
      const qtyStr = String(a.qty);
      const revLine = decimal.mul(String(a.selling_price_excl_gst), qtyStr, 2);
      const cogsLine = decimal.mul(String(a.unit_cost), qtyStr, 2);
      const gpLine = decimal.round2(String(a.gross_profit));

      totalRevenueExclGst = decimal.add(totalRevenueExclGst, revLine, 2);
      totalCogs = decimal.add(totalCogs, cogsLine, 2);
      grossSalesProfit = decimal.add(grossSalesProfit, gpLine, 2);

      const docMeta = docStatusMap.get(a.doc_id);
      if (docMeta && docMeta.doc_type === 'INVOICE' && docMeta.status !== 'PAID' && docMeta.status !== 'CANCELLED') {
        pendingSalesProfit = decimal.add(pendingSalesProfit, gpLine, 2);
      } else if (!docMeta || docMeta.status !== 'CANCELLED') {
        paidSalesProfit = decimal.add(paidSalesProfit, gpLine, 2);
      }

      prodEntry.sold_qty = decimal.add(prodEntry.sold_qty, qtyStr, 3);
      prodEntry.revenue_excl_gst = decimal.add(prodEntry.revenue_excl_gst, revLine, 2);
      prodEntry.cogs = decimal.add(prodEntry.cogs, cogsLine, 2);
      prodEntry.gross_profit = decimal.add(prodEntry.gross_profit, gpLine, 2);
    }

    profitByProduct.set(pid, prodEntry);
  }

  const netGrossProfit = decimal.sub(grossSalesProfit, totalLosses, 2);
  const overallMarginPct =
    decimal.cmp(totalRevenueExclGst, '0') > 0
      ? decimal.mul(decimal.div(grossSalesProfit, totalRevenueExclGst, 6), '100', 2)
      : null;

  const profitByProductList = Array.from(profitByProduct.values()).map((row) => ({
    ...row,
    net_profit: decimal.sub(row.gross_profit, row.loss_amount, 2),
    margin_pct:
      decimal.cmp(row.revenue_excl_gst, '0') > 0
        ? decimal.mul(decimal.div(row.gross_profit, row.revenue_excl_gst, 6), '100', 2)
        : null,
  }));

  // 5. Configurable Alerts
  const alerts = [];
  for (const b of activeBatches) {
    if (b.days_to_expiry !== null && b.days_to_expiry <= alertConfig.expiry_warning_days) {
      alerts.push({
        type: b.days_to_expiry < 0 ? 'EXPIRED' : 'EXPIRING_SOON',
        severity: b.days_to_expiry < 0 ? 'critical' : 'warning',
        product_id: b.product_id,
        product_name: b.product_name,
        batch_no: b.batch_no,
        message:
          b.days_to_expiry < 0
            ? `${b.product_name} (${b.batch_no}) expired ${Math.abs(b.days_to_expiry)} day(s) ago (${b.remaining_qty} left)`
            : `${b.product_name} (${b.batch_no}) expires in ${b.days_to_expiry} day(s) (${b.remaining_qty} left)`,
      });
    }
  }

  for (const pc of priceChanges) {
    if (pc.price_change_pct !== null && decimal.cmp(pc.price_change_pct, alertConfig.price_spike_pct) >= 0) {
      alerts.push({
        type: 'PRICE_SPIKE',
        severity: 'warning',
        product_id: pc.product_id,
        product_name: pc.product_name,
        batch_no: pc.batch_no,
        message: `${pc.product_name} cost jumped +${pc.price_change_pct}% (₹${pc.previous_cost} -> ₹${pc.new_cost})`,
      });
    }
  }

  for (const row of profitByProductList) {
    if (row.margin_pct !== null && decimal.cmp(row.margin_pct, alertConfig.min_margin_pct) < 0) {
      alerts.push({
        type: 'LOW_MARGIN',
        severity: decimal.cmp(row.margin_pct, '0') < 0 ? 'critical' : 'warning',
        product_id: row.product_id,
        product_name: row.product_name,
        message: `${row.product_name} margin is ${row.margin_pct}% (below ${alertConfig.min_margin_pct}% threshold)`,
      });
    }
  }

  for (const rec of reconciliation) {
    alerts.push({
      type: 'RECONCILIATION',
      severity: 'info',
      product_id: rec.product_id,
      product_name: rec.name,
      message: `${rec.name}: stock (${rec.stock_qty}) vs batches (${rec.batched_qty}) variance ${rec.variance}`,
    });
  }

  if (!canViewFinancials) {
    const redactedBatches = activeBatches.map((b) => ({
      ...b,
      unit_cost: null,
      cost_value: null,
    }));
    const operationalAlerts = alerts.filter((a) => a.type === 'EXPIRING_SOON' || a.type === 'EXPIRED' || a.type === 'RECONCILIATION');
    return {
      cost_restricted: true,
      stock_valuation: {
        total_cost_value: null,
        total_mrp_value: totalMrpStockValue,
        total_batched_units: totalBatchedUnits,
        active_batch_count: activeBatches.length,
      },
      monthly_purchases: monthlyPurchases.map((m) => ({ ...m, total_cost: null })),
      supplier_price_trends: [],
      price_changes: [],
      batch_stock: redactedBatches,
      profit_report: null,
      alert_config: alertConfig,
      alerts: operationalAlerts,
      reconciliation,
    };
  }

  return {
    cost_restricted: false,
    stock_valuation: {
      total_cost_value: totalCostStockValue,
      total_mrp_value: totalMrpStockValue,
      total_batched_units: totalBatchedUnits,
      active_batch_count: activeBatches.length,
    },
    monthly_purchases: monthlyPurchases,
    supplier_price_trends: supplierPriceTrends,
    price_changes: priceChanges,
    batch_stock: activeBatches,
    profit_report: {
      revenue_excl_gst: totalRevenueExclGst,
      cogs: totalCogs,
      gross_sales_profit: grossSalesProfit,
      paid_sales_profit: paidSalesProfit,
      pending_sales_profit: pendingSalesProfit,
      paid_billed_total: paidBilledTotal,
      pending_billed_total: pendingBilledTotal,
      paid_invoices_count: paidInvoicesCount,
      pending_invoices_count: pendingInvoicesCount,
      total_losses: totalLosses,
      net_gross_profit: netGrossProfit,
      margin_pct: overallMarginPct,
      untracked_sales_count: untrackedSalesCount,
      by_product: profitByProductList,
    },
    alert_config: alertConfig,
    alerts,
    reconciliation,
  };
}

module.exports = {
  DEFAULT_ALERT_CONFIG,
  getAlertConfig,
  updateAlertConfig,
  getBatchDashboardReport,
};
