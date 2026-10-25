const path = require('path');
const fs = require('fs');
const { google } = require('googleapis');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../server/.env') });
require('dotenv').config();

// Numeric column names to automatically parse to numbers
const NUMERIC_COLUMNS = new Set([
  'price',
  'unit_price',
  'stock_qty',
  'min_stock',
  'qty',
  'line_total',
  'total',
  'tax_pct',
  'discount_pct',
  'qty_change',
  'next_no',
  'gst_rate',
  'cgst',
  'sgst',
  'igst',
  'balance_due',
]);

function isNumericColumn(key) {
  if (!key) return false;
  const lower = String(key).toLowerCase().trim();
  if (NUMERIC_COLUMNS.has(lower)) return true;
  return /(price|stock_qty|min_stock|line_total|total|tax_pct|discount_pct|qty)/i.test(lower);
}

// ----------------------------------------------------
// Google Sheets Client & Credentials Resolver
// ----------------------------------------------------
let sheetsClient = null;
let cachedSpreadsheetMeta = null;
let serviceAccountEmail = null;

function getCredentialsPath() {
  const customPath = process.env.SERVICE_ACCOUNT_KEY_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (customPath) {
    return path.isAbsolute(customPath) ? customPath : path.resolve(process.cwd(), customPath);
  }

  // Common locations
  const searchPaths = [
    path.resolve(process.cwd(), 'service-account.json'),
    path.resolve(process.cwd(), 'server/service-account.json'),
    path.resolve(__dirname, '../../service-account.json'),
    path.resolve(__dirname, '../../../service-account.json'),
  ];

  for (const p of searchPaths) {
    if (fs.existsSync(p)) return p;
  }

  return searchPaths[0];
}

function getSheetId() {
  return process.env.SHEET_ID;
}

function initSheetsClient() {
  const sheetId = getSheetId();
  const keyPath = getCredentialsPath();

  if (!sheetId) {
    throw new Error('Configuration Error: SHEET_ID is missing. Please set SHEET_ID in your .env file.');
  }

  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `Configuration Error: Service account JSON key file not found at: ${keyPath}.\nPlease place your service-account.json file there or update SERVICE_ACCOUNT_KEY_PATH in .env.`
    );
  }

  try {
    const rawKey = fs.readFileSync(keyPath, 'utf8');
    const parsed = JSON.parse(rawKey);
    serviceAccountEmail = parsed.client_email || 'Service Account';
  } catch (err) {
    console.warn('Could not parse service account email from JSON:', err.message);
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: keyPath,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return google.sheets({ version: 'v4', auth });
}

function getSheets() {
  if (!sheetsClient) {
    sheetsClient = initSheetsClient();
  }
  return sheetsClient;
}

/**
 * Maps Google API errors to human-readable troubleshooting messages.
 */
function handleGoogleApiError(err, actionDescription = 'operation') {
  const sheetId = getSheetId();
  const email = serviceAccountEmail || 'your service account email';

  if (err.code === 404 || err.status === 404) {
    throw new Error(
      `Google Sheets Error (404 Not Found): Could not find spreadsheet with ID '${sheetId}'. Please verify your SHEET_ID in .env.`
    );
  }

  if (err.code === 403 || err.status === 403) {
    throw new Error(
      `Google Sheets Error (403 Forbidden): Access denied during ${actionDescription}.\nPlease share your Google Spreadsheet with the service account email:\n  👉 ${email}\nand grant it "Editor" permissions.`
    );
  }

  if (err.message && err.message.includes('Unable to parse range')) {
    throw new Error(
      `Google Sheets Error: ${err.message}. Please verify that the specified tab exists in your Google Sheet.`
    );
  }

  throw err;
}

// ----------------------------------------------------
// In-Memory Read Cache (5 seconds TTL)
// ----------------------------------------------------
const readCache = new Map(); // tabName -> { data, timestamp }
const CACHE_TTL_MS = 5000;

function getCachedData(tab) {
  const key = tab.toLowerCase().trim();
  const entry = readCache.get(key);
  if (!entry) return null;

  if (Date.now() - entry.timestamp < CACHE_TTL_MS) {
    // Return cloned objects so mutations don't alter the cache directly
    return JSON.parse(JSON.stringify(entry.data));
  }

  readCache.delete(key);
  return null;
}

function setCachedData(tab, data) {
  const key = tab.toLowerCase().trim();
  readCache.set(key, {
    data: JSON.parse(JSON.stringify(data)),
    timestamp: Date.now(),
  });
}

function invalidateCache(tab) {
  if (!tab) {
    readCache.clear();
    return;
  }
  readCache.delete(tab.toLowerCase().trim());
}

// ----------------------------------------------------
// In-Memory Write Queue / Mutex Lock
// Ensures all write operations are executed sequentially
// ----------------------------------------------------
class WriteQueue {
  constructor() {
    this.queue = Promise.resolve();
  }

