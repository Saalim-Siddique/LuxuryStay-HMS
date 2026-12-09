'use strict';

const { Router } = require('express');

const controller = require('./checkIns.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  checkInIdParamValidator,
  listCheckInsValidator,
  performCheckInValidator,
  walkInCheckInValidator,
  checkOutValidator,
} = require('./checkIns.validator');

const router = Router();

router.use(verifyToken);

// Check-in & check-out history
router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  listCheckInsValidator,
  validate,
  controller.list
);

router.get(
  '/check-outs',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  listCheckInsValidator,
  validate,
  controller.listCheckOuts
);

// Walk-in check-in
router.post(
  '/walk-in',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  requireHotelAccess,
  walkInCheckInValidator,
  validate,
  auditLogger('checkIn.walkInCompleted', 'checkIns'),
  controller.walkInCheckIn
);

// Check-in from confirmed reservation
router.post(
  '/',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  performCheckInValidator,
  validate,
  auditLogger('checkIn.completed', 'checkIns'),
  controller.checkIn
);

// Single check-in detail
router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  checkInIdParamValidator,
  validate,
  controller.getOne
);

// Check-out by check-in ID (support POST, PUT, PATCH for ergonomics)
router.post(
  '/:id/check-out',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  checkOutValidator,
  validate,
  auditLogger('checkOut.completed', 'checkIns'),
  controller.checkOut({ byBooking: false })
);

router.put(
  '/:id/check-out',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  checkOutValidator,
  validate,
  auditLogger('checkOut.completed', 'checkIns'),
  controller.checkOut({ byBooking: false })
);

router.patch(
  '/:id/check-out',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  checkOutValidator,
  validate,
  auditLogger('checkOut.completed', 'checkIns'),
  controller.checkOut({ byBooking: false })
);

// Check-out by booking ID convenience alias
router.post(
  '/booking/:id/check-out',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  checkOutValidator,
  validate,
  auditLogger('checkOut.completed', 'checkIns'),
  controller.checkOut({ byBooking: true })
);

module.exports = router;
