const sheetService = require('./sheetService');

const PREFIX_MAP = {
  INVOICE: 'INV',
  ESTIMATE: 'EST',
  MEMO: 'MEMO',
};

/**
 * Returns the next document number for the specified type (e.g., INV-0001, EST-0001, MEMO-0001)
 * and increments the sequences table in SQLite atomically.
 */
async function getNextDocNumber(docType) {
  return sheetService.nextNumber(docType);
}

module.exports = {
  getNextDocNumber,
  PREFIX_MAP,
};
