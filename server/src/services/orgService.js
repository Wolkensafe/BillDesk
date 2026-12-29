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
const otpService = require('./otpService');
const sqlite = require('./sqlite');
const settingsService = require('./settingsService');
const { hashPassword, verifyPassword, needsRehash } = require('../utils/password');
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = require('../config/supabaseConfig');

let supabaseAdmin = null;
function getSupabaseAdmin() {
  if (supabaseAdmin) return supabaseAdmin;
  if (
    SUPABASE_URL &&
    SUPABASE_SECRET_KEY &&
    !SUPABASE_URL.includes('your-project.supabase.co') &&
    SUPABASE_SECRET_KEY !== SUPABASE_PUBLISHABLE_KEY
  ) {
    supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false },
    });
  }
  return supabaseAdmin;
}

async function upsertOrgToSupabase(org) {
  const sb = getSupabaseAdmin();
  if (!sb || !org) return;
  try {
    const row = orgToRow(org);
    const { error } = await sb.from('organizations').upsert(row, { onConflict: 'org_id' });
    if (error) {
      console.warn('[orgService] Supabase upsert warning:', error.message);
    }
  } catch (err) {
    console.warn('[orgService] Supabase upsert error:', err.message);
  }
}

async function syncOrgsFromSupabase() {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    const { data, error } = await sb.from('organizations').select('*');
    if (error || !Array.isArray(data)) return;
    const syncTx = db.transaction((rows) => {
      for (const r of rows) {
        saveOrg(rowToOrg(r));
      }
    });
    syncTx(data);
  } catch (err) {
    console.warn('[orgService] Supabase sync warning:', err.message);
  }
}

const DATA_DIR = path.resolve(__dirname, '../../data');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'organizations.json');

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

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Register a new organization (requires verified email OTP token; active immediately)
 */
async function signupOrganization({
  username,
  email,
  phone,
  password,
  verificationToken,
  logo = '',
  orgName = '',
  orgState = '',
  contactName = '',
  address = '',
  gstin = '',
}) {
  const cleanUsername = String(username || contactName || '').trim();
  const cleanOrgName = String(orgName || cleanUsername || 'Organization').trim();
  const cleanOrgState = String(orgState || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '').trim();
  const cleanLogo = String(logo || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanUsername && !cleanOrgName) {
    throw httpError('Username or Organization name is required.', 400);
  }
  if (!cleanEmail || !cleanPhone) {
    throw httpError('Email address and phone number are required.', 400);
  }
  if (!cleanPassword || cleanPassword.length < 6) {
    throw httpError('Password must be at least 6 characters.', 400);
  }
  if (!otpService.validateVerificationToken(cleanEmail, verificationToken)) {
    throw httpError('Email verification is required or has expired. Please verify your email with OTP first.', 400);
  }

  // Sync from Supabase before duplicate check on serverless instances
  await syncOrgsFromSupabase();

  // Check for duplicates
  const orgs = getAllOrgs();
  const existing = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanEmail;
    const phoneMatch = cleanPhone && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhone;
    const usernameMatch = cleanUsername && o.username && o.username.toLowerCase() === cleanUsername.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch;
  });

  if (existing) {
    throw httpError('An organization with this username, email or phone is already registered.', 409);
  }

  const orgSlug = cleanOrgName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ORG';
  const orgId = `org_${orgSlug.toLowerCase()}_${Date.now()}`;
  const nowIso = new Date().toISOString();
  const sessionToken = crypto.randomBytes(32).toString('hex');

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
    status: 'APPROVED',
    approvalToken: null,
    createdAt: nowIso,
    approvedAt: nowIso,
    spreadsheetId: null,
    userId: cleanUsername || cleanEmail,
    phoneAlias: cleanPhone,
    passwordHash: hashPassword(cleanPassword),
    mustChangePassword: false,
    currentSessionToken: sessionToken,
  };

  saveOrg(newOrg);
  await upsertOrgToSupabase(newOrg);

  try {
    await sqlite.runWithTenant({ orgId: newOrg.orgId }, () =>
      settingsService.updateSettings({
        org_name: cleanOrgName,
        org_state: cleanOrgState,
        org_phone: cleanPhone,
        org_email: cleanEmail,
        ...(newOrg.address ? { org_address: newOrg.address } : {}),
        ...(newOrg.gstin ? { org_gstin: newOrg.gstin } : {}),
        ...(cleanLogo ? { logo_url: cleanLogo } : {}),
      })
    );
  } catch (err) {
    console.warn('[signupOrganization] Could not persist initial org settings:', err.message);
  }

  const rbacService = require('./rbacService');
  try {
    rbacService.seedDefaultRoles(newOrg.orgId);
    await rbacService.syncOrgRbacToSupabase(newOrg.orgId);
  } catch (err) {
    console.warn('[signupOrganization] Could not seed roles:', err.message);
  }
  const ownerPermissions = rbacService.getMemberPermissions(newOrg.orgId, null);
  const userOrgs = getUserOrganizations(newOrg.email);

  return {
    success: true,
    message: 'Account created successfully.',
    orgId: newOrg.orgId,
    orgName: newOrg.orgName,
    username: newOrg.username,
    email: newOrg.email,
    logo: newOrg.logo,
    status: newOrg.status,
    data: {
      token: sessionToken,
      user: {
        userId: newOrg.username || newOrg.email,
        username: newOrg.username || newOrg.contactName || '',
        phone: newOrg.phone,
        contactName: newOrg.contactName || newOrg.username,
        email: newOrg.email,
        logo: newOrg.logo || '',
        role: 'owner',
      },
      org: { ...sanitizeOrg(newOrg), orgState: cleanOrgState },
      userOrganizations: userOrgs,
      permissions: ownerPermissions,
      mustChangePassword: false,
    },
  };
}

