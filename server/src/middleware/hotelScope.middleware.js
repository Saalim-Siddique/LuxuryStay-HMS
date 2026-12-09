'use strict';

const mongoose = require('mongoose');
const { ROLES } = require('../config/constants');
const { forbidden, error } = require('../utils/apiResponse');

/**
 * requireHotelAccess – verifies the requesting user is authorised to access the
 * hotelId referenced in the current request.
 *
 * Resolution order:
 *   1. req.params.hotelId   e.g. /hotels/:hotelId/rooms
 *   2. req.body.hotelId     creation payloads
 *   3. req.query.hotelId    list/filter queries
 *
 * Rules:
 *   • superAdmin is unrestricted (req.verifiedHotelId is the explicit id or null).
 *   • Staff are limited to req.user.hotelIds, which the auth middleware loads
 *     from MongoDB — never from the request.
 *   • When no hotelId is supplied, staff assigned to exactly one hotel are
 *     scoped to it; everyone else must supply an explicit hotel context.
 *
 * IMPORTANT — DB-LAYER ENFORCEMENT
 * ───────────────────────────────────
 * This middleware validates *access* but does not guarantee query scope.
 * Service functions must also use hotelScopeFilter()/addHotelScope() from
 * utils/hotelScope.js so hotelId is part of the MongoDB filter.
 */
const extractHotelId = (req) =>
  req.params?.hotelId ?? req.body?.hotelId ?? req.query?.hotelId ?? null;

const requireHotelAccess = (req, res, next) => {
  if (!req.user) {
    return forbidden(res, 'Access denied. No user context.');
  }

  if (req.user.role === ROLES.GUEST) {
    return forbidden(res, 'Guests cannot access hotel-scoped resources.');
  }

  const isSuperAdmin = req.user.role === ROLES.SUPER_ADMIN;
  const hotelId = extractHotelId(req);

  if (!hotelId) {
    if (isSuperAdmin) {
      req.verifiedHotelId = null;
      return next();
    }

    if (Array.isArray(req.user.hotelIds) && req.user.hotelIds.length === 1) {
      req.verifiedHotelId = String(req.user.hotelIds[0]);
      return next();
    }

    return forbidden(res, 'Hotel context is required for this operation.');
  }

  if (!mongoose.isValidObjectId(hotelId)) {
    return error(res, 'Invalid hotel identifier.', 400);
  }

  if (isSuperAdmin) {
    req.verifiedHotelId = String(hotelId);
    return next();
  }

  const hasAccess = (req.user.hotelIds || []).some((id) => String(id) === String(hotelId));
  if (!hasAccess) {
    return forbidden(res, 'Access denied. You are not authorised for this hotel.');
  }

  req.verifiedHotelId = String(hotelId);
  return next();
};

/**
 * resolveHotelScope – for list endpoints that may omit hotelId.
 * Sets req.hotelScope = { hotelId, unrestricted } without rejecting a missing
 * context, but refuses a hotelId the user is not assigned to.
 */
const resolveHotelScope = (req, res, next) => {
  if (!req.user) {
    return forbidden(res, 'Access denied. No user context.');
  }

  if (req.user.role === ROLES.GUEST) {
    return forbidden(res, 'Guests cannot access hotel-scoped resources.');
  }

  const hotelId = extractHotelId(req);
  if (hotelId && !mongoose.isValidObjectId(hotelId)) {
    return error(res, 'Invalid hotel identifier.', 400);
  }

  if (req.user.role === ROLES.SUPER_ADMIN) {
    req.hotelScope = { hotelId: hotelId ? String(hotelId) : null, unrestricted: true };
    return next();
  }

  if (hotelId) {
    const hasAccess = (req.user.hotelIds || []).some((id) => String(id) === String(hotelId));
    if (!hasAccess) {
      return forbidden(res, 'Access denied. You are not authorised for this hotel.');
    }
    req.hotelScope = { hotelId: String(hotelId), unrestricted: false };
    return next();
  }

  if ((req.user.hotelIds || []).length === 1) {
    req.hotelScope = { hotelId: String(req.user.hotelIds[0]), unrestricted: false };
    return next();
  }

  return error(res, 'A hotelId query parameter is required for this operation.', 400);
};

module.exports = { requireHotelAccess, resolveHotelScope, extractHotelId };
