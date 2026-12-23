/**
 * rbacService.js — Role-Based Access Control service.
 *
 * Manages roles, permissions, and organization members in the system database.
 * Uses moduleRegistry as the single source of truth for valid modules/actions.
 */

'use strict';

const crypto = require('crypto');
const db = require('../db');
const { MODULE_REGISTRY, DEFAULT_ROLES, getDefaultPermissions } = require('../config/moduleRegistry');
const { hashPassword, verifyPassword, needsRehash } = require('../utils/password');
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = require('../config/supabaseConfig');

const RBAC_SETTINGS_KEY = '__rbac_org_state';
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

function applyRbacPayloadToSqlite(orgId, payload) {
  if (!orgId || !payload) return;
  const roles = Array.isArray(payload.roles) ? payload.roles : [];
  const rolePerms = Array.isArray(payload.role_permissions) ? payload.role_permissions : [];
  const members = Array.isArray(payload.org_members) ? payload.org_members : [];

  const tx = db.transaction(() => {
    const existingRoles = db.prepare('SELECT role_id FROM roles WHERE org_id = ?').all(orgId);
    for (const r of existingRoles) {
      db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(r.role_id);
    }
    db.prepare('DELETE FROM roles WHERE org_id = ?').run(orgId);
    db.prepare('DELETE FROM org_members WHERE org_id = ?').run(orgId);

    const insertRole = db.prepare(
      `INSERT OR REPLACE INTO roles (role_id, org_id, name, description, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const r of roles) {
      insertRole.run(r.role_id, r.org_id || orgId, r.name, r.description || '', r.is_system ? 1 : 0, r.created_at || new Date().toISOString());
    }

    const insertPerm = db.prepare(
      `INSERT OR REPLACE INTO role_permissions (id, role_id, module_key, action_key)
       VALUES (?, ?, ?, ?)`
    );
    for (const p of rolePerms) {
      insertPerm.run(p.id, p.role_id, p.module_key, p.action_key);
    }

    const insertMember = db.prepare(
      `INSERT OR REPLACE INTO org_members (member_id, org_id, role_id, employee_id, name, email, phone, password_hash, status, must_change_password, created_at, last_login_at, session_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of members) {
      insertMember.run(
        m.member_id,
        m.org_id || orgId,
        m.role_id,
        m.employee_id || '',
        m.name,
        m.email || '',
        m.phone || '',
        m.password_hash || '',
        m.status || 'ACTIVE',
        m.must_change_password ? 1 : 0,
        m.created_at || new Date().toISOString(),
        m.last_login_at || null,
        m.session_token || ''
      );
    }
  });
  tx();
}

async function syncOrgRbacToSupabase(orgId) {
  const sb = getSupabaseAdmin();
  if (!sb || !orgId) return;
  try {
    const roles = db.prepare('SELECT * FROM roles WHERE org_id = ?').all(orgId);
    const roleIds = roles.map((r) => r.role_id);
    const role_permissions = roleIds.length > 0
      ? db.prepare(`SELECT * FROM role_permissions WHERE role_id IN (${roleIds.map(() => '?').join(', ')})`).all(...roleIds)
      : [];
    const org_members = db.prepare('SELECT * FROM org_members WHERE org_id = ?').all(orgId);

    const serialized = JSON.stringify({ roles, role_permissions, org_members });
    await sb.from('settings').delete().eq('org_id', orgId).eq('key', RBAC_SETTINGS_KEY);
    const { error } = await sb.from('settings').insert({
      org_id: orgId,
      key: RBAC_SETTINGS_KEY,
      value: serialized,
    });
    if (error) {
      console.warn('[syncOrgRbacToSupabase] Failed:', error.message);
    }
  } catch (err) {
    console.warn('[syncOrgRbacToSupabase] Error:', err.message);
  }
}

async function syncOrgRbacFromSupabase(orgId) {
  const sb = getSupabaseAdmin();
  if (!sb || !orgId) return;
  try {
    const { data, error } = await sb
      .from('settings')
      .select('value')
      .eq('org_id', orgId)
      .eq('key', RBAC_SETTINGS_KEY)
      .limit(1);
    if (error || !data || data.length === 0 || !data[0].value) return;
    const payload = JSON.parse(data[0].value);
    applyRbacPayloadToSqlite(orgId, payload);
  } catch (err) {
    console.warn('[syncOrgRbacFromSupabase] Error:', err.message);
  }
}

async function syncAllRbacFromSupabase() {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    const { data, error } = await sb
      .from('settings')
      .select('org_id, value')
      .eq('key', RBAC_SETTINGS_KEY);
    if (error || !data) return;
    for (const row of data) {
      if (!row.org_id || !row.value) continue;
      try {
        const payload = JSON.parse(row.value);
        applyRbacPayloadToSqlite(row.org_id, payload);
      } catch (_e) {}
    }
  } catch (err) {
    console.warn('[syncAllRbacFromSupabase] Error:', err.message);
  }
}

function initRbacSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      role_id     TEXT PRIMARY KEY,
      org_id      TEXT NOT NULL,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system   INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS role_permissions (
      id          TEXT PRIMARY KEY,
      role_id     TEXT NOT NULL,
      module_key  TEXT NOT NULL,
      action_key  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS org_members (
      member_id            TEXT PRIMARY KEY,
      org_id               TEXT NOT NULL,
      role_id              TEXT NOT NULL,
      employee_id          TEXT NOT NULL DEFAULT '',
      name                 TEXT NOT NULL,
      email                TEXT NOT NULL DEFAULT '',
      phone                TEXT NOT NULL DEFAULT '',
      password_hash        TEXT NOT NULL,
      status               TEXT NOT NULL DEFAULT 'ACTIVE',
      must_change_password INTEGER NOT NULL DEFAULT 1,
      created_at           TEXT NOT NULL,
      last_login_at        TEXT,
      session_token        TEXT DEFAULT ''
    );
  `);

  // Safely ensure employee_id and session_token columns exist if table was created previously without them
  try {
    const cols = db.pragma('table_info(org_members)');
    const hasEmpId = cols.some((c) => c.name === 'employee_id');
    if (!hasEmpId) {
      db.exec("ALTER TABLE org_members ADD COLUMN employee_id TEXT NOT NULL DEFAULT ''");
    }
    const hasSessionToken = cols.some((c) => c.name === 'session_token');
    if (!hasSessionToken) {
      db.exec("ALTER TABLE org_members ADD COLUMN session_token TEXT DEFAULT ''");
    }
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_org_members_employee_id ON org_members(org_id, employee_id) WHERE employee_id != ''");
    db.exec("CREATE INDEX IF NOT EXISTS idx_org_members_session_token ON org_members(session_token) WHERE session_token != ''");
  } catch (err) {
    console.warn('[rbacService] Migration check notice:', err.message);
  }
}
initRbacSchema();

function uid() {
  return crypto.randomBytes(12).toString('hex');
}

// ──────────────────────────────────────────────────────────────
//  ROLE CRUD
// ──────────────────────────────────────────────────────────────

/**
 * Seed the default role set for a newly approved organization.
 * Idempotent — skips if roles already exist for this org.
 */
function seedDefaultRoles(orgId) {
  const existing = db.prepare('SELECT role_id FROM roles WHERE org_id = ?').all(orgId);
  if (existing.length > 0) return existing;

  const seeded = [];

  const insertAll = db.transaction(() => {
    for (const [roleName, def] of Object.entries(DEFAULT_ROLES)) {
      const roleId = `role_${orgId}_${roleName}`;
      db.prepare(
        `INSERT OR IGNORE INTO roles (role_id, org_id, name, description, is_system, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(roleId, orgId, roleName, def.description, def.isSystem ? 1 : 0, new Date().toISOString());

      const perms = getDefaultPermissions(roleName);
      for (const p of perms) {
        const permId = `perm_${uid()}`;
        db.prepare(
          `INSERT OR IGNORE INTO role_permissions (id, role_id, module_key, action_key)
           VALUES (?, ?, ?, ?)`
        ).run(permId, roleId, p.module_key, p.action_key);
      }

      seeded.push({ roleId, name: roleName });
    }
  });

  insertAll();
  return seeded;
}

/**
 * List all roles for an organization.
 */
function listRoles(orgId) {
  const roles = db.prepare('SELECT * FROM roles WHERE org_id = ? ORDER BY is_system DESC, name ASC').all(orgId);
  return roles.map((r) => ({
    roleId: r.role_id,
    orgId: r.org_id,
    name: r.name,
    description: r.description,
    isSystem: Boolean(r.is_system),
    createdAt: r.created_at,
    permissions: getPermissionsForRole(r.role_id),
  }));
}

/**
 * Get a single role by ID.
 */
