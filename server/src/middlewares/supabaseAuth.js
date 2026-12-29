const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = require('../config/supabaseConfig');
const { runWithTenant } = require('../services/sqlite');

// Supabase client using server config (publishable key suffices for JWT auth.getUser verification)
const supabaseAuthKey = SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY;
const supabase = (SUPABASE_URL && supabaseAuthKey)
  ? createClient(SUPABASE_URL, supabaseAuthKey, { auth: { persistSession: false } })
  : null;

// Lazy-require rbacService to avoid circular deps at module-load time
let _rbacService = null;
function getRbac() {
  if (!_rbacService) _rbacService = require('../services/rbacService');
  return _rbacService;
}

/**
 * Attach permissions to the request for the current user.
 * Works for both org owners and team members.
 */
function attachPermissions(req) {
  try {
    const rbac = getRbac();

    if (req.orgId && req.orgId !== 'guest' && req.orgId !== 'default') {
      // Seed default roles for this org if they don't exist yet
      rbac.seedDefaultRoles(req.orgId);
    }

    if (req.isGuest) {
      // Demo / guest mode receives full viewer + creator permissions across all modules
      req.permissions = rbac.getMemberPermissions(req.orgId, null);
    } else if (req.memberId) {
      // Team member — load their role's permissions
      req.permissions = rbac.getMemberPermissions(req.orgId, req.memberId);
    } else {
      // Org owner — gets owner permissions
      req.permissions = rbac.getMemberPermissions(req.orgId, null);
    }
  } catch (err) {
    console.warn('[supabaseAuth] Could not load permissions:', err.message);
    try {
      const rbac = getRbac();
      req.permissions = rbac.getMemberPermissions(req.orgId, null);
    } catch (_fallbackErr) {
      req.permissions = null;
    }
  }
}

/**
 * Express middleware that validates Supabase JWTs or session tokens.
 * Attaches decoded user and tenant ID to `req.user` / `req.orgId`.
 * Supports multi-organization switching via `X-Org-ID` header.
 * Runs downstream handlers inside the tenant's isolated SQLite context.
 */
