const { isConfigured } = require('../services/sheetService');
const { getSheetId, getCredentialsPath } = require('../config/googleSheets');

function getStatus(req, res) {
  const configured = isConfigured();
  const sheetId = getSheetId() || null;
  const keyPath = getCredentialsPath();

  res.json({
    success: true,
    data: {
      status: 'online',
      app: 'BillDesk API',
      version: '1.0.0',
      database: configured ? 'Google Sheets (Live)' : 'In-Memory Test Mode (Seed Data)',
      isGoogleSheetsConnected: configured,
      sheetId: sheetId ? `${sheetId.slice(0, 5)}...${sheetId.slice(-4)}` : null,
      credentialsPath: keyPath,
      instructions: configured
        ? 'Live connection active.'
        : 'To connect live Google Sheets: 1) Place service-account.json in server directory. 2) Set SHEET_ID in server/.env.',
    },
  });
}

module.exports = {
  getStatus,
};
