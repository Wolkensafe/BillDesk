'use strict';

const productService = require('./productService');
const documentService = require('./documentService');

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function getAnalyticsSummary() {
  const [products, documents] = await Promise.all([
    productService.getAllProducts(),
    documentService.getAllDocuments(null, { includeItems: true }),
  ]);

  // Only count completed/active sales documents (Invoices + Cash Memos), excluding CANCELLED and ESTIMATE
  const salesDocs = documents.filter((d) => {
    const type = String(d.doc_type || '').toUpperCase();
    const status = String(d.status || '').toUpperCase();
    return (type === 'INVOICE' || type === 'MEMO') && status !== 'CANCELLED';
  });

  const totalSales = round2(
    salesDocs.reduce((sum, doc) => sum + (parseFloat(doc.total) || 0), 0)
  );

  let paidSales = 0;
  let pendingSales = 0;
  let paidInvoicesCount = 0;
  let pendingInvoicesCount = 0;
  for (const doc of salesDocs) {
    const type = String(doc.doc_type || '').toUpperCase();
    const status = String(doc.status || '').toUpperCase();
    const totalAmt = parseFloat(doc.total) || 0;
    if (type === 'MEMO' || status === 'PAID') {
      paidSales += totalAmt;
      if (type === 'INVOICE') paidInvoicesCount += 1;
    } else {
      const pendingAmt = doc.balance_due !== undefined ? parseFloat(doc.balance_due) : totalAmt;
      pendingSales += pendingAmt;
      if (type === 'INVOICE') pendingInvoicesCount += 1;
    }
  }
  paidSales = round2(paidSales);
  pendingSales = round2(pendingSales);

  // Aggregate quantity sold and revenue per product
  const soldByProduct = new Map();
  let totalUnitsSold = 0;

  for (const doc of salesDocs) {
    for (const item of doc.items || []) {
      const pid = String(item.product_id || '').trim();
      const pname = String(item.product_name || '').trim();
      if (!pid && !pname) continue;
      const qty = parseFloat(item.qty) || 0;
      if (qty <= 0) continue;
      const revenue = parseFloat(item.line_total) || 0;

      const key = pid || pname;
      const prev = soldByProduct.get(key) || { product_id: pid, name: pname, qty_sold: 0, revenue: 0 };
      prev.qty_sold = round2(prev.qty_sold + qty);
      prev.revenue = round2(prev.revenue + revenue);
      soldByProduct.set(key, prev);
      totalUnitsSold += qty;
    }
  }

  totalUnitsSold = round2(totalUnitsSold);

  // Build unified product performance list including unsold inventory items
  const productPerf = products.map((p) => {
    const sold = soldByProduct.get(p.product_id) || { qty_sold: 0, revenue: 0 };
    const currentStock = Math.max(0, parseFloat(p.stock_qty) || 0);
    const totalInventory = round2(currentStock + sold.qty_sold);
    const pctOfInventory = totalInventory > 0 ? round2((sold.qty_sold / totalInventory) * 100) : 0;

    return {
      product_id: p.product_id,
      name: p.name,
      hsn_code: String(p.hsn_code || '').trim(),
      unit: p.unit || 'pcs',
      qty_sold: sold.qty_sold,
      current_stock: currentStock,
      total_inventory: totalInventory,
      pct_of_inventory: pctOfInventory,
      revenue: sold.revenue,
    };
  });

  const allProductsConsumption = [...productPerf].sort(
    (a, b) => b.qty_sold - a.qty_sold || a.name.localeCompare(b.name)
  );

  const totalStockUnits = round2(
    products.reduce((sum, p) => sum + Math.max(0, parseFloat(p.stock_qty) || 0), 0)
  );
  const overallInventoryUnits = round2(totalUnitsSold + totalStockUnits);
  const sellThroughPct = overallInventoryUnits > 0 ? round2((totalUnitsSold / overallInventoryUnits) * 100) : 0;

  // Top 5 highest sold products
  const topPerformers = [...productPerf]
    .sort((a, b) => b.qty_sold - a.qty_sold || b.revenue - a.revenue)
    .slice(0, 5);

  // Bottom 5 least performing stock items (lowest qty sold, tie-break by highest remaining stock)
  const leastPerformers = [...productPerf]
    .sort((a, b) => a.qty_sold - b.qty_sold || b.current_stock - a.current_stock)
    .slice(0, 5);

  // Time-series aggregations
  const now = new Date();
  const currentYear = now.getFullYear();

  // Yearly (12 months Jan–Dec for current year)
  const yearly = MONTH_LABELS.map((label, monthIdx) => ({
    label,
    month: monthIdx + 1,
    sales: 0,
    count: 0,
  }));

  // Daily lookup map for Week (7 days) & Month (30 days)
  const dailyMap = new Map();
  for (const doc of salesDocs) {
    const rawDate = String(doc.doc_date || '').trim().slice(0, 10);
    if (!rawDate) continue;
    const amount = parseFloat(doc.total) || 0;

    dailyMap.set(rawDate, {
      sales: round2((dailyMap.get(rawDate)?.sales || 0) + amount),
      count: (dailyMap.get(rawDate)?.count || 0) + 1,
    });

    const parsed = new Date(`${rawDate}T00:00:00`);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() === currentYear) {
      const m = parsed.getMonth();
      yearly[m].sales = round2(yearly[m].sales + amount);
      yearly[m].count += 1;
    }
  }

  // Weekly (last 7 days including today)
  const weekly = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = formatDateKey(d);
    const dayEntry = dailyMap.get(key) || { sales: 0, count: 0 };
    weekly.push({
      label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }),
      date: key,
      sales: dayEntry.sales,
      count: dayEntry.count,
    });
  }

  // Monthly (last 30 days grouped cleanly by day)
  const monthly = [];
  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = formatDateKey(d);
    const dayEntry = dailyMap.get(key) || { sales: 0, count: 0 };
    monthly.push({
      label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      date: key,
      sales: dayEntry.sales,
      count: dayEntry.count,
    });
  }

  const yearlyTotal = round2(yearly.reduce((sum, m) => sum + m.sales, 0));

  return {
    totalSales,
    paidSales,
    pendingSales,
    paidInvoicesCount,
    pendingInvoicesCount,
    totalUnitsSold,
    totalStockUnits,
    sellThroughPct,
    salesCount: salesDocs.length,
    year: currentYear,
    yearlyTotal,
    topPerformers,
    leastPerformers,
    allProductsConsumption,
    trends: {
      week: weekly,
      month: monthly,
      year: yearly,
    },
  };
}

module.exports = {
  getAnalyticsSummary,
};
