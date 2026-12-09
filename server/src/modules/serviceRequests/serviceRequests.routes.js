'use strict';

const { Router } = require('express');

const controller = require('./serviceRequests.controller');
const { verifyToken, requireGuestSession } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { requireGuestScope } = require('../../middleware/guestScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  serviceRequestIdParamValidator,
  listServiceRequestsValidator,
  createServiceRequestValidator,
  assignServiceRequestValidator,
  updateServiceRequestStatusValidator,
  completeServiceRequestValidator,
  cancelServiceRequestValidator,
  postToInvoiceValidator,
} = require('./serviceRequests.validator');

const router = Router();

router.use(verifyToken);

router.get(
  '/my',
  requireGuestSession,
  requireGuestScope,
  listServiceRequestsValidator,
  validate,
  controller.list
);

router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_REQUEST_READ),
  listServiceRequestsValidator,
  validate,
  controller.list
);

router.post(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_REQUEST_WRITE),
  createServiceRequestValidator,
  validate,
  auditLogger('serviceRequest.created', 'serviceRequests'),
  controller.create
);

router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_REQUEST_READ),
  serviceRequestIdParamValidator,
  validate,
  controller.getOne
);

router.patch(
  '/:id/assign',
  requirePermission(PERMISSIONS.SERVICE_REQUEST_WRITE),
  assignServiceRequestValidator,
  validate,
  auditLogger('serviceRequest.assigned', 'serviceRequests'),
  controller.assign
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.SERVICE_REQUEST_WRITE),
  updateServiceRequestStatusValidator,
  validate,
  auditLogger('serviceRequest.statusChanged', 'serviceRequests'),
  controller.updateStatus
);

router.patch(
  '/:id/complete',
  requirePermission(PERMISSIONS.SERVICE_REQUEST_WRITE),
  completeServiceRequestValidator,
  validate,
  auditLogger('serviceRequest.completed', 'serviceRequests'),
  controller.complete
);

router.patch(
  '/:id/cancel',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_REQUEST_WRITE),
  cancelServiceRequestValidator,
  validate,
  auditLogger('serviceRequest.cancelled', 'serviceRequests'),
  controller.cancel
);

router.post(
  '/:id/post-to-invoice',
  requirePermission(PERMISSIONS.SERVICE_REQUEST_WRITE, PERMISSIONS.INVOICE_WRITE),
  postToInvoiceValidator,
  validate,
  auditLogger('serviceRequest.postedToInvoice', 'invoices'),
  controller.postToInvoice
);

module.exports = router;
