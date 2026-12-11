'use strict';

const rateLimit = require('express-rate-limit');

const {
  RATE_LIMIT_WINDOW_MINUTES,
  LOGIN_RATE_LIMIT_WINDOW_MINUTES,
  LOGIN_RATE_LIMIT_MAX,
  AUTH_REGISTER_RATE_LIMIT_MAX,
  REFRESH_RATE_LIMIT_MAX,
  IS_TEST,
} = require('../config/env');

const windowMs = RATE_LIMIT_WINDOW_MINUTES * 60 * 1000;

const limitHandler = (message) => (req, res) => {
  res.status(429).json({ success: false, message });
};

const buildLimiter = ({
  limit,
  message,
  skipSuccessfulRequests = false,
  windowMs: limiterWindowMs = windowMs,
}) =>
  rateLimit({
    windowMs: limiterWindowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: limitHandler(message),
    // Rate limiting is disabled during automated test runs.
    skip: () => IS_TEST,
  });

/**
 * Login and password-change limiter – failed attempts are budgeted per IP,
 * while successful requests do not consume the allowance.
 */
const authLimiter = buildLimiter({
  limit: LOGIN_RATE_LIMIT_MAX,
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  message: 'Too many failed authentication requests from this network. Your account is not locked.',
  skipSuccessfulRequests: true,
});

const registrationLimiter = buildLimiter({
  limit: AUTH_REGISTER_RATE_LIMIT_MAX,
  message: 'The registration request limit has been reached. Your account is not locked.',
});

/**
 * Refresh limiter – separated from login so an active session can rotate its
 * token without consuming the login budget.
 */
const refreshLimiter = buildLimiter({
  limit: REFRESH_RATE_LIMIT_MAX,
  message: 'The session refresh request limit has been reached. Sign-in remains available.',
});

const authApiLimiter = (req, res, next) => {
  if (req.method === 'POST' && ['/login', '/login/guest'].includes(req.path)) {
    return authLimiter(req, res, next);
  }
  if (req.method === 'POST' && req.path === '/register/guest') {
    return registrationLimiter(req, res, next);
  }
  if (req.method === 'POST' && req.path === '/refresh') {
    return refreshLimiter(req, res, next);
  }
  if (req.method === 'PATCH' && req.path === '/password') {
    return authLimiter(req, res, next);
  }
  return next();
};

module.exports = {
  authApiLimiter,
  authLimiter,
  registrationLimiter,
  refreshLimiter,
};
