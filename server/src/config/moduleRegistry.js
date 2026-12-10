/**
 * moduleRegistry.js — Single source of truth for all modules and their actions.
 *
 * Adding a new module = one entry here. No auth logic changes needed.
 *
 * Rule: any action other than "view" requires "view" on that module.
 */

'use strict';

const MODULE_REGISTRY = {
  dashboard: {
    label: 'Dashboard',
    sidebarId: 'dashboard',
    actions: ['view', 'view_financials'],
  },
  invoices: {
    label: 'Invoices',
    sidebarId: 'invoices',
    actions: ['view', 'create', 'edit', 'mark_paid', 'cancel', 'delete'],
  },
  estimates: {
    label: 'Estimates',
    sidebarId: 'estimates',
    actions: ['view', 'create', 'edit', 'delete', 'convert_to_invoice'],
  },
  memos: {
    label: 'Memos',
    sidebarId: 'memos',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  inventory: {
    label: 'Inventory',
    sidebarId: 'inventory',
    actions: ['view', 'create', 'edit', 'delete', 'adjust_stock', 'view_movement_logs'],
  },
  approvals: {
    label: 'Approvals',
    sidebarId: null, // rendered as sidebar footer button, not a nav item
    actions: ['view', 'approve_reject'],
  },
  sync: {
    label: 'Sync',
    sidebarId: null, // rendered as sidebar footer button
    actions: ['view', 'run_sync'],
  },
  settings: {
    label: 'Settings',
    sidebarId: 'settings',
    actions: ['view', 'manage_organization', 'manage_team', 'manage_roles'],
  },
};

/**
 * Default role templates seeded when an organization is first approved.
 * Keys are role names; values are maps of module → allowed actions.
 * "owner" is immutable and always has every action.
 */
const DEFAULT_ROLES = {
  owner: {
    description: 'Full access — organization creator. Cannot be deleted.',
    isSystem: true,
    permissions: (() => {
      const perms = {};
      for (const [mod, def] of Object.entries(MODULE_REGISTRY)) {
        perms[mod] = [...def.actions];
      }
      return perms;
    })(),
  },
  admin: {
    description: 'Full access except organization-level settings.',
    isSystem: true,
    permissions: (() => {
      const perms = {};
      for (const [mod, def] of Object.entries(MODULE_REGISTRY)) {
        if (mod === 'settings') {
          perms[mod] = ['view', 'manage_team', 'manage_roles'];
        } else {
          perms[mod] = [...def.actions];
        }
      }
      return perms;
    })(),
  },
  manager: {
    description: 'Create, edit, and delete documents and inventory.',
    isSystem: true,
    permissions: {
      dashboard: ['view', 'view_financials'],
      invoices: ['view', 'create', 'edit', 'mark_paid', 'delete'],
      estimates: ['view', 'create', 'edit', 'delete', 'convert_to_invoice'],
      memos: ['view', 'create', 'edit', 'delete'],
      inventory: ['view', 'create', 'edit', 'delete', 'adjust_stock', 'view_movement_logs'],
      approvals: ['view'],
      sync: ['view', 'run_sync'],
      settings: ['view'],
    },
  },
  accountant: {
    description: 'Financial documents and dashboard only.',
    isSystem: true,
    permissions: {
      dashboard: ['view', 'view_financials'],
      invoices: ['view', 'create', 'mark_paid'],
      estimates: ['view', 'create'],
      memos: ['view'],
      inventory: ['view'],
    },
  },
  viewer: {
    description: 'Read-only access to all modules.',
    isSystem: true,
    permissions: {
      dashboard: ['view'],
      invoices: ['view'],
      estimates: ['view'],
      memos: ['view'],
      inventory: ['view'],
    },
  },
};

/**
 * Validate that an action is legal for a module.
 */
function isValidAction(moduleKey, actionKey) {
  const mod = MODULE_REGISTRY[moduleKey];
  return mod ? mod.actions.includes(actionKey) : false;
}

/**
 * Get all module keys.
 */
function getModuleKeys() {
  return Object.keys(MODULE_REGISTRY);
}

/**
 * Get a flat list of { module, action } for a role template name.
 */
function getDefaultPermissions(roleName) {
  const role = DEFAULT_ROLES[roleName];
  if (!role) return [];
  const flat = [];
  for (const [mod, actions] of Object.entries(role.permissions)) {
    for (const act of actions) {
      flat.push({ module_key: mod, action_key: act });
    }
  }
  return flat;
}

/**
 * Check if a permissions map grants a specific module action.
 *
 * Rule: any action other than "view" strictly requires "view" on that module.
 */
function hasPermission(permissions, moduleKey, actionKey) {
  if (!permissions) return false;
  if (permissions['*'] && permissions['*'].includes('*')) return true;

  const modPerms = permissions[moduleKey];
  if (!Array.isArray(modPerms)) return false;

  // Rule: any action other than "view" requires "view" on that module
  if (actionKey !== 'view') {
    if (!modPerms.includes('view')) return false;
  }

  return modPerms.includes(actionKey);
}

module.exports = {
  MODULE_REGISTRY,
  DEFAULT_ROLES,
  isValidAction,
  getModuleKeys,
  getDefaultPermissions,
  hasPermission,
};
