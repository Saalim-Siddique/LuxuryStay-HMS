'use strict';

const { Router } = require('express');

const controller = require('./bookings.controller');
const invoicesController = require('../invoices/invoices.controller');
const checkInsController = require('../checkIns/checkIns.controller');
const { addServiceChargeValidator } = require('../invoices/invoices.validator');
const { checkOutValidator } = require('../checkIns/checkIns.validator');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS, ROLES } = require('../../config/constants');
const {
  bookingIdParamValidator,
  guestIdParamValidator,
  listBookingsValidator,
  availabilityValidator,
  createBookingValidator,
  updateBookingValidator,
  confirmBookingValidator,
  assignRoomValidator,
  cancelBookingValidator,
  repriceBookingValidator,
} = require('./bookings.validator');

const router = Router();

// Public availability lookup
router.get('/availability', availabilityValidator, validate, controller.checkAvailability);

router.use(verifyToken);

// List & search reservations (staff with bookings:read: hotel-scoped; guest: own only)
router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  listBookingsValidator,
  validate,
  controller.list
);

// Guest booking history
router.get(
  '/guest/:guestId',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  guestIdParamValidator,
  listBookingsValidator,
  validate,
  controller.getByGuest
);

// Create reservation (staff with bookings:write: hotel-scoped; guest: own only)
router.post(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_WRITE),
  (req, res, next) => (req.user.role === ROLES.GUEST ? next() : requireHotelAccess(req, res, next)),
  createBookingValidator,
  validate,
  auditLogger('booking.created', 'bookings'),
  controller.create
);

// Reservation detail
router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_READ),
  bookingIdParamValidator,
  validate,
  controller.getOne
);

// Update reservation
router.put(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_WRITE),
  updateBookingValidator,
  validate,
  auditLogger('booking.updated', 'bookings'),
  controller.update
);

router.patch(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_WRITE),
  updateBookingValidator,
  validate,
  auditLogger('booking.updated', 'bookings'),
  controller.update
);

// Confirm reservation (staff only)
router.put(
  '/:id/confirm',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  confirmBookingValidator,
  validate,
  auditLogger('booking.confirmed', 'bookings'),
  controller.confirm
);

router.patch(
  '/:id/confirm',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  confirmBookingValidator,
  validate,
  auditLogger('booking.confirmed', 'bookings'),
  controller.confirm
);

// Assign or change room (staff only)
router.put(
  '/:id/assign-room',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  assignRoomValidator,
  validate,
  auditLogger('booking.roomAssigned', 'bookings'),
  controller.assignRoom
);

router.patch(
  '/:id/assign-room',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  assignRoomValidator,
  validate,
  auditLogger('booking.roomAssigned', 'bookings'),
  controller.assignRoom
);

router.patch(
  '/:id/room',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  assignRoomValidator,
  validate,
  auditLogger('booking.roomAssigned', 'bookings'),
  controller.assignRoom
);

// Explicit audited repricing against current hotel policy (Hotel Admin / Super Admin / permitted)
router.post(
  '/:id/reprice',
  requirePermission(PERMISSIONS.INVOICE_ADMIN),
  repriceBookingValidator,
  validate,
  auditLogger('booking.repriced', 'bookings'),
  controller.reprice
);

// Cancel reservation (staff or guest within policy window)
router.put(
  '/:id/cancel',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_WRITE),
  cancelBookingValidator,
  validate,
  auditLogger('booking.cancelled', 'bookings'),
  controller.cancel
);

router.patch(
  '/:id/cancel',
  requireStaffPermissionOrGuest(PERMISSIONS.BOOKING_WRITE),
  cancelBookingValidator,
  validate,
  auditLogger('booking.cancelled', 'bookings'),
  controller.cancel
);

// Mark no-show (staff only)
router.put(
  '/:id/no-show',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  bookingIdParamValidator,
  validate,
  auditLogger('booking.noShow', 'bookings'),
  controller.markNoShow
);

router.patch(
  '/:id/no-show',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  bookingIdParamValidator,
  validate,
  auditLogger('booking.noShow', 'bookings'),
  controller.markNoShow
);

// Add service charge directly to an active booking
router.post(
  '/:id/charges',
  requirePermission(PERMISSIONS.INVOICE_WRITE),
  addServiceChargeValidator,
  validate,
  auditLogger('booking.serviceChargeAdded', 'invoices'),
  invoicesController.addServiceCharge({ byBooking: true })
);

// Check out directly via booking ID
router.post(
  '/:id/check-out',
  requirePermission(PERMISSIONS.BOOKING_WRITE),
  checkOutValidator,
  validate,
  auditLogger('checkOut.completed', 'checkIns'),
  checkInsController.checkOut({ byBooking: true })
);

module.exports = router;
