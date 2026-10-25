const { google } = require('googleapis');
const { getSheets, getSheetId } = require('./src/config/googleSheets');
const { DEFAULT_SETTINGS } = require('./src/services/settingsService');
require('dotenv').config();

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

async function setupTabs() {
  console.log('\n======================================================');
  console.log('🛠️ BillDesk Google Sheet Tabs & Column Setup');
  console.log('======================================================');

  try {
    const sheets = getSheets();
    const spreadsheetId = getSheetId();

    console.log(`Connecting to Spreadsheet ID: ${spreadsheetId}...`);
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    const existingTabs = (meta.data.sheets || []).map((s) => s.properties.title);
    console.log('Existing tabs found:', existingTabs);

    // 1. Ensure all expected tabs exist
    const tabsToCreate = Object.keys(EXPECTED_HEADERS).filter(
      (t) => !existingTabs.includes(t)
    );

    if (tabsToCreate.length > 0) {
      console.log('Creating missing tabs:', tabsToCreate);
      const requests = tabsToCreate.map((title) => ({
        addSheet: { properties: { title } },
      }));
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests },
      });
      console.log('✅ Missing tabs created successfully.');
    }

    // 2. Check and append headers for each tab
    for (const [tabName, expectedCols] of Object.entries(EXPECTED_HEADERS)) {
      console.log(`Checking headers for '${tabName}'...`);
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${tabName}!1:1`,
      });

      const currentHeaders = (res.data.values && res.data.values[0]) || [];

      if (currentHeaders.length === 0) {
        // Tab is completely empty, insert full headers row
        console.log(`Writing full header row to empty tab '${tabName}'...`);
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `${tabName}!A1:${colIndexToA1(expectedCols.length - 1)}1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [expectedCols] },
        });
      } else {
        // Find missing columns to append at the end
        const lowerCurrent = currentHeaders.map((h) => String(h).trim().toLowerCase());
        const missing = expectedCols.filter((col) => !lowerCurrent.includes(col.toLowerCase()));

        if (missing.length > 0) {
          console.log(`Appending missing columns to '${tabName}':`, missing);
          const startColIndex = currentHeaders.length;
          const endColIndex = startColIndex + missing.length - 1;
          const startLetter = colIndexToA1(startColIndex);
          const endLetter = colIndexToA1(endColIndex);

          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `${tabName}!${startLetter}1:${endLetter}1`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: [missing] },
          });
          console.log(`✅ Appended ${missing.length} new column(s) to '${tabName}'.`);
        } else {
          console.log(`Tab '${tabName}' headers are already complete.`);
        }
      }
    }

    // 3. Populate default settings if settings tab is empty
    const settingsRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: 'settings!A2:B',
    });
    const currentSettingsRows = settingsRes.data.values || [];

    if (currentSettingsRows.length === 0) {
      console.log('Populating default settings rows in settings tab...');
      const defaultRows = Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, v]);
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: 'settings!A:B',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: defaultRows },
      });
      console.log('✅ Default settings rows added.');
    }

    // 4. Populate sequences tab if empty
    const sequencesRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: 'sequences!A2:B',
    });
    const currentSeqRows = sequencesRes.data.values || [];

    if (currentSeqRows.length === 0) {
      console.log('Populating initial document sequences in sequences tab...');
      const seqRows = [
        ['INVOICE', 1],
        ['ESTIMATE', 1],
        ['MEMO', 1],
      ];
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: 'sequences!A:B',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: seqRows },
      });
      console.log('✅ Initial sequences added.');
    }

    console.log('\n🎉 Google Sheets setup & synchronization completed successfully!\n');
  } catch (err) {
    console.error('\n❌ Setup error:', err.message);
    if (!process.env.SHEET_ID) {
      console.log('💡 Note: Set SHEET_ID in server/.env and add service-account.json before running setup:tabs.\n');
    }
  }
}

setupTabs();
