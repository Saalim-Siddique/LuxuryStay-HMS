'use strict';

const { Router } = require('express');

const controller = require('./services.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission, requireStaffPermissionOrGuest } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  serviceIdParamValidator,
  listServicesValidator,
  createServiceValidator,
  updateServiceValidator,
  updateServiceActiveValidator,
} = require('./services.validator');

const router = Router();

// Public catalog discovery of active, available hotel services
router.get('/public', listServicesValidator, validate, controller.list);

router.use(verifyToken);

router.get(
  '/',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_READ),
  listServicesValidator,
  validate,
  controller.list
);

router.post(
  '/',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  requireHotelAccess,
  createServiceValidator,
  validate,
  auditLogger('service.created', 'services'),
  controller.create
);

router.get(
  '/:id',
  requireStaffPermissionOrGuest(PERMISSIONS.SERVICE_READ),
  serviceIdParamValidator,
  validate,
  controller.getOne
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  updateServiceValidator,
  validate,
  auditLogger('service.updated', 'services'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  updateServiceValidator,
  validate,
  auditLogger('service.updated', 'services'),
  controller.update
);

router.patch(
  '/:id/active',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  updateServiceActiveValidator,
  validate,
  auditLogger('service.activeStatusChanged', 'services'),
  controller.updateActive()
);

router.patch(
  '/:id/activate',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  serviceIdParamValidator,
  validate,
  auditLogger('service.activated', 'services'),
  controller.updateActive(true)
);

router.patch(
  '/:id/deactivate',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  serviceIdParamValidator,
  validate,
  auditLogger('service.deactivated', 'services'),
  controller.updateActive(false)
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.SERVICE_WRITE),
  serviceIdParamValidator,
  validate,
  auditLogger('service.deactivated', 'services'),
  controller.updateActive(false)
);

module.exports = router;
