'use strict';

const { Router } = require('express');

const controller = require('./auditLogs.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { PERMISSIONS } = require('../../config/constants');
const {
  auditLogIdParamValidator,
  listAuditLogsValidator,
} = require('./auditLogs.validator');

const router = Router();

router.use(verifyToken);

// Audit logs are strictly read-only and immutable. No write, edit, or delete routes exist.
router.get(
  '/',
  requirePermission(PERMISSIONS.AUDIT_READ),
  listAuditLogsValidator,
  validate,
  controller.list
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.AUDIT_READ),
  auditLogIdParamValidator,
  validate,
  controller.getOne
);

module.exports = router;
