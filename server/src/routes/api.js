const express = require('express');
const router = express.Router();

const statusController = require('../controllers/statusController');
const authController = require('../controllers/authController');
const productController = require('../controllers/productController');
const customerController = require('../controllers/customerController');
const documentController = require('../controllers/documentController');
const dashboardController = require('../controllers/dashboardController');
const settingsController = require('../controllers/settingsController');
const teamController = require('../controllers/teamController');
const batchRoutes = require('./batchRoutes');
const supabaseAuth = require('../middlewares/supabaseAuth');
const requirePermission = require('../middlewares/requirePermission');
const { createRateLimiter } = require('../middlewares/rateLimiter');

const authRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 60 });

// Status & Health (always public)
router.get('/status', statusController.getStatus);

// Public Auth & Email OTP Verification Endpoints (rate-limited)
router.post('/auth/send-otp', authRateLimiter, authController.sendOtp);
router.post('/auth/verify-otp', authRateLimiter, authController.verifyOtp);
router.post('/auth/forgot-password/send-otp', authRateLimiter, authController.sendResetOtp);
router.post('/auth/forgot-password/verify-otp', authRateLimiter, authController.verifyResetOtp);
router.post('/auth/forgot-password/reset', authRateLimiter, authController.resetPassword);
router.post('/auth/signup', authRateLimiter, authController.signup);
router.post('/auth/login', authRateLimiter, authController.login);
router.get('/auth/me', authController.getMe);

// Supabase Authentication & Tenant Middleware (attaches req.orgId, req.permissions)
router.use(supabaseAuth);

// Authenticated Auth Endpoints
router.post('/auth/change-password', authRateLimiter, authController.changePassword);
router.get('/auth/organizations', authController.listOrganizations);

// ── Current-user introspection (after auth, before permission gates) ──
router.get('/auth/me/permissions', teamController.getMyPermissions);
router.get('/auth/my-organizations', teamController.getMyOrganizations);
router.get('/auth/module-registry', teamController.getModuleRegistry);

// ── Settings ──────────────────────────────────────────────────
router.get('/settings', requirePermission('settings', 'view'), settingsController.getSettings);
router.put('/settings', requirePermission('settings', 'manage_organization'), settingsController.updateSettings);

// ── Dashboard & Analytics ─────────────────────────────────────
router.get('/dashboard', requirePermission('dashboard', 'view'), dashboardController.getDashboard);
router.get('/analytics', requirePermission('dashboard', 'view'), dashboardController.getAnalytics);

// ── Products & Inventory ──────────────────────────────────────
router.get('/products', requirePermission('inventory', 'view'), productController.getProducts);
router.get('/products/:id', requirePermission('inventory', 'view'), productController.getProduct);
router.post('/products', requirePermission('inventory', 'create'), productController.createProduct);
router.post('/products/bulk', requirePermission('inventory', 'view'), productController.bulkUpsertProducts);
router.put('/products/:id', requirePermission('inventory', 'edit'), productController.updateProduct);
router.delete('/products/:id', requirePermission('inventory', 'delete'), productController.deleteProduct);
router.get('/stock-movements', requirePermission('inventory', 'view_movement_logs'), productController.getStockMovements);

// ── Batch Costing & Profit Add-On (Feature-Flagged) ───────────
router.use('/batches', batchRoutes);

// ── Customers ─────────────────────────────────────────────────
router.get('/customers', requirePermission('invoices', 'view'), customerController.getCustomers);
router.get('/customers/:id', requirePermission('invoices', 'view'), customerController.getCustomer);
router.post('/customers', requirePermission('invoices', 'create'), customerController.createCustomer);
router.put('/customers/:id', requirePermission('invoices', 'edit'), customerController.updateCustomer);

// ── Documents (Invoices, Estimates, Memos) ────────────────────
router.get('/documents', requirePermission('invoices', 'view'), documentController.getDocuments);
router.get('/documents/:id', requirePermission('invoices', 'view'), documentController.getDocument);
router.post('/documents', requirePermission('invoices', 'create'), documentController.createDocument);
router.put('/documents/:id', requirePermission('invoices', 'edit'), documentController.updateDocument);
router.patch('/documents/:id/status', requirePermission('invoices', 'mark_paid'), documentController.updateStatus);
router.post('/documents/:id/convert', requirePermission('estimates', 'convert_to_invoice'), documentController.convertEstimate);

// ── Team & Role Management ────────────────────────────────────
router.get('/team/roles', requirePermission('settings', 'view'), teamController.listRoles);
router.get('/team/roles/:id', requirePermission('settings', 'view'), teamController.getRole);
router.post('/team/roles', requirePermission('settings', 'manage_roles'), teamController.createRole);
router.put('/team/roles/:id', requirePermission('settings', 'manage_roles'), teamController.updateRole);
router.delete('/team/roles/:id', requirePermission('settings', 'manage_roles'), teamController.deleteRole);

router.get('/team/members', requirePermission('settings', 'manage_team'), teamController.listMembers);
router.get('/team/members/:id', requirePermission('settings', 'manage_team'), teamController.getMember);
router.post('/team/members', requirePermission('settings', 'manage_team'), teamController.addMember);
router.put('/team/members/:id', requirePermission('settings', 'manage_team'), teamController.updateMember);
router.delete('/team/members/:id', requirePermission('settings', 'manage_team'), teamController.removeMember);

module.exports = router;
