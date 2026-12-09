'use strict';

const { validationResult } = require('express-validator');
const { validationError } = require('../utils/apiResponse');

/**
 * validate – terminates an express-validator chain and returns a consistent
 * 422 payload when validation fails.
 *
 * Usage:
 *   router.post('/login', [body('email').isEmail(), body('password').notEmpty()], validate, controller.login);
 */
const validate = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const errors = result.array().map((issue) => ({
    field: issue.path || issue.location || 'request',
    message: issue.msg,
    type: issue.type,
    location: issue.location,
  }));

  return validationError(res, errors);
};

module.exports = { validate };
