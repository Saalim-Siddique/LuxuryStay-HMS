'use strict';

const { verifyAccessToken } = require('../utils/tokens');
const { unauthorized } = require('../utils/apiResponse');
const { TOKEN_TYPE, ROLES } = require('../config/constants');
const User = require('../modules/users/users.model');
const Guest = require('../modules/guests/guests.model');
const { presentStaffUser } = require('../modules/users/users.service');
const { presentGuest } = require('../modules/guests/guests.service');

const extractBearerToken = (req) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
};

/**
 * verifyToken – validates the JWT access token and re-loads the account from
 * MongoDB so the request always uses current role, hotel scope and active
 * status. Client-supplied roles or hotel IDs are never trusted.
 *
 * On success:
 *   req.user = { id, userId, guestId, role, hotelIds, email, fullName, type, … }
 *   req.auth = { type, accountId, tokenVersion }
 */
const verifyToken = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return unauthorized(res, 'Authentication required. Sign in to continue.');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return unauthorized(res, 'Access token has expired. Please refresh your session.');
    }
    return unauthorized(res, 'Invalid or malformed access token.');
  }

  const isGuest = payload.typ === TOKEN_TYPE.GUEST;

  try {
    let account = null;
    if (isGuest) {
      const guestUser = await User.findOne({
        _id: payload.sub,
        role: 'guest',
      }).select('+tokenVersion');
      if (guestUser) {
        if (!guestUser.guestId) {
          return unauthorized(res, 'This guest account is not linked to a guest profile.');
        }
        const guest = await Guest.findById(guestUser.guestId).select('+tokenVersion');
        if (!guest) {
          return unauthorized(res, 'The linked guest profile could not be found.');
        }
        if (guest.isActive === false) {
          return unauthorized(res, 'This guest account is no longer active.');
        }
        account = guestUser;
        req.user = presentGuest(guest);
        req.auth = {
          type: TOKEN_TYPE.GUEST,
          accountId: String(guestUser._id),
          guestId: String(guest._id),
          tokenVersion: guestUser.tokenVersion || 0,
        };
      } else {
        account = await Guest.findById(payload.sub).select('+tokenVersion');
        if (account) req.user = presentGuest(account);
        if (account) {
          req.auth = {
            type: TOKEN_TYPE.GUEST,
            accountId: String(account._id),
            guestId: String(account._id),
            tokenVersion: account.tokenVersion || 0,
          };
        }
      }
    } else {
      account = await User.findById(payload.sub).select('+tokenVersion');
      if (account) req.user = presentStaffUser(account);
      if (account) {
        req.auth = {
          type: TOKEN_TYPE.STAFF,
          accountId: String(account._id),
          tokenVersion: account.tokenVersion || 0,
        };
      }
    }

    if (!account || account.isActive === false) {
      return unauthorized(res, 'This account is no longer active.');
    }

    if ((account.tokenVersion || 0) !== (payload.tv || 0)) {
      return unauthorized(res, 'Your session is no longer valid. Please sign in again.');
    }

    if (!isGuest && !account.role) {
      return unauthorized(res, 'This account has no assigned role.');
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * requireGuestSession – narrow guard for guest-only endpoints (used on top of
 * verifyToken). Rejects staff sessions even if they hold a valid token.
 */
const requireGuestSession = (req, res, next) => {
  if (!req.user) return unauthorized(res, 'Authentication required.');
  if (req.auth?.type !== TOKEN_TYPE.GUEST || req.user.role !== ROLES.GUEST) {
    return unauthorized(res, 'This resource is only available to guest accounts.');
  }
  return next();
};

const optionalVerifyToken = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    req.user = null;
    req.auth = null;
    return next();
  }
  return verifyToken(req, res, next);
};

module.exports = { verifyToken, optionalVerifyToken, requireGuestSession };
