'use strict';

const { body, param, query } = require('express-validator');

const roomTypeIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid room type identifier.'),
];

const listRoomTypesValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('minPrice').optional().isFloat({ min: 0 }).withMessage('minPrice must be >= 0.'),
  query('maxPrice').optional().isFloat({ min: 0 }).withMessage('maxPrice must be >= 0.'),
  query('minOccupancy').optional().isInt({ min: 1, max: 20 }).withMessage('minOccupancy must be between 1 and 20.'),
  query('isActive').optional().isIn(['true', 'false', '1', '0']).withMessage('isActive must be true or false.'),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const commonRoomTypeFields = (isCreate) => [
  isCreate
    ? body('name')
        .exists({ values: 'falsy' })
        .withMessage('Room type name is required.')
        .bail()
        .isString()
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage('Room type name must be between 2 and 100 characters.')
    : body('name')
        .optional()
        .isString()
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage('Room type name must be between 2 and 100 characters.'),
  body('slug')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .toLowerCase()
    .isLength({ min: 2, max: 100 })
    .matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .withMessage('Slug may only contain lowercase letters, numbers, and hyphens.'),
  body('category').optional({ values: 'null' }).isString().trim().isLength({ max: 80 }),
  body('tagline').optional({ values: 'null' }).isString().trim().isLength({ max: 220 }),
  body('description')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Description cannot exceed 2000 characters.'),
  isCreate
    ? body('maxOccupancy')
        .exists({ values: 'undefined' })
        .withMessage('Maximum occupancy is required.')
        .bail()
        .isInt({ min: 1, max: 20 })
        .withMessage('Maximum occupancy must be an integer between 1 and 20.')
    : body('maxOccupancy')
        .optional()
        .isInt({ min: 1, max: 20 })
        .withMessage('Maximum occupancy must be an integer between 1 and 20.'),
  isCreate
    ? body('basePrice')
        .exists({ values: 'undefined' })
        .withMessage('Base price is required.')
        .bail()
        .isFloat({ min: 0 })
        .withMessage('Base price must be a non-negative number.')
    : body('basePrice')
        .optional()
        .isFloat({ min: 0 })
        .withMessage('Base price must be a non-negative number.'),
  body('coverImage').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('images').optional().isArray({ max: 30 }).withMessage('Images must be an array of up to 30 URLs.'),
  body('images.*').optional().isString().trim().isLength({ min: 1, max: 1000 }),
  body('media').optional().isArray({ max: 30 }).withMessage('Media must be an array of up to 30 items.'),
  body('media.*.url').optional().isString().trim().isLength({ min: 1, max: 1000 }),
  body('media.*.publicId').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('media.*.alt').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('media.*.caption').optional({ values: 'null' }).isString().trim().isLength({ max: 400 }),
  body('media.*.isPrimary').optional().isBoolean(),
  body('media.*.order').optional().isInt({ min: 0 }),
  body('amenities').optional().isArray({ max: 60 }).withMessage('Amenities must be an array of up to 60 items.'),
  body('amenities.*').optional().isString().trim().isLength({ min: 1, max: 80 }),
  body('size').optional({ values: 'null' }).isFloat({ min: 0 }).withMessage('Size cannot be negative.'),
  body('bedConfiguration')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 120 })
    .withMessage('Bed configuration cannot exceed 120 characters.'),
  body('view').optional({ values: 'null' }).isString().trim().isLength({ max: 120 }),
  body('floorRange').optional({ values: 'null' }).isString().trim().isLength({ max: 80 }),
  body('isFeatured').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
  body('seo').optional().isObject(),
  body('seo.title').optional({ values: 'null' }).isString().trim().isLength({ max: 160 }),
  body('seo.description').optional({ values: 'null' }).isString().trim().isLength({ max: 320 }),
  body('seo.ogImage').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
];

const createRoomTypeValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  ...commonRoomTypeFields(true),
];

const updateRoomTypeValidator = [
  ...roomTypeIdParamValidator,
  body('hotelId').not().exists().withMessage('Hotel association cannot be changed for an existing room type.'),
  ...commonRoomTypeFields(false),
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

const updateRoomTypeStatusValidator = [
  ...roomTypeIdParamValidator,
  body('isActive')
    .exists({ values: 'undefined' })
    .withMessage('isActive is required.')
    .bail()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
];

module.exports = {
  roomTypeIdParamValidator,
  listRoomTypesValidator,
  createRoomTypeValidator,
  updateRoomTypeValidator,
  updateRoomTypeStatusValidator,
};
