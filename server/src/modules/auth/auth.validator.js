'use strict';

const { body } = require('express-validator');
const { AUTH } = require('../../config/constants');

const isStrongPassword = (value) => {
  if (typeof value !== 'string') return false;
  return /[A-Za-z]/.test(value) && /\d/.test(value);
};

const identifierMaxLength = AUTH.IDENTIFIER_MAX_LENGTH;

const passwordRule = body('password')
  .exists({ values: 'falsy' })
  .withMessage('Password is required.')
  .bail()
  .isString()
  .withMessage('Password must be text.')
  .isLength({ min: 1, max: AUTH.PASSWORD_MAX_LENGTH })
  .withMessage(`Password must be at most ${AUTH.PASSWORD_MAX_LENGTH} characters.`);

// Sign-in accepts email, username or a generic identifier.
const loginValidator = [
  body('email')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Email must be text.')
    .trim()
    .isLength({ min: 3, max: identifierMaxLength })
    .withMessage('Enter a valid email or username.'),
  body('username')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Username must be text.')
    .trim()
    .isLength({ min: 3, max: 40 })
    .withMessage('Username must be between 3 and 40 characters.'),
  body('identifier')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ min: 3, max: identifierMaxLength }),
  body().custom((_, { req }) => {
    const identifier = req.body?.email || req.body?.username || req.body?.identifier;
    if (!identifier || !String(identifier).trim()) {
      throw new Error('Email or username is required.');
    }
    return true;
  }),
  passwordRule,
];

const registerGuestValidator = [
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
    .isLength({ max: identifierMaxLength }),
  body('password')
    .exists({ values: 'falsy' })
    .withMessage('Password is required.')
    .bail()
    .isString()
    .isLength({ min: AUTH.PASSWORD_MIN_LENGTH, max: AUTH.PASSWORD_MAX_LENGTH })
    .withMessage(`Password must be between ${AUTH.PASSWORD_MIN_LENGTH} and ${AUTH.PASSWORD_MAX_LENGTH} characters.`)
    .bail()
    .custom(isStrongPassword)
    .withMessage('Password must contain at least one letter and one number.'),
  body('username')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ min: 3, max: 40 })
    .withMessage('Username must be between 3 and 40 characters.')
    .matches(/^[a-z0-9._-]+$/i)
    .withMessage('Username may only contain letters, numbers, dot, underscore or dash.'),
  body('phone')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 30 })
    .withMessage('Phone number is too long.'),
];

const changePasswordValidator = [
  body('currentPassword')
    .exists({ values: 'falsy' })
    .withMessage('Current password is required.')
    .bail()
    .isString()
    .isLength({ min: 1, max: AUTH.PASSWORD_MAX_LENGTH }),
  body('newPassword')
    .exists({ values: 'falsy' })
    .withMessage('New password is required.')
    .bail()
    .isString()
    .isLength({ min: AUTH.PASSWORD_MIN_LENGTH, max: AUTH.PASSWORD_MAX_LENGTH })
    .withMessage(`New password must be between ${AUTH.PASSWORD_MIN_LENGTH} and ${AUTH.PASSWORD_MAX_LENGTH} characters.`)
    .bail()
    .custom(isStrongPassword)
    .withMessage('New password must contain at least one letter and one number.'),
];

module.exports = {
  loginValidator,
  registerGuestValidator,
  changePasswordValidator,
};
