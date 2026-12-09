'use strict';

const { query } = require('express-validator');

const dashboardQueryValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('startDate').optional().isISO8601().withMessage('startDate must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
  query('endDate').optional().isISO8601().withMessage('endDate must be a valid ISO date.'),
  query('staffId').optional().isMongoId().withMessage('Invalid staff identifier.'),
];

module.exports = { dashboardQueryValidator };
