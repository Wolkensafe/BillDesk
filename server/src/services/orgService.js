/**
 * orgService.js — SQLite Organization & Auth Service for BillDesk.
 *
 * Persists organizations in the SQLite `organizations` table.
 * Automatically imports existing organizations from organizations.json on first run.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const emailService = require('./emailService');
const sheetProvisioner = require('./sheetProvisioner');

const DATA_DIR = path.resolve(__dirname, '../../data');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'organizations.json');

function hashPassword(password) {
  const salt = 'billdesk_salt_2026';
  return crypto.createHash('sha256').update(password + salt).digest('hex');
}

function rowToOrg(row) {
  if (!row) return null;
  return {
    orgId: row.org_id,
    orgName: row.org_name,
    username: row.username || '',
    contactName: row.contact_name || '',
    email: row.email,
    phone: row.phone || '',
    logo: row.logo || '',
    address: row.address || '',
    gstin: row.gstin || '',
    status: row.status,
    approvalToken: row.approval_token || '',
    createdAt: row.created_at,
    approvedAt: row.approved_at || null,
    rejectedAt: row.rejected_at || null,
    rejectionReason: row.rejection_reason || null,
    spreadsheetId: row.spreadsheet_id || null,
    userId: row.user_id || '',
    phoneAlias: row.phone_alias || '',
    passwordHash: row.password_hash || '',
    mustChangePassword: Boolean(row.must_change_password),
    currentSessionToken: row.current_session_token || '',
    passwordChangedAt: row.password_changed_at || null,
  };
}

function orgToRow(org) {
  return {
    org_id: org.orgId,
    org_name: org.orgName,
    username: org.username || '',
    contact_name: org.contactName || '',
    email: org.email,
    phone: org.phone || '',
    logo: org.logo || '',
    address: org.address || '',
    gstin: org.gstin || '',
    status: org.status || 'PENDING_APPROVAL',
    approval_token: org.approvalToken || '',
    created_at: org.createdAt || new Date().toISOString(),
    approved_at: org.approvedAt || '',
    rejected_at: org.rejectedAt || '',
    rejection_reason: org.rejectionReason || '',
    spreadsheet_id: org.spreadsheetId || '',
    user_id: org.userId || org.email,
    phone_alias: org.phoneAlias || org.phone,
    password_hash: org.passwordHash || '',
    must_change_password: org.mustChangePassword ? 1 : 0,
    current_session_token: org.currentSessionToken || '',
    password_changed_at: org.passwordChangedAt || '',
  };
}

function saveOrg(org) {
  const row = orgToRow(org);
  const cols = Object.keys(row);
  const placeholders = cols.map(() => '?').join(', ');
  const sql = `INSERT OR REPLACE INTO organizations (${cols.join(', ')}) VALUES (${placeholders})`;
  db.prepare(sql).run(...cols.map((c) => row[c]));
}

function getAllOrgs() {
  const rows = db.prepare('SELECT * FROM organizations').all();
  return rows.map(rowToOrg);
}

// ── One-time Migration from organizations.json ────────────────────────────────
function migrateFromJsonIfNeeded() {
  if (!fs.existsSync(LEGACY_JSON_FILE)) return;
  try {
    const content = fs.readFileSync(LEGACY_JSON_FILE, 'utf8');
    const orgs = JSON.parse(content);
    if (Array.isArray(orgs)) {
      const insert = db.transaction((list) => {
        for (const org of list) {
          const exists = db.prepare('SELECT org_id FROM organizations WHERE org_id = ?').get(org.orgId);
          if (!exists) {
            saveOrg(org);
          }
        }
      });
      insert(orgs);
      console.log(`✅ Migrated ${orgs.length} organizations from organizations.json into SQLite.`);
    }
    // Rename to .migrated for safe archive
    const migratedPath = `${LEGACY_JSON_FILE}.migrated`;
    if (!fs.existsSync(migratedPath)) {
      fs.renameSync(LEGACY_JSON_FILE, migratedPath);
    }
  } catch (err) {
    console.error('Warning: could not migrate organizations.json:', err.message);
  }
}

// Run migration on startup
migrateFromJsonIfNeeded();

/**
 * Onboard Google Sheet for approved organization using direct Google Sheets API (if configured)
 */
