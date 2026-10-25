const fs = require('fs');
const sheets = require('./sheets');
const { getSheetId, getCredentialsPath } = require('../config/googleSheets');
const { INITIAL_DATA } = require('./mockData');

// In-memory fallback store
const memoryStore = JSON.parse(JSON.stringify(INITIAL_DATA));

const TAB_SCHEMAS = {
  settings: ['key', 'value'],
  products: ['product_id', 'name', 'unit', 'price', 'stock_qty', 'min_stock', 'description', 'hsn_code', 'gst_rate'],
  customers: ['customer_id', 'name', 'phone', 'email', 'address', 'gstin', 'billing_address', 'shipping_address', 'state'],
  documents: [
    'doc_id',
    'doc_no',
    'doc_type',
    'customer_name',
    'doc_date',
    'tax_pct',
    'discount_pct',
    'status',
    'total',
    'customer_id',
    'customer_gstin',
    'billing_address',
    'shipping_address',
    'place_of_supply',
    'terms',
    'due_date',
    'tax_type',
    'cgst',
    'sgst',
    'igst',
    'balance_due',
  ],
  document_items: [
    'id',
    'doc_id',
    'product_id',
    'product_name',
    'qty',
    'unit_price',
    'line_total',
    'description',
    'hsn_code',
    'gst_rate',
  ],
  stock_movements: ['id', 'product_id', 'doc_id', 'qty_change', 'reason', 'created_at'],
  sequences: ['doc_type', 'next_no'],
  organizations: [
    'org_id',
    'org_name',
    'contact_name',
    'email',
    'phone',
    'address',
    'gstin',
    'status',
    'created_at',
    'approved_at',
    'spreadsheet_id',
    'user_id',
    'phone_alias',
    'must_change_password',
  ],
};

function isConfigured() {
  const sheetId = getSheetId();
  const keyPath = getCredentialsPath();
  return Boolean(sheetId && keyPath && fs.existsSync(keyPath));
}

async function readTab(tabName) {
  if (!isConfigured()) {
    // Memory store fallback
    return (memoryStore[tabName] || []).map((row, idx) => ({
      ...row,
      _rowIndex: row._rowIndex || idx + 2,
    }));
  }

  // Use reusable sheets.js data layer
  return sheets.getRows(tabName);
}

async function appendRows(tabName, objects) {
  if (!objects || objects.length === 0) return;

  if (!isConfigured()) {
    if (!memoryStore[tabName]) memoryStore[tabName] = [];
    objects.forEach((obj) => {
      const rowIndex = memoryStore[tabName].length + 2;
      memoryStore[tabName].push({ ...obj, _rowIndex: rowIndex });
    });
    return;
  }

  for (const obj of objects) {
    await sheets.appendRow(tabName, obj);
  }
}

async function appendRow(tabName, object) {
  if (!isConfigured()) {
    return appendRows(tabName, [object]);
  }
  return sheets.appendRow(tabName, object);
}

async function updateRow(tabName, rowIndex, object) {
  if (!isConfigured()) {
    if (!memoryStore[tabName]) memoryStore[tabName] = [];
    const index = memoryStore[tabName].findIndex((r) => r._rowIndex === rowIndex);
    if (index !== -1) {
      memoryStore[tabName][index] = { ...memoryStore[tabName][index], ...object, _rowIndex: rowIndex };
    } else {
      memoryStore[tabName].push({ ...object, _rowIndex: rowIndex });
    }
    return;
  }

  // In Google Sheets, update by primary key
  const primaryKeys = {
    settings: 'key',
    products: 'product_id',
    customers: 'customer_id',
    documents: 'doc_id',
    document_items: 'id',
    sequences: 'doc_type',
    organizations: 'org_id',
  };

  const keyCol = primaryKeys[tabName];
  if (keyCol && object[keyCol]) {
    return sheets.updateRow(tabName, keyCol, object[keyCol], object);
  }

  // Fallback: fetch rows to match rowIndex
  const rows = await sheets.getRows(tabName);
  const match = rows.find((r) => r._rowIndex === rowIndex);
  if (match && keyCol && match[keyCol]) {
    return sheets.updateRow(tabName, keyCol, match[keyCol], object);
  }

  return sheets.appendRow(tabName, object);
}

module.exports = {
  isConfigured,
  TAB_SCHEMAS,
  readTab,
  appendRow,
  appendRows,
  updateRow,
};
