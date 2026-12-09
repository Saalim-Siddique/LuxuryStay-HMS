'use strict';

const { Router } = require('express');

const controller = require('./dashboard.controller');
const { verifyToken, requireGuestSession } = require('../../middleware/auth.middleware');
const { requireRole, requireSuperAdmin, requirePermission } = require('../../middleware/role.middleware');
const { requireGuestScope } = require('../../middleware/guestScope.middleware');
const { validate } = require('../../middleware/validate');
const { ROLES, PERMISSIONS } = require('../../config/constants');
const { dashboardQueryValidator } = require('./dashboard.validator');

const router = Router();

router.use(verifyToken);

router.get(
  '/',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  dashboardQueryValidator,
  validate,
  controller.overview
);

router.get(
  '/super-admin',
  requireSuperAdmin,
  dashboardQueryValidator,
  validate,
  controller.superAdmin
);

router.get(
  '/hotel-admin',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN]),
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  dashboardQueryValidator,
  validate,
  controller.hotelAdmin
);

router.get(
  '/staff',
  requireRole([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN, ROLES.STAFF]),
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  dashboardQueryValidator,
  validate,
  controller.staff
);

// Permission-guarded operational sub-dashboards (preserved for compatibility)
router.get(
  '/manager',
  requirePermission(PERMISSIONS.REPORT_READ),
  dashboardQueryValidator,
  validate,
  controller.manager
);

router.get(
  '/receptionist',
  requirePermission(PERMISSIONS.BOOKING_READ),
  dashboardQueryValidator,
  validate,
  controller.receptionist
);

router.get(
  '/housekeeping',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  dashboardQueryValidator,
  validate,
  controller.housekeeping
);

router.get(
  '/guest',
  requireRole([ROLES.GUEST]),
  requireGuestSession,
  requireGuestScope,
  controller.guest
);

module.exports = router;
