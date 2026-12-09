'use strict';

const { Router } = require('express');

const controller = require('./notifications.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const {
  notificationIdParamValidator,
  listNotificationsValidator,
  markAllReadValidator,
  sendNotificationValidator,
} = require('./notifications.validator');

const router = Router();

router.use(verifyToken);

router.get(
  '/',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  listNotificationsValidator,
  validate,
  controller.list
);

router.get(
  '/unread-count',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  markAllReadValidator,
  validate,
  controller.unreadCount
);

router.patch(
  '/read-all',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  markAllReadValidator,
  validate,
  auditLogger('notification.allMarkedRead', 'notifications'),
  controller.markAllRead
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  notificationIdParamValidator,
  validate,
  controller.getOne
);

router.patch(
  '/:id/read',
  requirePermission(PERMISSIONS.NOTIFICATION_READ),
  notificationIdParamValidator,
  validate,
  auditLogger('notification.markedRead', 'notifications'),
  controller.markRead
);

router.post(
  '/',
  requirePermission(PERMISSIONS.NOTIFICATION_WRITE),
  sendNotificationValidator,
  validate,
  auditLogger('notification.sent', 'notifications'),
  controller.send
);

module.exports = router;
