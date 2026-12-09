'use strict';

const { body, param, query } = require('express-validator');
const { normalizeServiceCategory } = require('./services.service');

const validCategory = (value) => {
  if (!normalizeServiceCategory(value)) {
    throw new Error('Invalid service category.');
  }
  return true;
};

const serviceIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid service identifier.'),
];

const listServicesValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('category').optional().custom(validCategory),
  query('isActive').optional().isIn(['true', 'false', '1', '0']),
  query('isAvailable').optional().isIn(['true', 'false', '1', '0']),
];

const createServiceValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('name').trim().notEmpty().withMessage('Service name is required.').isLength({ max: 120 }),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('subtitle').optional({ values: 'null' }).trim().isLength({ max: 180 }),
  body('location').optional({ values: 'null' }).trim().isLength({ max: 140 }),
  body('category').notEmpty().withMessage('Service category is required.').custom(validCategory),
  body('price').isFloat({ min: 0 }).withMessage('Price must be a non-negative number.'),
  body('unit').optional({ values: 'null' }).trim().isLength({ max: 60 }),
  body('image').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('media').optional({ values: 'null' }).isObject(),
  body('media.url').optional().isString().trim().isLength({ min: 1, max: 1000 }),
  body('media.publicId').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('media.alt').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('media.caption').optional({ values: 'null' }).isString().trim().isLength({ max: 400 }),
  body('showOnPublicWebsite').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
  body('isAvailable').optional().isBoolean(),
  body('requiresActiveStay').optional().isBoolean(),
  body('eligibleForServiceCharge').optional().isBoolean(),
  body('isTaxable').optional().isBoolean(),
  body('availabilityHours').optional({ values: 'null' }).trim().isLength({ max: 120 }),
  body('isActive').optional().isBoolean(),
];

const updateServiceValidator = [
  ...serviceIdParamValidator,
  body('name').optional().trim().notEmpty().isLength({ max: 120 }),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('subtitle').optional({ values: 'null' }).trim().isLength({ max: 180 }),
  body('location').optional({ values: 'null' }).trim().isLength({ max: 140 }),
  body('category').optional().custom(validCategory),
  body('price').optional().isFloat({ min: 0 }).withMessage('Price must be a non-negative number.'),
  body('unit').optional({ values: 'null' }).trim().isLength({ max: 60 }),
  body('image').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('media').optional({ values: 'null' }).isObject(),
  body('media.url').optional().isString().trim().isLength({ min: 1, max: 1000 }),
  body('media.publicId').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('media.alt').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('media.caption').optional({ values: 'null' }).isString().trim().isLength({ max: 400 }),
  body('showOnPublicWebsite').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
  body('isAvailable').optional().isBoolean(),
  body('requiresActiveStay').optional().isBoolean(),
  body('eligibleForServiceCharge').optional().isBoolean(),
  body('isTaxable').optional().isBoolean(),
  body('availabilityHours').optional({ values: 'null' }).trim().isLength({ max: 120 }),
  body('isActive').optional().isBoolean(),
];

const updateServiceActiveValidator = [
  ...serviceIdParamValidator,
  body('isActive').isBoolean().withMessage('isActive must be boolean.'),
];

module.exports = {
  serviceIdParamValidator,
  listServicesValidator,
  createServiceValidator,
  updateServiceValidator,
  updateServiceActiveValidator,
};
