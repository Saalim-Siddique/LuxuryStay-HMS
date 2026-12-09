'use strict';

/**
 * cookieOptions – returns the correct Set-Cookie options based on environment.
 *
 * Used by the auth module when issuing the httpOnly refresh-token cookie.
 *
 * Local dev  : Secure=false, SameSite=Lax   (HTTP localhost)
 * Production : Secure=true,  SameSite=Strict (HTTPS required)
 */
const {
  COOKIE_SECURE,
  COOKIE_SAME_SITE,
  COOKIE_DOMAIN,
  JWT_REFRESH_EXPIRES_IN,
} = require('../config/env');

const UNITS = Object.freeze({
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
});

/**
 * Parse a duration such as "7d", "24h", "30m", "45s" or "900" (seconds)
 * into milliseconds. Falls back to 7 days for unrecognised input.
 */
const parseDurationMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value * 1000;
  if (typeof value !== 'string') return UNITS.d * 7;

  const match = value.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/);
  if (!match) return UNITS.d * 7;

  const amount = Number.parseFloat(match[1]);
  const unit = match[2] || 's';
  return Math.round(amount * UNITS[unit]);
};

const baseOptions = () => ({
  httpOnly: true,
  secure: COOKIE_SECURE,
  sameSite: COOKIE_SAME_SITE,
  path: '/api/v1/auth', // the cookie is only needed by auth endpoints
  ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}),
});

const refreshTokenCookieOptions = () => ({
  ...baseOptions(),
  maxAge: parseDurationMs(JWT_REFRESH_EXPIRES_IN),
});

/**
 * clearRefreshTokenCookieOptions – options used when clearing the cookie.
 * Path/domain/secure settings must match the original cookie.
 */
const clearRefreshTokenCookieOptions = () => ({
  ...baseOptions(),
  maxAge: 0,
  expires: new Date(0),
});

module.exports = {
  refreshTokenCookieOptions,
  clearRefreshTokenCookieOptions,
  parseDurationMs,
};
