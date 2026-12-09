'use strict';

const { body, param, query } = require('express-validator');
const { PAYMENT_METHOD, PAYMENT_STATUS } = require('../../config/constants');

const PAYMENT_METHOD_VALUES = Object.values(PAYMENT_METHOD);
const PAYMENT_STATUS_VALUES = Object.values(PAYMENT_STATUS);

const paymentIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid payment identifier.'),
];

const bookingIdParamValidator = [
  param('bookingId').isMongoId().withMessage('Invalid booking identifier.'),
];

const invoiceIdParamValidator = [
  param('invoiceId').isMongoId().withMessage('Invalid invoice identifier.'),
];

const guestIdParamValidator = [
  param('guestId').isMongoId().withMessage('Invalid guest identifier.'),
];

const listPaymentsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('bookingId').optional().isMongoId().withMessage('Invalid bookingId filter.'),
  query('invoiceId').optional().isMongoId().withMessage('Invalid invoiceId filter.'),
  query('guestId').optional().isMongoId().withMessage('Invalid guestId filter.'),
  query('method').optional().isIn(PAYMENT_METHOD_VALUES).withMessage('Invalid payment method filter.'),
  query('status').optional().isIn(PAYMENT_STATUS_VALUES).withMessage('Invalid payment status filter.'),
  query('from').optional().isISO8601().withMessage('Invalid from date.'),
  query('to').optional().isISO8601().withMessage('Invalid to date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const recordPaymentValidator = [
  body('bookingId').optional().isMongoId().withMessage('Invalid bookingId.'),
  body('invoiceId').optional().isMongoId().withMessage('Invalid invoiceId.'),
  body('guestId').optional().isMongoId().withMessage('Invalid guestId.'),
  body()
    .custom((value) => {
      if (!value?.bookingId && !value?.invoiceId) {
        throw new Error('Either bookingId or invoiceId is required.');
      }
      return true;
    }),
  body('amount')
    .exists({ values: 'undefined' })
    .withMessage('Payment amount is required.')
    .bail()
    .isFloat({ gt: 0 })
    .withMessage('Payment amount must be greater than zero.'),
  body('method')
    .exists({ values: 'falsy' })
    .withMessage('Payment method is required.')
    .bail()
    .isIn(PAYMENT_METHOD_VALUES)
    .withMessage(`Payment method must be one of: ${PAYMENT_METHOD_VALUES.join(', ')}.`),
  body('transactionId')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('transactionId must be between 2 and 120 characters.'),
  body('referenceNumber')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ min: 3, max: 60 })
    .withMessage('referenceNumber must be between 3 and 60 characters.'),
  body('idempotencyKey')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ min: 4, max: 120 })
    .withMessage('idempotencyKey must be between 4 and 120 characters.'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Notes cannot exceed 1000 characters.'),
];

const refundPaymentValidator = [
  ...paymentIdParamValidator,
  body('amount')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('Refund amount must be greater than zero.'),
  body('reason')
    .exists({ values: 'falsy' })
    .withMessage('Refund reason is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 3, max: 500 })
    .withMessage('Refund reason must be between 3 and 500 characters.'),
];

module.exports = {
  paymentIdParamValidator,
  bookingIdParamValidator,
  invoiceIdParamValidator,
  guestIdParamValidator,
  listPaymentsValidator,
  recordPaymentValidator,
  refundPaymentValidator,
};
