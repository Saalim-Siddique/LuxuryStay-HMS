'use strict';

const mongoose = require('mongoose');
const AppError = require('./AppError');
const { ROLES } = require('../config/constants');

/**
 * Escapes special regular-expression characters in user-supplied search terms
 * so MongoDB $regex queries remain safe from ReDoS and syntax errors.
 */
const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Parses an optional boolean query parameter without relying on request mutation.
 * Returns true, false, or undefined when omitted/unrecognised.
 */
const parseBooleanQuery = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return undefined;
};

/**
 * Ensures an identifier is a valid MongoDB ObjectId, throwing a 400 AppError otherwise.
 */
const assertObjectId = (id, label = 'record') => {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label} identifier.`, 400);
  }
  return String(id);
};

/**
 * Enforces that a non-superAdmin staff user is assigned to the target hotelId.
 */
const assertActorHotelAccess = (actor, hotelId, message = 'Access denied. You are not authorised for this hotel.') => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.SUPER_ADMIN) return;
  const targetId = String(hotelId);
  const allowed = (actor.hotelIds || []).some((id) => String(id) === targetId);
  if (!allowed) throw new AppError(message, 403);
};

module.exports = {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
};
