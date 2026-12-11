'use strict';

const mongoose = require('mongoose');
const Feedback = require('./feedback.model');
const Booking = require('../bookings/bookings.model');
const Hotel = require('../hotels/hotels.model');
const AppError = require('../../utils/AppError');
const { ROLES, PERMISSIONS, BOOKING_STATUS, NOTIFICATION_TYPE, hasPermission } = require('../../config/constants');
const { notifyGuest, notifyHotelStaffRoles } = require('../notifications/notifications.service');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');

const FEEDBACK_ALLOWED_SORT_FIELDS = ['overallRating', 'createdAt', 'updatedAt', 'repliedAt'];
const canReadFeedback = (actor) =>
  Boolean(actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.FEEDBACK_READ)));
const canModerateFeedback = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.FEEDBACK_WRITE));

const POPULATE_FEEDBACK = [
  { path: 'hotelId', select: 'name slug' },
  { path: 'guestId', select: 'firstName lastName email' },
  { path: 'bookingId', select: 'bookingNumber checkInDate checkOutDate status' },
  { path: 'repliedBy', select: 'fullName role' },
  { path: 'moderatedBy', select: 'fullName role' },
];

const presentFeedback = (doc, { publicView = false } = {}) => {
  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && obj.guestId.firstName ? obj.guestId : null;
  const bookingRef =
    obj.bookingId && typeof obj.bookingId === 'object' && obj.bookingId.bookingNumber
      ? obj.bookingId
      : null;
  const repliedByRef =
    obj.repliedBy && typeof obj.repliedBy === 'object' && obj.repliedBy.fullName ? obj.repliedBy : null;
  const moderatedByRef =
    obj.moderatedBy && typeof obj.moderatedBy === 'object' && obj.moderatedBy.fullName
      ? obj.moderatedBy
      : null;

  if (publicView) {
    const firstName = guestRef?.firstName || 'Guest';
    const lastInitial = guestRef?.lastName ? `${guestRef.lastName[0]}.` : '';
    return {
      id: String(obj._id || obj.id),
      _id: obj._id || obj.id,
      hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
      ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
      guestDisplayName: `${firstName} ${lastInitial}`.trim(),
      overallRating: obj.overallRating,
      ratings: obj.ratings || {},
      title: obj.title,
      comment: obj.comment,
      isFeatured: Boolean(obj.isFeatured),
      isVerified: Boolean(obj.isVerified),
      managementReply: obj.managementReply || '',
      repliedAt: obj.repliedAt || null,
      createdAt: obj.createdAt || null,
    };
  }

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    ...(guestRef
      ? {
          guest: {
            id: String(guestRef._id),
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
          },
        }
      : {}),
    bookingId: bookingRef ? String(bookingRef._id || bookingRef.id) : String(obj.bookingId),
    ...(bookingRef
      ? {
          booking: {
            id: String(bookingRef._id),
            bookingNumber: bookingRef.bookingNumber,
            checkInDate: bookingRef.checkInDate,
            checkOutDate: bookingRef.checkOutDate,
          },
        }
      : {}),
    overallRating: obj.overallRating,
    ratings: obj.ratings || {},
    title: obj.title,
    comment: obj.comment,
    isPublic: Boolean(obj.isPublic),
    isFeatured: Boolean(obj.isFeatured),
    isVerified: Boolean(obj.isVerified),
    moderationStatus: obj.moderationStatus || 'published',
    moderationNote: obj.moderationNote ?? null,
    moderatedBy: moderatedByRef
      ? String(moderatedByRef._id)
      : obj.moderatedBy
      ? String(obj.moderatedBy)
      : null,
    ...(moderatedByRef ? { moderatedByName: moderatedByRef.fullName } : {}),
    moderatedAt: obj.moderatedAt ?? null,
    managementReply: obj.managementReply || '',
    repliedBy: repliedByRef
      ? String(repliedByRef._id)
      : obj.repliedBy
      ? String(obj.repliedBy)
      : null,
    ...(repliedByRef ? { repliedByName: repliedByRef.fullName } : {}),
    repliedAt: obj.repliedAt ?? null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const assertFeedbackReadAccess = (actor, feedback) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const fbGuestId = String(feedback.guestId?._id || feedback.guestId);
    if (actorGuestId !== fbGuestId) {
      throw new AppError('Access denied. You can only view your own feedback.', 403);
    }
    return;
  }
  if (!canReadFeedback(actor)) {
    throw new AppError('Access denied. Insufficient permissions to view guest feedback.', 403);
  }
  assertActorHotelAccess(actor, feedback.hotelId?._id || feedback.hotelId);
};

