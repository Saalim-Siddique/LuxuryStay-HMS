'use strict';

const { Router } = require('express');

const controller = require('./rooms.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireRole, requirePermission, requireAnyPermission } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS, ROLES } = require('../../config/constants');
const { uploadMiddleware } = require('../../utils/mediaStorage');
const {
  roomIdParamValidator,
  roomMediaPublicIdValidator,
  listRoomsValidator,
  createRoomValidator,
  updateRoomValidator,
  assignRoomTypeValidator,
  updateRoomStatusValidator,
  updateHousekeepingStatusValidator,
  updateRoomActiveValidator,
} = require('./rooms.validator');

const router = Router();

// ── Public room availability read (no booking mutation) ───────────────────────
router.get('/available', listRoomsValidator, validate, controller.listAvailable);

// ── Protected room management ────────────────────────────────────────────────
router.use(verifyToken);

router.get('/', requirePermission(PERMISSIONS.ROOM_READ), listRoomsValidator, validate, controller.list);

router.post(
  '/',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  requireHotelAccess,
  createRoomValidator,
  validate,
  auditLogger('room.created', 'rooms'),
  controller.create
);

router.get('/:id', requirePermission(PERMISSIONS.ROOM_READ), roomIdParamValidator, validate, controller.getOne);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomValidator,
  validate,
  auditLogger('room.updated', 'rooms'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomValidator,
  validate,
  auditLogger('room.updated', 'rooms'),
  controller.update
);

router.post(
  '/:id/media',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomIdParamValidator,
  validate,
  uploadMiddleware.array('images', 10),
  auditLogger('room.mediaUploaded', 'rooms'),
  controller.uploadMedia
);

router.post(
  '/:id/media/replace',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomMediaPublicIdValidator,
  validate,
  uploadMiddleware.single('image'),
  auditLogger('room.mediaReplaced', 'rooms'),
  controller.replaceMedia
);

router.patch(
  '/:id/media/replace',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomMediaPublicIdValidator,
  validate,
  uploadMiddleware.single('image'),
  auditLogger('room.mediaReplaced', 'rooms'),
  controller.replaceMedia
);

router.delete(
  '/:id/media',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomMediaPublicIdValidator,
  validate,
  auditLogger('room.mediaRemoved', 'rooms'),
  controller.removeMedia
);

router.patch(
  '/:id/room-type',
  requirePermission(PERMISSIONS.ROOM_WRITE),
  assignRoomTypeValidator,
  validate,
  auditLogger('room.roomTypeAssigned', 'rooms'),
  controller.assignRoomType
);

router.patch(
  '/:id/status',
  requireAnyPermission(PERMISSIONS.ROOM_WRITE, PERMISSIONS.BOOKING_WRITE, PERMISSIONS.MAINTENANCE_SUPERVISE),
  updateRoomStatusValidator,
  validate,
  auditLogger('room.statusChanged', 'rooms'),
  controller.updateStatus
);

router.patch(
  '/:id/housekeeping-status',
  requirePermission(PERMISSIONS.HOUSEKEEPING_WRITE),
  updateHousekeepingStatusValidator,
  validate,
  auditLogger('room.housekeepingStatusChanged', 'rooms'),
  controller.updateHousekeepingStatus
);

router.patch(
  '/:id/active',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  updateRoomActiveValidator,
  validate,
  auditLogger('room.activeStatusChanged', 'rooms'),
  controller.updateActive()
);

router.patch(
  '/:id/activate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomIdParamValidator,
  validate,
  auditLogger('room.activated', 'rooms'),
  controller.updateActive(true)
);

router.patch(
  '/:id/deactivate',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomIdParamValidator,
  validate,
  auditLogger('room.deactivated', 'rooms'),
  controller.updateActive(false)
);

router.delete(
  '/:id',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.ROOM_WRITE),
  roomIdParamValidator,
  validate,
  auditLogger('room.deactivated', 'rooms'),
  controller.updateActive(false)
);

module.exports = router;
