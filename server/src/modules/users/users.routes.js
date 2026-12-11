'use strict';

const { Router } = require('express');

const controller = require('./users.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireRole, requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS, ROLES, STAFF_ROLES } = require('../../config/constants');
const { uploadMiddleware } = require('../../utils/mediaStorage');
const {
  userIdParamValidator,
  listUsersValidator,
  createUserValidator,
  updateUserValidator,
  updateMyProfileValidator,
  assignRoleValidator,
  assignPermissionsValidator,
  assignHotelsValidator,
  updateUserStatusValidator,
} = require('./users.validator');

const router = Router();

router.use(verifyToken);

// ── Self-service (staff only; guests use /guests/me) ─────────────────────────
router.get('/me', requireRole(STAFF_ROLES), controller.getMe);
router.patch(
  '/me',
  requireRole(STAFF_ROLES),
  updateMyProfileValidator,
  validate,
  auditLogger('user.profileUpdated', 'users'),
  controller.updateMe
);

router.post(
  '/me/avatar',
  requireRole(STAFF_ROLES),
  uploadMiddleware.single('image'),
  auditLogger('user.avatarUpdated', 'users'),
  controller.uploadMyAvatar
);

router.delete(
  '/me/avatar',
  requireRole(STAFF_ROLES),
  auditLogger('user.avatarRemoved', 'users'),
  controller.removeMyAvatar
);

// ── Role metadata for staff admins ───────────────────────────────────────────
router.get('/roles', requirePermission(PERMISSIONS.USER_WRITE), controller.getRoles);

// ── Staff directory & management ─────────────────────────────────────────────
router.get('/', requirePermission(PERMISSIONS.USER_READ), listUsersValidator, validate, controller.list);

router.post(
  '/',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  createUserValidator,
  validate,
  auditLogger('user.created', 'users'),
  controller.create
);

router.get('/:id', requirePermission(PERMISSIONS.USER_READ), userIdParamValidator, validate, controller.getOne);

router.put(
  '/:id',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  updateUserValidator,
  validate,
  auditLogger('user.updated', 'users'),
  controller.update
);

router.patch(
  '/:id',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  updateUserValidator,
  validate,
  auditLogger('user.updated', 'users'),
  controller.update
);

router.patch(
  '/:id/role',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  assignRoleValidator,
  validate,
  auditLogger('user.roleChanged', 'users'),
  controller.assignRole
);

router.patch(
  '/:id/permissions',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  assignPermissionsValidator,
  validate,
  auditLogger('user.permissionsUpdated', 'users'),
  controller.assignPermissions
);

router.patch(
  '/:id/hotels',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  assignHotelsValidator,
  validate,
  auditLogger('user.hotelsUpdated', 'users'),
  controller.assignHotels
);

router.patch(
  '/:id/status',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  updateUserStatusValidator,
  validate,
  auditLogger('user.statusChanged', 'users'),
  controller.updateStatus()
);

router.patch(
  '/:id/activate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  userIdParamValidator,
  validate,
  auditLogger('user.activated', 'users'),
  controller.updateStatus(true)
);

router.patch(
  '/:id/deactivate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.USER_WRITE),
  userIdParamValidator,
  validate,
  auditLogger('user.deactivated', 'users'),
  controller.updateStatus(false)
);

// Staff accounts are deactivated rather than hard-deleted to preserve audit trail.
router.delete(
  '/:id',
  requireRole([ROLES.SUPER_ADMIN]),
  requirePermission(PERMISSIONS.USER_DELETE),
  userIdParamValidator,
  validate,
  auditLogger('user.deactivated', 'users'),
  controller.updateStatus(false)
);

module.exports = router;
