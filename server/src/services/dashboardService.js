const productService = require('./productService');
const documentService = require('./documentService');

/**
 * Calculates dashboard metrics:
 * - Total invoiced
 * - Outstanding (unpaid invoices)
 * - Number of estimates
 * - Number of memos
 * - Stock value (sum of price * stock_qty)
 * - Low stock count
 * - Recent 6 documents (Invoices, Estimates, Memos)
 * - Low stock alert list
 */
async function getDashboardSummary() {
  const [products, documents] = await Promise.all([
    productService.getAllProducts(),
    documentService.getAllDocuments(),
  ]);

  const invoices = documents.filter((d) => String(d.doc_type).toUpperCase() === 'INVOICE');
  const estimates = documents.filter((d) => String(d.doc_type).toUpperCase() === 'ESTIMATE');
  const memos = documents.filter((d) => String(d.doc_type).toUpperCase() === 'MEMO');

  // 1. Total Invoiced (sum of total for all active/non-cancelled invoices)
  const totalInvoiced = invoices
    .filter((inv) => String(inv.status).toUpperCase() !== 'CANCELLED')
    .reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0);

  // 2. Outstanding / Unpaid (sum of balance_due or total for active invoices that are not PAID and not CANCELLED)
  const outstanding = invoices
    .filter((inv) => {
      const st = String(inv.status).toUpperCase();
      return st !== 'PAID' && st !== 'CANCELLED';
    })
    .reduce((sum, inv) => {
      const balance = inv.balance_due !== undefined ? parseFloat(inv.balance_due) : (parseFloat(inv.total) || 0);
      return sum + balance;
    }, 0);

  // 3. Number of Estimates
  const numberOfEstimates = estimates.length;

  // 4. Number of Memos
  const numberOfMemos = memos.length;

  // 5. Total Stock Value (sum of price * stock_qty for all products)
  const stockValue = products.reduce((sum, p) => {
    const price = parseFloat(p.price) || 0;
    const qty = parseFloat(p.stock_qty) || 0;
    return sum + (price * qty);
  }, 0);

  // 6. Low Stock Count & 8. Low Stock Alert List (stock_qty <= min_stock)
  const lowStockAlertList = products.filter((p) => {
    const qty = parseFloat(p.stock_qty) || 0;
    const min = parseFloat(p.min_stock) || 0;
    return qty <= min;
  });
  const lowStockCount = lowStockAlertList.length;

  // 7. Recent 6 Documents (most recent first across Invoices, Estimates, Memos)
  const recentDocuments = [...documents]
    .sort((a, b) => {
      // Sort by doc_date descending, then by _rowIndex or doc_no
      const dateA = a.doc_date ? new Date(a.doc_date).getTime() : 0;
      const dateB = b.doc_date ? new Date(b.doc_date).getTime() : 0;
      if (dateB !== dateA) return dateB - dateA;
      return (b._rowIndex || 0) - (a._rowIndex || 0);
    })
    .slice(0, 6);

  return {
    totalInvoiced: Math.round(totalInvoiced * 100) / 100,
    outstanding: Math.round(outstanding * 100) / 100,
    numberOfEstimates,
    numberOfMemos,
    stockValue: Math.round(stockValue * 100) / 100,
    lowStockCount,
    recentDocuments,
    lowStockAlertList,
    // Metrics wrapper for compatibility
    metrics: {
      totalInvoiced: Math.round(totalInvoiced * 100) / 100,
      outstanding: Math.round(outstanding * 100) / 100,
      numberOfEstimates,
      numberOfMemos,
      stockValue: Math.round(stockValue * 100) / 100,
      lowStockCount,
      totalProducts: products.length,
      totalInvoices: invoices.length,
    },
  };
}

module.exports = {
  getDashboardSummary,
};
