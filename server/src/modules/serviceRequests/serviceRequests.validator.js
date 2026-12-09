'use strict';

const { body, param, query } = require('express-validator');
const { SERVICE_REQUEST_STATUS } = require('../../config/constants');

const serviceRequestIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid service request identifier.'),
];

const listServiceRequestsValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('guestId').optional().isMongoId().withMessage('Invalid guestId.'),
  query('bookingId').optional().isMongoId().withMessage('Invalid bookingId.'),
  query('serviceId').optional().isMongoId().withMessage('Invalid serviceId.'),
  query('assignedTo').optional().isMongoId().withMessage('Invalid assignedTo.'),
  query('status')
    .optional()
    .isIn(Object.values(SERVICE_REQUEST_STATUS))
    .withMessage('Invalid service request status.'),
  query('postedToInvoice').optional().isIn(['true', 'false', '1', '0']),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
];

const createServiceRequestValidator = [
  body('bookingId').isMongoId().withMessage('Valid bookingId is required.'),
  body('serviceId').isMongoId().withMessage('Valid serviceId is required.'),
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('quantity')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Quantity must be an integer between 1 and 100.'),
  body('scheduledFor').optional({ values: 'null' }).isISO8601().withMessage('scheduledFor must be a valid ISO date.'),
  body('notes').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('isComplimentary').optional().isBoolean(),
  body('discountAmount').optional().isFloat({ min: 0 }),
  body('discountReason').optional({ values: 'null' }).trim().isLength({ max: 300 }),
];

const assignServiceRequestValidator = [
  ...serviceRequestIdParamValidator,
  body('assignedTo').isMongoId().withMessage('Valid assignedTo staff user id is required.'),
  body('note').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
];

const updateServiceRequestStatusValidator = [
  ...serviceRequestIdParamValidator,
  body('status')
    .optional()
    .isIn(Object.values(SERVICE_REQUEST_STATUS))
    .withMessage('Invalid service request status.'),
  body('completionNotes').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('rejectionReason').optional({ values: 'null' }).trim().isLength({ max: 500 }),
  body('cancellationReason').optional({ values: 'null' }).trim().isLength({ max: 500 }),
  body('note').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('isComplimentary').optional().isBoolean(),
  body('discountAmount').optional().isFloat({ min: 0 }),
  body('discountReason').optional({ values: 'null' }).trim().isLength({ max: 300 }),
  body('postToInvoice').optional().isBoolean(),
];

const completeServiceRequestValidator = [
  ...serviceRequestIdParamValidator,
  body('completionNotes').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('isComplimentary').optional().isBoolean(),
  body('discountAmount').optional().isFloat({ min: 0 }),
  body('discountReason').optional({ values: 'null' }).trim().isLength({ max: 300 }),
  body('postToInvoice').optional().isBoolean(),
];

const cancelServiceRequestValidator = [
  ...serviceRequestIdParamValidator,
  body('reason').optional({ values: 'null' }).trim().isLength({ max: 500 }),
  body('cancellationReason').optional({ values: 'null' }).trim().isLength({ max: 500 }),
];

const postToInvoiceValidator = [
  ...serviceRequestIdParamValidator,
  body('notes').optional({ values: 'null' }).trim().isLength({ max: 500 }),
];

module.exports = {
  serviceRequestIdParamValidator,
  listServiceRequestsValidator,
  createServiceRequestValidator,
  assignServiceRequestValidator,
  updateServiceRequestStatusValidator,
  completeServiceRequestValidator,
  cancelServiceRequestValidator,
  postToInvoiceValidator,
};
