'use strict';

const { body, param, query } = require('express-validator');
const { ROOM_STATUS, HOUSEKEEPING_STATUS } = require('../../config/constants');

const ROOM_STATUS_VALUES = Object.values(ROOM_STATUS);
const HOUSEKEEPING_STATUS_VALUES = Object.values(HOUSEKEEPING_STATUS);

const roomIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid room identifier.'),
];

const listRoomsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId filter.'),
  query('excludeBookingId').optional().isMongoId().withMessage('Invalid excludeBookingId filter.'),
  query('status').optional().isIn(ROOM_STATUS_VALUES).withMessage('Invalid room status filter.'),
  query('housekeepingStatus')
    .optional()
    .isIn(HOUSEKEEPING_STATUS_VALUES)
    .withMessage('Invalid housekeeping status filter.'),
  query('floor').optional().isInt({ min: -5, max: 200 }).withMessage('Floor must be between -5 and 200.'),
  query('checkInDate').optional().isISO8601().withMessage('checkInDate must be a valid ISO-8601 date.'),
  query('checkOutDate').optional().isISO8601().withMessage('checkOutDate must be a valid ISO-8601 date.'),
  query('adults').optional().isInt({ min: 1, max: 20 }).withMessage('adults must be between 1 and 20.'),
  query('children').optional().isInt({ min: 0, max: 20 }).withMessage('children must be between 0 and 20.'),
  query('isActive').optional().isIn(['true', 'false', '1', '0']).withMessage('isActive must be true or false.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const createRoomValidator = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotelId.'),
  body('roomTypeId')
    .exists({ values: 'falsy' })
    .withMessage('Room type (roomTypeId) is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid roomTypeId.'),
  body('roomNumber')
    .exists({ values: 'falsy' })
    .withMessage('Room number is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 1, max: 20 })
    .withMessage('Room number must be between 1 and 20 characters.'),
  body('floor')
    .optional({ values: 'null' })
    .isInt({ min: -5, max: 200 })
    .withMessage('Floor must be between -5 and 200.'),
  body('status').optional().isIn(ROOM_STATUS_VALUES).withMessage('Invalid room status.'),
  body('housekeepingStatus')
    .optional()
    .isIn(HOUSEKEEPING_STATUS_VALUES)
    .withMessage('Invalid housekeeping status.'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Notes cannot exceed 1000 characters.'),
  body('coverImage').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('images').optional().isArray({ max: 20 }).withMessage('images must be an array.'),
  body('media').optional().isArray({ max: 20 }).withMessage('media must be an array.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
];

const updateRoomValidator = [
  ...roomIdParamValidator,
  body('hotelId').not().exists().withMessage('Hotel association cannot be changed for an existing room.'),
  body('roomTypeId').optional().isMongoId().withMessage('Invalid roomTypeId.'),
  body('roomNumber')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 20 })
    .withMessage('Room number must be between 1 and 20 characters.'),
  body('floor')
    .optional({ values: 'null' })
    .isInt({ min: -5, max: 200 })
    .withMessage('Floor must be between -5 and 200.'),
  body('status').optional().isIn(ROOM_STATUS_VALUES).withMessage('Invalid room status.'),
  body('housekeepingStatus')
    .not()
    .exists()
    .withMessage('Use the dedicated housekeeping-status endpoint to update housekeeping status.'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Notes cannot exceed 1000 characters.'),
  body('coverImage').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('images').optional().isArray({ max: 20 }).withMessage('images must be an array.'),
  body('media').optional().isArray({ max: 20 }).withMessage('media must be an array.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

const assignRoomTypeValidator = [
  ...roomIdParamValidator,
  body('roomTypeId')
    .exists({ values: 'falsy' })
    .withMessage('roomTypeId is required.')
    .bail()
    .isMongoId()
    .withMessage('Invalid roomTypeId.'),
];

const updateRoomStatusValidator = [
  ...roomIdParamValidator,
  body('status')
    .exists({ values: 'falsy' })
    .withMessage('Room status is required.')
    .bail()
    .isIn(ROOM_STATUS_VALUES)
    .withMessage('Invalid room status.'),
  body('housekeepingStatus')
    .not()
    .exists()
    .withMessage('Housekeeping status must be managed separately from room status.'),
];

const updateHousekeepingStatusValidator = [
  ...roomIdParamValidator,
  body('housekeepingStatus')
    .exists({ values: 'falsy' })
    .withMessage('housekeepingStatus is required.')
    .bail()
    .isIn(HOUSEKEEPING_STATUS_VALUES)
    .withMessage('Invalid housekeeping status.'),
  body('status')
    .not()
    .exists()
    .withMessage('Room status must be updated separately via the room status endpoint.'),
];

const updateRoomActiveValidator = [
  ...roomIdParamValidator,
  body('isActive')
    .exists({ values: 'undefined' })
    .withMessage('isActive is required.')
    .bail()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
];

const roomMediaPublicIdValidator = [
  ...roomIdParamValidator,
  query('publicId')
    .exists({ values: 'falsy' })
    .withMessage('Image publicId query parameter is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 1, max: 500 }),
];

module.exports = {
  roomIdParamValidator,
  roomMediaPublicIdValidator,
  listRoomsValidator,
  createRoomValidator,
  updateRoomValidator,
  assignRoomTypeValidator,
  updateRoomStatusValidator,
  updateHousekeepingStatusValidator,
  updateRoomActiveValidator,
};
