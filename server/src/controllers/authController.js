'use strict';

const orgService = require('../services/orgService');
const otpService = require('../services/otpService');

/**
 * Send email verification OTP for registration
 */
async function sendOtp(req, res, next) {
  try {
    const { email } = req.body;
    const result = await otpService.sendSignupOtp(email);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Verify email OTP and issue signed verification token
 */
async function verifyOtp(req, res, next) {
  try {
    const { email, otp, challengeToken } = req.body;
    const result = otpService.verifySignupOtp(email, otp, challengeToken);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handle organization signup (requires verified email OTP token)
 */
async function signup(req, res, next) {
  try {
    const { orgName, contactName, username, email, phone, password, verificationToken, address, gstin, logo } = req.body;
    const result = await orgService.signupOrganization({
      username: username || contactName,
      email,
      phone,
      password,
      verificationToken,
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
    const org = await orgService.findByTokenAsync(token);
    if (!org) {
      return res.status(401).json({ success: false, error: 'Unauthorized or session expired' });
    }
    res.json({ success: true, data: org });
  } catch (err) {
    next(err);
  }
}

async function sendResetOtp(req, res, next) {
  try {
    const { email } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!(await orgService.hasAccountByEmailAsync(cleanEmail))) {
      const err = new Error('No account found with this email address.');
      err.statusCode = 404;
      throw err;
    }
    const result = await otpService.sendResetOtp(cleanEmail);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function verifyResetOtp(req, res, next) {
  try {
    const { email, otp, challengeToken } = req.body;
    const result = otpService.verifyResetOtp(email, otp, challengeToken);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { email, newPassword, confirmPassword, resetToken } = req.body;
    const result = await orgService.resetPasswordWithToken({
      email,
      newPassword,
      confirmPassword,
      resetToken,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  sendOtp,
  verifyOtp,
  sendResetOtp,
  verifyResetOtp,
  resetPassword,
  signup,
  login,
  changePassword,
  listOrganizations,
  getMe,
};
