'use strict';

const { ROLES, hasPermission, hasAnyPermission, hasPermissionGroup } = require('../config/constants');
const { forbidden } = require('../utils/apiResponse');

/**
 * requireRole – checks that req.user.role is in the allowedRoles array.
 *
 * Usage:
 *   router.get('/...', verifyToken, requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]), controller.list)
 */
const requireRole = (allowedRoles = []) => {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    if (!roles.includes(req.user.role)) {
      return forbidden(res, 'Access denied. Insufficient permissions.');
    }

    return next();
  };
};

/**
 * requireSuperAdmin – shorthand guard for superAdmin-only routes.
 */
const requireSuperAdmin = requireRole([ROLES.SUPER_ADMIN]);

/**
 * requirePermission – permission-matrix guard. Every listed permission must be
 * granted to the authenticated user (role + assigned permissionGroups/customPermissions).
 *
 * Usage:
 *   router.patch('/:id', verifyToken, requirePermission(PERMISSIONS.USER_WRITE), controller.update)
 */
const requirePermission = (...requiredPermissions) => {
  const required = requiredPermissions.flat();

  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    const allowed = required.every((permission) => hasPermission(req.user, permission));
    if (!allowed) {
      return forbidden(res, 'Access denied. Insufficient permissions.');
    }

    return next();
  };
};

/**
 * requireAnyPermission – passes when the authenticated user holds at least
 * one of the listed permissions.
 */
const requireAnyPermission = (...candidatePermissions) => {
  const candidates = candidatePermissions.flat();

  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    if (!hasAnyPermission(req.user, candidates)) {
      return forbidden(res, 'Access denied. Insufficient permissions.');
    }

    return next();
  };
};

/**
 * requireStaffPermissionOrGuest – allows guests (whose own records are strictly
 * scoped in the service layer) and staff/admins who possess every required permission.
 */
const requireStaffPermissionOrGuest = (...requiredPermissions) => {
  const required = requiredPermissions.flat();

  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    if (req.user.role === ROLES.GUEST) {
      return next();
    }

    const allowed = required.every((permission) => hasPermission(req.user, permission));
    if (!allowed) {
      return forbidden(res, 'Access denied. Insufficient permissions.');
    }

    return next();
  };
};

/**
 * requirePermissionGroup – passes for Super Admin, Hotel Admin, or Staff
 * assigned to any of the listed permission groups.
 */
const requirePermissionGroup = (...groups) => {
  const allowedGroups = groups.flat();

  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    if (allowedGroups.some((group) => hasPermissionGroup(req.user, group))) {
      return next();
    }

    return forbidden(res, 'Access denied. Insufficient permissions.');
  };
};

/**
 * requireOwnerOrRoles – allows access when the authenticated account owns the
 * record (matching id) or holds one of the listed privileged roles.
 */
const requireOwnerOrRoles = (ownerIdResolver, allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Access denied. No user context.');
    }

    if (allowedRoles.includes(req.user.role)) return next();

    const ownerId = typeof ownerIdResolver === 'function' ? ownerIdResolver(req) : ownerIdResolver;
    if (ownerId && String(ownerId) === String(req.user.id)) return next();

    return forbidden(res, 'Access denied. You can only access your own records.');
  };
};

module.exports = {
  requireRole,
  requireSuperAdmin,
  requirePermission,
  requireAnyPermission,
  requireStaffPermissionOrGuest,
  requirePermissionGroup,
  requireOwnerOrRoles,
};