  enqueue(fn) {
    const operation = this.queue.then(
      () => fn(),
      () => fn()
    );
    this.queue = operation.catch(() => {});
    return operation;
  }
}

const writeQueue = new WriteQueue();

// ----------------------------------------------------
// Tab Metadata & Column Helper
// ----------------------------------------------------
function colIndexToA1(colIndex) {
  let temp = colIndex + 1;
  let letter = '';
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - mod) / 26);
  }
  return letter;
}

async function getTabSheetId(tabName) {
  const sheets = getSheets();
  const spreadsheetId = getSheetId();

  if (!cachedSpreadsheetMeta) {
    try {
      const res = await sheets.spreadsheets.get({ spreadsheetId });
      cachedSpreadsheetMeta = res.data.sheets || [];
    } catch (err) {
      handleGoogleApiError(err, 'fetching spreadsheet metadata');
    }
  }

  const sheet = cachedSpreadsheetMeta.find(
    (s) => s.properties.title.toLowerCase().trim() === tabName.toLowerCase().trim()
  );

  if (!sheet) {
    // Try refreshing metadata once
    const res = await sheets.spreadsheets.get({ spreadsheetId });
    cachedSpreadsheetMeta = res.data.sheets || [];
    const refreshed = cachedSpreadsheetMeta.find(
      (s) => s.properties.title.toLowerCase().trim() === tabName.toLowerCase().trim()
    );
    if (!refreshed) {
      throw new Error(`Tab '${tabName}' was not found in the spreadsheet.`);
    }
    return refreshed.properties.sheetId;
  }

  return sheet.properties.sheetId;
}

// ----------------------------------------------------
// Core Functions
// ----------------------------------------------------

/**
 * Reads all rows from a tab and returns them as objects using row 1 as keys.
 * Converts numeric columns to numbers and caches for 5 seconds.
 *
 * @param {string} tab Tab name (e.g. 'products')
 * @param {boolean} [forceFresh=false] Bypass cache
 * @returns {Promise<Array<Object>>}
 */
async function getRows(tab, forceFresh = false) {
  if (!forceFresh) {
    const cached = getCachedData(tab);
    if (cached) return cached;
  }

  const sheets = getSheets();
  const spreadsheetId = getSheetId();

  let response;
  try {
    response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${tab}!A1:ZZ`,
    });
  } catch (err) {
    handleGoogleApiError(err, `reading rows from tab '${tab}'`);
  }

  const rows = response.data.values || [];
  if (rows.length === 0) {
    setCachedData(tab, []);
    return [];
  }

  // Row 1 contains header keys
  const headers = (rows[0] || []).map((h) => String(h || '').trim());

  const data = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    // Skip completely empty rows
    if (!row || row.every((c) => c === undefined || c === null || String(c).trim() === '')) {
      continue;
    }

    const obj = { _rowIndex: i + 1 };
    headers.forEach((header, colIdx) => {
      if (!header) return;
      const rawVal = row[colIdx];

      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
        obj[header] = isNumericColumn(header) ? 0 : '';
      } else if (isNumericColumn(header)) {
        const cleaned = String(rawVal).replace(/,/g, '').trim();
        const num = Number(cleaned);
        obj[header] = isNaN(num) ? rawVal : num;
      } else {
        obj[header] = rawVal;
      }
    });

    data.push(obj);
  }

  setCachedData(tab, data);
  return data;
}

/**
 * Appends a row object to a tab using row 1 column order.
 * Serialized through the write queue.
 *
 * @param {string} tab Tab name
 * @param {Object} obj Key-value object to append
 * @returns {Promise<Object>}
 */
async function appendRow(tab, obj) {
  return writeQueue.enqueue(async () => {
    const sheets = getSheets();
    const spreadsheetId = getSheetId();

    // Read header row directly to align columns
    let headerRes;
    try {
      headerRes = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${tab}!1:1`,
      });
    } catch (err) {
      handleGoogleApiError(err, `reading headers for append on tab '${tab}'`);
    }

    const headers = (headerRes.data.values && headerRes.data.values[0]) || [];
    if (headers.length === 0) {
      throw new Error(`Tab '${tab}' does not have a header row in row 1.`);
    }

    const rowValues = headers.map((header) => {
      const cleanHeader = String(header || '').trim();
      const val = obj[cleanHeader];
      return val !== undefined && val !== null ? val : '';
    });

    try {
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${tab}!A:A`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [rowValues] },
      });
    } catch (err) {
      handleGoogleApiError(err, `appending row to tab '${tab}'`);
    }

    invalidateCache(tab);
    return obj;
  });
}

/**
 * Updates a row where keyColumn equals keyValue.
 * Serialized through the write queue.
 *
 * @param {string} tab Tab name
 * @param {string} keyColumn Header name of the key (e.g. 'product_id', 'doc_id')
 * @param {string|number} keyValue Value to match
 * @param {Object} obj Partial or full object with updated values
 * @returns {Promise<Object>}
 */
async function updateRow(tab, keyColumn, keyValue, obj) {
  return writeQueue.enqueue(async () => {
    const sheets = getSheets();
    const spreadsheetId = getSheetId();

    // Fetch fresh rows to locate target row index
    const rows = await getRows(tab, true);
    const existing = rows.find(
      (r) => String(r[keyColumn] || '').trim().toLowerCase() === String(keyValue).trim().toLowerCase()
    );

    if (!existing) {
      throw new Error(`Row with ${keyColumn}='${keyValue}' not found in tab '${tab}'.`);
    }

    const rowIndex = existing._rowIndex;

    // Fetch headers
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${tab}!1:1`,
    });
    const headers = (headerRes.data.values && headerRes.data.values[0]) || [];

    const merged = { ...existing, ...obj };
    const rowValues = headers.map((header) => {
      const cleanHeader = String(header || '').trim();
      const val = merged[cleanHeader];
      return val !== undefined && val !== null ? val : '';
    });

    const endLetter = colIndexToA1(headers.length - 1);
    const range = `${tab}!A${rowIndex}:${endLetter}${rowIndex}`;

    try {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [rowValues] },
      });
    } catch (err) {
      handleGoogleApiError(err, `updating row ${rowIndex} in tab '${tab}'`);
    }

    invalidateCache(tab);
    return merged;
  });
}

