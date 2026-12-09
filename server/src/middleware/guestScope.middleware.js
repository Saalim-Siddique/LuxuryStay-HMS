'use strict';

const { ROLES } = require('../config/constants');
const { forbidden } = require('../utils/apiResponse');

/**
 * requireGuestScope – resolves the guest's own id from the authenticated
 * session and exposes it as req.guestId. Guest routes must use req.guestId
 * (never a client-supplied guestId) when reading or writing guest records.
 */
const requireGuestScope = (req, res, next) => {
  if (!req.user) {
    return forbidden(res, 'Access denied. No user context.');
  }

  if (req.user.role !== ROLES.GUEST) {
    return forbidden(res, 'This resource is only available to guest accounts.');
  }

  const guestId = req.user.guestId || req.user.id;
  if (!guestId) {
    return forbidden(res, 'Guest account context is missing.');
  }

  req.guestId = String(guestId);
  return next();
};

module.exports = { requireGuestScope };