/**
 * Authenticate user with Username, Email or Phone + Password
 */
async function login({ userId, password }) {
  if (!userId || !password) {
    throw new Error('User ID (Username, Email or Phone) and Password are required.');
  }

  await syncOrgsFromSupabase();

  const cleanUserId = String(userId).trim();
  const cleanPhoneInput = cleanUserId.replace(/[^\d+]/g, '');

  const rbacService = require('./rbacService');
  await rbacService.syncAllRbacFromSupabase();

  // 1. Check if login matches a team member
  const memberLogin = rbacService.loginMember(cleanUserId, password);
  if (memberLogin) {
    const sessionToken = crypto.randomBytes(32).toString('hex');
    db.prepare('UPDATE org_members SET session_token = ? WHERE member_id = ?').run(sessionToken, memberLogin.member.memberId);
    await rbacService.syncOrgRbacToSupabase(memberLogin.orgId);
    const org = getAllOrgs().find((o) => o.orgId === memberLogin.orgId);
    const userOrgs = getUserOrganizations(memberLogin.member.employeeId || memberLogin.member.email);
    const resolvedOrgState = await getOrgStateFromSettings(memberLogin.orgId);

    return {
      token: sessionToken,
      user: {
        userId: memberLogin.member.employeeId || memberLogin.member.email,
        employeeId: memberLogin.member.employeeId || '',
        username: memberLogin.member.name,
        contactName: memberLogin.member.name,
        email: memberLogin.member.email || '',
        phone: memberLogin.member.phone || '',
        logo: memberLogin.orgLogo || '',
        role: memberLogin.member.roleName || 'member',
        memberId: memberLogin.member.memberId,
      },
      org: org
        ? { ...sanitizeOrg(org), orgState: resolvedOrgState }
        : { orgId: memberLogin.orgId, orgName: memberLogin.orgName, orgState: resolvedOrgState, logo: memberLogin.orgLogo },
      userOrganizations: userOrgs,
      permissions: memberLogin.permissions,
      mustChangePassword: Boolean(memberLogin.member.mustChangePassword),
    };
  }

  // 2. Check if login matches organization owner
  const orgs = getAllOrgs();
  const org = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanUserId.toLowerCase();
    const phoneMatch = cleanPhoneInput && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhoneInput;
    const usernameMatch = o.username && o.username.toLowerCase() === cleanUserId.toLowerCase();
    const orgIdMatch = o.orgId && o.orgId.toLowerCase() === cleanUserId.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch || orgIdMatch;
  });

  if (!org) {
    throw httpError('Invalid User ID or Password.', 401);
  }

  if (org.status === 'REJECTED') {
    throw httpError('Your organization account is disabled. Please contact support.', 403);
  }

  const isValidPassword =
    verifyPassword(password, org.passwordHash) ||
    (org.mustChangePassword && password === 'admin123');

  if (!isValidPassword) {
    throw httpError('Invalid User ID or Password.', 401);
  }

  // Transparently upgrade legacy SHA-256 hash to per-user salted scrypt
  if (needsRehash(org.passwordHash) && verifyPassword(password, org.passwordHash)) {
    org.passwordHash = hashPassword(password);
  }

  // Ensure default roles are seeded for this org
  rbacService.seedDefaultRoles(org.orgId);
  const ownerPermissions = rbacService.getMemberPermissions(org.orgId, null);

  // Create simple auth session token
  const sessionToken = crypto.randomBytes(32).toString('hex');
  org.currentSessionToken = sessionToken;
  saveOrg(org);
  await upsertOrgToSupabase(org);

  const userOrgs = getUserOrganizations(org.email);
  const resolvedOrgState = await getOrgStateFromSettings(org.orgId);

  return {
    token: sessionToken,
    user: {
      userId: org.username || org.email,
      username: org.username || org.contactName || '',
      phone: org.phone,
      contactName: org.contactName || org.username,
      email: org.email,
      logo: org.logo || '',
      role: 'owner',
    },
    org: { ...sanitizeOrg(org), orgState: resolvedOrgState },
    userOrganizations: userOrgs,
    permissions: ownerPermissions,
    mustChangePassword: Boolean(org.mustChangePassword),
  };
}