/**
 * Deletes a row where keyColumn equals keyValue.
 * Uses deleteDimension request to remove the physical row.
 * Serialized through the write queue.
 *
 * @param {string} tab Tab name
 * @param {string} keyColumn Header name of the key (e.g. 'product_id', 'doc_id')
 * @param {string|number} keyValue Value to match
 * @returns {Promise<{success: boolean, deletedRowIndex: number}>}
 */
async function deleteRow(tab, keyColumn, keyValue) {
  return writeQueue.enqueue(async () => {
    const sheets = getSheets();
    const spreadsheetId = getSheetId();

    const rows = await getRows(tab, true);
    const existing = rows.find(
      (r) => String(r[keyColumn] || '').trim().toLowerCase() === String(keyValue).trim().toLowerCase()
    );

    if (!existing) {
      throw new Error(`Row with ${keyColumn}='${keyValue}' not found in tab '${tab}'.`);
    }

    const rowIndex = existing._rowIndex;
    const sheetId = await getTabSheetId(tab);

    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId,
                  dimension: 'ROWS',
                  startIndex: rowIndex - 1, // 0-indexed inclusive
                  endIndex: rowIndex, // 0-indexed exclusive
                },
              },
            },
          ],
        },
      });
    } catch (err) {
      handleGoogleApiError(err, `deleting row ${rowIndex} from tab '${tab}'`);
    }

    invalidateCache(tab);
    return { success: true, deletedRowIndex: rowIndex };
  });
}

/**
 * Reads and increments the sequences tab to generate sequential document numbers.
 * Supported docTypes: INVOICE (INV-0001), ESTIMATE (EST-0001), MEMO (MEMO-0001).
 * Serialized through the write queue.
 *
 * @param {string} docType Document type (e.g. 'INVOICE', 'ESTIMATE', 'MEMO')
 * @returns {Promise<string>} Generated formatted document number
 */
async function nextNumber(docType) {
  return writeQueue.enqueue(async () => {
    const normalizedType = String(docType || 'INVOICE').toUpperCase().trim();
    const prefixMap = {
      INVOICE: 'INV',
      ESTIMATE: 'EST',
      MEMO: 'MEMO',
    };
    const prefix = prefixMap[normalizedType] || normalizedType;

    // Fresh read of sequences tab
    const sequences = await getRows('sequences', true);
    const existing = sequences.find(
      (s) => String(s.doc_type || '').toUpperCase().trim() === normalizedType
    );

    let currentNo = 1;

    if (existing) {
      currentNo = parseInt(existing.next_no, 10);
      if (isNaN(currentNo) || currentNo <= 0) currentNo = 1;

      const nextNo = currentNo + 1;
      await updateRow('sequences', 'doc_type', existing.doc_type, {
        doc_type: normalizedType,
        next_no: nextNo,
      });
    } else {
      await appendRow('sequences', {
        doc_type: normalizedType,
        next_no: 2,
      });
    }

    const paddedNo = String(currentNo).padStart(4, '0');
    const docNo = `${prefix}-${paddedNo}`;

    invalidateCache('sequences');
    return docNo;
  });
}

module.exports = {
  getRows,
  appendRow,
  updateRow,
  deleteRow,
  nextNumber,
  invalidateCache,
  getSheetId,
  getCredentialsPath,
  handleGoogleApiError,
};
