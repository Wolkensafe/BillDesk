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
    const { userId, currentPassword, newPassword, confirmPassword } = req.body;
    const result = await orgService.changePassword({
      userId,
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
 * Handle organization approval (supports both browser 1-click links and API calls)
 */
async function approve(req, res, next) {
  try {
    const token = req.query.token || req.body.token;
    const result = await orgService.approveOrganization(token);

    // If request accepts HTML (direct click from email in browser), render pretty page
    if (req.accepts('html') && !req.xhr && !req.headers['x-requested-with']) {
      return res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Organization Approved — BillDesk</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
            .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; max-width: 520px; width: 100%; padding: 32px; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5); text-align: center; }
            .icon { width: 64px; height: 64px; background: rgba(16, 185, 129, 0.15); color: #10b981; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 32px; margin: 0 auto 20px; border: 1px solid rgba(16, 185, 129, 0.3); }
            h1 { font-size: 24px; margin: 0 0 12px; color: #f8fafc; }
            p { color: #94a3b8; font-size: 15px; line-height: 1.5; margin: 0 0 24px; }
            .details { background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 16px; text-align: left; margin-bottom: 24px; font-size: 14px; }
            .details-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #1e293b; }
            .details-row:last-child { border-bottom: none; }
            .label { color: #64748b; }
            .val { color: #e2e8f0; font-weight: 600; }
            .btn { display: inline-block; background: #3b82f6; color: white; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 15px; transition: background 0.2s; }
            .btn:hover { background: #2563eb; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="icon">✓</div>
            <h1>Organization Approved!</h1>
            <p><strong>${result.org.orgName}</strong> has been successfully approved. Welcome email with login credentials has been dispatched.</p>
            <div class="details">
              <div class="details-row"><span class="label">Organization ID:</span><span class="val">${result.org.orgId}</span></div>
              <div class="details-row"><span class="label">User ID (Email):</span><span class="val">${result.org.email}</span></div>
              <div class="details-row"><span class="label">User ID (Phone):</span><span class="val">${result.org.phone}</span></div>
              <div class="details-row"><span class="label">Default Password:</span><span class="val" style="color: #60a5fa; font-family: monospace;">admin123</span></div>
              <div class="details-row"><span class="label">Database:</span><span class="val">${result.org.spreadsheetId || 'Connected'}</span></div>
            </div>
            <a href="http://localhost:3002" class="btn">Open BillDesk App</a>
          </div>
        </body>
        </html>
      `);
    }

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
    const list = orgService.listOrganizations();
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
