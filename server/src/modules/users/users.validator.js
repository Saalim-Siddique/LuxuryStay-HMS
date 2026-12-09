'use strict';

const { body, param, query } = require('express-validator');
const {
  AUTH,
  STAFF_ROLES,
  PERMISSION_GROUP_LIST,
  STAFF_GRANTABLE_PERMISSIONS,
} = require('../../config/constants');

const isStrongPassword = (value) =>
  typeof value === 'string' && /[A-Za-z]/.test(value) && /\d/.test(value);

const userIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid user identifier.'),
];

const listUsersValidator = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.'),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('role').optional().isIn(STAFF_ROLES).withMessage('Invalid staff role filter.'),
  query('permissionGroup')
    .optional()
    .isIn(PERMISSION_GROUP_LIST)
    .withMessage('Invalid permission group filter.'),
  query('hotelId').optional().isMongoId().withMessage('Invalid hotelId filter.'),
  query('isActive').optional().isIn(['true', 'false', '1', '0']).withMessage('isActive must be true or false.'),
  query('sort').optional().isString().trim().isLength({ max: 40 }),
];

const rejectClientPermissions = body('permissions')
  .not()
  .exists()
  .withMessage('Permissions are derived from the assigned role and cannot be set directly.');

const rejectPasswordHashAndTokenVersion = [
  body('passwordHash').not().exists().withMessage('passwordHash cannot be set directly.'),
  body('tokenVersion').not().exists().withMessage('tokenVersion cannot be modified directly.'),
];

const createUserValidator = [
  body('fullName')
    .exists({ values: 'falsy' })
    .withMessage('Full name is required.')
    .bail()
    .isString()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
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
    .withMessage('Username must be between 3 and 40 characters.')
    .matches(/^[a-z0-9._-]+$/)
    .withMessage('Username may only contain letters, numbers, dot, underscore or dash.'),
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
  body('role')
    .exists({ values: 'falsy' })
    .withMessage('Role is required.')
    .bail()
    .isIn(STAFF_ROLES)
    .withMessage('Invalid staff role.'),
  body('permissionGroups')
    .optional()
    .isArray({ max: 10 })
    .withMessage('permissionGroups must be an array.'),
  body('permissionGroups.*')
    .optional()
    .isIn(PERMISSION_GROUP_LIST)
    .withMessage('Invalid permission group.'),
  body('customPermissions')
    .optional()
    .isArray({ max: 40 })
    .withMessage('customPermissions must be an array.'),
  body('customPermissions.*')
    .optional()
    .isIn(STAFF_GRANTABLE_PERMISSIONS)
    .withMessage('Invalid custom permission.'),
  body('hotelIds')
    .optional()
    .isArray({ max: 50 })
    .withMessage('hotelIds must be an array of hotel identifiers.'),
  body('hotelIds.*').optional().isMongoId().withMessage('Each hotelId must be a valid MongoDB ID.'),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  body('phone').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('avatar').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  rejectClientPermissions,
  ...rejectPasswordHashAndTokenVersion,
];

const updateUserValidator = [
  ...userIdParamValidator,
  body('fullName')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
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
  body('role').optional().isIn(STAFF_ROLES).withMessage('Invalid staff role.'),
  body('permissionGroups')
    .optional()
    .isArray({ max: 10 })
    .withMessage('permissionGroups must be an array.'),
  body('permissionGroups.*')
    .optional()
    .isIn(PERMISSION_GROUP_LIST)
    .withMessage('Invalid permission group.'),
  body('customPermissions')
    .optional()
    .isArray({ max: 40 })
    .withMessage('customPermissions must be an array.'),
  body('customPermissions.*')
    .optional()
    .isIn(STAFF_GRANTABLE_PERMISSIONS)
    .withMessage('Invalid custom permission.'),
  body('hotelIds').optional().isArray({ max: 50 }).withMessage('hotelIds must be an array.'),
  body('hotelIds.*').optional().isMongoId().withMessage('Each hotelId must be a valid MongoDB ID.'),
  body('hotelId').optional({ values: 'null' }).isMongoId().withMessage('Invalid hotelId.'),
  body('phone').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('avatar').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean.'),
  body('password').not().exists().withMessage('Use the password change endpoint to update passwords.'),
  rejectClientPermissions,
  ...rejectPasswordHashAndTokenVersion,
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('At least one field must be provided to update.');
    }
    return true;
  }),
];

