'use strict';

const { IS_PRODUCTION } = require('../config/env');
const logger = require('../utils/logger');

/**
 * Global error-handling middleware.
 * Must be the LAST middleware registered in app.js.
 *
 * Handles:
 *  - AppError (operational, known statusCode)
 *  - Mongoose ValidationError, duplicate key (11000), CastError
 *  - JWT errors
 *  - Malformed / oversized JSON bodies
 *  - CORS rejections
 *  - Database availability errors
 *  - Generic / unexpected errors
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const requestId = req.id || null;

  // Expected client errors are logged as one line; unexpected errors keep the
  // stack in development and never leak internals to the client in production.
  if (err.isOperational && err.statusCode < 500) {
    logger.warn(`${err.statusCode} ${err.message}`);
  } else if (!IS_PRODUCTION) {
    logger.error(err);
  } else {
    logger.error(`${err.name || 'Error'}: ${err.message}`);
  }

  const send = (statusCode, message, errors = null) => {
    const payload = { success: false, message };
    if (errors) payload.errors = errors;
    if (requestId) payload.requestId = requestId;
    return res.status(statusCode).json(payload);
  };

  // ── Operational errors (thrown via AppError) ──────────────────────────────
  if (err.isOperational) {
    return send(err.statusCode, err.message, err.errors || null);
  }

  // ── Malformed JSON body ───────────────────────────────────────────────────
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    return send(400, 'Malformed JSON payload.');
  }

  // ── Oversized body ────────────────────────────────────────────────────────
  if (err.type === 'entity.too.large') {
    return send(413, 'Request payload is too large.');
  }

  // ── Mongoose validation error ─────────────────────────────────────────────
  if (err.name === 'ValidationError' && err.errors) {
    const errors = Object.values(err.errors).map((entry) => ({
      field: entry.path,
      message: entry.message,
    }));
    return send(422, 'Validation failed.', errors);
  }

  // ── Mongoose duplicate key ────────────────────────────────────────────────
  if (err.code === 11000) {
    const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'value';
    return send(409, `A record with that ${field} already exists.`);
  }

  // ── Mongoose cast error (invalid ObjectId / value) ───────────────────────
  if (err.name === 'CastError') {
    return send(400, `Invalid value for field: ${err.path}`);
  }

  // ── Database availability ─────────────────────────────────────────────────
  if (
    err.name === 'MongooseServerSelectionError' ||
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoNetworkTimeoutError' ||
    err.name === 'MongoWaitQueueTimeoutError' ||
    err.name === 'MongooseTimeoutError' ||
    (err.name === 'MongoServerError' && err.code === 50) ||
    err.code === 'ETIMEDOUT'
  ) {
    return send(503, 'The database is temporarily unavailable. Please try again.');
  }

  // ── JWT errors ────────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    return send(401, 'Invalid token.');
  }
  if (err.name === 'TokenExpiredError') {
    return send(401, 'Token has expired.');
  }

  // ── CORS rejection ────────────────────────────────────────────────────────
  if (err.message && err.message.startsWith('CORS:')) {
    return send(403, 'This origin is not allowed to call the API.');
  }

  // ── Generic / unhandled (never leak internals in production) ──────────────
  const statusCode = err.statusCode || err.status || 500;
  const message = statusCode < 500 || !IS_PRODUCTION
    ? err.message || 'An error occurred.'
    : 'Internal server error.';

  return send(statusCode, message);
};

module.exports = errorHandler;
