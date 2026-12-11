'use strict';

const { Router } = require('express');

const controller = require('./roomTypes.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireRole, requirePermission } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS, ROLES } = require('../../config/constants');
const { uploadMiddleware } = require('../../utils/mediaStorage');
const {
  roomTypeIdParamValidator,
  listRoomTypesValidator,
  createRoomTypeValidator,
  updateRoomTypeValidator,
  updateRoomTypeStatusValidator,
} = require('./roomTypes.validator');

const router = Router();

// ── Public room type discovery (active room types of active hotels) ──────────
router.get('/public', listRoomTypesValidator, validate, controller.listPublic);

// ── Protected room type management ───────────────────────────────────────────
router.use(verifyToken);

router.get(
  '/',
  requirePermission(PERMISSIONS.ROOM_READ),
  listRoomTypesValidator,
  validate,
  controller.list
);

router.post(
  '/',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  requireHotelAccess,
  createRoomTypeValidator,
  validate,
  auditLogger('roomType.created', 'roomTypes'),
  controller.create
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.ROOM_READ),
  roomTypeIdParamValidator,
  validate,
  controller.getOne
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomTypeValidator,
  validate,
  auditLogger('roomType.updated', 'roomTypes'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomTypeValidator,
  validate,
  auditLogger('roomType.updated', 'roomTypes'),
  controller.update
);

router.post(
  '/:id/media',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  uploadMiddleware.array('images', 10),
  auditLogger('roomType.mediaUploaded', 'roomTypes'),
  controller.uploadMedia
);

router.post(
  '/:id/media/replace',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  uploadMiddleware.single('image'),
  auditLogger('roomType.mediaReplaced', 'roomTypes'),
  controller.replaceMedia
);

router.patch(
  '/:id/media/replace',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  uploadMiddleware.single('image'),
  auditLogger('roomType.mediaReplaced', 'roomTypes'),
  controller.replaceMedia
);

router.delete(
  '/:id/media',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  auditLogger('roomType.mediaRemoved', 'roomTypes'),
  controller.removeMedia
);

router.patch(
  '/:id/status',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomTypeStatusValidator,
  validate,
  auditLogger('roomType.statusChanged', 'roomTypes'),
  controller.updateStatus()
);

router.patch(
  '/:id/activate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  auditLogger('roomType.activated', 'roomTypes'),
  controller.updateStatus(true)
);

router.patch(
  '/:id/deactivate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  auditLogger('roomType.deactivated', 'roomTypes'),
  controller.updateStatus(false)
);

router.delete(
  '/:id',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomTypeIdParamValidator,
  validate,
  auditLogger('roomType.deactivated', 'roomTypes'),
  controller.updateStatus(false)
);

module.exports = router;