function getRole(roleId) {
  const r = db.prepare('SELECT * FROM roles WHERE role_id = ?').get(roleId);
  if (!r) return null;
  return {
    roleId: r.role_id,
    orgId: r.org_id,
    name: r.name,
    description: r.description,
    isSystem: Boolean(r.is_system),
    createdAt: r.created_at,
    permissions: getPermissionsForRole(r.role_id),
  };
}

/**
 * Create a custom role.
 */
function createRole(orgId, { name, description = '', permissions = {} }) {
  if (!name || typeof name !== 'string') throw new Error('Role name is required.');
  const cleanName = name.trim().toLowerCase().replace(/\s+/g, '_');

  // Check duplicate name within org
  const dup = db.prepare('SELECT role_id FROM roles WHERE org_id = ? AND name = ?').get(orgId, cleanName);
  if (dup) throw new Error(`Role "${cleanName}" already exists in this organization.`);

  const roleId = `role_${uid()}`;

  const insertRole = db.transaction(() => {
    db.prepare(
      `INSERT INTO roles (role_id, org_id, name, description, is_system, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(roleId, orgId, cleanName, description, new Date().toISOString());

    setPermissions(roleId, permissions);
  });

  insertRole();
  return getRole(roleId);
}

/**
 * Update a custom role (cannot update system roles).
 */
function updateRole(roleId, { name, description, permissions }) {
  const role = db.prepare('SELECT * FROM roles WHERE role_id = ?').get(roleId);
  if (!role) throw new Error('Role not found.');
  if (role.is_system && name && name !== role.name) {
    throw new Error('Cannot rename a system role.');
  }

  const updateTx = db.transaction(() => {
    if (name !== undefined || description !== undefined) {
      const newName = name !== undefined ? name.trim().toLowerCase().replace(/\s+/g, '_') : role.name;
      const newDesc = description !== undefined ? description : role.description;
      db.prepare('UPDATE roles SET name = ?, description = ? WHERE role_id = ?').run(newName, newDesc, roleId);
    }

    if (permissions !== undefined) {
      if (role.name === 'owner') throw new Error('Cannot modify owner role permissions.');
      setPermissions(roleId, permissions);
    }
  });

  updateTx();
  return getRole(roleId);
}

/**
 * Delete a custom role (cannot delete system roles).
 */
function deleteRole(roleId) {
  const role = db.prepare('SELECT * FROM roles WHERE role_id = ?').get(roleId);
  if (!role) throw new Error('Role not found.');
  if (role.is_system) throw new Error('Cannot delete a system role.');

  // Check if any members are using this role
  const memberCount = db.prepare('SELECT COUNT(*) as cnt FROM org_members WHERE role_id = ?').get(roleId);
  if (memberCount.cnt > 0) {
    throw new Error(`Cannot delete role: ${memberCount.cnt} member(s) are still assigned to it. Reassign them first.`);
  }

  const deleteTx = db.transaction(() => {
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
    db.prepare('DELETE FROM roles WHERE role_id = ?').run(roleId);
  });

  deleteTx();
  return { success: true };
}

// ──────────────────────────────────────────────────────────────
//  PERMISSIONS
// ──────────────────────────────────────────────────────────────

/**
 * Get permissions for a role as { moduleKey: [action1, action2, ...], ... }
 */
function getPermissionsForRole(roleId) {
  const rows = db.prepare('SELECT module_key, action_key FROM role_permissions WHERE role_id = ?').all(roleId);
  const perms = {};
  for (const row of rows) {
    if (!perms[row.module_key]) perms[row.module_key] = [];
    perms[row.module_key].push(row.action_key);
  }
  return perms;
}

/**
 * Replace all permissions for a role.
 * @param {string} roleId
 * @param {Object} permissions { moduleKey: [action1, action2], ... }
 */
function setPermissions(roleId, permissions) {
  db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);

  for (const [modKey, actions] of Object.entries(permissions)) {
    if (!MODULE_REGISTRY[modKey]) continue; // skip unknown modules
    const validActions = MODULE_REGISTRY[modKey].actions;

    // Enforce rule: any action other than "view" requires "view"
    const actionsSet = new Set(Array.isArray(actions) ? actions : []);
    if (actionsSet.size > 0 && !actionsSet.has('view')) {
      actionsSet.add('view');
    }

    for (const act of actionsSet) {
      if (!validActions.includes(act)) continue; // skip unknown actions
      const permId = `perm_${uid()}`;
      db.prepare(
        `INSERT OR IGNORE INTO role_permissions (id, role_id, module_key, action_key)
         VALUES (?, ?, ?, ?)`
      ).run(permId, roleId, modKey, act);
    }
  }
}

/**
 * Check if a role has a specific permission.
 */
function roleHasPermission(roleId, moduleKey, actionKey) {
  const row = db.prepare(
    'SELECT id FROM role_permissions WHERE role_id = ? AND module_key = ? AND action_key = ?'
  ).get(roleId, moduleKey, actionKey);
  return Boolean(row);
}

/**
 * Get a flat permissions map for a member (by member or owner org).
 * Returns { moduleKey: [actions], ... }
 */
function getMemberPermissions(orgId, memberId) {
  // If memberId is null, this is the org owner — get the owner role
  if (!memberId) {
    const ownerRole = db.prepare(
      "SELECT role_id FROM roles WHERE org_id = ? AND name = 'owner'"
    ).get(orgId);
    if (ownerRole) {
      const perms = getPermissionsForRole(ownerRole.role_id);
      if (Object.keys(perms).length > 0) return perms;
    }
    // Guaranteed fallback: owners always have full permissions across all modules
    const allPerms = {};
    for (const [modKey, modDef] of Object.entries(MODULE_REGISTRY)) {
      allPerms[modKey] = [...modDef.actions];
    }
    return allPerms;
  }

  const member = db.prepare('SELECT role_id FROM org_members WHERE member_id = ? AND org_id = ?').get(memberId, orgId);
  if (!member) return {};
  return getPermissionsForRole(member.role_id);
}

// ──────────────────────────────────────────────────────────────
//  TEAM MEMBER CRUD
// ──────────────────────────────────────────────────────────────

/**
 * List all members of an organization.
 */
function listMembers(orgId) {
  const rows = db.prepare(
    `SELECT m.*, r.name as role_name
     FROM org_members m
     JOIN roles r ON r.role_id = m.role_id
     WHERE m.org_id = ?
     ORDER BY m.created_at ASC`
  ).all(orgId);

  return rows.map(sanitizeMember);
}

/**
 * Get a single member.
 */
function getMember(memberId) {
  const row = db.prepare(
    `SELECT m.*, r.name as role_name
     FROM org_members m
     JOIN roles r ON r.role_id = m.role_id
     WHERE m.member_id = ?`
  ).get(memberId);

  return row ? sanitizeMember(row) : null;
}

function generateNextEmployeeId(orgId) {
  const rows = db.prepare('SELECT employee_id FROM org_members WHERE org_id = ?').all(orgId);
  let maxNum = 0;
  const existingSet = new Set();
  for (const r of rows) {
    const eid = String(r.employee_id || '').trim();
    if (!eid) continue;
    existingSet.add(eid.toLowerCase());
    const match = eid.match(/^EMP(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  let nextNum = Math.max(maxNum + 1, rows.length + 1);
  let candidate = `EMP${String(nextNum).padStart(3, '0')}`;
  while (existingSet.has(candidate.toLowerCase())) {
    nextNum += 1;
    candidate = `EMP${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

/**
 * Invite / add a new team member to an organization.
 * Auto-generates a unique Employee ID (e.g. EMP001) when not provided.
 */
function addMember(orgId, { name, employeeId, email = '', phone = '', roleId, password }) {
  if (!name || typeof name !== 'string') throw new Error('Name is required.');
  const cleanEmployeeId = String(employeeId || '').trim() || generateNextEmployeeId(orgId);
  if (!roleId) throw new Error('A role must be assigned.');

  // Check role belongs to this org
  const role = db.prepare('SELECT * FROM roles WHERE role_id = ? AND org_id = ?').get(roleId, orgId);
  if (!role) throw new Error('Invalid role for this organization.');
  if (role.name === 'owner') throw new Error('Cannot assign owner role to a team member.');

  // Check duplicate employee_id within org
  const dupEmp = db.prepare(
    'SELECT member_id FROM org_members WHERE org_id = ? AND LOWER(employee_id) = ?'
  ).get(orgId, cleanEmployeeId.toLowerCase());
  if (dupEmp) throw new Error(`Employee ID "${cleanEmployeeId}" already exists in this organization.`);

  // Check duplicate email within org if provided
  const cleanEmail = email ? email.trim().toLowerCase() : '';
  if (cleanEmail) {
    const dup = db.prepare('SELECT member_id FROM org_members WHERE org_id = ? AND email = ?').get(orgId, cleanEmail);
    if (dup) throw new Error('A member with this email already exists in this organization.');
  }

  const memberId = `mem_${uid()}`;
  const defaultPwd = password || 'member123';

  db.prepare(
    `INSERT INTO org_members (member_id, org_id, role_id, employee_id, name, email, phone, password_hash, status, must_change_password, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?)`
  ).run(memberId, orgId, roleId, cleanEmployeeId, name.trim(), cleanEmail, (phone || '').trim(), hashPassword(defaultPwd), new Date().toISOString());

  return getMember(memberId);
}

/**
 * Count active administrators/owners in an organization.
 * Includes both active org_members (with role admin/owner) and the active organization owner from organizations.
 */
function countActiveAdmins(orgId) {
  const memberRow = db.prepare(`
    SELECT COUNT(*) as cnt
    FROM org_members m
    JOIN roles r ON r.role_id = m.role_id
    WHERE m.org_id = ? AND m.status = 'ACTIVE' AND (r.name = 'admin' OR r.name = 'owner')
  `).get(orgId);
  const memberCount = memberRow ? memberRow.cnt : 0;

  const orgRow = db.prepare(`
    SELECT COUNT(*) as cnt
    FROM organizations
    WHERE org_id = ? AND status = 'APPROVED'
  `).get(orgId);
  const orgOwnerCount = orgRow ? orgRow.cnt : 0;

  return memberCount + orgOwnerCount;
}

/**
 * Update an existing team member (name, email, phone, role, status).
 * Enforces rule: The last Admin cannot be removed or demoted.
 */
function updateMember(memberId, updates) {
  const member = db.prepare(
    `SELECT m.*, r.name as role_name
     FROM org_members m
     JOIN roles r ON r.role_id = m.role_id
     WHERE m.member_id = ?`
  ).get(memberId);
  if (!member) throw new Error('Member not found.');

  const isCurrentActiveAdmin = (member.role_name === 'admin' || member.role_name === 'owner') && member.status === 'ACTIVE';

  if (isCurrentActiveAdmin) {
    let willLoseAdmin = false;

    // Check if role is changing away from admin
    if (updates.roleId !== undefined && updates.roleId !== member.role_id) {
      const newRole = db.prepare('SELECT name FROM roles WHERE role_id = ? AND org_id = ?').get(updates.roleId, member.org_id);
      if (newRole && newRole.name !== 'admin' && newRole.name !== 'owner') {
        willLoseAdmin = true;
      }
    }

    // Check if status is changing away from ACTIVE
    if (updates.status !== undefined && updates.status !== 'ACTIVE') {
      willLoseAdmin = true;
    }

    if (willLoseAdmin) {
      const adminCount = countActiveAdmins(member.org_id);
      if (adminCount <= 1) {
        throw new Error('The last Admin cannot be removed or demoted.');
      }
    }
  }

  const fields = [];
  const values = [];

  if (updates.employeeId !== undefined) {
    const cleanEmp = updates.employeeId.trim();
    if (!cleanEmp) throw new Error('Employee ID cannot be empty.');
    const dupEmp = db.prepare(
      'SELECT member_id FROM org_members WHERE org_id = ? AND LOWER(employee_id) = ? AND member_id != ?'
    ).get(member.org_id, cleanEmp.toLowerCase(), memberId);
    if (dupEmp) throw new Error(`Employee ID "${cleanEmp}" already exists in this organization.`);
    fields.push('employee_id = ?');
    values.push(cleanEmp);
  }

  if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name.trim()); }
  if (updates.email !== undefined) { fields.push('email = ?'); values.push(updates.email.trim().toLowerCase()); }
  if (updates.phone !== undefined) { fields.push('phone = ?'); values.push(updates.phone.trim()); }
  if (updates.status !== undefined) { fields.push('status = ?'); values.push(updates.status); }

  if (updates.roleId !== undefined) {
    const role = db.prepare('SELECT * FROM roles WHERE role_id = ? AND org_id = ?').get(updates.roleId, member.org_id);
    if (!role) throw new Error('Invalid role for this organization.');
    if (role.name === 'owner') throw new Error('Cannot assign owner role to a team member.');
    fields.push('role_id = ?');
    values.push(updates.roleId);
  }

  if (updates.password) {
    fields.push('password_hash = ?');
    values.push(hashPassword(updates.password));
    fields.push('must_change_password = 1');
  }

  if (fields.length === 0) throw new Error('No fields to update.');

  values.push(memberId);
  db.prepare(`UPDATE org_members SET ${fields.join(', ')} WHERE member_id = ?`).run(...values);

  return getMember(memberId);
}

/**
 * Remove a team member.
 * Enforces rule: The last Admin cannot be removed or demoted.
 */
function removeMember(memberId) {
  const member = db.prepare(
    `SELECT m.*, r.name as role_name
     FROM org_members m
     JOIN roles r ON r.role_id = m.role_id
     WHERE m.member_id = ?`
  ).get(memberId);
  if (!member) throw new Error('Member not found.');

  // If this member is an active admin or owner, verify that they are not the last admin
  const isCurrentActiveAdmin = (member.role_name === 'admin' || member.role_name === 'owner') && member.status === 'ACTIVE';
  if (isCurrentActiveAdmin) {
    const adminCount = countActiveAdmins(member.org_id);
    if (adminCount <= 1) {
      throw new Error('The last Admin cannot be removed or demoted.');
    }
  }

  db.prepare('DELETE FROM org_members WHERE member_id = ?').run(memberId);
  return { success: true };
}

/**
 * Authenticate a team member by Employee ID, email or phone within any org.
 * Returns { member, orgId, permissions } or throws.
 */
function loginMember(identifier, password) {
  const cleanInput = (identifier || '').trim().toLowerCase();
  const digitsOnly = cleanInput.replace(/\D/g, '');

  const rows = db.prepare(
    `SELECT m.*, r.name as role_name, COALESCE(NULLIF(o.org_name, ''), (SELECT value FROM settings WHERE key = 'org_name'), 'WolkenSafe Technologies Pvt Ltd') as org_name, COALESCE(o.logo, '') as org_logo
     FROM org_members m
     JOIN roles r ON r.role_id = m.role_id
     LEFT JOIN organizations o ON o.org_id = m.org_id
     WHERE (
       LOWER(m.employee_id) = ?
       OR (m.email != '' AND LOWER(m.email) = ?)
       OR (m.phone != '' AND (m.phone = ? OR REPLACE(REPLACE(m.phone, '+', ''), ' ', '') = ? OR (LENGTH(?) >= 10 AND REPLACE(m.phone, '+', '') LIKE '%' || ?)))
       OR LOWER(m.name) = ?
     )
     AND m.status = 'ACTIVE'`
  ).all(cleanInput, cleanInput, cleanInput, digitsOnly, digitsOnly, digitsOnly, cleanInput);

  if (!rows || rows.length === 0) return null; // not a team member — fall through to org owner login

  const row = rows.find((candidate) => verifyPassword(password, candidate.password_hash));
  if (!row) return null;

  // Transparently upgrade legacy SHA-256 hash to per-user salted scrypt
  if (needsRehash(row.password_hash) && verifyPassword(password, row.password_hash)) {
    db.prepare('UPDATE org_members SET password_hash = ? WHERE member_id = ?').run(
      hashPassword(password),
      row.member_id
    );
  }

  // Update last login
  db.prepare('UPDATE org_members SET last_login_at = ? WHERE member_id = ?').run(new Date().toISOString(), row.member_id);

  const permissions = getPermissionsForRole(row.role_id);

  return {
    member: sanitizeMember(row),
    orgId: row.org_id,
    orgName: row.org_name,
    orgLogo: row.org_logo || '',
    permissions,
  };
}

/**
 * Get owner role ID for an org.
 */
function getOwnerRoleId(orgId) {
  const row = db.prepare("SELECT role_id FROM roles WHERE org_id = ? AND name = 'owner'").get(orgId);
  return row ? row.role_id : null;
}

// ──────────────────────────────────────────────────────────────
//  HELPERS
// ──────────────────────────────────────────────────────────────

function sanitizeMember(row) {
  return {
    memberId: row.member_id,
    orgId: row.org_id,
    roleId: row.role_id,
    roleName: row.role_name || '',
    employeeId: row.employee_id || '',
    name: row.name,
    email: row.email || '',
    phone: row.phone || '',
    status: row.status,
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

module.exports = {
  seedDefaultRoles,
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  getPermissionsForRole,
  setPermissions,
  roleHasPermission,
  getMemberPermissions,
  getOwnerRoleId,
  listMembers,
  getMember,
  addMember,
  generateNextEmployeeId,
  updateMember,
  removeMember,
  loginMember,
  syncOrgRbacToSupabase,
  syncOrgRbacFromSupabase,
  syncAllRbacFromSupabase,
};