async function setupOrgSpreadsheet(org) {
  try {
    const result = await sheetProvisioner.createOrganizationSpreadsheet({
      orgId: org.orgId,
      orgName: org.orgName,
      ownerEmail: org.email,
    });
    return result.spreadsheetId;
  } catch (err) {
    console.error(`[Org Setup Error] Failed to create Google Sheet:`, err.message);
    return `org_sheet_${org.orgId}`;
  }
}

/**
 * Register a new organization (Pending Approval)
 */
async function signupOrganization({
  username,
  email,
  phone,
  logo = '',
  orgName = '',
  contactName = '',
  address = '',
  gstin = '',
}) {
  const cleanUsername = String(username || contactName || '').trim();
  const cleanOrgName = String(orgName || cleanUsername || 'Organization').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '').trim();
  const cleanLogo = String(logo || '').trim();

  if (!cleanUsername && !cleanOrgName) {
    throw new Error('Username or Organization name is required.');
  }
  if (!cleanEmail || !cleanPhone) {
    throw new Error('Email address and phone number are required.');
  }

  // Check for duplicates
  const orgs = getAllOrgs();
  const existing = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanEmail;
    const phoneMatch = cleanPhone && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhone;
    const usernameMatch = cleanUsername && o.username && o.username.toLowerCase() === cleanUsername.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch;
  });

  if (existing) {
    if (existing.status === 'PENDING_APPROVAL') {
      throw new Error('An organization with this username, email or phone is already pending administrator approval.');
    }
    throw new Error('An organization with this username, email or phone is already registered.');
  }

  const orgId = `org_${Date.now()}`;
  const approvalToken = crypto.randomBytes(24).toString('hex');

  const newOrg = {
    orgId,
    orgName: cleanOrgName,
    username: cleanUsername,
    contactName: String(contactName || cleanUsername).trim(),
    email: cleanEmail,
    phone: cleanPhone,
    logo: cleanLogo,
    address: String(address || '').trim(),
    gstin: String(gstin || '').trim(),
    status: 'PENDING_APPROVAL',
    approvalToken,
    createdAt: new Date().toISOString(),
    approvedAt: null,
    spreadsheetId: null,
    userId: cleanUsername || cleanEmail,
    phoneAlias: cleanPhone,
    passwordHash: hashPassword('admin123'),
    mustChangePassword: true,
  };

  saveOrg(newOrg);

  // Send approval email to admin
  const emailResult = await emailService.sendApprovalRequestEmail(newOrg);

  return {
    success: true,
    message: 'Registration submitted successfully. Approval request sent to administrator (wolkensafe@gmail.com).',
    orgId: newOrg.orgId,
    orgName: newOrg.orgName,
    username: newOrg.username,
    logo: newOrg.logo,
    status: newOrg.status,
    emailResult,
    _devApprovalToken: approvalToken,
  };
}

/**
 * Approve organization using approval token
 */
async function approveOrganization(token) {
  if (!token) {
    throw new Error('Approval token is required.');
  }

  const orgs = getAllOrgs();
  const org = orgs.find((o) => o.approvalToken === token);
  if (!org) {
    throw new Error('Invalid or expired approval token.');
  }

  if (org.status === 'APPROVED') {
    return {
      success: true,
      alreadyApproved: true,
      message: 'Organization has already been approved.',
      org: sanitizeOrg(org),
    };
  }

  // 1. Setup organization spreadsheet database
  const spreadsheetId = await setupOrgSpreadsheet(org);

  // 2. Activate organization
  org.status = 'APPROVED';
  org.approvedAt = new Date().toISOString();
  org.spreadsheetId = spreadsheetId;
  org.passwordHash = hashPassword('admin123');
  org.mustChangePassword = true;

  saveOrg(org);

  // 3. Send welcome & credentials email
  await emailService.sendOrganizationApprovedEmail(org);

  return {
    success: true,
    message: `Organization "${org.orgName}" has been successfully approved!`,
    org: sanitizeOrg(org),
    credentials: {
      userId: org.email,
      phoneUserId: org.phone,
      defaultPassword: 'admin123',
      mustChangePassword: true,
    },
  };
}

/**
 * Reject organization using approval token
 */
async function rejectOrganization(token, reason = 'Registration request declined') {
  const orgs = getAllOrgs();
  const org = orgs.find((o) => o.approvalToken === token);
  if (!org) {
    throw new Error('Invalid or expired approval token.');
  }

  org.status = 'REJECTED';
  org.rejectedAt = new Date().toISOString();
  org.rejectionReason = reason;

  saveOrg(org);

  return {
    success: true,
    message: `Organization "${org.orgName}" has been rejected.`,
    org: sanitizeOrg(org),
  };
}