const updateMyProfileValidator = [
  body('fullName')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
  body('phone').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('avatar').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  body('role').not().exists().withMessage('You cannot change your own role.'),
  body('permissionGroups').not().exists().withMessage('You cannot change your own permission groups.'),
  body('customPermissions').not().exists().withMessage('You cannot change your own permissions.'),
  body('hotelIds').not().exists().withMessage('You cannot change your own hotel assignments.'),
  body('hotelId').not().exists().withMessage('You cannot change your own hotel assignments.'),
  body('isActive').not().exists().withMessage('You cannot change your own active status.'),
  body('email').not().exists().withMessage('Email cannot be changed through profile settings.'),
  body('password').not().exists().withMessage('Use the password change endpoint.'),
  rejectClientPermissions,
  ...rejectPasswordHashAndTokenVersion,
  body().custom((value) => {
    if (!value || Object.keys(value).length === 0) {
      throw new Error('Provide at least one profile field to update.');
    }
    return true;
  }),
];

const assignRoleValidator = [
  ...userIdParamValidator,
  body('role')
    .exists({ values: 'falsy' })
    .withMessage('Role is required.')
    .bail()
    .isIn(STAFF_ROLES)
    .withMessage('Invalid staff role.'),
  body('permissionGroups')
    .optional()
    .isArray({ max: 10 })
    .withMessage('permissionGroups must be an array.'),
  body('permissionGroups.*')
    .optional()
    .isIn(PERMISSION_GROUP_LIST)
    .withMessage('Invalid permission group.'),
  rejectClientPermissions,
];

const assignPermissionsValidator = [
  ...userIdParamValidator,
  body('permissionGroups')
    .optional()
    .isArray({ max: 10 })
    .withMessage('permissionGroups must be an array.'),
  body('permissionGroups.*')
    .optional()
    .isIn(PERMISSION_GROUP_LIST)
    .withMessage('Invalid permission group.'),
  body('customPermissions')
    .optional()
    .isArray({ max: 40 })
    .withMessage('customPermissions must be an array.'),
  body('customPermissions.*')
    .optional()
    .isIn(STAFF_GRANTABLE_PERMISSIONS)
    .withMessage('Invalid custom permission.'),
  rejectClientPermissions,
  body().custom((value) => {
    if (
      !value ||
      (value.permissionGroups === undefined && value.customPermissions === undefined)
    ) {
      throw new Error('Provide permissionGroups or customPermissions to update.');
    }
    return true;
  }),
];

const assignHotelsValidator = [
  ...userIdParamValidator,
  body('hotelIds')
    .exists()
    .withMessage('hotelIds array is required.')
    .bail()
    .isArray({ min: 1, max: 50 })
    .withMessage('hotelIds must be a non-empty array of hotel IDs.'),
  body('hotelIds.*').isMongoId().withMessage('Each hotelId must be a valid MongoDB ID.'),
];

const updateUserStatusValidator = [
  ...userIdParamValidator,
  body('isActive')
    .exists({ values: 'undefined' })
    .withMessage('isActive is required.')
    .bail()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
];

module.exports = {
  userIdParamValidator,
  listUsersValidator,
  createUserValidator,
  updateUserValidator,
  updateMyProfileValidator,
  assignRoleValidator,
  assignPermissionsValidator,
  assignHotelsValidator,
  updateUserStatusValidator,
};