const buildScopeFilter = (actor, requestedHotelId = null) => {
  if (actor.role === ROLES.GUEST) {
    const guestFilter = { guestId: actor.guestId || actor.id };
    if (requestedHotelId) {
      guestFilter.hotelId = assertObjectId(requestedHotelId, 'hotel');
    }
    return guestFilter;
  }

  if (actor.role === ROLES.SUPER_ADMIN) {
    return requestedHotelId ? { hotelId: assertObjectId(requestedHotelId, 'hotel') } : {};
  }

  const assignedHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    const id = assertObjectId(requestedHotelId, 'hotel');
    if (!assignedHotels.includes(id)) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { hotelId: id };
  }

  if (assignedHotels.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  return { hotelId: { $in: assignedHotels } };
};

const buildDateRangeFilter = (from, to) => {
  if (!from && !to) return null;
  const range = {};
  if (from) {
    const start = new Date(from);
    if (Number.isNaN(start.getTime())) throw new AppError('Invalid from date.', 422);
    range.$gte = start;
  }
  if (to) {
    const end = new Date(to);
    if (Number.isNaN(end.getTime())) throw new AppError('Invalid to date.', 422);
    // If date-only string YYYY-MM-DD, include entire day
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(to).trim())) {
      end.setUTCHours(23, 59, 59, 999);
    }
    range.$lte = end;
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    throw new AppError('from date must be on or before to date.', 422);
  }
  return range;
};

const submitFeedback = async (payload, actor) => {
  if (actor.role !== ROLES.GUEST) {
    throw new AppError('Only guests can submit stay feedback.', 403);
  }

  const guestId = String(actor.guestId || actor.id);
  const bookingId = assertObjectId(payload.bookingId, 'booking');

  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw new AppError('Reservation not found.', 404);

  if (String(booking.guestId) !== guestId) {
    throw new AppError('Access denied. You can only review your own stays.', 403);
  }

  if (booking.status !== BOOKING_STATUS.CHECKED_OUT) {
    throw new AppError(
      'Feedback can only be submitted after your stay is checked out.',
      400
    );
  }

  const existing = await Feedback.findOne({ bookingId: booking._id }).select('_id').lean();
  if (existing) {
    throw new AppError('Feedback has already been submitted for this stay.', 409);
  }

  const ratingsInput = payload.ratings || {};
  const subRatings = {};
  for (const key of ['cleanliness', 'service', 'comfort', 'location', 'valueForMoney']) {
    if (ratingsInput[key] !== undefined && ratingsInput[key] !== null) {
      subRatings[key] = Number(ratingsInput[key]);
    }
  }

  const created = await Feedback.create({
    hotelId: booking.hotelId,
    guestId: booking.guestId,
    bookingId: booking._id,
    overallRating: Number(payload.overallRating),
    ratings: subRatings,
    title: payload.title,
    comment: payload.comment,
    isPublic: payload.isPublic !== undefined ? Boolean(payload.isPublic) : true,
    isVerified: true,
    moderationStatus: 'published',
  });

  await created.populate(POPULATE_FEEDBACK);
  const feedback = presentFeedback(created);

  await notifyHotelStaffRoles({
    hotelId: booking.hotelId,
    roles: [ROLES.HOTEL_ADMIN],
    type: NOTIFICATION_TYPE.FEEDBACK,
    title: `New ${feedback.overallRating}-Star Guest Review`,
    message: `"${feedback.title}" submitted for booking ${feedback.booking?.bookingNumber || ''}.`,
    metadata: { feedbackId: feedback.id, bookingId: feedback.bookingId, rating: feedback.overallRating },
  });

  return feedback;
};

const listFeedback = async (query, actor) => {
  if (!canReadFeedback(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access guest feedback.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, FEEDBACK_ALLOWED_SORT_FIELDS, '-createdAt');

  const filter = buildScopeFilter(actor, query.hotelId || null);

  if (query.bookingId) {
    filter.bookingId = assertObjectId(query.bookingId, 'booking');
  }
  if (query.overallRating) {
    filter.overallRating = Number(query.overallRating);
  } else if (query.minRating || query.maxRating) {
    filter.overallRating = {};
    if (query.minRating) filter.overallRating.$gte = Number(query.minRating);
    if (query.maxRating) filter.overallRating.$lte = Number(query.maxRating);
  }

  const isPublicFilter = parseBooleanQuery(query.isPublic);
  if (isPublicFilter !== undefined) filter.isPublic = isPublicFilter;

  if (query.moderationStatus) {
    filter.moderationStatus = query.moderationStatus;
  }

  const hasReplyFilter = parseBooleanQuery(query.hasReply);
  if (hasReplyFilter === true) {
    filter.managementReply = { $exists: true, $nin: [null, ''] };
  } else if (hasReplyFilter === false) {
    filter.$or = [{ managementReply: { $in: [null, ''] } }, { managementReply: { $exists: false } }];
  }

  const createdRange = buildDateRangeFilter(query.from, query.to);
  if (createdRange) filter.createdAt = createdRange;

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    const searchClause = { $or: [{ title: term }, { comment: term }, { managementReply: term }] };
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, searchClause];
      delete filter.$or;
    } else {
      filter.$or = searchClause.$or;
    }
  }

  const [docs, totalCount] = await Promise.all([
    Feedback.find(filter).populate(POPULATE_FEEDBACK).sort(sort).skip(skip).limit(limit),
    Feedback.countDocuments(filter),
  ]);

  return {
    feedback: docs.map((doc) => presentFeedback(doc)),
    page,
    limit,
    totalCount,
  };
};

