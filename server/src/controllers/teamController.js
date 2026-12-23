/**
 * teamController.js — CRUD endpoints for team members and roles.
 *
 * All routes are gated by requirePermission in api.js.
 */

'use strict';

const rbacService = require('../services/rbacService');
const { MODULE_REGISTRY } = require('../config/moduleRegistry');

// ── Roles ────────────────────────────────────────────────────

async function listRoles(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    let roles = rbacService.listRoles(req.orgId);
    if (roles.length === 0 && req.orgId && req.orgId !== 'default') {
      rbacService.seedDefaultRoles(req.orgId);
      await rbacService.syncOrgRbacToSupabase(req.orgId);
      roles = rbacService.listRoles(req.orgId);
    }
    res.json({ success: true, data: roles });
  } catch (err) { next(err); }
}

async function getRole(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const role = rbacService.getRole(req.params.id);
    if (!role) return res.status(404).json({ success: false, error: 'Role not found.' });
    res.json({ success: true, data: role });
  } catch (err) { next(err); }
}

async function createRole(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const { name, description, permissions } = req.body;
    const role = rbacService.createRole(req.orgId, { name, description, permissions });
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.status(201).json({ success: true, data: role });
  } catch (err) { next(err); }
}

async function updateRole(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const { name, description, permissions } = req.body;
    const role = rbacService.updateRole(req.params.id, { name, description, permissions });
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.json({ success: true, data: role });
  } catch (err) { next(err); }
}

async function deleteRole(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const result = rbacService.deleteRole(req.params.id);
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.json(result);
  } catch (err) { next(err); }
}

// ── Members ──────────────────────────────────────────────────

async function listMembers(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const members = rbacService.listMembers(req.orgId);
    res.json({ success: true, data: members });
  } catch (err) { next(err); }
}

async function getMember(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const member = rbacService.getMember(req.params.id);
    if (!member) return res.status(404).json({ success: false, error: 'Member not found.' });
    res.json({ success: true, data: member });
  } catch (err) { next(err); }
}

async function addMember(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const { name, employeeId, email, phone, roleId, password } = req.body;
    const member = rbacService.addMember(req.orgId, { name, employeeId, email, phone, roleId, password });
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.status(201).json({ success: true, data: member });
  } catch (err) { next(err); }
}

async function updateMember(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const { name, employeeId, email, phone, roleId, status, password } = req.body;
    const member = rbacService.updateMember(req.params.id, { name, employeeId, email, phone, roleId, status, password });
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.json({ success: true, data: member });
  } catch (err) { next(err); }
}

async function removeMember(req, res, next) {
  try {
    await rbacService.syncOrgRbacFromSupabase(req.orgId);
    const result = rbacService.removeMember(req.params.id);
    await rbacService.syncOrgRbacToSupabase(req.orgId);
    res.json(result);
  } catch (err) { next(err); }
}

// ── Module Registry (read-only, for client) ──────────────────

async function getModuleRegistry(req, res, next) {
  try {
    res.json({ success: true, data: MODULE_REGISTRY });
  } catch (err) { next(err); }
}

// ── Current user permissions & organizations ──────────────────

async function getMyPermissions(req, res, next) {
  try {
    res.json({
      success: true,
      data: {
        permissions: req.permissions || {},
        role: req.memberRole || 'owner',
        isOwner: !req.memberId,
      },
    });
  } catch (err) { next(err); }
}

async function getMyOrganizations(req, res, next) {
  try {
    const orgService = require('../services/orgService');
    const email = req.user?.email || req.user?.userId;
    const orgs = await orgService.getUserOrganizationsAsync(email);
    res.json({
      success: true,
      data: orgs,
    });
  } catch (err) { next(err); }
}

module.exports = {
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  listMembers,
  getMember,
  addMember,
  updateMember,
  removeMember,
  getModuleRegistry,
  getMyPermissions,
  getMyOrganizations,
};