/**
 * Change password (Mandatory on first login after temporary password)
 * Supports both organization owners and team members.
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
  const digitsOnly = cleanUserId.replace(/\D/g, '');

  const rbacService = require('./rbacService');
  await rbacService.syncAllRbacFromSupabase();

  // 1. Check if user is a team member in org_members
  const member = db.prepare(`
    SELECT m.*, r.name as role_name
    FROM org_members m
    JOIN roles r ON r.role_id = m.role_id
    WHERE m.member_id = ?
       OR LOWER(m.employee_id) = ?
       OR (m.email != '' AND LOWER(m.email) = ?)
       OR (m.phone != '' AND (m.phone = ? OR REPLACE(REPLACE(m.phone, '+', ''), ' ', '') = ? OR (LENGTH(?) >= 10 AND REPLACE(m.phone, '+', '') LIKE '%' || ?)))
       OR LOWER(m.name) = ?
  `).get(cleanUserId, cleanUserId.toLowerCase(), cleanUserId.toLowerCase(), cleanUserId, digitsOnly, digitsOnly, digitsOnly, cleanUserId.toLowerCase());

  if (member) {
    const isCurrentValid = verifyPassword(currentPassword, member.password_hash);

    if (!isCurrentValid) {
      throw new Error('Current password is incorrect.');
    }

    if (newPassword === 'admin123' || newPassword === 'member123') {
      throw new Error('Please choose a different password than the default temporary password.');
    }

    db.prepare(`
      UPDATE org_members
      SET password_hash = ?, must_change_password = 0
      WHERE member_id = ?
    `).run(hashPassword(newPassword), member.member_id);
    await rbacService.syncOrgRbacToSupabase(member.org_id);

    return {
      success: true,
      message: 'Password updated successfully! You can now access your full BillDesk workspace.',
      mustChangePassword: false,
    };
  }

  // 2. Fall back to organization owner check
  await syncOrgsFromSupabase();
  const orgs = getAllOrgs();
  let org = orgs.find((o) => {
    const emailMatch = o.email && o.email.toLowerCase() === cleanUserId.toLowerCase();
    const phoneMatch = cleanPhoneInput && o.phone && o.phone.replace(/[^\d+]/g, '') === cleanPhoneInput;
    const usernameMatch = o.username && o.username.toLowerCase() === cleanUserId.toLowerCase();
    const orgIdMatch = o.orgId && o.orgId.toLowerCase() === cleanUserId.toLowerCase();
    const orgNameMatch = o.orgName && o.orgName.toLowerCase() === cleanUserId.toLowerCase();
    const userIdMatch = o.userId && o.userId.toLowerCase() === cleanUserId.toLowerCase();
    return emailMatch || phoneMatch || usernameMatch || orgIdMatch || orgNameMatch || userIdMatch;
  });

  // 3. Fallback: check settings org email or primary default organization
  if (!org) {
    const settingsEmail = db.prepare("SELECT value FROM settings WHERE key = 'org_email'").get()?.value;
    if (settingsEmail && (cleanUserId.toLowerCase() === settingsEmail.toLowerCase() || cleanUserId === 'default')) {
      org = orgs.find((o) => o.email && o.email.toLowerCase() === settingsEmail.toLowerCase()) || orgs[0];
    } else if (cleanUserId === 'default' || cleanUserId === '') {
      org = orgs[0];
    }
  }

  if (!org) {
    throw new Error('User not found.');
  }

  const isCurrentValid =
    verifyPassword(currentPassword, org.passwordHash) ||
    (org.mustChangePassword && (currentPassword === 'admin123' || currentPassword === 'member123'));

  if (!isCurrentValid) {
    throw new Error('Current password is incorrect.');
  }

  if (newPassword === 'admin123' || newPassword === 'member123') {
    throw new Error('Please choose a different password than the default temporary password.');
  }

  org.passwordHash = hashPassword(newPassword);
  org.mustChangePassword = false;
  org.passwordChangedAt = new Date().toISOString();

  saveOrg(org);
  await upsertOrgToSupabase(org);

  // Sync to database
  try {
    db.prepare('UPDATE organizations SET password_hash = ?, must_change_password = 0 WHERE org_id = ?')
      .run(org.passwordHash, org.orgId);
  } catch (_e) {}

  return {
    success: true,
    message: 'Password updated successfully! You can now access your full BillDesk workspace.',
    mustChangePassword: false,
  };
}

/**
 * Find organization by session token (sync local cache)
 */