const listPublicFeedback = async (hotelIdParam, query = {}) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, FEEDBACK_ALLOWED_SORT_FIELDS, '-createdAt');
  const requestedHotelId = hotelIdParam || query.hotelId || null;
  let hotel = null;
  let hotelFilter;

  if (requestedHotelId) {
    const hotelId = assertObjectId(requestedHotelId, 'hotel');
    hotel = await Hotel.findOne({ _id: hotelId, isActive: true }).select('_id name slug').lean();
    if (!hotel) throw new AppError('Hotel not found.', 404);
    hotelFilter = new mongoose.Types.ObjectId(hotelId);
  } else {
    const activeHotelIds = await Hotel.distinct('_id', { isActive: true });
    hotelFilter = { $in: activeHotelIds };
  }

  const filter = {
    hotelId: hotelFilter,
    isPublic: true,
    moderationStatus: 'published',
  };

  if (query.minRating) {
    filter.overallRating = { $gte: Number(query.minRating) };
  }

  const [docs, totalCount, agg] = await Promise.all([
    Feedback.find(filter)
      .populate([
        { path: 'hotelId', select: 'name slug' },
        { path: 'guestId', select: 'firstName lastName' },
      ])
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Feedback.countDocuments(filter),
    Feedback.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$overallRating' },
          totalReviews: { $sum: 1 },
        },
      },
    ]),
  ]);

  return {
    hotel: hotel
      ? { id: String(hotel._id), name: hotel.name, slug: hotel.slug }
      : null,
    averageRating: agg[0]?.averageRating ? Math.round(agg[0].averageRating * 100) / 100 : 0,
    totalReviews: agg[0]?.totalReviews || 0,
    feedback: docs.map((doc) => presentFeedback(doc, { publicView: true })),
    page,
    limit,
    totalCount,
  };
};

const getFeedbackById = async (feedbackId, actor) => {
  const id = assertObjectId(feedbackId, 'feedback');
  const doc = await Feedback.findById(id).populate(POPULATE_FEEDBACK);
  if (!doc) throw new AppError('Feedback entry not found.', 404);

  assertFeedbackReadAccess(actor, doc);
  return presentFeedback(doc);
};

const respondToFeedback = async (feedbackId, payload, actor) => {
  if (!canModerateFeedback(actor)) {
    throw new AppError('Only Hotel Admin or Super Admin can respond to guest feedback.', 403);
  }

  const id = assertObjectId(feedbackId, 'feedback');
  const doc = await Feedback.findById(id).populate(POPULATE_FEEDBACK);
  if (!doc) throw new AppError('Feedback entry not found.', 404);

  assertActorHotelAccess(actor, doc.hotelId?._id || doc.hotelId);

  const before = {
    managementReply: doc.managementReply || '',
    repliedBy: doc.repliedBy ? String(doc.repliedBy._id || doc.repliedBy) : null,
    repliedAt: doc.repliedAt || null,
  };

  const replyText = String(payload.managementReply ?? '').trim();
  if (replyText) {
    doc.managementReply = replyText;
    doc.repliedBy = actor.id;
    doc.repliedAt = new Date();
  } else {
    doc.managementReply = '';
    doc.repliedBy = null;
    doc.repliedAt = null;
  }

  await doc.save();
  await doc.populate(POPULATE_FEEDBACK);

  const feedback = presentFeedback(doc);
  const after = {
    managementReply: feedback.managementReply,
    repliedBy: feedback.repliedBy,
    repliedAt: feedback.repliedAt,
  };

  if (replyText) {
    await notifyGuest({
      guestId: feedback.guestId,
      hotelId: feedback.hotelId,
      type: NOTIFICATION_TYPE.FEEDBACK,
      title: 'Response to your stay feedback',
      message: `${feedback.hotel?.name || 'The hotel team'} replied to your review "${feedback.title}".`,
      metadata: { feedbackId: feedback.id },
      createdBy: actor.id,
    });
  }

  return { feedback, before, after };
};

