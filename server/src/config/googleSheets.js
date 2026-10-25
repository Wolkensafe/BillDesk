const path = require('path');
const fs = require('fs');
const { google } = require('googleapis');
require('dotenv').config();

let sheetsClient = null;

function getCredentialsPath() {
  const searchPaths = [
    process.env.SERVICE_ACCOUNT_KEY_PATH && path.isAbsolute(process.env.SERVICE_ACCOUNT_KEY_PATH) ? process.env.SERVICE_ACCOUNT_KEY_PATH : null,
    process.env.SERVICE_ACCOUNT_KEY_PATH ? path.resolve(process.cwd(), process.env.SERVICE_ACCOUNT_KEY_PATH) : null,
    path.resolve(__dirname, '../../service-account.json'),
    path.resolve(process.cwd(), 'service-account.json'),
    path.resolve(process.cwd(), 'server/service-account.json'),
  ].filter(Boolean);

  for (const p of searchPaths) {
    if (fs.existsSync(p)) return p;
  }

  return path.resolve(__dirname, '../../service-account.json');
}

function getSheetId() {
  return process.env.SHEET_ID;
}

function initSheetsClient() {
  const sheetId = getSheetId();
  const keyPath = getCredentialsPath();

  if (!sheetId) {
    throw new Error('SHEET_ID is not configured in .env');
  }

  if (!fs.existsSync(keyPath)) {
    throw new Error(`Service account key file not found at: ${keyPath}. Please place your service-account.json file there.`);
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

module.exports = {
  getSheets,
  getSheetId,
  getCredentialsPath,
};
