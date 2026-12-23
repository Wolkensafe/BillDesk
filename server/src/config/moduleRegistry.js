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
    actions: ['view', 'create', 'edit', 'mark_paid', 'cancel', 'delete', 'export'],
  },
  estimates: {
    label: 'Estimates',
    sidebarId: 'estimates',
    actions: ['view', 'create', 'edit', 'delete', 'convert_to_invoice'],
  },
  memos: {
    label: 'Cash Memos',
    sidebarId: 'memos',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  inventory: {
    label: 'Inventory',
    sidebarId: 'inventory',
    actions: ['view', 'create', 'edit', 'delete', 'view_movement_logs'],
  },
  analytics: {
    label: 'Analytics',
    sidebarId: 'analytics',
    actions: ['view', 'export'],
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
    description: 'Create, edit, and delete documents, inventory, and view analytics.',
    isSystem: true,
    permissions: {
      dashboard: ['view', 'view_financials'],
      invoices: ['view', 'create', 'edit', 'mark_paid', 'delete', 'export'],
      estimates: ['view', 'create', 'edit', 'delete', 'convert_to_invoice'],
      memos: ['view', 'create', 'edit', 'delete'],
      inventory: ['view', 'create', 'edit', 'delete', 'view_movement_logs'],
      analytics: ['view', 'export'],
      settings: ['view'],
    },
  },
  accountant: {
    description: 'Financial documents, analytics, and dashboard.',
    isSystem: true,
    permissions: {
      dashboard: ['view', 'view_financials'],
      invoices: ['view', 'create', 'mark_paid', 'export'],
      estimates: ['view', 'create'],
      memos: ['view'],
      inventory: ['view'],
      analytics: ['view', 'export'],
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
      analytics: ['view'],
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
