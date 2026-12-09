'use strict';

const { body, param, query } = require('express-validator');
const {
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_STATUS,
} = require('../../config/constants');
const { normalizeTaskType } = require('./housekeeping.service');

const validTaskType = (value) => {
  if (!normalizeTaskType(value)) {
    throw new Error('Invalid housekeeping task type.');
  }
  return true;
};

const taskIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid housekeeping task identifier.'),
];

const roomIdParamValidator = [
  param('roomId').isMongoId().withMessage('Invalid room identifier.'),
];

const staffIdParamValidator = [
  param('staffId').isMongoId().withMessage('Invalid staff identifier.'),
];

const listTasksValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('roomId').optional().isMongoId().withMessage('Invalid roomId.'),
  query('assignedTo').optional().isMongoId().withMessage('Invalid assignedTo staff id.'),
  query('status')
    .optional()
    .custom((value) => {
      const allowed = Object.values(HOUSEKEEPING_TASK_STATUS);
      const parts = String(value)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length === 0 || !parts.every((s) => allowed.includes(s))) {
        throw new Error('Invalid housekeeping task status.');
      }
      return true;
    }),
  query('priority')
    .optional()
    .isIn(Object.values(HOUSEKEEPING_PRIORITY))
    .withMessage('Invalid housekeeping priority.'),
  query('taskType').optional().custom(validTaskType),
  query('unassigned').optional().isIn(['true', 'false', '1', '0']),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
];

const createTaskValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('roomId').isMongoId().withMessage('Valid roomId is required.'),
  body('assignedTo').optional({ values: 'null' }).isMongoId().withMessage('Invalid assignedTo user id.'),
  body('bookingId').optional({ values: 'null' }).isMongoId().withMessage('Invalid bookingId.'),
  body('taskType').notEmpty().withMessage('taskType is required.').custom(validTaskType),
  body('priority')
    .optional()
    .isIn(Object.values(HOUSEKEEPING_PRIORITY))
    .withMessage('Invalid priority.'),
  body('scheduledDate').optional().isISO8601().withMessage('scheduledDate must be a valid ISO date.'),
  body('notes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('checklistItems').optional().isArray({ max: 50 }).withMessage('checklistItems must be an array.'),
];

const assignTaskValidator = [
  ...taskIdParamValidator,
  body('assignedTo').isMongoId().withMessage('Valid assignedTo housekeeping user id is required.'),
  body('priority')
    .optional()
    .isIn(Object.values(HOUSEKEEPING_PRIORITY))
    .withMessage('Invalid priority.'),
  body('notes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
];

const updateTaskProgressValidator = [
  ...taskIdParamValidator,
  body('status')
    .optional()
    .isIn(Object.values(HOUSEKEEPING_TASK_STATUS))
    .withMessage('Invalid housekeeping task status.'),
  body('priority')
    .optional()
    .isIn(Object.values(HOUSEKEEPING_PRIORITY))
    .withMessage('Invalid priority.'),
  body('scheduledDate').optional().isISO8601().withMessage('scheduledDate must be a valid ISO date.'),
  body('notes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('checklistItems').optional().isArray({ max: 50 }),
];

const verifyTaskValidator = [
  ...taskIdParamValidator,
  body('approved').optional().isBoolean().withMessage('approved must be boolean.'),
  body('supervisorNotes').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
];

module.exports = {
  taskIdParamValidator,
  roomIdParamValidator,
  staffIdParamValidator,
  listTasksValidator,
  createTaskValidator,
  assignTaskValidator,
  updateTaskProgressValidator,
  verifyTaskValidator,
};