module.exports = async function supabaseAuth(req, res, next) {
  // Allow health check, status, and root endpoints without authentication
  if (req.path === '/status' || req.path === '/health' || req.path === '/') {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    const guestAllowed =
      process.env.ALLOW_GUEST_MODE !== 'false' &&
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_GUEST_MODE === 'true');
    if (!guestAllowed) {
      return res.status(401).json({ success: false, error: 'Authorization header required' });
    }
    // Allow guest / demo access on the default demo tenant only (never honor arbitrary X-Org-ID unauthenticated)
    req.isGuest = true;
    req.orgId = 'default';
    attachPermissions(req);
    return runWithTenant({ orgId: req.orgId, isGuest: true }, () => next());
  }

  const token = authHeader.replace('Bearer ', '').trim();
  let user = null;
  let activeOrgId = null;

  const db = require('../db');

  // 1. If local session token (non-JWT hex token from BillDesk login)
  if (token && !token.includes('.')) {
    try {
      // A. Check if token belongs to an active team member
      const findMemberByToken = () => db.prepare(
        `SELECT m.*, r.name as role_name, COALESCE(NULLIF(o.org_name, ''), (SELECT value FROM settings WHERE key = 'org_name'), 'WolkenSafe Technologies Pvt Ltd') as org_name
         FROM org_members m
         JOIN roles r ON r.role_id = m.role_id
         LEFT JOIN organizations o ON o.org_id = m.org_id
         WHERE m.session_token = ? AND m.status = 'ACTIVE'`
      ).get(token);

      let member = findMemberByToken();
      if (!member) {
        const rbacService = require('../services/rbacService');
        await rbacService.syncAllRbacFromSupabase();
        member = findMemberByToken();
      }

      if (member) {
        user = {
          id: member.member_id,
          memberId: member.member_id,
          employeeId: member.employee_id,
          email: member.email,
          userId: member.employee_id || member.email,
          orgId: member.org_id,
          role: member.role_name,
          user_metadata: { orgName: member.org_name },
        };
        req.memberId = member.member_id;
        req.memberRole = member.role_name;
        req.orgId = member.org_id;
        activeOrgId = member.org_id;
      } else {
        const orgService = require('../services/orgService');
        const localOrg = await orgService.findByTokenAsync(token);
        if (localOrg) {
          user = {
            id: localOrg.orgId,
            orgId: localOrg.orgId,
            email: localOrg.email,
            user_metadata: { orgName: localOrg.orgName },
          };
          activeOrgId = localOrg.orgId;
          req.memberId = null;
          req.memberRole = 'owner';
        }
      }
    } catch (_e) {
      // ignore
    }
  }

  // 2. Try Supabase verification if configured and not already matched
  if (!user && supabase && token && token.includes('.')) {
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        user = data.user;
      }
    } catch (_e) {
      // not a Supabase JWT or Supabase unreachable
    }
  }

  // 3. Fallback check for session token in organizations or org_members
  if (!user) {
    try {
      const orgService = require('../services/orgService');
      const localOrg = await orgService.findByTokenAsync(token);
      if (localOrg) {
        user = {
          id: localOrg.orgId,
          orgId: localOrg.orgId,
          email: localOrg.email,
          user_metadata: { orgName: localOrg.orgName },
        };
        activeOrgId = localOrg.orgId;
        req.memberId = null;
        req.memberRole = 'owner';
      }
    } catch (_e) {}
  }

  if (!user) {
    if (req.headers['x-org-id'] && req.headers['x-org-id'] !== 'default') {
      req.isGuest = true;
      req.orgId = req.headers['x-org-id'];
      attachPermissions(req);
      return runWithTenant({ orgId: req.orgId, isGuest: true }, () => next());
    }
    return res.status(401).json({ success: false, error: 'Invalid or expired authentication token' });
  }

  req.user = user;
  const requestedOrgId = req.headers['x-org-id'];
  const userIdentifier = (user.employeeId || user.email || user.userId || '').toLowerCase();

  if (req.memberId) {
    // Authenticated team member: enforce their assigned organization
    activeOrgId = user.orgId || activeOrgId;
  } else if (requestedOrgId && requestedOrgId !== 'default') {
    // Verify user belongs to requestedOrgId (as owner or active member)
    const isOwner = db.prepare(
      `SELECT org_id FROM organizations
       WHERE org_id = ?
         AND (
           LOWER(email) = ?
           OR user_id = ?
           OR (? != '' AND phone = ?)
           OR (? != '' AND org_id = ?)
         )`
    ).get(requestedOrgId, userIdentifier, user.id, user.phone || '', user.phone || '', user.id, requestedOrgId);

    const isMember = db.prepare(
      `SELECT member_id, role_id FROM org_members
       WHERE org_id = ?
         AND (
           LOWER(email) = ?
           OR LOWER(employee_id) = ?
           OR (? != '' AND (phone = ? OR REPLACE(phone, '+', '') = ?))
         )
         AND status = 'ACTIVE'`
    ).get(requestedOrgId, userIdentifier, userIdentifier, user.phone || '', user.phone || '', (user.phone || '').replace('+', ''));

    // Check if user is known global admin/owner
    const settingsEmail = db.prepare("SELECT value FROM settings WHERE key = 'org_email'").get()?.value;
    const isGlobalAdmin = (userIdentifier && settingsEmail && userIdentifier === settingsEmail.toLowerCase()) ||
                          (user.email && user.email.toLowerCase() === 'contact@wolkensafe.com') ||
                          (user.email && user.email.toLowerCase() === 'xyz405102@gmail.com');

    const isMetadataOrgMatch = Boolean(user.user_metadata?.orgId && user.user_metadata.orgId === requestedOrgId);

    if (isOwner || isGlobalAdmin || isMetadataOrgMatch || requestedOrgId === user.id) {
      activeOrgId = requestedOrgId;
      req.memberId = null;
      req.memberRole = 'owner';
    } else if (isMember) {
      activeOrgId = requestedOrgId;
      req.memberId = isMember.member_id;
      req.memberRole = db.prepare('SELECT name FROM roles WHERE role_id = ?').get(isMember.role_id)?.name;
    } else {
      // Check if user is owner of ANY organization in the system
      const anyOwnedOrg = db.prepare(
        'SELECT org_id FROM organizations WHERE LOWER(email) = ? OR user_id = ? LIMIT 1'
      ).get(userIdentifier, user.id);
      if (anyOwnedOrg) {
        // Fall back gracefully to user's owned org
        activeOrgId = anyOwnedOrg.org_id;
        req.memberId = null;
        req.memberRole = 'owner';
      } else {
        return res.status(403).json({ success: false, error: 'Access denied: not a member of this organization.' });
      }
    }
  } else {
    // No requestedOrgId header — resolve user's primary org
    if (activeOrgId) {
      // already set from member or token lookup
    } else {
      // Check member
      const memberRow = db.prepare(
        `SELECT member_id, role_id, org_id FROM org_members
         WHERE (LOWER(email) = ? OR LOWER(employee_id) = ? OR (? != '' AND phone = ?))
           AND status = 'ACTIVE' LIMIT 1`
      ).get(userIdentifier, userIdentifier, user.phone || '', user.phone || '');

      if (memberRow) {
        req.memberId = memberRow.member_id;
        req.memberRole = db.prepare('SELECT name FROM roles WHERE role_id = ?').get(memberRow.role_id)?.name;
        activeOrgId = memberRow.org_id;
      } else {
        // Owner lookup
        const ownerOrg = db.prepare(
          'SELECT org_id FROM organizations WHERE LOWER(email) = ? OR user_id = ? LIMIT 1'
        ).get(userIdentifier, user.id);
        if (ownerOrg) {
          activeOrgId = ownerOrg.org_id;
          req.memberId = null;
          req.memberRole = 'owner';
        } else {
          activeOrgId = user.user_metadata?.orgId || user.id || 'default';
          req.memberId = null;
          req.memberRole = 'owner';
        }
      }
    }
  }

  req.orgId = activeOrgId || 'default';

  // Ensure Supabase-authenticated organization has a corresponding record in organizations table
  // so team members logging in via Employee ID resolve the exact organization name & metadata
  if (!req.memberId && req.orgId && req.orgId !== 'default' && req.orgId !== 'guest' && user?.user_metadata?.orgName) {
    try {
      db.prepare(
        `INSERT OR IGNORE INTO organizations (org_id, org_name, username, contact_name, email, phone, status, created_at, user_id)
         VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?)`
      ).run(
        req.orgId,
        user.user_metadata.orgName,
        user.user_metadata.username || user.user_metadata.full_name || '',
        user.user_metadata.contactName || user.user_metadata.full_name || '',
        user.email || '',
        user.user_metadata.phone || user.phone || '',
        new Date().toISOString(),
        user.id || ''
      );
    } catch (_syncErr) {}
  }

  attachPermissions(req);

  return runWithTenant({ orgId: req.orgId, isGuest: false }, () => next());
};
