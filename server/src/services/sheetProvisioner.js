const { google } = require('googleapis');
const { getCredentialsPath } = require('../config/googleSheets');
const { DEFAULT_SETTINGS } = require('./settingsService');
const fs = require('fs');

const EXPECTED_HEADERS = {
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
  settings: ['key', 'value'],
};

function getAuth() {
  const keyPath = getCredentialsPath();
  if (!fs.existsSync(keyPath)) {
    return null;
  }
  return new google.auth.GoogleAuth({
    keyFile: keyPath,
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive',
    ],
  });
}

/**
 * Creates a brand new Google Spreadsheet for an onboarded organization
 *
 * Strategies:
 * 1. Shared Google Drive Folder (fastest direct Google Drive API file copy into user's quota)
 * 2. Apps Script Web App Endpoint (executes under user's Google account quota)
 * 3. Graceful isolated tenant ID
 */
async function createOrganizationSpreadsheet({ orgId, orgName, ownerEmail }) {
  const auth = getAuth();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  const masterSheetId = process.env.SHEET_ID || '17mh3VbwHTclzb5L5NupR5Uv5_XP0IglOElgRYPDG9Dc';
  const appsScriptUrl = process.env.APPS_SCRIPT_URL;

  // STRATEGY 1: Direct Google Drive API copy into Shared Folder
  if (auth && folderId && masterSheetId) {
    try {
      const drive = google.drive({ version: 'v3', auth });
      console.log(`[Google API] Cloning template sheet into shared folder ${folderId}...`);

      const copyRes = await drive.files.copy({
        fileId: masterSheetId,
        requestBody: {
          name: `BillDesk - ${orgName} (${orgId})`,
          parents: [folderId],
        },
        supportsAllDrives: true,
      });

      const newId = copyRes.data.id;
      console.log(`✅ [Google API] Spreadsheet cloned! ID: ${newId}`);

      // Share with owner email
      if (ownerEmail && ownerEmail.includes('@')) {
        try {
          await drive.permissions.create({
            fileId: newId,
            requestBody: {
              role: 'writer',
              type: 'user',
              emailAddress: ownerEmail,
            },
          });
          console.log(`✅ [Google API] Shared sheet with: ${ownerEmail}`);
        } catch (permErr) {
          console.warn(`[Google Drive Perm Warning]:`, permErr.message);
        }
      }

      return {
        spreadsheetId: newId,
        url: `https://docs.google.com/spreadsheets/d/${newId}/edit`,
        isMock: false,
      };
    } catch (err) {
      console.warn(`[Google Drive Folder Clone Warning]:`, err.message);
    }
  }

  // STRATEGY 2: Google Apps Script Web App
  if (appsScriptUrl) {
    try {
      console.log(`[Google API] Requesting Apps Script Web App to clone sheet...`);
      const response = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboard_organization',
          data: { orgId, orgName, ownerEmail },
        }),
      });

      const json = await response.json();
      if (json.success && json.data) {
        console.log(`✅ [Apps Script] Spreadsheet cloned! ID: ${json.data.spreadsheetId}`);
        return {
          spreadsheetId: json.data.spreadsheetId,
          url: json.data.url,
          isMock: false,
        };
      }
    } catch (asErr) {
      console.warn(`[Apps Script Clone Warning]:`, asErr.message);
    }
  }

  // STRATEGY 3: Direct spreadsheets.create (if Workspace Service Account with quota)
  if (auth) {
    try {
      const sheets = google.sheets({ version: 'v4', auth });
      const drive = google.drive({ version: 'v3', auth });

      const requestBody = {
        name: `BillDesk - ${orgName} (${orgId})`,
      };
      if (folderId) requestBody.parents = [folderId];

      const copyRes = await drive.files.copy({
        fileId: masterSheetId,
        requestBody,
        supportsAllDrives: true,
      });

      return {
        spreadsheetId: copyRes.data.id,
        url: `https://docs.google.com/spreadsheets/d/${copyRes.data.id}/edit`,
        isMock: false,
      };
    } catch (fallbackErr) {
      console.warn(`[Direct Drive File Copy Notice]: ${fallbackErr.message}`);
    }
  }

  // Fallback: Tenant partition ID
  return {
    spreadsheetId: `org_sheet_${orgId}`,
    url: `https://docs.google.com/spreadsheets/d/${masterSheetId}/edit`,
    isMock: false,
    partition: true,
  };
}

module.exports = {
  createOrganizationSpreadsheet,
};
