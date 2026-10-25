const sheetService = require('./sheetService');
const sheets = require('./sheets');

const PREFIX_MAP = {
  INVOICE: 'INV',
  ESTIMATE: 'EST',
  MEMO: 'MEMO',
};

/**
 * Returns the next document number for the specified type (e.g., INV-0001, EST-0001, MEMO-0001)
 * and increments the sequences tab in Google Sheets using the write-queue mutex.
 */
async function getNextDocNumber(docType) {
  if (sheetService.isConfigured()) {
    return sheets.nextNumber(docType);
  }

  // Fallback for in-memory test mode
  const normalizedType = String(docType).toUpperCase().trim();
  const prefix = PREFIX_MAP[normalizedType] || normalizedType;

  const rows = await sheetService.readTab('sequences');
  const existingRow = rows.find(
    (r) => String(r.doc_type || '').toUpperCase().trim() === normalizedType
  );

  let currentNo = 1;
  let rowIndexToUpdate = null;

  if (existingRow) {
    currentNo = parseInt(existingRow.next_no, 10);
    if (isNaN(currentNo) || currentNo <= 0) {
      currentNo = 1;
    }
    rowIndexToUpdate = existingRow._rowIndex;
  }

  const paddedNo = String(currentNo).padStart(4, '0');
  const docNo = `${prefix}-${paddedNo}`;
  const nextNo = currentNo + 1;

  if (rowIndexToUpdate) {
    await sheetService.updateRow('sequences', rowIndexToUpdate, {
      doc_type: normalizedType,
      next_no: nextNo,
    });
  } else {
    await sheetService.appendRow('sequences', {
      doc_type: normalizedType,
      next_no: nextNo,
    });
  }

  return docNo;
}

module.exports = {
  getNextDocNumber,
  PREFIX_MAP,
};
