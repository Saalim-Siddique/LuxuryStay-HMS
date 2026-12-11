'use strict';

const { Router } = require('express');

const controller = require('./feedback.controller');
const { verifyToken, requireGuestSession } = require('../../middleware/auth.middleware');
const { requireRole, requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { requireGuestScope } = require('../../middleware/guestScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS, ROLES } = require('../../config/constants');
const {
  feedbackIdParamValidator,
  hotelIdParamValidator,
  listFeedbackValidator,
  feedbackSummaryValidator,
  createFeedbackValidator,
  respondFeedbackValidator,
  moderateFeedbackValidator,
} = require('./feedback.validator');

const MODERATOR_ROLES = [ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN];

const router = Router();

// ── Public published reviews for an active hotel ─────────────────────────────
router.get('/public', listFeedbackValidator, validate, controller.listPublic);
router.get('/public/:hotelId', hotelIdParamValidator, listFeedbackValidator, validate, controller.listPublic);

// ── Authenticated endpoints ──────────────────────────────────────────────────
router.use(verifyToken);

router.get(
  '/my',
  requireRole([ROLES.GUEST]),
  requireGuestSession,
  requireGuestScope,
  listFeedbackValidator,
  validate,
  controller.list
);

router.get(
  '/summary',
  requirePermission(PERMISSIONS.FEEDBACK_READ),
  feedbackSummaryValidator,
  validate,
  controller.summary
);

router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.FEEDBACK_READ),
  listFeedbackValidator,
  validate,
  controller.list
);

router.post(
  '/',
  requireRole([ROLES.GUEST]),
  requireGuestSession,
  requireGuestScope,
  requirePermission(PERMISSIONS.FEEDBACK_WRITE),
  createFeedbackValidator,
  validate,
  auditLogger('feedback.created', 'feedback'),
  controller.submit
);

router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.FEEDBACK_READ),
  feedbackIdParamValidator,
  validate,
  controller.getOne
);

router.patch(
  '/:id/respond',
  requireRole(MODERATOR_ROLES),
  requirePermission(PERMISSIONS.FEEDBACK_WRITE),
  respondFeedbackValidator,
  validate,
  auditLogger('feedback.responded', 'feedback'),
  controller.respond
);

router.post(
  '/:id/respond',
  requireRole(MODERATOR_ROLES),
  requirePermission(PERMISSIONS.FEEDBACK_WRITE),
  respondFeedbackValidator,
  validate,
  auditLogger('feedback.responded', 'feedback'),
  controller.respond
);

router.patch(
  '/:id/moderate',
  requireRole(MODERATOR_ROLES),
  requirePermission(PERMISSIONS.FEEDBACK_WRITE),
  moderateFeedbackValidator,
  validate,
  auditLogger('feedback.moderated', 'feedback'),
  controller.moderate
);

module.exports = router;
