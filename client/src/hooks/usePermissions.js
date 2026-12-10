/**
 * usePermissions.js — Hook & helper for client-side permission checks.
 *
 * Implements:
 * Rule: any action other than "view" requires "view" on that module.
 */

import { useMemo, useCallback } from 'react';
import { hasPermission, MODULE_REGISTRY } from '../config/moduleRegistry';

export function usePermissions(permissions, userRoleOrUser, isGuest = false) {
  const user = typeof userRoleOrUser === 'object' && userRoleOrUser !== null ? userRoleOrUser : null;
  const role = typeof userRoleOrUser === 'string' ? userRoleOrUser : user?.role;
  const isMember = Boolean(user?.memberId);

  const isOwner =
    role === 'owner' ||
    role === 'ORG_ADMIN' ||
    (!isMember && (!role || role === 'owner' || role === 'admin' || role === 'ORG_ADMIN'));

  const canDo = useCallback(
    (moduleKey, actionKey) => {
      // Guest demo mode or owner gets full access
      if (isGuest || isOwner) return true;
      return hasPermission(permissions, moduleKey, actionKey);
    },
    [permissions, isOwner, isGuest]
  );

  const canView = useCallback(
    (moduleKey) => canDo(moduleKey, 'view'),
    [canDo]
  );

  return {
    canDo,
    canView,
    isOwner,
    MODULE_REGISTRY,
  };
}
