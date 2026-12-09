'use strict';

const { body, param, query } = require('express-validator');
const {
  CMS_CONTENT_TYPE,
  CMS_SCOPE,
  CMS_STATUS,
} = require('../../config/constants');

const hotelIdParam = [
  param('hotelId').isMongoId().withMessage('Invalid hotel identifier.'),
];

const itemIdParam = [
  param('id').isMongoId().withMessage('Invalid CMS item identifier.'),
];

const mediaIdParam = [
  param('id').isMongoId().withMessage('Invalid media identifier.'),
];

const slugParam = [
  param('slug')
    .isString()
    .trim()
    .isLength({ min: 1, max: 100 })
    .matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .withMessage('Invalid hotel slug.'),
];

const saveConfigValidator = [
  body().custom((value) => {
    if (!value || typeof value !== 'object' || Object.keys(value).length === 0) {
      throw new Error('Configuration payload is required.');
    }
    return true;
  }),
];

const listItemsValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('scope').optional().isIn(Object.values(CMS_SCOPE)),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('type').optional().isIn(Object.values(CMS_CONTENT_TYPE)),
  query('status').optional().isIn(Object.values(CMS_STATUS)),
  query('isVisible').optional().isIn(['true', 'false', '1', '0']),
  query('q').optional().isString().trim().isLength({ max: 120 }),
];

const createItemValidator = [
  body('scope').optional().isIn(Object.values(CMS_SCOPE)),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  body('type')
    .exists({ values: 'falsy' })
    .withMessage('Content type is required.')
    .bail()
    .isIn(Object.values(CMS_CONTENT_TYPE))
    .withMessage('Invalid content type.'),
  body('title')
    .exists({ values: 'falsy' })
    .withMessage('Title is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 1, max: 160 }),
  body('slug').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('eyebrow').optional({ values: 'null' }).isString().trim().isLength({ max: 120 }),
  body('subtitle').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('description').optional({ values: 'null' }).isString().trim().isLength({ max: 4000 }),
  body('primaryImage').optional({ values: 'null' }).isObject(),
  body('gallery').optional().isArray({ max: 30 }),
  body('metadata').optional().isObject(),
  body('status').optional().isIn(Object.values(CMS_STATUS)),
  body('isVisible').optional().isBoolean(),
  body('isFeatured').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
];

const updateItemValidator = [
  ...itemIdParam,
  body('title').optional().isString().trim().isLength({ min: 1, max: 160 }),
  body('slug').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('eyebrow').optional({ values: 'null' }).isString().trim().isLength({ max: 120 }),
  body('subtitle').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('description').optional({ values: 'null' }).isString().trim().isLength({ max: 4000 }),
  body('primaryImage').optional({ values: 'null' }).isObject(),
  body('gallery').optional().isArray({ max: 30 }),
  body('metadata').optional().isObject(),
  body('status').optional().isIn(Object.values(CMS_STATUS)),
  body('isVisible').optional().isBoolean(),
  body('isFeatured').optional().isBoolean(),
  body('displayOrder').optional().isInt({ min: 0, max: 10000 }),
];

const reorderItemsValidator = [
  body('scope').optional().isIn(Object.values(CMS_SCOPE)),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  body('type').optional().isIn(Object.values(CMS_CONTENT_TYPE)),
  body('orderedIds').isArray({ min: 1, max: 200 }).withMessage('orderedIds must be a non-empty array.'),
  body('orderedIds.*').isMongoId().withMessage('All orderedIds must be valid identifiers.'),
];

const listMediaValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('scope').optional().isIn(Object.values(CMS_SCOPE)),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  query('tag').optional().isString().trim().isLength({ max: 60 }),
  query('q').optional().isString().trim().isLength({ max: 120 }),
];

const updateMediaValidator = [
  ...mediaIdParam,
  body('alt').optional({ values: 'null' }).isString().trim().isLength({ max: 240 }),
  body('caption').optional({ values: 'null' }).isString().trim().isLength({ max: 400 }),
  body('tags').optional(),
];

module.exports = {
  hotelIdParam,
  itemIdParam,
  mediaIdParam,
  slugParam,
  saveConfigValidator,
  listItemsValidator,
  createItemValidator,
  updateItemValidator,
  reorderItemsValidator,
  listMediaValidator,
  updateMediaValidator,
};
