'use strict';

const { Router } = require('express');

const controller = require('./guests.controller');
const { verifyToken, requireGuestSession } = require('../../middleware/auth.middleware');
const { requireGuestScope } = require('../../middleware/guestScope.middleware');
const { requirePermission, requireAnyPermission } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  guestIdParamValidator,
  listGuestsValidator,
  historyQueryValidator,
  updateProfileValidator,
  createGuestValidator,
  updateGuestValidator,
} = require('./guests.validator');

const router = Router();

router.use(verifyToken);

// ── Guest self-service (strictly isolated to own guest record) ───────────────
router.get('/me', requireGuestSession, requireGuestScope, controller.getMe);
router.patch(
  '/me',
  requireGuestSession,
  requireGuestScope,
  updateProfileValidator,
  validate,
  auditLogger('guest.profileUpdated', 'guests'),
  controller.updateMe
);
router.get('/me/bookings', requireGuestSession, requireGuestScope, historyQueryValidator, validate, controller.getMyBookings);
router.get('/me/payments', requireGuestSession, requireGuestScope, historyQueryValidator, validate, controller.getMyPayments);
router.get('/me/invoices', requireGuestSession, requireGuestScope, historyQueryValidator, validate, controller.getMyInvoices);

// ── Staff guest lookup & management ──────────────────────────────────────────
router.get(
  '/search',
  requireAnyPermission(PERMISSIONS.GUEST_READ, PERMISSIONS.BOOKING_WRITE),
  listGuestsValidator,
  validate,
  controller.searchGlobal
);
router.get('/', requirePermission(PERMISSIONS.GUEST_READ), listGuestsValidator, validate, controller.list);

router.post(
  '/',
  requirePermission(PERMISSIONS.GUEST_WRITE),
  requireHotelAccess,
  createGuestValidator,
  validate,
  auditLogger('guest.created', 'guests'),
  controller.create
);

router.get('/:id', requirePermission(PERMISSIONS.GUEST_READ), guestIdParamValidator, validate, controller.getOne);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.GUEST_WRITE),
  updateGuestValidator,
  validate,
  auditLogger('guest.updated', 'guests'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.GUEST_WRITE),
  updateGuestValidator,
  validate,
  auditLogger('guest.updated', 'guests'),
  controller.update
);

router.get(
  '/:id/bookings',
  requirePermission(PERMISSIONS.GUEST_READ),
  guestIdParamValidator,
  historyQueryValidator,
  validate,
  controller.getBookings
);

router.get(
  '/:id/payments',
  requirePermission(PERMISSIONS.GUEST_READ, PERMISSIONS.PAYMENT_READ),
  guestIdParamValidator,
  historyQueryValidator,
  validate,
  controller.getPayments
);

router.get(
  '/:id/invoices',
  requirePermission(PERMISSIONS.GUEST_READ, PERMISSIONS.PAYMENT_READ),
  guestIdParamValidator,
  historyQueryValidator,
  validate,
  controller.getInvoices
);

module.exports = router;
