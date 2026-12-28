/**
 * batchRoutes.js — Add-on API routes for batch inventory, purchases, opening stock, and reports.
 */

'use strict';

const express = require('express');
const router = express.Router();
const batchController = require('../controllers/batchController');
const requirePermission = require('../middlewares/requirePermission');

router.get('/status', requirePermission('inventory', 'view'), batchController.getStatus);
router.get('/suppliers', requirePermission('inventory', 'view'), batchController.listSuppliers);
router.post('/suppliers', requirePermission('inventory', 'create'), batchController.createSupplier);
router.get('/', requirePermission('inventory', 'view'), batchController.listBatches);
router.get('/opening-summary', requirePermission('inventory', 'view'), batchController.getOpeningSummary);
router.post('/opening/import', requirePermission('inventory', 'create'), batchController.importOpeningBatches);
router.post('/purchase', requirePermission('inventory', 'create'), batchController.createPurchaseBatch);
router.post('/opening', requirePermission('inventory', 'create'), batchController.createOpeningBatch);
router.get('/price-changes', requirePermission('dashboard', 'view'), batchController.getPriceChanges);
router.get('/allocations/:docId', requirePermission('invoices', 'view'), batchController.getAllocationsForDoc);
router.post('/returns', requirePermission('invoices', 'edit'), batchController.recordSalesReturn);
router.post('/losses', requirePermission('inventory', 'edit'), batchController.recordBatchLoss);
router.post('/reconcile', requirePermission('inventory', 'edit'), batchController.reconcileBatches);
router.get('/reports', requirePermission('dashboard', 'view'), batchController.getDashboardReport);
router.get('/alerts/config', requirePermission('settings', 'view'), batchController.getAlertConfig);
router.put('/alerts/config', requirePermission('settings', 'view'), batchController.updateAlertConfig);

module.exports = router;
