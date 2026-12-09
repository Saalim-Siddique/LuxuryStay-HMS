'use strict';

const { param, query } = require('express-validator');
const { STAFF_ROLES, ROLES } = require('../../config/constants');

const auditLogIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid audit log identifier.'),
];

const listAuditLogsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  query('userId').optional().isMongoId().withMessage('Invalid user identifier.'),
  query('actorId').optional().isMongoId().withMessage('Invalid actor identifier.'),
  query('actorType').optional().isIn(['staff', 'guest', 'system']).withMessage('Invalid actorType.'),
  query('actorRole')
    .optional()
    .isIn([...STAFF_ROLES, ROLES.GUEST, 'system'])
    .withMessage('Invalid actorRole.'),
  query('action').optional().isString().trim().isLength({ max: 120 }),
  query('module').optional().isString().trim().isLength({ max: 80 }),
  query('targetCollection').optional().isString().trim().isLength({ max: 80 }),
  query('entityId').optional().isMongoId().withMessage('Invalid entity identifier.'),
  query('targetId').optional().isMongoId().withMessage('Invalid target identifier.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('startDate').optional().isISO8601().withMessage('startDate must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
  query('endDate').optional().isISO8601().withMessage('endDate must be a valid ISO date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

module.exports = {
  auditLogIdParamValidator,
  listAuditLogsValidator,
};
