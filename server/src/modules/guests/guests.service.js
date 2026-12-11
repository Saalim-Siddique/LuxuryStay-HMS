'use strict';

const mongoose = require('mongoose');
const Guest = require('./guests.model');
const Hotel = require('../hotels/hotels.model');
const User = require('../users/users.model');
require('../bookings/bookings.model');
const AppError = require('../../utils/AppError');
const { ROLE_LABELS, ROLES } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { escapeRegex, parseBooleanQuery, assertObjectId } = require('../../utils/queryHelpers');
const { runWithTransaction, withResourceLock, sessionOpts } = require('../../utils/transaction');

const GUEST_ALLOWED_SORT_FIELDS = ['firstName', 'lastName', 'email', 'createdAt', 'updatedAt'];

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
    portalAccountStatus: guest.passwordHash || guest.userId ? 'Portal Account Created' : 'No Portal Account',
    portalAccountCreatedAt: null,
    associatedHotels: [],
    totalReservations: 0,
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
  const guest = await Guest.findById(id).select('+passwordHash');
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

const enrichGuestRecords = async (guests) => {
  if (!guests.length) return [];

  const guestIds = guests.map((guest) => guest._id);

  const [accounts, reservationGroups] = await Promise.all([
    User.find({ role: ROLES.GUEST, guestId: { $in: guestIds } })
      .select('guestId createdAt')
      .lean(),
    mongoose.models.Booking.aggregate([
      { $match: { guestId: { $in: guestIds } } },
      {
        $group: {
          _id: '$guestId',
          totalReservations: { $sum: 1 },
          hotelIds: { $addToSet: '$hotelId' },
        },
      },
    ]),
  ]);

  const accountByGuestId = new Map(
    accounts.map((account) => [String(account.guestId), account])
  );

  const reservationByGuestId = new Map(
    reservationGroups.map((group) => [String(group._id), group])
  );

  const hotelIdSet = new Set();
  guests.forEach((guest) => {
    (guest.hotelIds || []).forEach((id) => hotelIdSet.add(String(id?._id || id)));
    if (guest.hotelId) hotelIdSet.add(String(guest.hotelId._id || guest.hotelId));
  });
  reservationGroups.forEach((group) => {
    (group.hotelIds || []).forEach((id) => hotelIdSet.add(String(id)));
  });
  hotelIdSet.delete('null');
  hotelIdSet.delete('undefined');

  const hotelDocs = await Hotel.find({ _id: { $in: [...hotelIdSet] } })
    .select('_id name')
    .lean();
  const hotelNameById = new Map(hotelDocs.map((hotel) => [String(hotel._id), hotel.name]));

  return guests.map((guest) => {
    const guestId = String(guest._id);
    const account = accountByGuestId.get(guestId);
    const reservation = reservationByGuestId.get(guestId);
    const hotelIds = new Set([
      ...((guest.hotelIds || []).map((id) => String(id?._id || id))),
      ...(guest.hotelId ? [String(guest.hotelId._id || guest.hotelId)] : []),
      ...((reservation?.hotelIds || []).map((id) => String(id))),
    ]);
    hotelIds.delete('null');
    hotelIds.delete('undefined');

    const names = [...hotelIds]
      .map((id) => ({ id, name: hotelNameById.get(id) || null }))
      .filter((hotel) => hotel.name);

    const legacyAccount = Boolean(guest.passwordHash) || Boolean(guest.userId);
    const hasPortalAccount = Boolean(account) || legacyAccount;
    const accountCreatedAt = account?.createdAt || null;
    const presented = presentGuestDetail(guest, { includePII: true });

    return {
      ...presented,
      hasPortalAccess: hasPortalAccount,
      portalAccountStatus: hasPortalAccount ? 'Portal Account Created' : 'No Portal Account',
      portalAccountCreatedAt: accountCreatedAt,
      associatedHotels: names,
      totalReservations: reservation?.totalReservations || 0,
    };
  });
};