function findByToken(token) {
  if (!token) return null;
  const row = db.prepare('SELECT * FROM organizations WHERE current_session_token = ?').get(token);
  return row ? sanitizeOrg(rowToOrg(row)) : null;
}

/**
 * Find organization by session token (checks local cache, then Supabase if configured)
 */
async function findByTokenAsync(token) {
  if (!token) return null;
  const cached = findByToken(token);
  if (cached) return cached;

  const sb = getSupabaseAdmin();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('organizations')
      .select('*')
      .eq('current_session_token', token)
      .maybeSingle();
    if (!error && data) {
      const org = rowToOrg(data);
      saveOrg(org);
      return sanitizeOrg(org);
    }
  } catch (_e) {}
  return null;
}

/**
 * Helper to remove sensitive password fields
 */
async function getOrgStateFromSettings(orgId) {
  try {
    const settings = await sqlite.runWithTenant({ orgId }, () => settingsService.getSettings());
    return String(settings?.org_state || '').trim();
  } catch (_err) {
    return '';
  }
}

function sanitizeOrg(org) {
  const { passwordHash, approvalToken, currentSessionToken, ...safe } = org;
  return safe;
}

/**
 * List all organizations (for admin review)
 */
function listOrganizations({ includeTokens = false } = {}) {
  return getAllOrgs().map((o) =>
    includeTokens
      ? { ...sanitizeOrg(o), approvalToken: o.approvalToken }
      : sanitizeOrg(o)
  );
}

/**
 * Get all organizations associated with a user (as owner or team member).
 */
