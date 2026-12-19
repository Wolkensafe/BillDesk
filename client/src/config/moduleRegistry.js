/**
 * moduleRegistry.js — Single source of truth for all modules and their actions (Client).
 *
 * Defines all modules and their actions in ONE config so new modules can be added
 * later without touching auth logic.
 *
 * Rule: any action other than "view" requires "view" on that module.
 */

export const MODULE_REGISTRY = {
  dashboard: {
    key: 'dashboard',
    label: 'Dashboard',
    sidebarItem: 'Dashboard',
    actions: [
      { key: 'view', label: 'View Dashboard' },
      { key: 'view_financials', label: 'View Financials (Total Invoiced, Outstanding, Stock Value)' },
    ],
  },
  invoices: {
    key: 'invoices',
    label: 'Invoices',
    sidebarItem: 'Invoices',
    actions: [
      { key: 'view', label: 'View Invoices' },
      { key: 'create', label: 'Create Invoice' },
      { key: 'edit', label: 'Edit Invoice' },
      { key: 'mark_paid', label: 'Mark as Paid / Toggle Status' },
      { key: 'cancel', label: 'Cancel Invoice' },
      { key: 'delete', label: 'Delete Invoice' },
    ],
  },
  estimates: {
    key: 'estimates',
    label: 'Estimates',
    sidebarItem: 'Estimates',
    actions: [
      { key: 'view', label: 'View Estimates' },
      { key: 'create', label: 'Create Estimate' },
      { key: 'edit', label: 'Edit Estimate' },
      { key: 'delete', label: 'Delete Estimate' },
      { key: 'convert_to_invoice', label: 'Convert to Invoice' },
    ],
  },
  memos: {
    key: 'memos',
    label: 'Cash Memos',
    sidebarItem: 'Cash Memos',
    actions: [
      { key: 'view', label: 'View Cash Memos' },
      { key: 'create', label: 'Create Cash Memo' },
      { key: 'edit', label: 'Edit Cash Memo' },
      { key: 'delete', label: 'Delete Cash Memo' },
    ],
  },
  inventory: {
    key: 'inventory',
    label: 'Inventory',
    sidebarItem: 'Inventory',
    actions: [
      { key: 'view', label: 'View Inventory' },
      { key: 'create', label: 'Add Product' },
      { key: 'edit', label: 'Edit Product' },
      { key: 'delete', label: 'Delete Product' },
      { key: 'adjust_stock', label: 'Adjust Stock (Quick +10 / -1)' },
      { key: 'view_movement_logs', label: 'View Movement Logs' },
    ],
  },
  approvals: {
    key: 'approvals',
    label: 'Approvals',
    sidebarItem: 'Approvals button',
    actions: [
      { key: 'view', label: 'View Approvals' },
      { key: 'approve_reject', label: 'Approve / Reject' },
    ],
  },
  sync: {
    key: 'sync',
    label: 'Sync',
    sidebarItem: 'Sync button',
    actions: [
      { key: 'view', label: 'View Sync Status' },
      { key: 'run_sync', label: 'Run Sync' },
    ],
  },
  settings: {
    key: 'settings',
    label: 'Settings',
    sidebarItem: 'Settings',
    actions: [
      { key: 'view', label: 'View Settings' },
      { key: 'manage_organization', label: 'Manage Organization Identity' },
      { key: 'manage_team', label: 'Manage Team Members' },
      { key: 'manage_roles', label: 'Manage Roles & Permissions' },
    ],
  },
};

/**
 * Check if a user/permissions object has permission for a specific module action.
 *
 * Rule: any action other than "view" requires "view" on that module.
 */
export function hasPermission(permissions, moduleKey, actionKey) {
  // If no permissions object provided, or user is guest/owner with full access
  if (!permissions) return true;
  if (permissions['*'] && permissions['*'].includes('*')) return true;

  const modPerms = permissions[moduleKey];
  if (!Array.isArray(modPerms)) return false;

  // Rule: any action other than "view" requires "view" on that module
  if (actionKey !== 'view') {
    if (!modPerms.includes('view')) return false;
  }

  return modPerms.includes(actionKey);
}
