/**
 * sheetService.js — Facade delegating to active data adapter (Supabase or SQLite).
 */

'use strict';

const supabaseAdapter = require('./supabaseAdapter');
const sqlite = require('./sqlite');

function getActiveAdapter() {
  return supabaseAdapter.isConfigured() ? supabaseAdapter : sqlite;
}

module.exports = {
  isConfigured: () => true,
  readTab: (...args) => getActiveAdapter().readTab ? getActiveAdapter().readTab(...args) : getActiveAdapter().getRows(...args),
  getRows: (...args) => getActiveAdapter().getRows(...args),
  appendRow: (...args) => getActiveAdapter().appendRow(...args),
  appendRows: (...args) => getActiveAdapter().appendRows(...args),
  appendRowsBatch: (...args) => getActiveAdapter().appendRowsBatch(...args),
  updateRow: (...args) => getActiveAdapter().updateRow(...args),
  deleteRow: (...args) => getActiveAdapter().deleteRow(...args),
  nextNumber: (...args) => getActiveAdapter().nextNumber(...args),
  invalidateCache: (...args) => getActiveAdapter().invalidateCache(...args),
  TAB_SCHEMAS: supabaseAdapter.TAB_SCHEMAS,
  PRIMARY_KEYS: supabaseAdapter.PRIMARY_KEYS,
};