function getUserOrganizations(emailOrPhone) {
  if (!emailOrPhone) return [];
  const clean = String(emailOrPhone).trim().toLowerCase();
  const cleanPhone = clean.replace(/[^\d+]/g, '');

  const userOrgs = [];
  const seenOrgIds = new Set();

  // 1. Orgs owned by this user
  const allOrgs = getAllOrgs();
  for (const org of allOrgs) {
    if (org.status !== 'APPROVED') continue;
    const emailMatch = org.email && org.email.toLowerCase() === clean;
    const phoneMatch = cleanPhone && org.phone && org.phone.replace(/[^\d+]/g, '') === cleanPhone;
    if (emailMatch || phoneMatch) {
      userOrgs.push({
        orgId: org.orgId,
        orgName: org.orgName,
        logo: org.logo || '',
        role: 'owner',
        isOwner: true,
      });
      seenOrgIds.add(org.orgId);
    }
  }

  // 2. Orgs where this user is an active team member
  try {
    const memberRows = db.prepare(`
      SELECT m.org_id, m.role_id, r.name as role_name, o.org_name, o.logo as org_logo
      FROM org_members m
      JOIN roles r ON r.role_id = m.role_id
      JOIN organizations o ON o.org_id = m.org_id
      WHERE (LOWER(m.email) = ? OR LOWER(m.employee_id) = ?) AND m.status = 'ACTIVE'
    `).all(clean, clean);

    for (const row of memberRows) {
      if (!seenOrgIds.has(row.org_id)) {
        userOrgs.push({
          orgId: row.org_id,
          orgName: row.org_name,
          logo: row.org_logo || '',
          role: row.role_name,
          isOwner: false,
        });
        seenOrgIds.add(row.org_id);
      }
    }
  } catch (_e) {
    // If org_members table doesn't exist yet, ignore
  }

  return userOrgs;
}

/**
 * Check if any organization owner or team member exists for the given email.
 */
function hasAccountByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return false;
  const orgMatch = getAllOrgs().some((o) => o.email && o.email.toLowerCase() === cleanEmail);
  if (orgMatch) return true;
  try {
    const member = db
      .prepare('SELECT member_id FROM org_members WHERE LOWER(email) = ? LIMIT 1')
      .get(cleanEmail);
    return Boolean(member);
  } catch (_e) {
    return false;
  }
}

async function hasAccountByEmailAsync(email) {
  await syncOrgsFromSupabase();
  return hasAccountByEmail(email);
}

/**
 * Reset password for an organization owner or team member using a verified OTP resetToken.
 */
async function resetPasswordWithToken({ email, newPassword, confirmPassword, resetToken }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(newPassword || '');

  if (!cleanEmail) {
    throw httpError('Email address is required.', 400);
  }
  if (!otpService.validateResetToken(cleanEmail, resetToken)) {
    throw httpError('Password reset session is invalid or expired. Please verify OTP again.', 400);
  }
  if (cleanPassword.length < 6) {
    throw httpError('New password must be at least 6 characters.', 400);
  }
  if (confirmPassword !== undefined && cleanPassword !== confirmPassword) {
    throw httpError('New password and confirm password do not match.', 400);
  }

  await syncOrgsFromSupabase();

  const newHash = hashPassword(cleanPassword);
  let updatedCount = 0;

  // Update matching organization owner accounts
  const matchingOrgs = getAllOrgs().filter((o) => o.email && o.email.toLowerCase() === cleanEmail);
  for (const org of matchingOrgs) {
    org.passwordHash = newHash;
    org.mustChangePassword = false;
    org.passwordChangedAt = new Date().toISOString();
    saveOrg(org);
    await upsertOrgToSupabase(org);
    updatedCount += 1;
  }

  // Update matching team member accounts
  try {
    const res = db
      .prepare('UPDATE org_members SET password_hash = ?, must_change_password = 0 WHERE LOWER(email) = ?')
      .run(newHash, cleanEmail);
    updatedCount += res.changes || 0;
  } catch (_e) {}

  if (updatedCount === 0) {
    throw httpError('No account found with this email address.', 404);
  }

  return {
    success: true,
    message: 'Password reset successfully. You can now log in with your new password.',
  };
}

async function getUserOrganizationsAsync(email) {
  await syncOrgsFromSupabase();
  const list = getUserOrganizations(email);
  return Promise.all(
    list.map(async (item) => ({
      ...item,
      orgState: await getOrgStateFromSettings(item.orgId),
    }))
  );
}

module.exports = {
  signupOrganization,
  login,
  changePassword,
  hasAccountByEmail,
  hasAccountByEmailAsync,
  resetPasswordWithToken,
  findByToken,
  findByTokenAsync,
  listOrganizations,
  getUserOrganizations,
  getUserOrganizationsAsync,
};
