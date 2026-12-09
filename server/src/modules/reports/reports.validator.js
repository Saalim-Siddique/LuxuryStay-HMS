'use strict';

const { query } = require('express-validator');
const {
  BOOKING_STATUS,
  BOOKING_SOURCE,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
} = require('../../config/constants');

const baseReportQueryValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('startDate').optional().isISO8601().withMessage('startDate must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
  query('endDate').optional().isISO8601().withMessage('endDate must be a valid ISO date.'),
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
];

const revenueReportValidator = [
  ...baseReportQueryValidator,
  query('groupBy')
    .optional()
    .isIn(['day', 'month'])
    .withMessage('groupBy must be day or month.'),
];

const bookingReportValidator = [
  ...baseReportQueryValidator,
  query('status')
    .optional()
    .isIn(Object.values(BOOKING_STATUS))
    .withMessage('Invalid booking status.'),
  query('source')
    .optional()
    .isIn(Object.values(BOOKING_SOURCE))
    .withMessage('Invalid booking source.'),
];

const paymentReportValidator = [
  ...baseReportQueryValidator,
  query('method')
    .optional()
    .isIn(Object.values(PAYMENT_METHOD))
    .withMessage('Invalid payment method.'),
  query('status')
    .optional()
    .isIn(Object.values(PAYMENT_STATUS))
    .withMessage('Invalid payment status.'),
];

const roomReportValidator = [
  ...baseReportQueryValidator,
  query('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId.'),
];

module.exports = {
  baseReportQueryValidator,
  revenueReportValidator,
  bookingReportValidator,
  paymentReportValidator,
  roomReportValidator,
};
