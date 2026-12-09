'use strict';

const { body, param, query } = require('express-validator');
const { INVOICE_STATUS, INVOICE_LINE_CATEGORY } = require('../../config/constants');

const INVOICE_STATUS_VALUES = Object.values(INVOICE_STATUS);
const SERVICE_CHARGE_CATEGORIES = [
  INVOICE_LINE_CATEGORY.SERVICE,
  INVOICE_LINE_CATEGORY.FOOD,
  INVOICE_LINE_CATEGORY.LAUNDRY,
  INVOICE_LINE_CATEGORY.RESTAURANT,
  INVOICE_LINE_CATEGORY.OTHER,
];

const invoiceIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid invoice identifier.'),
];

const bookingIdParamValidator = [
  param('bookingId').isMongoId().withMessage('Invalid booking identifier.'),
];

const guestIdParamValidator = [
  param('guestId').isMongoId().withMessage('Invalid guest identifier.'),
];

const listInvoicesValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('guestId').optional().isMongoId().withMessage('Invalid guestId filter.'),
  query('bookingId').optional().isMongoId().withMessage('Invalid bookingId filter.'),
  query('status').optional().isIn(INVOICE_STATUS_VALUES).withMessage('Invalid invoice status filter.'),
  query('paymentStatus')
    .optional()
    .isIn(['unpaid', 'partiallyPaid', 'paid'])
    .withMessage('Invalid paymentStatus filter.'),
  query('from').optional().isISO8601().withMessage('Invalid from date.'),
  query('to').optional().isISO8601().withMessage('Invalid to date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const generateInvoiceValidator = [
  body('bookingId')
    .exists({ values: 'falsy' })
    .withMessage('bookingId is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid bookingId.'),
  body('issueImmediately')
    .optional()
    .isBoolean()
    .withMessage('issueImmediately must be a boolean.'),
  body('dueDate').optional({ values: 'null' }).isISO8601().withMessage('dueDate must be a valid ISO-8601 date.'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Notes cannot exceed 1000 characters.'),
];

const addServiceChargeValidator = [
  param('id').isMongoId().withMessage('Invalid identifier.'),
  body('description')
    .exists({ values: 'falsy' })
    .withMessage('Service charge description is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 2, max: 250 })
    .withMessage('Description must be between 2 and 250 characters.'),
  body('quantity')
    .exists({ values: 'undefined' })
    .withMessage('Quantity is required.')
    .bail()
    .isFloat({ gt: 0 })
    .withMessage('Quantity must be greater than zero.'),
  body('unitPrice')
    .exists({ values: 'undefined' })
    .withMessage('Unit price is required.')
    .bail()
    .isFloat({ min: 0 })
    .withMessage('Unit price cannot be negative.'),
  body('category')
    .optional()
    .isIn(SERVICE_CHARGE_CATEGORIES)
    .withMessage(`Category must be one of: ${SERVICE_CHARGE_CATEGORIES.join(', ')}.`),
  body('date').optional({ values: 'null' }).isISO8601().withMessage('date must be a valid ISO-8601 date.'),
  body('eligibleForServiceCharge')
    .optional()
    .isBoolean()
    .withMessage('eligibleForServiceCharge must be a boolean.'),
  body('isTaxable').optional().isBoolean().withMessage('isTaxable must be a boolean.'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Notes cannot exceed 500 characters.'),
];

const applyDiscountValidator = [
  ...invoiceIdParamValidator,
  body('discountAmount')
    .exists({ values: 'undefined' })
    .withMessage('discountAmount is required.')
    .bail()
    .isFloat({ min: 0 })
    .withMessage('discountAmount cannot be negative.'),
  body('reason')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('Reason cannot exceed 300 characters.'),
];

const voidInvoiceValidator = [
  ...invoiceIdParamValidator,
  body('reason')
    .exists({ values: 'falsy' })
    .withMessage('Void reason is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 3, max: 500 })
    .withMessage('Void reason must be between 3 and 500 characters.'),
];

module.exports = {
  invoiceIdParamValidator,
  bookingIdParamValidator,
  guestIdParamValidator,
  listInvoicesValidator,
  generateInvoiceValidator,
  addServiceChargeValidator,
  applyDiscountValidator,
  voidInvoiceValidator,
};
