'use strict';

const { body, param, query } = require('express-validator');
const {
  MAINTENANCE_PRIORITY,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_STATUS,
} = require('../../config/constants');

const maintenanceIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid maintenance ticket identifier.'),
];

const roomIdParamValidator = [
  param('roomId').isMongoId().withMessage('Invalid room identifier.'),
];

const listMaintenanceValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('roomId').optional().isMongoId().withMessage('Invalid roomId.'),
  query('assignedTo').optional().isMongoId().withMessage('Invalid assignedTo user id.'),
  query('priority')
    .optional()
    .isIn(Object.values(MAINTENANCE_PRIORITY))
    .withMessage('Invalid priority.'),
  query('category')
    .optional()
    .isIn(Object.values(MAINTENANCE_CATEGORY))
    .withMessage('Invalid category.'),
  query('status')
    .optional()
    .isIn(Object.values(MAINTENANCE_STATUS))
    .withMessage('Invalid maintenance status.'),
  query('blocksRoom').optional().isIn(['true', 'false', '1', '0']),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
];

const createMaintenanceValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('roomId').optional({ values: 'null' }).isMongoId().withMessage('Invalid roomId.'),
  body('location').optional({ values: 'null' }).trim().isLength({ max: 200 }),
  body('category')
    .optional()
    .isIn(Object.values(MAINTENANCE_CATEGORY))
    .withMessage('Invalid maintenance category.'),
  body('issue').trim().notEmpty().withMessage('Issue summary is required.').isLength({ max: 1000 }),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('priority')
    .optional()
    .isIn(Object.values(MAINTENANCE_PRIORITY))
    .withMessage('Invalid maintenance priority.'),
  body('blocksRoom').optional().isBoolean().withMessage('blocksRoom must be boolean.'),
  body('assignedTo').optional({ values: 'null' }).isMongoId().withMessage('Invalid assignedTo user id.'),
  body('images').optional().isArray({ max: 20 }),
];

const assignMaintenanceValidator = [
  ...maintenanceIdParamValidator,
  body('assignedTo').isMongoId().withMessage('Valid assignedTo staff user id is required.'),
  body('priority').optional().isIn(Object.values(MAINTENANCE_PRIORITY)),
  body('note').optional({ values: 'null' }).trim().isLength({ max: 1500 }),
];

const updateMaintenanceValidator = [
  ...maintenanceIdParamValidator,
  body('status')
    .optional()
    .isIn(Object.values(MAINTENANCE_STATUS))
    .withMessage('Invalid maintenance status.'),
  body('priority').optional().isIn(Object.values(MAINTENANCE_PRIORITY)),
  body('category').optional().isIn(Object.values(MAINTENANCE_CATEGORY)),
  body('blocksRoom').optional().isBoolean(),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('resolutionNotes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('note').optional({ values: 'null' }).trim().isLength({ max: 1500 }),
];

const addNoteValidator = [
  ...maintenanceIdParamValidator,
  body('note').trim().notEmpty().withMessage('Work note is required.').isLength({ max: 1500 }),
];

const completeMaintenanceValidator = [
  ...maintenanceIdParamValidator,
  body('resolutionNotes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('note').optional({ values: 'null' }).trim().isLength({ max: 1500 }),
];

const verifyMaintenanceValidator = [
  ...maintenanceIdParamValidator,
  body('approved').optional().isBoolean(),
  body('verificationNotes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
];

const cancelMaintenanceValidator = [
  ...maintenanceIdParamValidator,
  body('reason').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('cancellationReason').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
];

module.exports = {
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
};
