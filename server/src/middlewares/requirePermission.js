/**
 * requirePermission.js — Express middleware factory.
 *
 * Usage in routes:
 *   router.get('/products', requirePermission('inventory', 'view'), controller.getProducts);
 *   router.post('/products', requirePermission('inventory', 'create'), controller.createProduct);
 *
 * Relies on supabaseAuth middleware having already set:
 *   req.permissions = { moduleKey: [action1, ...], ... }
 */

'use strict';

function requirePermission(moduleKey, actionKey) {
  return function (req, res, next) {
    // Guest / demo users get full access (backwards-compatible with existing guest mode)
    if (req.isGuest) {
      return next();
    }

    const perms = req.permissions;

    // If no permissions object attached, deny
    if (!perms) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: no permissions found for your session.',
      });
    }

    const modulePerms = perms[moduleKey];
    if (!modulePerms || !modulePerms.includes(actionKey)) {
      return res.status(403).json({
        success: false,
        error: `Access denied: you do not have "${actionKey}" permission on "${moduleKey}".`,
      });
    }

    next();
  };
}

module.exports = requirePermission;
