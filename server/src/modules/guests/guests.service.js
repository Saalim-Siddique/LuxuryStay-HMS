'use strict';

const mongoose = require('mongoose');
const Guest = require('./guests.model');
const User = require('../users/users.model');
const Hotel = require('../hotels/hotels.model');
const AppError = require('../../utils/AppError');
const { ROLE_LABELS, ROLES } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { escapeRegex, parseBooleanQuery, assertObjectId } = require('../../utils/queryHelpers');

const GUEST_ALLOWED_SORT_FIELDS = ['firstName', 'lastName', 'email', 'loyaltyPoints', 'createdAt', 'updatedAt'];

const initials = (firstName = '', lastName = '') =>
  `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || 'G';

const normalizeHotelIdList = (guest) => {
  const raw = [...(guest.hotelIds || []), ...(guest.hotelId ? [guest.hotelId] : [])];
  return [...new Set(raw.map((id) => String(id?._id || id)).filter(Boolean))];
};

/**
 * presentGuest – the auth/session shape used by auth middleware & auth responses.
 * Deliberately matches the fields used by client/src/context/AuthContext.jsx.
 */
const presentGuest = (guest) => {
  const id = String(guest._id || guest.id);

  return {
    id,
    userId: id,
    guestId: id,
    fullName: `${guest.firstName || ''} ${guest.lastName || ''}`.trim(),
    firstName: guest.firstName,
    lastName: guest.lastName,
    email: guest.email,
    username: guest.username || null,
    phone: guest.phone || null,
    role: ROLES.GUEST,
    roleLabel: ROLE_LABELS[ROLES.GUEST],
    hotelIds: normalizeHotelIdList(guest),
    isActive: guest.isActive !== false,
    loyaltyPoints: guest.loyaltyPoints || 0,
    preferences: guest.preferences || {},
    lastLogin: guest.lastLogin || null,
    avatarInitials: initials(guest.firstName, guest.lastName),
    type: 'guest',
  };
};

/**
 * presentGuestDetail – full guest record for the guest themselves or
 * authorised staff (receptionist and above within the guest's hotel context).
 */
const presentGuestDetail = (guest, { includePII = true } = {}) => {
  const base = presentGuest(guest);
  const detail = {
    ...base,
    hotelId: guest.hotelId ? String(guest.hotelId) : null,
    nationality: guest.nationality || null,
    gender: guest.gender || null,
    address: guest.address || {},
    hasPortalAccess: Boolean(guest.passwordHash),
    createdAt: guest.createdAt || null,
    updatedAt: guest.updatedAt || null,
  };

  if (includePII) {
    detail.dateOfBirth = guest.dateOfBirth || null;
    detail.idType = guest.idType || null;
    detail.idNumber = guest.idNumber || null;
    detail.idExpiry = guest.idExpiry || null;
  }

  return detail;
};

// Fields a guest may change on their own profile. Email changes require a
// verification flow and are intentionally excluded from this phase.
const EDITABLE_PROFILE_FIELDS = [
  'firstName',
  'lastName',
  'phone',
  'dateOfBirth',
  'gender',
  'nationality',
  'idType',
  'idNumber',
  'idExpiry',
];

const STAFF_EDITABLE_GUEST_FIELDS = [
  ...EDITABLE_PROFILE_FIELDS,
  'isActive',
];

const mergeSubdocument = (current, updates = {}) => {
  const base = current && typeof current.toObject === 'function' ? current.toObject() : current || {};
  return { ...base, ...updates };
};

const getGuestById = async (guestId) => {
  const id = assertObjectId(guestId, 'guest');
  const guest = await Guest.findById(id);
  if (!guest) throw new AppError('Guest profile not found.', 404);
  return guest;
};

const assertStaffGuestHotelAccess = (actor, guest) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.SUPER_ADMIN) return;

  const actorHotels = new Set((actor.hotelIds || []).map((id) => String(id)));
  const guestHotels = normalizeHotelIdList(guest);
  const allowed = guestHotels.some((hid) => actorHotels.has(hid));
  if (!allowed) {
    throw new AppError('Access denied. This guest does not belong to your permitted hotel context.', 403);
  }
};

const buildGuestHotelScopeFilter = (actor, requestedHotelId = null) => {
  if (actor.role === ROLES.SUPER_ADMIN) {
    if (!requestedHotelId) return {};
    return { $or: [{ hotelId: requestedHotelId }, { hotelIds: requestedHotelId }] };
  }

  const actorHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    if (!actorHotels.includes(String(requestedHotelId))) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { $or: [{ hotelId: requestedHotelId }, { hotelIds: requestedHotelId }] };
  }

  if (actorHotels.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  return {
    $or: [{ hotelId: { $in: actorHotels } }, { hotelIds: { $in: actorHotels } }],
  };
};

const assertNoDuplicateGuest = async ({ email, username, idType, idNumber, excludeGuestId = null }) => {
  if (email) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const [guestDup, staffDup] = await Promise.all([
      Guest.exists({ email: normalizedEmail, ...(excludeGuestId ? { _id: { $ne: excludeGuestId } } : {}) }),
      User.exists({ email: normalizedEmail }),
    ]);
    if (guestDup || staffDup) {
      throw new AppError('A record with that email address already exists.', 409, [
        { field: 'email', message: 'This email address is already registered.' },
      ]);
    }
  }

  if (username) {
    const normalizedUsername = String(username).trim().toLowerCase();
    const [guestDup, staffDup] = await Promise.all([
      Guest.exists({ username: normalizedUsername, ...(excludeGuestId ? { _id: { $ne: excludeGuestId } } : {}) }),
      User.exists({ username: normalizedUsername }),
    ]);
    if (guestDup || staffDup) {
      throw new AppError('That username is already taken.', 409, [
        { field: 'username', message: 'This username is already taken.' },
      ]);
    }
  }

  if (idType && idNumber) {
    const normalizedIdNumber = String(idNumber).trim();
    if (normalizedIdNumber) {
      const idDup = await Guest.exists({
        idType,
        idNumber: normalizedIdNumber,
        ...(excludeGuestId ? { _id: { $ne: excludeGuestId } } : {}),
      });
      if (idDup) {
        throw new AppError('A guest with that identification document already exists.', 409, [
          { field: 'idNumber', message: 'This identification document is already registered.' },
        ]);
      }
    }
  }
};

/**
 * updateGuestProfile – applies a whitelisted set of profile changes for self-service.
 * The guest id must come from the authenticated session, never the request.
 */
const updateGuestProfile = async (guestId, updates = {}) => {
  const guest = await getGuestById(guestId);

  const nextIdType = updates.idType !== undefined ? updates.idType : guest.idType;
  const nextIdNumber = updates.idNumber !== undefined ? updates.idNumber : guest.idNumber;
  if (updates.idType !== undefined || updates.idNumber !== undefined) {
    await assertNoDuplicateGuest({ idType: nextIdType, idNumber: nextIdNumber, excludeGuestId: guest._id });
  }

  for (const field of EDITABLE_PROFILE_FIELDS) {
    if (updates[field] !== undefined) guest[field] = updates[field];
  }

  if (updates.address !== undefined) {
    guest.address = mergeSubdocument(guest.address, updates.address);
  }

  if (updates.preferences !== undefined) {
    guest.preferences = mergeSubdocument(guest.preferences, updates.preferences);
  }

  await guest.save();
  return presentGuestDetail(guest, { includePII: true });
};

const createGuestByStaff = async (payload, actor, verifiedHotelId = null) => {
  const email = String(payload.email).trim().toLowerCase();
  const username = payload.username ? String(payload.username).trim().toLowerCase() : null;

  await assertNoDuplicateGuest({
    email,
    username,
    idType: payload.idType,
    idNumber: payload.idNumber,
  });

  const targetHotelId = verifiedHotelId || payload.hotelId || null;
  if (targetHotelId) {
    const hotel = await Hotel.findById(targetHotelId).select('_id isActive').lean();
    if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
    if (hotel.isActive === false) throw new AppError('Cannot register a guest under an inactive hotel.', 400);
  } else if (actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError('Hotel context is required to register a guest.', 403);
  }

  const guest = await Guest.create({
    firstName: payload.firstName,
    lastName: payload.lastName,
    email,
    ...(username ? { username } : {}),
    phone: payload.phone ?? null,
    dateOfBirth: payload.dateOfBirth ?? null,
    gender: payload.gender ?? null,
    nationality: payload.nationality ?? null,
    idType: payload.idType ?? null,
    idNumber: payload.idNumber ?? null,
    idExpiry: payload.idExpiry ?? null,
    address: payload.address ? mergeSubdocument({}, payload.address) : {},
    preferences: payload.preferences ? mergeSubdocument({}, payload.preferences) : {},
    hotelId: targetHotelId,
    hotelIds: targetHotelId ? [targetHotelId] : [],
    createdBy: actor.id,
  });

  return presentGuestDetail(guest, { includePII: true });
};

const listGuests = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, GUEST_ALLOWED_SORT_FIELDS, '-createdAt');

  const scopeFilter = buildGuestHotelScopeFilter(actor, query.hotelId || null);
  const conditions = [scopeFilter];

  const activeFilter = parseBooleanQuery(query.isActive);
  if (activeFilter !== undefined) conditions.push({ isActive: activeFilter });

  if (query.nationality) {
    conditions.push({ nationality: new RegExp(escapeRegex(String(query.nationality).trim()), 'i') });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [
        { firstName: term },
        { lastName: term },
        { email: term },
        { phone: term },
        { idNumber: term },
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [guests, totalCount] = await Promise.all([
    Guest.find(filter).sort(sort).skip(skip).limit(limit),
    Guest.countDocuments(filter),
  ]);

  return {
    guests: guests.map((g) => presentGuestDetail(g, { includePII: true })),
    page,
    limit,
    totalCount,
  };
};

const getGuestDetailForStaff = async (guestId, actor) => {
  const guest = await getGuestById(guestId);
  assertStaffGuestHotelAccess(actor, guest);
  return presentGuestDetail(guest, { includePII: true });
};

const updateGuestByStaff = async (guestId, payload, actor) => {
  const guest = await getGuestById(guestId);
  assertStaffGuestHotelAccess(actor, guest);

  const nextEmail = payload.email !== undefined ? String(payload.email).trim().toLowerCase() : null;
  const nextUsername = payload.username !== undefined && payload.username ? String(payload.username).trim().toLowerCase() : null;
  const nextIdType = payload.idType !== undefined ? payload.idType : guest.idType;
  const nextIdNumber = payload.idNumber !== undefined ? payload.idNumber : guest.idNumber;

  await assertNoDuplicateGuest({
    email: nextEmail,
    username: nextUsername,
    idType: payload.idType !== undefined || payload.idNumber !== undefined ? nextIdType : null,
    idNumber: payload.idType !== undefined || payload.idNumber !== undefined ? nextIdNumber : null,
    excludeGuestId: guest._id,
  });

  const before = presentGuestDetail(guest, { includePII: true });

  for (const field of STAFF_EDITABLE_GUEST_FIELDS) {
    if (payload[field] !== undefined) guest[field] = payload[field];
  }
  if (nextEmail) guest.email = nextEmail;
  if (payload.username !== undefined) guest.username = nextUsername || undefined;
  if (payload.address !== undefined) guest.address = mergeSubdocument(guest.address, payload.address);
  if (payload.preferences !== undefined) guest.preferences = mergeSubdocument(guest.preferences, payload.preferences);

  await guest.save();
  const after = presentGuestDetail(guest, { includePII: true });
  return { guest: after, before, after };
};

const queryRelatedHistory = async ({ modelName, guestId, actor = null, query = {} }) => {
  const { page, limit, skip } = paginate(query);
  const Model = mongoose.models[modelName];

  if (!Model) {
    return { items: [], page, limit, totalCount: 0, available: false };
  }

  const filter = { guestId };
  if (actor && actor.role !== ROLES.SUPER_ADMIN) {
    filter.hotelId = { $in: (actor.hotelIds || []).map((id) => String(id)) };
  }
  if (query.status) filter.status = query.status;

  const [items, totalCount] = await Promise.all([
    Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Model.countDocuments(filter),
  ]);

  return { items, page, limit, totalCount, available: true };
};

const getGuestBookingHistory = async ({ guestId, actor = null, query = {} }) => {
  const guest = await getGuestById(guestId);
  if (actor) assertStaffGuestHotelAccess(actor, guest);
  return queryRelatedHistory({ modelName: 'Booking', guestId: guest._id, actor, query });
};

const getGuestPaymentHistory = async ({ guestId, actor = null, query = {} }) => {
  const guest = await getGuestById(guestId);
  if (actor) assertStaffGuestHotelAccess(actor, guest);
  return queryRelatedHistory({ modelName: 'Payment', guestId: guest._id, actor, query });
};

const getGuestInvoiceHistory = async ({ guestId, actor = null, query = {} }) => {
  const guest = await getGuestById(guestId);
  if (actor) assertStaffGuestHotelAccess(actor, guest);
  return queryRelatedHistory({ modelName: 'Invoice', guestId: guest._id, actor, query });
};

module.exports = {
  presentGuest,
  presentGuestDetail,
  getGuestById,
  updateGuestProfile,
  createGuestByStaff,
  listGuests,
  getGuestDetailForStaff,
  updateGuestByStaff,
  getGuestBookingHistory,
  getGuestPaymentHistory,
  getGuestInvoiceHistory,
  EDITABLE_PROFILE_FIELDS,
};