const assertNoDuplicateGuest = async ({ email, username, idType, idNumber, excludeGuestId = null }) => {
  if (email) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const guestDup = await Guest.exists({
      email: normalizedEmail,
      ...(excludeGuestId ? { _id: { $ne: excludeGuestId } } : {}),
    });
    if (guestDup) {
      throw new AppError('A record with that email address already exists.', 409, [
        { field: 'email', message: 'This email address is already registered.' },
      ]);
    }
  }

  if (username) {
    const normalizedUsername = String(username).trim().toLowerCase();
    const guestDup = await Guest.exists({
      username: normalizedUsername,
      ...(excludeGuestId ? { _id: { $ne: excludeGuestId } } : {}),
    });
    if (guestDup) {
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

const assertNoStaffIdentityConflict = async ({ email, username, excludeGuestId = null }) => {
  const conflicts = [];

  if (email) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const staffAccount = await User.findOne({
      email: normalizedEmail,
      role: { $ne: ROLES.GUEST },
      ...(excludeGuestId ? { guestId: { $ne: excludeGuestId } } : {}),
    }).select('_id role').lean();
    if (staffAccount) conflicts.push({ field: 'email', message: 'This email belongs to a staff account.' });
  }

  if (username) {
    const normalizedUsername = String(username).trim().toLowerCase();
    const staffAccount = await User.findOne({
      username: normalizedUsername,
      role: { $ne: ROLES.GUEST },
      ...(excludeGuestId ? { guestId: { $ne: excludeGuestId } } : {}),
    }).select('_id role').lean();
    if (staffAccount) conflicts.push({ field: 'username', message: 'This username belongs to a staff account.' });
  }

  if (conflicts.length > 0) {
    throw new AppError(
      'Guest identity conflicts with an existing staff account.',
      409,
      conflicts
    );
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
  const targetHotelId = verifiedHotelId || payload.hotelId || null;
  if (targetHotelId) {
    const hotel = await Hotel.findById(targetHotelId).select('_id isActive').lean();
    if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
    if (hotel.isActive === false) throw new AppError('Cannot register a guest under an inactive hotel.', 400);
  } else if (actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError('Hotel context is required to register a guest.', 403);
  }

  return withResourceLock([`guest-register:${email}`], async () =>
    runWithTransaction(async (session) => {
      const opts = sessionOpts(session);
      await assertNoStaffIdentityConflict({ email, username });
      const staffAccount = await User.findOne({ email }).select('_id role guestId').setOptions(opts);
      if (staffAccount && staffAccount.role !== ROLES.GUEST) {
        throw new AppError('This email belongs to a staff account and cannot be converted into a guest account.', 409, [
          { field: 'email', message: 'This email belongs to a staff account.' },
        ]);
      }

      let guest = await Guest.findOne({ email }).setOptions(opts);
      const isNewGuest = !guest;
      if (!guest) {
        await assertNoDuplicateGuest({
          username,
          idType: payload.idType,
          idNumber: payload.idNumber,
        });
        const created = await Guest.create([{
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
        }], opts);
        guest = created[0];
      } else {
        const hotels = new Set([
          ...normalizeHotelIdList(guest),
          ...(targetHotelId ? [String(targetHotelId)] : []),
        ]);
        const hotelIds = [...hotels];
        let changed = false;
        if (!guest.phone && payload.phone) {
          guest.phone = payload.phone;
          changed = true;
        }
        if (!guest.username && username) {
          guest.username = username;
          changed = true;
        }
        if (!guest.hotelId && targetHotelId) {
          guest.hotelId = targetHotelId;
          changed = true;
        }
        if (targetHotelId && !hotelIds.includes(String(targetHotelId))) changed = true;
        guest.hotelIds = hotelIds.map((id) => id);
        if (changed) await guest.save({ ...opts, validateBeforeSave: false });
      }

      let guestAccount = await User.findOne({ role: ROLES.GUEST, guestId: guest._id })
        .select('_id guestId')
        .setOptions(opts);
      if (!guestAccount) {
        guestAccount = await User.findOne({ role: ROLES.GUEST, email })
          .select('_id guestId')
          .setOptions(opts);
      }

      let onboardingStatus = 'reused_existing';
      if (!guestAccount) {
        if (!payload.password) {
          throw new AppError('An initial portal password is required for a guest without a portal account.', 422, [
            { field: 'password', message: 'Enter an initial portal password.' },
          ]);
        }
        const createdAccounts = await User.create([{
          fullName: `${guest.firstName} ${guest.lastName}`.trim(),
          email,
          ...(guest.username ? { username: guest.username } : {}),
          passwordHash: payload.password,
          role: ROLES.GUEST,
          phone: guest.phone || null,
          hotelIds: guest.hotelIds || [],
          guestId: guest._id,
          createdBy: actor.id,
        }], opts);
        guestAccount = createdAccounts[0];
        guest.userId = guestAccount._id;
        await guest.save({ ...opts, validateBeforeSave: false });
        onboardingStatus = isNewGuest ? 'created_new' : 'linked_existing_guest';
      } else if (!guestAccount.guestId) {
        guestAccount.guestId = guest._id;
        await guestAccount.save({ ...opts, validateBeforeSave: false });
        guest.userId = guestAccount._id;
        await guest.save({ ...opts, validateBeforeSave: false });
      } else if (!guest.userId || String(guest.userId) !== String(guestAccount._id)) {
        guest.userId = guestAccount._id;
        await guest.save({ ...opts, validateBeforeSave: false });
      }

      const [detail] = await enrichGuestRecords([guest]);
      return { ...detail, onboardingStatus };
    })
  );
};

const buildGuestSearchConditions = (rawSearch) => {
  const cleaned = String(rawSearch || '').trim();
  if (!cleaned) return [];
  const tokens = cleaned.split(/\s+/).filter(Boolean).slice(0, 5);
  return tokens.map((tok) => {
    const term = new RegExp(escapeRegex(tok), 'i');
    return {
      $or: [
        { firstName: term },
        { lastName: term },
        { email: term },
        { phone: term },
        { idNumber: term },
      ],
    };
  });
};

const listGuests = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, GUEST_ALLOWED_SORT_FIELDS, '-createdAt');

  const allowGlobal =
    actor.role === ROLES.SUPER_ADMIN &&
    String(query.global).toLowerCase() === 'true';
  const scopeFilter = allowGlobal
    ? {}
    : buildGuestHotelScopeFilter(actor, query.hotelId || null);
  const conditions = [scopeFilter];

  const activeFilter = parseBooleanQuery(query.isActive);
  if (activeFilter !== undefined) conditions.push({ isActive: activeFilter });

  if (query.nationality) {
    conditions.push({ nationality: new RegExp(escapeRegex(String(query.nationality).trim()), 'i') });
  }

  const search = query.q || query.search;
  conditions.push(...buildGuestSearchConditions(search));

  let filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  if (query.accountStatus) {
    const profileCandidates = await Guest.find(filter)
      .select('+passwordHash _id userId')
      .lean();
    const profileIds = profileCandidates.map((guest) => guest._id);
    const accounts = await User.find({
      role: ROLES.GUEST,
      guestId: { $in: profileIds },
    }).select('guestId').lean();
    const portalGuestIds = new Set(
      accounts.map((account) => String(account.guestId))
    );
    profileCandidates.forEach((guest) => {
      if (guest.passwordHash || guest.userId) portalGuestIds.add(String(guest._id));
    });

    const matchingIds = profileCandidates
      .filter((guest) => (
        query.accountStatus === 'portalAccountCreated'
          ? portalGuestIds.has(String(guest._id))
          : !portalGuestIds.has(String(guest._id))
      ))
      .map((guest) => guest._id);
    conditions.push({ _id: { $in: matchingIds } });
    filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  }

  const [guests, totalCount] = await Promise.all([
    Guest.find(filter).select('+passwordHash').sort(sort).skip(skip).limit(limit),
    Guest.countDocuments(filter),
  ]);

  return {
    guests: await enrichGuestRecords(guests),
    page,
    limit,
    totalCount,
  };
};

