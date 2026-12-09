'use strict';

const { body, param, query } = require('express-validator');
const {
  NOTIFICATION_TYPE,
  NOTIFICATION_RECIPIENT_TYPE,
} = require('../../config/constants');

const notificationIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid notification identifier.'),
];

const listNotificationsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('isRead').optional().isIn(['true', 'false', '1', '0']).withMessage('isRead must be boolean.'),
  query('type')
    .optional()
    .isIn(Object.values(NOTIFICATION_TYPE))
    .withMessage('Invalid notification type.'),
  query('from').optional().isISO8601().withMessage('from must be a valid ISO date.'),
  query('to').optional().isISO8601().withMessage('to must be a valid ISO date.'),
];

const markAllReadValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('type')
    .optional()
    .isIn(Object.values(NOTIFICATION_TYPE))
    .withMessage('Invalid notification type.'),
];

const sendNotificationValidator = [
  body('recipientId').isMongoId().withMessage('Valid recipientId is required.'),
  body('recipientType')
    .optional()
    .isIn(Object.values(NOTIFICATION_RECIPIENT_TYPE))
    .withMessage('Invalid recipientType.'),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  body('type')
    .optional()
    .isIn(Object.values(NOTIFICATION_TYPE))
    .withMessage('Invalid notification type.'),
  body('title').trim().notEmpty().withMessage('Title is required.').isLength({ max: 200 }),
  body('message').trim().notEmpty().withMessage('Message is required.').isLength({ max: 1000 }),
  body('link').optional({ values: 'null' }).trim().isLength({ max: 300 }),
];

module.exports = {
  notificationIdParamValidator,
  listNotificationsValidator,
  markAllReadValidator,
  sendNotificationValidator,
};
