/**
 * batchController.js — HTTP handlers for batch costing, purchases, opening stock,
 * allocations, returns, losses, and reports.
 */

'use strict';

const batchService = require('../services/batchService');
const profitReportService = require('../services/profitReportService');

function canViewFinancials(req) {
  if (req.isGuest) return true;
  const perms = req.permissions;
  if (!perms) return false;
  if (perms['*'] && perms['*'].includes('*')) return true;
  const dash = perms.dashboard;
  return Array.isArray(dash) && dash.includes('view') && dash.includes('view_financials');
}

async function getStatus(req, res, next) {
  try {
    const status = await batchService.getBatchStatus();
    res.json({
      success: true,
      data: {
        ...status,
        can_view_financials: canViewFinancials(req),
      },
    });
  } catch (err) { next(err); }
}

async function listSuppliers(req, res, next) {
  try {
    const suppliers = await batchService.listSuppliers();
    res.json({ success: true, data: suppliers });
  } catch (err) { next(err); }
}

async function createSupplier(req, res, next) {
  try {
    const supplier = await batchService.createSupplier(req.body);
    res.status(201).json({ success: true, data: supplier });
  } catch (err) { next(err); }
}

async function listBatches(req, res, next) {
  try {
    const { productId, includeEmpty } = req.query;
    const batches = await batchService.listBatches({
      product_id: productId || null,
      include_empty: includeEmpty === 'true' || includeEmpty === '1',
      canViewFinancials: canViewFinancials(req),
    });
    res.json({ success: true, data: batches });
  } catch (err) { next(err); }
}

async function getOpeningSummary(req, res, next) {
  try {
    const summary = await batchService.getOpeningSummary();
    res.json({ success: true, data: summary });
  } catch (err) { next(err); }
}

async function importOpeningBatches(req, res, next) {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
    const result = await batchService.importOpeningBatches({
      rows: req.body?.rows,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function createPurchaseBatch(req, res, next) {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
    const batch = await batchService.createPurchaseBatch({
      ...req.body,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    res.status(201).json({ success: true, data: batch });
  } catch (err) { next(err); }
}

async function createOpeningBatch(req, res, next) {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
    const batch = await batchService.createOpeningBatch({
      ...req.body,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    res.status(201).json({ success: true, data: batch });
  } catch (err) { next(err); }
}

async function getPriceChanges(req, res, next) {
  try {
    const { productId } = req.query;
    const changes = await batchService.getPriceChanges({
      product_id: productId || null,
      canViewFinancials: canViewFinancials(req),
    });
    res.json({ success: true, data: changes });
  } catch (err) { next(err); }
}

async function getAllocationsForDoc(req, res, next) {
  try {
    const allocs = await batchService.getAllocationsForDoc(req.params.docId);
    res.json({ success: true, data: allocs });
  } catch (err) { next(err); }
}

async function recordSalesReturn(req, res, next) {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
    const result = await batchService.recordSalesReturn({
      ...req.body,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function recordBatchLoss(req, res, next) {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
    const result = await batchService.recordBatchLoss({
      ...req.body,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function reconcileBatches(req, res, next) {
  try {
    const { productId, mode } = req.body || req.query;
    const result = await batchService.reconcileBatches({
      product_id: productId || null,
      mode: mode || 'CHECK',
    });
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function getDashboardReport(req, res, next) {
  try {
    const report = await profitReportService.getBatchDashboardReport({
      canViewFinancials: canViewFinancials(req),
    });
    res.json({ success: true, data: report });
  } catch (err) { next(err); }
}

async function getAlertConfig(req, res, next) {
  try {
    const cfg = await profitReportService.getAlertConfig();
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
}

async function updateAlertConfig(req, res, next) {
  try {
    const cfg = await profitReportService.updateAlertConfig(req.body);
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
}

module.exports = {
  getStatus,
  listSuppliers,
  createSupplier,
  listBatches,
  getOpeningSummary,
  importOpeningBatches,
  createPurchaseBatch,
  createOpeningBatch,
  getPriceChanges,
  getAllocationsForDoc,
  recordSalesReturn,
  recordBatchLoss,
  reconcileBatches,
  getDashboardReport,
  getAlertConfig,
  updateAlertConfig,
};
