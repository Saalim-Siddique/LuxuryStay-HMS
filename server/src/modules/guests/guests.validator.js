'use strict';

const { body, param, query } = require('express-validator');
const { AUTH } = require('../../config/constants');

const optionalString = (field, max, message) =>
  body(field)
    .optional({ values: 'null' })
    .isString()
    .withMessage(message)
    .trim()
    .isLength({ max })
    .withMessage(`${field} is too long.`);

const guestIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid guest identifier.'),
];

const listGuestsValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('accountStatus').optional().isIn(['portalAccountCreated', 'noPortalAccount']).withMessage('Invalid account status filter.'),
  query('nationality').optional().isString().trim().isLength({ max: 80 }),
  query('isActive').optional().isIn(['true', 'false', '1', '0']).withMessage('isActive must be true or false.'),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
  query('global').optional().isBoolean().withMessage('global must be true or false.'),
];

const historyQueryValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('status').optional().isString().trim().isLength({ max: 40 }),
];

const sharedGuestFieldsValidator = [
  body('dateOfBirth').optional({ values: 'null' }).isISO8601().withMessage('Date of birth must be a valid date.'),
  body('gender')
    .optional({ values: 'null' })
    .isIn(['male', 'female', 'other', 'preferNotToSay'])
    .withMessage('Invalid gender value.'),
  optionalString('nationality', 80, 'Nationality must be text.'),
  body('idType')
    .optional({ values: 'null' })
    .isIn(['passport', 'nationalId', 'driversLicense', 'other'])
    .withMessage('Invalid identification document type.'),
  optionalString('idNumber', 60, 'ID number must be text.'),
  body('idExpiry').optional({ values: 'null' }).isISO8601().withMessage('ID expiry must be a valid date.'),
  body('address').optional({ values: 'null' }).isObject().withMessage('Address must be an object.'),
  body('address.street').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('address.city').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('address.country').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('address.postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  body('preferences').optional({ values: 'null' }).isObject().withMessage('Preferences must be an object.'),
  body('preferences.roomType').optional({ values: 'null' }).isString().trim().isLength({ max: 80 }),
  body('preferences.floorLevel').optional({ values: 'null' }).isString().trim().isLength({ max: 40 }),
  body('preferences.smokingRoom').optional({ values: 'null' }).isBoolean(),
  body('preferences.specialRequests').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
];

const updateProfileValidator = [
  optionalString('firstName', AUTH.NAME_MAX_LENGTH, 'First name must be text.'),
  optionalString('lastName', AUTH.NAME_MAX_LENGTH, 'Last name must be text.'),
  optionalString('phone', 30, 'Phone number must be text.'),
  ...sharedGuestFieldsValidator,
  // Guests may never change identity, hotel association, or financial fields through this endpoint.
  body('email').not().exists().withMessage('Email changes require account verification.'),
  body('password').not().exists().withMessage('Use the password change endpoint.'),
  body('passwordHash').not().exists().withMessage('Password cannot be set here.'),
  body('tokenVersion').not().exists().withMessage('tokenVersion cannot be modified.'),
  body('isActive').not().exists().withMessage('Account status cannot be changed here.'),
  body('hotelId').not().exists().withMessage('Hotel assignment cannot be changed here.'),
  body('hotelIds').not().exists().withMessage('Hotel assignments cannot be changed here.'),
];

const createGuestValidator = [
  body('firstName')
    .exists({ values: 'falsy' })
    .withMessage('First name is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 1, max: AUTH.NAME_MAX_LENGTH })
    .withMessage(`First name must be at most ${AUTH.NAME_MAX_LENGTH} characters.`),
  body('lastName')
    .exists({ values: 'falsy' })
    .withMessage('Last name is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 1, max: AUTH.NAME_MAX_LENGTH })
    .withMessage(`Last name must be at most ${AUTH.NAME_MAX_LENGTH} characters.`),
  body('email')
    .exists({ values: 'falsy' })
    .withMessage('Email is required.')
    .bail()
    .isEmail()
    .withMessage('Enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false })
    .isLength({ max: AUTH.IDENTIFIER_MAX_LENGTH }),
  body('username')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .toLowerCase()
    .isLength({ min: 3, max: 40 })
    .matches(/^[a-z0-9._-]+$/)
    .withMessage('Username may only contain letters, numbers, dot, underscore or dash.'),
  optionalString('phone', 30, 'Phone number must be text.'),
  body('password')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Password must be text.')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be at least 8 characters.')
    .matches(/[A-Za-z]/)
    .matches(/\d/)
    .withMessage('Password must include at least one letter and one number.'),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  ...sharedGuestFieldsValidator,
  body('passwordHash').not().exists().withMessage('passwordHash cannot be set directly.'),
  body('tokenVersion').not().exists().withMessage('tokenVersion cannot be set directly.'),
];

const updateGuestValidator = [
  ...guestIdParamValidator,
  optionalString('firstName', AUTH.NAME_MAX_LENGTH, 'First name must be text.'),
  optionalString('lastName', AUTH.NAME_MAX_LENGTH, 'Last name must be text.'),
  body('email')
    .optional()
    .isEmail()
    .withMessage('Enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false })
    .isLength({ max: AUTH.IDENTIFIER_MAX_LENGTH }),
  body('username')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .toLowerCase()
    .isLength({ min: 3, max: 40 })
    .matches(/^[a-z0-9._-]+$/)
    .withMessage('Username may only contain letters, numbers, dot, underscore or dash.'),
  optionalString('phone', 30, 'Phone number must be text.'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  ...sharedGuestFieldsValidator,
  body('password').not().exists().withMessage('Use the password change endpoint.'),
  body('passwordHash').not().exists().withMessage('passwordHash cannot be set directly.'),
  body('tokenVersion').not().exists().withMessage('tokenVersion cannot be modified directly.'),
  body('hotelId').not().exists().withMessage('Hotel assignment cannot be modified directly here.'),
  body('hotelIds').not().exists().withMessage('Hotel assignments cannot be modified directly here.'),
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

module.exports = {
  guestIdParamValidator,
  listGuestsValidator,
  historyQueryValidator,
  updateProfileValidator,
  createGuestValidator,
  updateGuestValidator,
};
