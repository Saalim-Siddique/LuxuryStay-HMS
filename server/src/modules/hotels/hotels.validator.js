'use strict';

const { body, param, query } = require('express-validator');

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const hotelIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid hotel identifier.'),
];

const hotelSlugParamValidator = [
  param('slug')
    .isString()
    .trim()
    .isLength({ min: 1, max: 90 })
    .matches(SLUG_PATTERN)
    .withMessage('Invalid hotel slug.'),
];

const listHotelsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('city').optional().isString().trim().isLength({ max: 100 }),
  query('country').optional().isString().trim().isLength({ max: 100 }),
  query('starRating').optional().isInt({ min: 1, max: 5 }).withMessage('Star rating must be between 1 and 5.'),
  query('minStarRating').optional().isInt({ min: 1, max: 5 }).withMessage('Minimum star rating must be between 1 and 5.'),
  query('currency').optional().isString().trim().isLength({ min: 3, max: 3 }),
  query('isActive').optional().isIn(['true', 'false', '1', '0']).withMessage('isActive must be true or false.'),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const commonHotelFieldValidators = (isCreate) => [
  isCreate
    ? body('name')
        .exists({ values: 'falsy' })
        .withMessage('Hotel name is required.')
        .bail()
        .isString()
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage('Hotel name must be between 2 and 120 characters.')
    : body('name')
        .optional()
        .isString()
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage('Hotel name must be between 2 and 120 characters.'),
  body('slug')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .toLowerCase()
    .isLength({ min: 2, max: 90 })
    .matches(SLUG_PATTERN)
    .withMessage('Slug may only contain lowercase letters, numbers, and hyphens.'),
  body('description')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 3000 })
    .withMessage('Description cannot exceed 3000 characters.'),
  body('tagline').optional({ values: 'null' }).isString().trim().isLength({ max: 220 }),
  body('propertyType').optional({ values: 'null' }).isString().trim().isLength({ max: 80 }),
  body('region').optional({ values: 'null' }).isString().trim().isLength({ max: 80 }),
  body('editorialStory').optional({ values: 'null' }).isString().trim().isLength({ max: 4000 }),
  body('highlights').optional().isArray({ max: 20 }),
  body('highlights.*').optional().isString().trim().isLength({ min: 1, max: 300 }),
  body('policies').optional().isObject(),
  body('policies.cancellation').optional({ values: 'null' }).isString().trim().isLength({ max: 600 }),
  body('policies.children').optional({ values: 'null' }).isString().trim().isLength({ max: 600 }),
  body('policies.pets').optional({ values: 'null' }).isString().trim().isLength({ max: 600 }),
  isCreate
    ? body('address').exists().withMessage('Address is required.').bail().isObject().withMessage('Address must be an object.')
    : body('address').optional().isObject().withMessage('Address must be an object.'),
  body('address.street').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  isCreate
    ? body('address.city').exists({ values: 'falsy' }).withMessage('City is required.').bail().isString().trim().isLength({ min: 1, max: 100 })
    : body('address.city').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.state').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  isCreate
    ? body('address.country').exists({ values: 'falsy' }).withMessage('Country is required.').bail().isString().trim().isLength({ min: 1, max: 100 })
    : body('address.country').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  isCreate
    ? body('phone').exists({ values: 'falsy' }).withMessage('Hotel phone is required.').bail().isString().trim().isLength({ min: 3, max: 30 })
    : body('phone').optional().isString().trim().isLength({ min: 3, max: 30 }),
  isCreate
    ? body('email').exists({ values: 'falsy' }).withMessage('Hotel email is required.').bail().isEmail().withMessage('Enter a valid email address.').normalizeEmail({ gmail_remove_dots: false })
    : body('email').optional().isEmail().withMessage('Enter a valid email address.').normalizeEmail({ gmail_remove_dots: false }),
  body('website')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Website cannot exceed 200 characters.'),
  body('starRating')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Star rating must be between 1 and 5.'),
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
  body('isFeatured').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
  body('seo').optional().isObject(),
  body('seo.title').optional({ values: 'null' }).isString().trim().isLength({ max: 160 }),
  body('seo.description').optional({ values: 'null' }).isString().trim().isLength({ max: 320 }),
  body('seo.ogImage').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('checkInTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-in time must use HH:MM (24-hour) format.'),
  body('checkOutTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-out time must use HH:MM (24-hour) format.'),
  body('currency')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 3, max: 3 })
    .withMessage('Currency must be a 3-letter ISO code.'),
  body('taxRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Tax rate must be between 0 and 100.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
];

const createHotelValidator = commonHotelFieldValidators(true);

const updateHotelValidator = [
  ...hotelIdParamValidator,
  ...commonHotelFieldValidators(false),
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

const updateHotelStatusValidator = [
  ...hotelIdParamValidator,
  body('isActive')
    .exists({ values: 'undefined' })
    .withMessage('isActive is required.')
    .bail()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
];

const updateHotelSettingsValidator = [
  ...hotelIdParamValidator,
  body('checkInTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-in time must use HH:MM (24-hour) format.'),
  body('checkOutTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-out time must use HH:MM (24-hour) format.'),
  body('currency')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 3, max: 3 })
    .withMessage('Currency must be a 3-letter ISO code.'),
  body('taxRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Tax rate must be between 0 and 100.'),
  body('phone').optional().isString().trim().isLength({ min: 3, max: 30 }),
  body('email').optional().isEmail().withMessage('Enter a valid email address.').normalizeEmail({ gmail_remove_dots: false }),
  body('website').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('address').optional().isObject().withMessage('Address must be an object.'),
  body('address.street').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('address.city').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.state').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('address.country').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  body().custom((value) => {
    const allowed = [
      'checkInTime',
      'checkOutTime',
      'currency',
      'taxRate',
      'phone',
      'email',
      'website',
      'address',
    ];
    const hasKnown = allowed.some((key) => value && value[key] !== undefined);
    if (!hasKnown) {
      throw new Error('Provide at least one setting or contact field to update.');
    }
    return true;
  }),
];

module.exports = {
  hotelIdParamValidator,
  hotelSlugParamValidator,
  listHotelsValidator,
  createHotelValidator,
  updateHotelValidator,
  updateHotelStatusValidator,
  updateHotelSettingsValidator,
};
