'use strict';

const { Router } = require('express');

const controller = require('./maintenance.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  maintenanceIdParamValidator,
  roomIdParamValidator,
  listMaintenanceValidator,
  createMaintenanceValidator,
  assignMaintenanceValidator,
  updateMaintenanceValidator,
  addNoteValidator,
  completeMaintenanceValidator,
  verifyMaintenanceValidator,
  cancelMaintenanceValidator,
} = require('./maintenance.validator');

const router = Router();

router.use(verifyToken);

router.get(
  '/',
  requirePermission(PERMISSIONS.MAINTENANCE_READ),
  listMaintenanceValidator,
  validate,
  controller.list
);

router.get(
  '/rooms/:roomId/history',
  requirePermission(PERMISSIONS.MAINTENANCE_READ),
  roomIdParamValidator,
  listMaintenanceValidator,
  validate,
  controller.roomHistory
);

router.post(
  '/',
  requirePermission(PERMISSIONS.MAINTENANCE_WRITE),
  requireHotelAccess,
  createMaintenanceValidator,
  validate,
  auditLogger('maintenance.created', 'maintenance'),
  controller.create
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.MAINTENANCE_READ),
  maintenanceIdParamValidator,
  validate,
  controller.getOne
);

router.patch(
  '/:id/assign',
  requirePermission(PERMISSIONS.MAINTENANCE_SUPERVISE),
  assignMaintenanceValidator,
  validate,
  auditLogger('maintenance.assigned', 'maintenance'),
  controller.assign
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.MAINTENANCE_WRITE),
  updateMaintenanceValidator,
  validate,
  auditLogger('maintenance.statusChanged', 'maintenance'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.MAINTENANCE_WRITE),
  updateMaintenanceValidator,
  validate,
  auditLogger('maintenance.updated', 'maintenance'),
  controller.update
);

router.post(
  '/:id/notes',
  requirePermission(PERMISSIONS.MAINTENANCE_WRITE),
  addNoteValidator,
  validate,
  auditLogger('maintenance.noteAdded', 'maintenance'),
  controller.addNote
);

router.patch(
  '/:id/complete',
  requirePermission(PERMISSIONS.MAINTENANCE_WRITE),
  completeMaintenanceValidator,
  validate,
  auditLogger('maintenance.completed', 'maintenance'),
  controller.complete
);

router.patch(
  '/:id/verify',
  requirePermission(PERMISSIONS.MAINTENANCE_SUPERVISE),
  verifyMaintenanceValidator,
  validate,
  auditLogger('maintenance.verified', 'maintenance'),
  controller.verify
);

router.patch(
  '/:id/cancel',
  requirePermission(PERMISSIONS.MAINTENANCE_SUPERVISE),
  cancelMaintenanceValidator,
  validate,
  auditLogger('maintenance.cancelled', 'maintenance'),
  controller.cancel
);

module.exports = router;
