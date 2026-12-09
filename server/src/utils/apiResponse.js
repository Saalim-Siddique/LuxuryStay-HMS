'use strict';

const { buildPaginationMeta } = require('./pagination');

/**
 * Centralised API response helpers.
 * Always use these in controllers – never construct response objects manually.
 *
 * Success envelope:
 *   { success: true, message, data?, meta? }
 * Error envelope:
 *   { success: false, message, errors? }
 */

const success = (res, data = null, message = 'Success', statusCode = 200, meta = null) => {
  const payload = { success: true, message };
  if (data !== null && data !== undefined) payload.data = data;
  if (meta !== null && meta !== undefined) payload.meta = meta;
  return res.status(statusCode).json(payload);
};

const created = (res, data = null, message = 'Resource created successfully') => {
  return success(res, data, message, 201);
};

const error = (res, message = 'An error occurred', statusCode = 500, errors = null) => {
  const payload = { success: false, message };
  if (errors !== null && errors !== undefined) payload.errors = errors;
  return res.status(statusCode).json(payload);
};

const validationError = (res, errors) => {
  return error(res, 'Validation failed.', 422, errors);
};

const notFound = (res, message = 'Resource not found') => {
  return error(res, message, 404);
};

const unauthorized = (res, message = 'Authentication required') => {
  return error(res, message, 401);
};

const forbidden = (res, message = 'Access denied') => {
  return error(res, message, 403);
};

const conflict = (res, message = 'Resource conflict') => {
  return error(res, message, 409);
};

const paginated = (res, data, page, limit, totalCount, message = 'Success') => {
  return success(res, data, message, 200, buildPaginationMeta(page, limit, totalCount));
};

module.exports = {
  success,
  created,
  error,
  validationError,
  notFound,
  unauthorized,
  forbidden,
  conflict,
  paginated,
};