/**
 * Global staff guest lookup for reservations and walk-in check-ins.
 * Returns active guests across all hotels without exposing cross-hotel private folios.
 */
const searchGuestsGlobal = async (query) => {
  const { page, limit, skip } = paginate(query);
  const conditions = [{ isActive: { $ne: false } }];
  const search = query.q || query.search;
  conditions.push(...buildGuestSearchConditions(search));

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [guests, totalCount] = await Promise.all([
    Guest.find(filter).select('+passwordHash').sort({ updatedAt: -1, createdAt: -1 }).skip(skip).limit(limit),
    Guest.countDocuments(filter),
  ]);

  const enriched = await enrichGuestRecords(guests);
  return {
    guests: enriched.map((g) => ({
      id: g.id,
      _id: g._id,
      firstName: g.firstName,
      lastName: g.lastName,
      fullName: g.fullName,
      email: g.email,
      phone: g.phone,
      nationality: g.nationality,
      idType: g.idType,
      idNumber: g.idNumber,
      hasPortalAccess: g.hasPortalAccess,
      portalAccountStatus: g.portalAccountStatus,
      associatedHotels: g.associatedHotels,
      totalReservations: g.totalReservations,
    })),
    page,
    limit,
    totalCount,
  };
};

const getGuestDetailForStaff = async (guestId, actor) => {
  const guest = await getGuestById(guestId);
  assertStaffGuestHotelAccess(actor, guest);
  const [detail] = await enrichGuestRecords([guest]);
  return detail;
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
  await assertNoStaffIdentityConflict({
    email: nextEmail,
    username: nextUsername,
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

  let queryBuilder = Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit);
  if (modelName === 'Booking') {
    queryBuilder = queryBuilder.populate({ path: 'hotelId', select: 'name slug' });
  }
  const [rawItems, totalCount] = await Promise.all([
    queryBuilder.lean(),
    Model.countDocuments(filter),
  ]);

  const items = rawItems.map((item) => {
    if (modelName === 'Booking' && item.hotelId && typeof item.hotelId === 'object') {
      return {
        ...item,
        hotelName: item.hotelId.name || null,
        hotel: { id: String(item.hotelId._id), name: item.hotelId.name, slug: item.hotelId.slug },
        hotelId: String(item.hotelId._id),
      };
    }
    return item;
  });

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
  searchGuestsGlobal,
  getGuestDetailForStaff,
  updateGuestByStaff,
  getGuestBookingHistory,
  getGuestPaymentHistory,
  getGuestInvoiceHistory,
  EDITABLE_PROFILE_FIELDS,
};
