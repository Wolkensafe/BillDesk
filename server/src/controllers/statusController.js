const { isConfigured } = require('../services/sheetService');
const { getSheetId, getCredentialsPath } = require('../config/googleSheets');

function getStatus(req, res) {
  const sheetId = getSheetId() || null;
  const keyPath = getCredentialsPath();

  res.json({
    success: true,
    data: {
      status: 'online',
      app: 'BillDesk API',
      version: '1.0.0',
      database: 'SQLite (billdesk.db)',
      isDatabaseConnected: true,
      mode: 'SQLITE',
      sheetId: sheetId ? `${sheetId.slice(0, 5)}...${sheetId.slice(-4)}` : null,
      credentialsPath: keyPath,
      instructions: 'BillDesk is running on SQLite database.',
    },
  });
}

module.exports = {
  getStatus,
};
