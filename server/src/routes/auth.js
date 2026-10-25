const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// Public Auth endpoints
router.post('/signup', authController.signup);
router.post('/login', authController.login);
router.post('/change-password', authController.changePassword);

// Approval & Rejection endpoints (supports GET for email clicks, POST for API)
router.get('/approve', authController.approve);
router.post('/approve', authController.approve);
router.get('/reject', authController.reject);
router.post('/reject', authController.reject);

// Current user profile & organizations list
router.get('/me', authController.getMe);
router.get('/organizations', authController.listOrganizations);

module.exports = router;