const moderateFeedback = async (feedbackId, payload, actor) => {
  if (!canModerateFeedback(actor)) {
    throw new AppError('Only Hotel Admin or Super Admin can moderate guest feedback.', 403);
  }

  const id = assertObjectId(feedbackId, 'feedback');
  const doc = await Feedback.findById(id).populate(POPULATE_FEEDBACK);
  if (!doc) throw new AppError('Feedback entry not found.', 404);

  assertActorHotelAccess(actor, doc.hotelId?._id || doc.hotelId);

  const before = {
    isPublic: doc.isPublic,
    isFeatured: doc.isFeatured,
    moderationStatus: doc.moderationStatus,
    moderationNote: doc.moderationNote,
  };

  if (payload.isPublic !== undefined) {
    doc.isPublic = Boolean(payload.isPublic);
  }
  if (payload.isFeatured !== undefined) {
    doc.isFeatured = Boolean(payload.isFeatured);
  }
  if (payload.moderationStatus !== undefined) {
    doc.moderationStatus = payload.moderationStatus;
    if (payload.moderationStatus === 'hidden' && payload.isPublic === undefined) {
      doc.isPublic = false;
    }
  }
  if (payload.moderationNote !== undefined) {
    doc.moderationNote = payload.moderationNote ?? null;
  }
  doc.moderatedBy = actor.id;
  doc.moderatedAt = new Date();

  await doc.save();
  await doc.populate(POPULATE_FEEDBACK);

  const feedback = presentFeedback(doc);
  return {
    feedback,
    before,
    after: {
      isPublic: feedback.isPublic,
      isFeatured: feedback.isFeatured,
      moderationStatus: feedback.moderationStatus,
      moderationNote: feedback.moderationNote,
    },
  };
};

const getFeedbackSummary = async (query, actor) => {
  if (!actor || actor.role === ROLES.GUEST || !canReadFeedback(actor)) {
    throw new AppError('Access denied. Insufficient permissions.', 403);
  }

  const scopeFilter = buildScopeFilter(actor, query.hotelId || null);
  const match = { ...scopeFilter };
  if (match.hotelId && typeof match.hotelId === 'string') {
    match.hotelId = new mongoose.Types.ObjectId(match.hotelId);
  } else if (match.hotelId?.$in) {
    match.hotelId = { $in: match.hotelId.$in.map((id) => new mongoose.Types.ObjectId(id)) };
  }

  const createdRange = buildDateRangeFilter(query.from, query.to);
  if (createdRange) match.createdAt = createdRange;

  const [stats, distribution] = await Promise.all([
    Feedback.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          averageOverallRating: { $avg: '$overallRating' },
          averageCleanliness: { $avg: '$ratings.cleanliness' },
          averageService: { $avg: '$ratings.service' },
          averageComfort: { $avg: '$ratings.comfort' },
          averageLocation: { $avg: '$ratings.location' },
          averageValueForMoney: { $avg: '$ratings.valueForMoney' },
          respondedCount: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$managementReply', null] }, { $ne: ['$managementReply', ''] }] },
                1,
                0,
              ],
            },
          },
          publicCount: { $sum: { $cond: ['$isPublic', 1, 0] } },
          flaggedCount: {
            $sum: { $cond: [{ $eq: ['$moderationStatus', 'flagged'] }, 1, 0] },
          },
          hiddenCount: {
            $sum: { $cond: [{ $eq: ['$moderationStatus', 'hidden'] }, 1, 0] },
          },
        },
      },
    ]),
    Feedback.aggregate([
      { $match: match },
      { $group: { _id: '$overallRating', count: { $sum: 1 } } },
      { $sort: { _id: -1 } },
    ]),
  ]);

  const row = stats[0] || {};
  const totalReviews = row.totalReviews || 0;
  const round2 = (v) => (v !== undefined && v !== null ? Math.round(Number(v) * 100) / 100 : 0);

  const ratingBreakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const item of distribution) {
    if (ratingBreakdown[item._id] !== undefined) {
      ratingBreakdown[item._id] = item.count;
    }
  }

  return {
    totalReviews,
    averageOverallRating: round2(row.averageOverallRating),
    categoryAverages: {
      cleanliness: round2(row.averageCleanliness),
      service: round2(row.averageService),
      comfort: round2(row.averageComfort),
      location: round2(row.averageLocation),
      valueForMoney: round2(row.averageValueForMoney),
    },
    respondedCount: row.respondedCount || 0,
    responseRate: totalReviews > 0 ? round2(((row.respondedCount || 0) / totalReviews) * 100) : 0,
    publicCount: row.publicCount || 0,
    flaggedCount: row.flaggedCount || 0,
    hiddenCount: row.hiddenCount || 0,
    ratingBreakdown,
  };
};

module.exports = {
  submitFeedback,
  listFeedback,
  listPublicFeedback,
  getFeedbackById,
  respondToFeedback,
  moderateFeedback,
  getFeedbackSummary,
};
