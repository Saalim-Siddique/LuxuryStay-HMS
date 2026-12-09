'use strict';

const { Router } = require('express');

const controller = require('./reports.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { PERMISSIONS } = require('../../config/constants');
const {
  baseReportQueryValidator,
  revenueReportValidator,
  bookingReportValidator,
  paymentReportValidator,
  roomReportValidator,
} = require('./reports.validator');

const router = Router();

router.use(verifyToken);
router.use(requirePermission(PERMISSIONS.REPORT_READ));

router.get('/occupancy', baseReportQueryValidator, validate, controller.occupancy);
router.get('/revenue', revenueReportValidator, validate, controller.revenue);
router.get('/bookings', bookingReportValidator, validate, controller.bookings);
router.get('/payments', paymentReportValidator, validate, controller.payments);
router.get('/rooms', roomReportValidator, validate, controller.rooms);
router.get('/guests', baseReportQueryValidator, validate, controller.guests);
router.get('/housekeeping', baseReportQueryValidator, validate, controller.housekeeping);
router.get('/maintenance', baseReportQueryValidator, validate, controller.maintenance);

module.exports = router;
