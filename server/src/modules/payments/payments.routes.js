'use strict';

const { Router } = require('express');

const controller = require('./payments.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  paymentIdParamValidator,
  bookingIdParamValidator,
  invoiceIdParamValidator,
  guestIdParamValidator,
  listPaymentsValidator,
  recordPaymentValidator,
  refundPaymentValidator,
} = require('./payments.validator');

const router = Router();

router.use(verifyToken);

// List payments (staff with payments:read: hotel-scoped; guest: own only)
router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  listPaymentsValidator,
  validate,
  controller.list
);

// Record payment (staff with payments:write)
router.post(
  '/',
  requirePermission(PERMISSIONS.PAYMENT_WRITE),
  recordPaymentValidator,
  validate,
  auditLogger('payment.recorded', 'payments'),
  controller.record
);

// Lookup by booking, invoice, or guest
router.get(
  '/booking/:bookingId',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  bookingIdParamValidator,
  listPaymentsValidator,
  validate,
  controller.getByBooking
);

router.get(
  '/invoice/:invoiceId',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  invoiceIdParamValidator,
  listPaymentsValidator,
  validate,
  controller.getByInvoice
);

router.get(
  '/guest/:guestId',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  guestIdParamValidator,
  listPaymentsValidator,
  validate,
  controller.getByGuest
);

// Printable payment receipt detail
router.get(
  '/:id/print',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  paymentIdParamValidator,
  validate,
  controller.getPrintable
);

// Single payment detail
router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.PAYMENT_READ),
  paymentIdParamValidator,
  validate,
  controller.getOne
);

// Process refund (Hotel Admin / Super Admin / permitted)
router.post(
  '/:id/refund',
  requirePermission(PERMISSIONS.PAYMENT_REFUND),
  refundPaymentValidator,
  validate,
  auditLogger('payment.refunded', 'payments'),
  controller.refund
);

module.exports = router;
