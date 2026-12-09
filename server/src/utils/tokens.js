'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const {
  JWT_ACCESS_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN,
  JWT_ISSUER,
  JWT_AUDIENCE,
} = require('../config/env');
const { TOKEN_TYPE } = require('../config/constants');
const { parseDurationMs } = require('./cookieOptions');

const JWT_ALGORITHM = 'HS256';

/**
 * signAccessToken – short-lived JWT carried in the Authorization header.
 * Payload intentionally contains no PII and no hotel list: the middleware
 * re-reads the account from MongoDB on every request so role/hotel changes
 * and deactivations take effect immediately.
 */
const signAccessToken = ({ id, role, type, tokenVersion = 0 }) => {
  if (![TOKEN_TYPE.STAFF, TOKEN_TYPE.GUEST].includes(type)) {
    throw new Error('Unsupported token subject type.');
  }

  return jwt.sign(
    { role, typ: type, tv: tokenVersion },
    JWT_ACCESS_SECRET,
    {
      subject: String(id),
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithm: JWT_ALGORITHM,
    }
  );
};

/**
 * verifyAccessToken – verifies signature, issuer, audience and token shape.
 * Throws jsonwebtoken errors (TokenExpiredError / JsonWebTokenError).
 */
const verifyAccessToken = (token) => {
  const payload = jwt.verify(token, JWT_ACCESS_SECRET, {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: [JWT_ALGORITHM],
  });

  if (!payload.sub || ![TOKEN_TYPE.STAFF, TOKEN_TYPE.GUEST].includes(payload.typ)) {
    throw new jwt.JsonWebTokenError('Malformed access token.');
  }

  return payload;
};

/**
 * createRefreshToken – opaque random string. Only its SHA-256 hash is stored.
 */
const generateRefreshToken = () => crypto.randomBytes(48).toString('base64url');

const hashToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

const refreshTokenTtlMs = () => parseDurationMs(JWT_REFRESH_EXPIRES_IN);

const refreshTokenExpiryDate = () => new Date(Date.now() + refreshTokenTtlMs());

module.exports = {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
  refreshTokenTtlMs,
  refreshTokenExpiryDate,
};
