const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const emailService = require('./emailService');
const { getSheets, getSheetId } = require('../config/googleSheets');
const { isConfigured } = require('./sheetService');

const DATA_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'organizations.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// In-memory / file cache of organizations
let organizations = [];

function loadData() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      const content = fs.readFileSync(DATA_FILE, 'utf8');
      organizations = JSON.parse(content);
      return;
    } catch (err) {
      console.error('Failed to parse organizations.json, resetting to empty list:', err.message);
    }
  }
  organizations = [];
}

function saveData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(organizations, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save organizations.json:', err.message);
  }
}

// Load on startup
loadData();

function hashPassword(password) {
  const salt = 'billdesk_salt_2026';
  return crypto.createHash('sha256').update(password + salt).digest('hex');
}

const sheetProvisioner = require('./sheetProvisioner');

async function syncOrgToLiveSheet(action, org) {
  if (!isConfigured()) return;
  try {
    const sheetService = require('./sheetService');
    const rowObj = {
      org_id: org.orgId,
      org_name: org.orgName,
      contact_name: org.contactName || '',
      email: org.email,
      phone: org.phone,
      address: org.address || '',
      gstin: org.gstin || '',
      status: org.status,
      created_at: org.createdAt,
      approved_at: org.approvedAt || '',
      spreadsheet_id: org.spreadsheetId || '',
      user_id: org.userId || org.email,
      phone_alias: org.phoneAlias || org.phone,
      must_change_password: org.mustChangePassword ? 'TRUE' : 'FALSE',
    };

    if (action === 'append') {
      await sheetService.appendRow('organizations', rowObj);
    } else if (action === 'update') {
      await sheetService.updateRow('organizations', null, rowObj);
    }
  } catch (err) {
    console.warn('[Live Sheet Org Sync Warning]:', err.message);
  }
}

/**
 * Onboard Google Sheet for approved organization using direct Google Sheets API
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
  const existing = organizations.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanEmail;
    const phoneMatch = o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhone;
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
    status: 'PENDING_APPROVAL', // PENDING_APPROVAL | APPROVED | REJECTED
    approvalToken,
    createdAt: new Date().toISOString(),
    approvedAt: null,
    spreadsheetId: null,
    // Default credentials will be finalized upon approval:
    userId: cleanUsername || cleanEmail,
    phoneAlias: cleanPhone,
    passwordHash: hashPassword('admin123'),
    mustChangePassword: true,
  };

  organizations.push(newOrg);
  saveData();
  syncOrgToLiveSheet('append', newOrg);

  // Send approval email to admin (wolkensafe@gmail.com)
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
    // Provide approvalToken in development test mode for quick 1-click testing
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

  const org = organizations.find((o) => o.approvalToken === token);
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
  org.passwordHash = hashPassword('admin123'); // Ensure default password admin123
  org.mustChangePassword = true;

  saveData();
  syncOrgToLiveSheet('update', org);

  // 3. Send welcome & credentials email to organization owner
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
  const org = organizations.find((o) => o.approvalToken === token);
  if (!org) {
    throw new Error('Invalid or expired approval token.');
  }

  org.status = 'REJECTED';
  org.rejectedAt = new Date().toISOString();
  org.rejectionReason = reason;

  saveData();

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

  const org = organizations.find((o) => {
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
  saveData();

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

  const org = organizations.find((o) => {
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

  saveData();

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
  const org = organizations.find((o) => o.currentSessionToken === token);
  return org ? sanitizeOrg(org) : null;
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
  return organizations.map((o) => ({
    ...sanitizeOrg(o),
    approvalToken: o.approvalToken, // Provided for admin view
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
