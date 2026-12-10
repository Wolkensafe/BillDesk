'use strict';

const orgService = require('../services/orgService');

/**
 * Handle organization signup
 */
async function signup(req, res, next) {
  try {
    const { orgName, contactName, username, email, phone, address, gstin, logo } = req.body;
    const result = await orgService.signupOrganization({
      username: username || contactName,
      email,
      phone,
      logo,
      orgName: orgName || username,
      contactName: contactName || username,
      address,
      gstin,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handle user login (email or phone + password)
 */
async function login(req, res, next) {
  try {
    const { userId, password } = req.body;
    const result = await orgService.login({ userId, password });
    res.json({
      success: true,
      message: 'Login successful',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handle first-time or regular password change
 */
async function changePassword(req, res, next) {
  try {
    if (!req.user || req.isGuest) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const { userId, currentPassword, newPassword, confirmPassword } = req.body;
    const allowedIds = new Set(
      [req.memberId, req.user.memberId, req.user.employeeId, req.user.orgId, req.user.email, req.user.userId]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase())
    );
    if (userId && !allowedIds.has(String(userId).toLowerCase())) {
      return res.status(403).json({ success: false, error: 'Forbidden: cannot change another user password' });
    }
    const effectiveUserId = userId || req.memberId || req.user.orgId || req.user.email;
    const result = await orgService.changePassword({
      userId: effectiveUserId,
      currentPassword,
      newPassword,
      confirmPassword,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handle organization approval
 */
async function approve(req, res, next) {
  try {
    const token = req.query.token || req.body.token;
    const result = await orgService.approveOrganization(token);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handle organization rejection
 */
async function reject(req, res, next) {
  try {
    const token = req.query.token || req.body.token;
    const reason = req.query.reason || req.body.reason;
    const result = await orgService.rejectOrganization(token, reason);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * List organizations (for admin review)
 */
async function listOrganizations(req, res, next) {
  try {
    if (!req.user || req.isGuest) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const adminEmails = [process.env.ADMIN_EMAIL, process.env.PROVISIONING_EMAIL]
      .filter(Boolean)
      .map((e) => e.trim().toLowerCase());
    const userEmail = String(req.user.email || '').trim().toLowerCase();
    if (!userEmail || !adminEmails.includes(userEmail)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Admin access required' });
    }
    const list = orgService.listOrganizations({ includeTokens: true });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
}

/**
 * Get current session user
 */
async function getMe(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.replace(/^Bearer\s+/i, '');
    const org = orgService.findByToken(token);
    if (!org) {
      return res.status(401).json({ success: false, error: 'Unauthorized or session expired' });
    }
    res.json({ success: true, data: org });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  signup,
  login,
  changePassword,
  approve,
  reject,
  listOrganizations,
  getMe,
};
