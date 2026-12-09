'use strict';

const rateLimit = require('express-rate-limit');

const {
  RATE_LIMIT_WINDOW_MINUTES,
  API_RATE_LIMIT_MAX,
  AUTH_RATE_LIMIT_MAX,
  REFRESH_RATE_LIMIT_MAX,
  IS_TEST,
} = require('../config/env');

const windowMs = RATE_LIMIT_WINDOW_MINUTES * 60 * 1000;

const limitHandler = (message) => (req, res) => {
  res.status(429).json({ success: false, message });
};

const buildLimiter = ({ limit, message, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: limitHandler(message),
    // Rate limiting is disabled during automated test runs.
    skip: () => IS_TEST,
  });

/**
 * Authentication limiter – login and registration attempts.
 * Successful requests are counted too, so credential stuffing is throttled.
 */
const authLimiter = buildLimiter({
  limit: AUTH_RATE_LIMIT_MAX,
  message: `Too many authentication attempts. Please try again in ${RATE_LIMIT_WINDOW_MINUTES} minutes.`,
});

/**
 * Refresh limiter – separated from login so an active session can rotate its
 * token without consuming the login budget.
 */
const refreshLimiter = buildLimiter({
  limit: REFRESH_RATE_LIMIT_MAX,
  message: 'Too many session refresh attempts. Please try again later.',
});

/**
 * General API limiter.
 */
const apiLimiter = buildLimiter({
  limit: API_RATE_LIMIT_MAX,
  message: 'Too many requests. Please slow down.',
});

module.exports = { authLimiter, refreshLimiter, apiLimiter };
