'use strict';

const { Router } = require('express');

const controller = require('./housekeeping.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  taskIdParamValidator,
  roomIdParamValidator,
  staffIdParamValidator,
  listTasksValidator,
  createTaskValidator,
  assignTaskValidator,
  updateTaskProgressValidator,
  verifyTaskValidator,
} = require('./housekeeping.validator');

const router = Router();

router.use(verifyToken);

router.get(
  '/',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  listTasksValidator,
  validate,
  controller.list
);

router.get(
  '/my-tasks',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  listTasksValidator,
  validate,
  controller.myTasks
);

router.get(
  '/rooms/:roomId/history',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  roomIdParamValidator,
  listTasksValidator,
  validate,
  controller.roomHistory
);

router.get(
  '/staff/:staffId/assignments',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  staffIdParamValidator,
  listTasksValidator,
  validate,
  controller.staffAssignments
);

router.post(
  '/',
  requirePermission(PERMISSIONS.HOUSEKEEPING_SUPERVISE),
  requireHotelAccess,
  createTaskValidator,
  validate,
  auditLogger('housekeeping.taskCreated', 'housekeeping'),
  controller.create
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.HOUSEKEEPING_READ),
  taskIdParamValidator,
  validate,
  controller.getOne
);

router.patch(
  '/:id/assign',
  requirePermission(PERMISSIONS.HOUSEKEEPING_SUPERVISE),
  assignTaskValidator,
  validate,
  auditLogger('housekeeping.taskAssigned', 'housekeeping'),
  controller.assign
);

router.put(
  '/:id/assign',
  requirePermission(PERMISSIONS.HOUSEKEEPING_SUPERVISE),
  assignTaskValidator,
  validate,
  auditLogger('housekeeping.taskAssigned', 'housekeeping'),
  controller.assign
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.HOUSEKEEPING_WRITE),
  updateTaskProgressValidator,
  validate,
  auditLogger('housekeeping.taskUpdated', 'housekeeping'),
  controller.updateProgress
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.HOUSEKEEPING_WRITE),
  updateTaskProgressValidator,
  validate,
  auditLogger('housekeeping.taskUpdated', 'housekeeping'),
  controller.updateProgress
);

router.patch(
  '/:id/verify',
  requirePermission(PERMISSIONS.HOUSEKEEPING_SUPERVISE),
  verifyTaskValidator,
  validate,
  auditLogger('housekeeping.taskVerified', 'housekeeping'),
  controller.verify
);

module.exports = router;
