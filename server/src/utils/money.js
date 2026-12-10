/**
 * money.js — Monetary conversion helpers for BillDesk.
 *
 * Rules:
 *   - Money is stored as integer paise in SQLite databases.
 *   - Money is converted to decimal rupees at the API/service boundary.
 */

'use strict';

const MONEY_COLUMNS = new Set([
  'price',
  'unit_price',
  'line_total',
  'total',
  'cgst',
  'sgst',
  'igst',
  'balance_due',
]);

const TABLE_MONEY_COLUMNS = {
  products: new Set(['price']),
  documents: new Set(['total', 'cgst', 'sgst', 'igst', 'balance_due']),
  document_items: new Set(['unit_price', 'line_total']),
};

/**
 * Convert decimal rupees to integer paise.
 * @param {number|string} rupees Amount in rupees (e.g. 100.50)
 * @returns {number} Amount in integer paise (e.g. 10050)
 */
function rupeesToPaise(rupees) {
  if (rupees === undefined || rupees === null || rupees === '') return 0;
  const num = typeof rupees === 'number' ? rupees : parseFloat(String(rupees).replace(/,/g, ''));
  if (isNaN(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer paise to decimal rupees.
 * @param {number|string} paise Amount in paise (e.g. 10050)
 * @returns {number} Amount in rupees (e.g. 100.50)
 */
function paiseToRupees(paise) {
  if (paise === undefined || paise === null || paise === '') return 0;
  const intVal = typeof paise === 'number' ? Math.round(paise) : parseInt(String(paise), 10);
  if (isNaN(intVal)) return 0;
  return intVal / 100;
}

/**
 * Check if a column in a specific table represents monetary currency.
 * @param {string} table Table name
 * @param {string} col Column name
 * @returns {boolean}
 */
function isMoneyColumn(table, col) {
  if (!col) return false;
  const cleanCol = String(col).toLowerCase().trim();
  if (table && TABLE_MONEY_COLUMNS[table]) {
    return TABLE_MONEY_COLUMNS[table].has(cleanCol);
  }
  return MONEY_COLUMNS.has(cleanCol);
}

module.exports = {
  rupeesToPaise,
  paiseToRupees,
  isMoneyColumn,
  MONEY_COLUMNS,
  TABLE_MONEY_COLUMNS,
};
