'use strict';

const { Router } = require('express');

const controller = require('./invoices.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  invoiceIdParamValidator,
  bookingIdParamValidator,
  guestIdParamValidator,
  listInvoicesValidator,
  generateInvoiceValidator,
  addServiceChargeValidator,
  applyDiscountValidator,
  voidInvoiceValidator,
} = require('./invoices.validator');

const router = Router();

router.use(verifyToken);

// List invoices (staff with invoices:read: hotel-scoped; guest: own only)
router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.INVOICE_READ),
  listInvoicesValidator,
  validate,
  controller.list
);

// Generate invoice for booking
router.post(
  '/',
  requirePermission(PERMISSIONS.INVOICE_WRITE),
  generateInvoiceValidator,
  validate,
  auditLogger('invoice.generated', 'invoices'),
  controller.generate
);

// Lookup by booking or guest
router.get(
  '/booking/:bookingId',
  requireStaffPermissionOrGuest(PERMISSIONS.INVOICE_READ),
  bookingIdParamValidator,
  validate,
  controller.getByBooking
);

router.get(
  '/guest/:guestId',
  requireStaffPermissionOrGuest(PERMISSIONS.INVOICE_READ),
  guestIdParamValidator,
  listInvoicesValidator,
  validate,
  controller.getByGuest
);

// Single invoice & printable view
router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.INVOICE_READ),
  invoiceIdParamValidator,
  validate,
  controller.getOne
);

router.get(
  '/:id/print',
  requireStaffPermissionOrGuest(PERMISSIONS.INVOICE_READ),
  invoiceIdParamValidator,
  validate,
  controller.getPrintable
);

// Add service charge to invoice
router.post(
  '/:id/charges',
  requirePermission(PERMISSIONS.INVOICE_WRITE),
  addServiceChargeValidator,
  validate,
  auditLogger('invoice.serviceChargeAdded', 'invoices'),
  controller.addServiceCharge({ byBooking: false })
);

// Apply authorized discount (Hotel Admin / Super Admin / permitted)
router.patch(
  '/:id/discount',
  requirePermission(PERMISSIONS.INVOICE_ADMIN),
  applyDiscountValidator,
  validate,
  auditLogger('invoice.discountApplied', 'invoices'),
  controller.applyDiscount
);

// Issue draft invoice
router.patch(
  '/:id/issue',
  requirePermission(PERMISSIONS.INVOICE_WRITE),
  invoiceIdParamValidator,
  validate,
  auditLogger('invoice.issued', 'invoices'),
  controller.issue
);

// Void invoice (Hotel Admin / Super Admin / permitted)
router.patch(
  '/:id/void',
  requirePermission(PERMISSIONS.INVOICE_ADMIN),
  voidInvoiceValidator,
  validate,
  auditLogger('invoice.voided', 'invoices'),
  controller.voidInvoice
);

module.exports = router;
