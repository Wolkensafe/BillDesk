/**
 * featureFlags.js — Feature flag evaluation for additive modules.
 *
 * All add-on flags are strictly OFF by default.
 */

'use strict';

function isTruthyFlag(val) {
  if (val === true) return true;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'yes' || clean === 'on';
  }
  return false;
}

function isFalsyFlag(val) {
  if (val === false) return true;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'false' || clean === '0' || clean === 'no' || clean === 'off';
  }
  return false;
}

/**
 * Check whether Batch Costing, MRP, Price Tracking & Gross Profit Reporting add-on is enabled.
 * Default: OFF (false).
 *
 * Precedence:
 *   1. If process.env.ENABLE_BATCH_COSTING is explicitly 'false' -> false (global kill switch)
 *   2. If orgSettings?.batch_costing_enabled is explicitly set ('true'/'false') -> use org setting
 *   3. Else if process.env.ENABLE_BATCH_COSTING is 'true' -> true
 *   4. Otherwise -> false
 */
function isBatchCostingEnabled(orgSettings = null) {
  const envRaw = process.env.ENABLE_BATCH_COSTING;
  if (isFalsyFlag(envRaw)) return false;

  if (orgSettings && orgSettings.batch_costing_enabled !== undefined && orgSettings.batch_costing_enabled !== '') {
    return isTruthyFlag(orgSettings.batch_costing_enabled);
  }

  return isTruthyFlag(envRaw);
}

module.exports = {
  isBatchCostingEnabled,
};