/**
 * Authenticate user with Username, Email or Phone + Password
 */
async function login({ userId, password }) {
  if (!userId || !password) {
    throw new Error('User ID (Username, Email or Phone) and Password are required.');
  }

  const cleanUserId = String(userId).trim();
  const cleanPhoneInput = cleanUserId.replace(/[^\d+]/g, '');

  const orgs = getAllOrgs();
  const org = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanUserId.toLowerCase();
    const phoneMatch = cleanPhoneInput && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhoneInput;
    const usernameMatch = o.username && o.username.toLowerCase() === cleanUserId.toLowerCase();
    const orgIdMatch = o.orgId && o.orgId.toLowerCase() === cleanUserId.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch || orgIdMatch;
  });

  if (!org) {
    throw new Error('Invalid User ID or Password.');
  }

  if (org.status === 'PENDING_APPROVAL') {
    throw new Error('Your organization registration is currently pending administrator approval (wolkensafe@gmail.com). You will receive your login details once approved.');
  }

  if (org.status === 'REJECTED') {
    throw new Error('Your organization registration was not approved. Please contact wolkensafe@gmail.com.');
  }

  const inputHash = hashPassword(password);
  const isValidPassword = inputHash === org.passwordHash || (org.mustChangePassword && password === 'admin123');

  if (!isValidPassword) {
    throw new Error('Invalid User ID or Password.');
  }

  // Create simple auth session token
  const sessionToken = crypto.randomBytes(32).toString('hex');
  org.currentSessionToken = sessionToken;
  saveOrg(org);

  return {
    token: sessionToken,
    user: {
      userId: org.username || org.email,
      username: org.username || org.contactName || '',
      phone: org.phone,
      contactName: org.contactName || org.username,
      email: org.email,
      logo: org.logo || '',
      role: 'ORG_ADMIN',
    },
    org: sanitizeOrg(org),
    mustChangePassword: Boolean(org.mustChangePassword),
  };
}

/**
 * Change password (Mandatory on first login after admin123)
 */
async function changePassword({ userId, currentPassword, newPassword, confirmPassword }) {
  if (!userId || !currentPassword || !newPassword) {
    throw new Error('User ID, current password, and new password are required.');
  }

  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }

  if (confirmPassword && newPassword !== confirmPassword) {
    throw new Error('New password and confirmation password do not match.');
  }

  const cleanUserId = String(userId).trim();
  const cleanPhoneInput = cleanUserId.replace(/[^\d+]/g, '');

  const orgs = getAllOrgs();
  const org = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanUserId.toLowerCase();
    const phoneMatch = cleanPhoneInput && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhoneInput;
    const usernameMatch = o.username && o.username.toLowerCase() === cleanUserId.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch;
  });

  if (!org) {
    throw new Error('User not found.');
  }

  const inputCurrentHash = hashPassword(currentPassword);
  const isCurrentValid = inputCurrentHash === org.passwordHash || (org.mustChangePassword && currentPassword === 'admin123');

  if (!isCurrentValid) {
    throw new Error('Current password is incorrect.');
  }

  if (newPassword === 'admin123') {
    throw new Error('Please choose a different password than the default "admin123".');
  }

  org.passwordHash = hashPassword(newPassword);
  org.mustChangePassword = false;
  org.passwordChangedAt = new Date().toISOString();

  saveOrg(org);

  return {
    success: true,
    message: 'Password updated successfully! You can now access your full BillDesk workspace.',
    mustChangePassword: false,
  };
}

/**
 * Find organization by session token
 */
function findByToken(token) {
  if (!token) return null;
  const row = db.prepare('SELECT * FROM organizations WHERE current_session_token = ?').get(token);
  return row ? sanitizeOrg(rowToOrg(row)) : null;
}

/**
 * Helper to remove sensitive password fields
 */
function sanitizeOrg(org) {
  const { passwordHash, approvalToken, currentSessionToken, ...safe } = org;
  return safe;
}

/**
 * List all organizations (for admin review)
 */
function listOrganizations() {
  return getAllOrgs().map((o) => ({
    ...sanitizeOrg(o),
    approvalToken: o.approvalToken,
  }));
}

module.exports = {
  signupOrganization,
  approveOrganization,
  rejectOrganization,
  login,
  changePassword,
  findByToken,
  listOrganizations,
};
