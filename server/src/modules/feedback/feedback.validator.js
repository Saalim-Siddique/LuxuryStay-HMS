'use strict';

const { body, param, query } = require('express-validator');

const feedbackIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid feedback identifier.'),
];

const hotelIdParamValidator = [
  param('hotelId').isMongoId().withMessage('Invalid hotel identifier.'),
];

const listFeedbackValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  query('bookingId').optional().isMongoId().withMessage('Invalid booking identifier.'),
  query('overallRating').optional().isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.'),
  query('minRating').optional().isInt({ min: 1, max: 5 }).withMessage('Minimum rating must be between 1 and 5.'),
  query('maxRating').optional().isInt({ min: 1, max: 5 }).withMessage('Maximum rating must be between 1 and 5.'),
  query('isPublic').optional().isIn(['true', 'false', '1', '0']).withMessage('isPublic must be true or false.'),
  query('hasReply').optional().isIn(['true', 'false', '1', '0']).withMessage('hasReply must be true or false.'),
  query('moderationStatus')
    .optional()
    .isIn(['published', 'hidden', 'flagged'])
    .withMessage('Invalid moderationStatus filter.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const feedbackSummaryValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
];

const createFeedbackValidator = [
  body('bookingId')
    .exists({ values: 'falsy' })
    .withMessage('Booking ID is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid booking identifier.'),
  body('overallRating')
    .exists({ values: 'undefined' })
    .withMessage('Overall rating is required.')
    .bail()
    .isInt({ min: 1, max: 5 })
    .withMessage('Overall rating must be an integer between 1 and 5.'),
  body('ratings').optional().isObject().withMessage('Ratings must be an object.'),
  body('ratings.cleanliness')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Cleanliness rating must be between 1 and 5.'),
  body('ratings.service')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Service rating must be between 1 and 5.'),
  body('ratings.comfort')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Comfort rating must be between 1 and 5.'),
  body('ratings.location')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Location rating must be between 1 and 5.'),
  body('ratings.valueForMoney')
    .optional({ values: 'null' })
    .isInt({ min: 1, max: 5 })
    .withMessage('Value for money rating must be between 1 and 5.'),
  body('title')
    .exists({ values: 'falsy' })
    .withMessage('Review title is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 3, max: 150 })
    .withMessage('Title must be between 3 and 150 characters.'),
  body('comment')
    .exists({ values: 'falsy' })
    .withMessage('Review comment is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 5, max: 3000 })
    .withMessage('Comment must be between 5 and 3000 characters.'),
  body('isPublic').optional().isBoolean().withMessage('isPublic must be a boolean.'),
];

const respondFeedbackValidator = [
  ...feedbackIdParamValidator,
  body('managementReply')
    .exists({ values: 'undefined' })
    .withMessage('managementReply is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Management reply cannot exceed 2000 characters.'),
];

const moderateFeedbackValidator = [
  ...feedbackIdParamValidator,
  body('isPublic').optional().isBoolean().withMessage('isPublic must be a boolean.'),
  body('isFeatured').optional().isBoolean().withMessage('isFeatured must be a boolean.'),
  body('moderationStatus')
    .optional()
    .isIn(['published', 'hidden', 'flagged'])
    .withMessage('moderationStatus must be published, hidden, or flagged.'),
  body('moderationNote')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Moderation note cannot exceed 500 characters.'),
  body().custom((value) => {
    if (
      value.isPublic === undefined &&
      value.isFeatured === undefined &&
      value.moderationStatus === undefined &&
      value.moderationNote === undefined
    ) {
      throw new Error('Provide at least one moderation field to update.');
    }
    return true;
  }),
];

module.exports = {
  feedbackIdParamValidator,
  hotelIdParamValidator,
  listFeedbackValidator,
  feedbackSummaryValidator,
  createFeedbackValidator,
  respondFeedbackValidator,
  moderateFeedbackValidator,
};
