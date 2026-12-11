'use strict';

const { body, param, query } = require('express-validator');
const { PAYMENT_METHOD } = require('../../config/constants');

const ID_TYPES = ['passport', 'nationalId', 'driversLicense', 'other'];
const PAYMENT_METHOD_VALUES = Object.values(PAYMENT_METHOD);

const checkInIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid check-in identifier.'),
];

const listCheckInsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('bookingId').optional().isMongoId().withMessage('Invalid bookingId filter.'),
  query('guestId').optional().isMongoId().withMessage('Invalid guestId filter.'),
  query('roomId').optional().isMongoId().withMessage('Invalid roomId filter.'),
  query('status')
    .optional()
    .isIn(['active', 'checkedOut'])
    .withMessage('status must be active or checkedOut.'),
  query('activeOnly')
    .optional()
    .isIn(['true', 'false', '1', '0'])
    .withMessage('activeOnly must be true or false.'),
  query('from').optional().isISO8601().withMessage('Invalid from date.'),
  query('to').optional().isISO8601().withMessage('Invalid to date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const performCheckInValidator = [
  body('bookingId')
    .exists({ values: 'falsy' })
    .withMessage('bookingId is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid bookingId.'),
  body('roomId').optional().isMongoId().withMessage('Invalid roomId.'),
  body('idVerified')
    .exists({ values: 'undefined' })
    .withMessage('idVerified is required.')
    .bail()
    .isBoolean()
    .withMessage('idVerified must be a boolean.'),
  body('idType').optional().isIn(ID_TYPES).withMessage(`idType must be one of: ${ID_TYPES.join(', ')}.`),
  body('idNumber').optional().isString().trim().isLength({ min: 2, max: 60 }),
  body('idExpiry').optional({ values: 'null' }).isISO8601().withMessage('idExpiry must be a valid date.'),
  body('keyCardNumber').optional({ values: 'null' }).isString().trim().isLength({ max: 60 }),
  body('overrideDateCheck').optional().isBoolean().withMessage('overrideDateCheck must be a boolean.'),
  body('companions').optional().isArray().withMessage('companions must be an array.'),
  body('companions.*.name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Companion name is required.'),
  body('companions.*.idType')
    .optional()
    .isIn(ID_TYPES)
    .withMessage('Invalid companion idType.'),
  body('companions.*.idNumber').optional({ values: 'null' }).isString().trim().isLength({ max: 60 }),
  body('notes').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
];

const walkInCheckInValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('guestId').optional().isMongoId().withMessage('Invalid guestId.'),
  body('guest').optional().isObject().withMessage('guest must be an object.'),
  body('password')
    .optional({ values: 'null' })
    .isString()
    .isLength({ min: 8, max: 128 })
    .matches(/[A-Za-z]/)
    .matches(/\d/)
    .withMessage('Guest portal password must be at least 8 characters and include a letter and a number.'),
  body('guest.firstName').if(body('guest').exists()).notEmpty().isString().trim().isLength({ max: 60 }),
  body('guest.lastName').if(body('guest').exists()).notEmpty().isString().trim().isLength({ max: 60 }),
  body('guest.email').if(body('guest').exists()).isEmail().withMessage('Valid guest email is required.'),
  body('guest.password')
    .if(body('guest').exists())
    .optional({ values: 'null' })
    .isString()
    .isLength({ min: 8, max: 128 })
    .matches(/[A-Za-z]/)
    .matches(/\d/)
    .withMessage('Guest portal password must be at least 8 characters and include a letter and a number.'),
  body().custom((value) => {
    if (!value?.guestId && !value?.guest) {
      throw new Error('Either guestId or guest details object is required.');
    }
    return true;
  }),
  body('roomId')
    .exists({ values: 'falsy' })
    .withMessage('roomId is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid roomId.'),
  body('checkOutDate')
    .exists({ values: 'falsy' })
    .withMessage('checkOutDate is required.')
    .bail()
    .isISO8601()
    .withMessage('checkOutDate must be a valid ISO-8601 date.'),
  body('adults').optional().isInt({ min: 1, max: 20 }).withMessage('adults must be between 1 and 20.'),
  body('children').optional().isInt({ min: 0, max: 20 }).withMessage('children must be between 0 and 20.'),
  body('idVerified')
    .exists({ values: 'undefined' })
    .withMessage('idVerified is required.')
    .bail()
    .isBoolean()
    .withMessage('idVerified must be a boolean.'),
  body('idType').optional().isIn(ID_TYPES).withMessage(`idType must be one of: ${ID_TYPES.join(', ')}.`),
  body('idNumber').optional().isString().trim().isLength({ min: 2, max: 60 }),
  body('idExpiry').optional({ values: 'null' }).isISO8601().withMessage('idExpiry must be a valid date.'),
  body('keyCardNumber').optional({ values: 'null' }).isString().trim().isLength({ max: 60 }),
  body('discountAmount').optional().isFloat({ min: 0 }).withMessage('discountAmount cannot be negative.'),
  body('specialRequests').optional({ values: 'null' }).isString().trim().isLength({ max: 2000 }),
  body('notes').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('payment').optional().isObject().withMessage('payment must be an object.'),
  body('payment.amount')
    .if(body('payment').exists())
    .isFloat({ gt: 0 })
    .withMessage('payment.amount must be greater than zero.'),
  body('payment.method')
    .if(body('payment').exists())
    .isIn(PAYMENT_METHOD_VALUES)
    .withMessage('Invalid payment method.'),
];

const checkOutValidator = [
  param('id').isMongoId().withMessage('Invalid identifier.'),
  body('allowUnpaidCheckout')
    .optional()
    .isBoolean()
    .withMessage('allowUnpaidCheckout must be a boolean.'),
  body('notes').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('payment').optional().isObject().withMessage('payment must be an object.'),
  body('payment.amount')
    .if(body('payment').exists())
    .isFloat({ gt: 0 })
    .withMessage('payment.amount must be greater than zero.'),
  body('payment.method')
    .if(body('payment').exists())
    .isIn(PAYMENT_METHOD_VALUES)
    .withMessage('Invalid payment method.'),
];

module.exports = {
  checkInIdParamValidator,
  listCheckInsValidator,
  performCheckInValidator,
  walkInCheckInValidator,
  checkOutValidator,
};
