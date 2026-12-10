'use strict';

/**
 * authNotifyController.js
 *
 * Public endpoints for signup notification and org approval/rejection.
 * These are intentionally outside the supabaseAuth middleware so that:
 *   - New users can submit signup requests before they have an account.
 *   - Admin approve/reject links work via URL tokens (no login needed).
 */

const crypto = require('crypto');
const emailService = require('../services/emailService');

/**
 * POST /api/auth/notify-signup
 * Called by the frontend after Supabase signup to trigger the
 * provisioning email to contact@wolkensafe.com.
 *
 * Body: { username, email, phone, orgName }
 */
async function notifySignup(req, res) {
  try {
    const { username, email, phone, orgName } = req.body || {};

    if (!username && !email) {
      return res.status(400).json({ success: false, error: 'username or email is required' });
    }

    // Build a lightweight org-like object the email service expects
    const org = {
      orgId: `supabase_${Date.now()}`,
      orgName: (orgName || username || 'Organization').trim(),
      username: (username || '').trim(),
      contactName: (username || '').trim(),
      email: (email || '').trim(),
      phone: (phone || '').trim(),
      // Generate a one-time token for approve / reject links.
      // We embed the supabase email in it so the admin can identify the user.
      approvalToken: crypto
        .createHash('sha256')
        .update(`${email || username}:${Date.now()}:billdesk_notify`)
        .digest('hex'),
    };

    const result = await emailService.sendApprovalRequestEmail(org);

    return res.json({
      success: true,
      delivered: result.delivered || false,
      previewMode: result.previewMode || false,
      message: result.previewMode
        ? 'Signup received. Email preview logged to server console (SMTP not configured yet).'
        : `Approval request sent to ${emailService.ADMIN_EMAIL}`,
    });
  } catch (err) {
    console.error('[notifySignup] Error:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { notifySignup };

