'use strict';

/**
 * AppError – custom error class that carries an HTTP status code.
 *
 * Throw this from service-layer functions; the global errorHandler middleware
 * reads err.statusCode, err.message and err.errors to build the JSON response.
 *
 * Usage:
 *   throw new AppError('Room not available for the requested dates.', 409);
 */
class AppError extends Error {
  /**
   * @param {string} message   Safe, user-facing message.
   * @param {number} statusCode HTTP status code.
   * @param {Array}  errors    Optional field-level errors [{ field, message }].
   */
  constructor(message, statusCode = 500, errors = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = Number.isInteger(statusCode) && statusCode >= 400 && statusCode <= 599
      ? statusCode
      : 500;
    this.isOperational = true; // distinguishes known errors from bugs
    if (Array.isArray(errors) && errors.length > 0) this.errors = errors;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
