const express = require('express');
const router = express.Router();

const statusController = require('../controllers/statusController');
const productController = require('../controllers/productController');
const customerController = require('../controllers/customerController');
const documentController = require('../controllers/documentController');
const dashboardController = require('../controllers/dashboardController');
const settingsController = require('../controllers/settingsController');
const authRoutes = require('./auth');

// Auth & Multi-Tenant Organizations
router.use('/auth', authRoutes);

// Status & Health
router.get('/status', statusController.getStatus);

// Settings
router.get('/settings', settingsController.getSettings);
router.put('/settings', settingsController.updateSettings);

// Dashboard
router.get('/dashboard', dashboardController.getDashboard);

// Products & Inventory
router.get('/products', productController.getProducts);
router.get('/products/:id', productController.getProduct);
router.post('/products', productController.createProduct);
router.put('/products/:id', productController.updateProduct);
router.delete('/products/:id', productController.deleteProduct);
router.get('/stock-movements', productController.getStockMovements);

// Customers
router.get('/customers', customerController.getCustomers);
router.get('/customers/:id', customerController.getCustomer);
router.post('/customers', customerController.createCustomer);
router.put('/customers/:id', customerController.updateCustomer);

// Documents (Invoices, Estimates, Memos)
router.get('/documents', documentController.getDocuments);
router.get('/documents/:id', documentController.getDocument);
router.post('/documents', documentController.createDocument);
router.patch('/documents/:id/status', documentController.updateStatus);
router.post('/documents/:id/convert', documentController.convertEstimate);

module.exports = router;
