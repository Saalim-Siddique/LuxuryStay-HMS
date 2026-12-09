'use strict';

const { body, param, query } = require('express-validator');
const { BOOKING_STATUS, BOOKING_SOURCE } = require('../../config/constants');

const BOOKING_STATUS_VALUES = Object.values(BOOKING_STATUS);
const BOOKING_SOURCE_VALUES = Object.values(BOOKING_SOURCE);

const bookingIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid booking identifier.'),
];

const guestIdParamValidator = [
  param('guestId').isMongoId().withMessage('Invalid guest identifier.'),
];

const listBookingsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('guestId').optional().isMongoId().withMessage('Invalid guestId filter.'),
  query('roomId').optional().isMongoId().withMessage('Invalid roomId filter.'),
  query('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId filter.'),
  query('status').optional().isIn(BOOKING_STATUS_VALUES).withMessage('Invalid booking status filter.'),
  query('source').optional().isIn(BOOKING_SOURCE_VALUES).withMessage('Invalid booking source filter.'),
  query('checkInFrom').optional().isISO8601().withMessage('Invalid checkInFrom date.'),
  query('checkInTo').optional().isISO8601().withMessage('Invalid checkInTo date.'),
  query('checkOutFrom').optional().isISO8601().withMessage('Invalid checkOutFrom date.'),
  query('checkOutTo').optional().isISO8601().withMessage('Invalid checkOutTo date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const availabilityValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId.'),
  query('excludeBookingId').optional().isMongoId().withMessage('Invalid excludeBookingId.'),
  query('checkInDate').optional().isISO8601().withMessage('checkInDate must be a valid ISO-8601 date.'),
  query('checkOutDate').optional().isISO8601().withMessage('checkOutDate must be a valid ISO-8601 date.'),
  query('adults').optional().isInt({ min: 1, max: 20 }).withMessage('adults must be between 1 and 20.'),
  query('children').optional().isInt({ min: 0, max: 20 }).withMessage('children must be between 0 and 20.'),
  query('floor').optional().isInt({ min: -5, max: 200 }).withMessage('Floor must be between -5 and 200.'),
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
];

const createBookingValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('guestId').optional().isMongoId().withMessage('Invalid guestId.'),
  body('roomId').optional({ values: 'null' }).isMongoId().withMessage('Invalid roomId.'),
  body('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId.'),
  body('checkInDate')
    .exists({ values: 'falsy' })
    .withMessage('checkInDate is required.')
    .bail()
    .isISO8601()
    .withMessage('checkInDate must be a valid ISO-8601 date.'),
  body('checkOutDate')
    .exists({ values: 'falsy' })
    .withMessage('checkOutDate is required.')
    .bail()
    .isISO8601()
    .withMessage('checkOutDate must be a valid ISO-8601 date.'),
  body('adults')
    .exists({ values: 'undefined' })
    .withMessage('Number of adults is required.')
    .bail()
    .isInt({ min: 1, max: 20 })
    .withMessage('Adults must be between 1 and 20.'),
  body('children')
    .optional()
    .isInt({ min: 0, max: 20 })
    .withMessage('Children must be between 0 and 20.'),
  body('source').optional().isIn(BOOKING_SOURCE_VALUES).withMessage('Invalid booking source.'),
  body('status')
    .optional()
    .isIn([BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED])
    .withMessage('Initial booking status must be pending or confirmed.'),
  body('discountAmount')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Discount amount cannot be negative.'),
  body('discountReason')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('Discount reason cannot exceed 300 characters.'),
  body('specialRequests')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Special requests cannot exceed 2000 characters.'),
];

const updateBookingValidator = [
  ...bookingIdParamValidator,
  body('hotelId').not().exists().withMessage('Hotel cannot be changed for an existing reservation.'),
  body('guestId').not().exists().withMessage('Guest cannot be changed for an existing reservation.'),
  body('roomId').optional({ values: 'null' }).isMongoId().withMessage('Invalid roomId.'),
  body('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId.'),
  body('checkInDate').optional().isISO8601().withMessage('checkInDate must be a valid ISO-8601 date.'),
  body('checkOutDate').optional().isISO8601().withMessage('checkOutDate must be a valid ISO-8601 date.'),
  body('adults').optional().isInt({ min: 1, max: 20 }).withMessage('Adults must be between 1 and 20.'),
  body('children').optional().isInt({ min: 0, max: 20 }).withMessage('Children must be between 0 and 20.'),
  body('source').optional().isIn(BOOKING_SOURCE_VALUES).withMessage('Invalid booking source.'),
  body('discountAmount')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Discount amount cannot be negative.'),
  body('discountReason')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 300 }),
  body('specialRequests')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 2000 }),
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

const confirmBookingValidator = [
  ...bookingIdParamValidator,
  body('roomId').optional().isMongoId().withMessage('Invalid roomId.'),
];

const assignRoomValidator = [
  ...bookingIdParamValidator,
  body('roomId')
    .exists({ values: 'falsy' })
    .withMessage('roomId is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid roomId.'),
];

const cancelBookingValidator = [
  ...bookingIdParamValidator,
  body('reason')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Cancellation reason cannot exceed 500 characters.'),
  body('cancellationReason')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Cancellation reason cannot exceed 500 characters.'),
];

const repriceBookingValidator = [
  ...bookingIdParamValidator,
  body('reason')
    .exists({ values: 'falsy' })
    .withMessage('Repricing reason is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 5, max: 500 })
    .withMessage('Repricing reason must be between 5 and 500 characters.'),
  body('useCurrentRoomRate')
    .optional()
    .isBoolean()
    .withMessage('useCurrentRoomRate must be a boolean.'),
];

module.exports = {
  bookingIdParamValidator,
  guestIdParamValidator,
  listBookingsValidator,
  availabilityValidator,
  createBookingValidator,
  updateBookingValidator,
  confirmBookingValidator,
  assignRoomValidator,
  cancelBookingValidator,
  repriceBookingValidator,
};
