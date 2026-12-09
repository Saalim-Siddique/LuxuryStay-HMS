'use strict';

const Notification = require('./notifications.model');
const User = require('../users/users.model');
const Guest = require('../guests/guests.model');
const Hotel = require('../hotels/hotels.model');
const AppError = require('../../utils/AppError');
const logger = require('../../utils/logger');
const {
  ROLES,
  LEGACY_ROLES,
  PERMISSION_GROUPS,
  PERMISSIONS,
  NOTIFICATION_TYPE,
  NOTIFICATION_RECIPIENT_TYPE,
  hasPermission,
} = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');

const NOTIFICATION_ALLOWED_SORT_FIELDS = ['createdAt', 'isRead', 'readAt', 'type'];

const presentNotification = (notification) => {
  const obj =
    typeof notification.toJSON === 'function' ? notification.toJSON() : { ...notification };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    recipientId: String(obj.recipientId),
    recipientType: obj.recipientType,
    recipientRole: obj.recipientRole || null,
    hotelId: hotelRef
      ? String(hotelRef._id || hotelRef.id)
      : obj.hotelId
      ? String(obj.hotelId)
      : null,
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    type: obj.type,
    title: obj.title,
    message: obj.message,
    link: obj.link ?? null,
    metadata: obj.metadata || {},
    isRead: Boolean(obj.isRead),
    readAt: obj.readAt ?? null,
    createdBy: obj.createdBy ? String(obj.createdBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const resolveActorRecipient = (actor) => {
  const isGuest = actor.role === ROLES.GUEST;
  return {
    recipientId: String(isGuest ? actor.guestId || actor.id : actor.userId || actor.id),
    recipientType: isGuest
      ? NOTIFICATION_RECIPIENT_TYPE.GUEST
      : NOTIFICATION_RECIPIENT_TYPE.USER,
  };
};

/**
 * Safe internal helper for domain events: never throws so operational
 * workflows are never aborted by notification persistence errors.
 */
const notifySafely = async (entries) => {
  try {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(
      (entry) => entry && entry.recipientId && entry.title && entry.message
    );
    if (list.length === 0) return [];

    const docs = await Notification.insertMany(
      list.map((entry) => ({
        recipientId: entry.recipientId,
        recipientType: entry.recipientType || NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: entry.recipientRole || null,
        hotelId: entry.hotelId || null,
        type: entry.type || NOTIFICATION_TYPE.SYSTEM,
        title: String(entry.title).slice(0, 200),
        message: String(entry.message).slice(0, 1000),
        link: entry.link || null,
        metadata: entry.metadata || {},
        isRead: false,
        readAt: null,
        createdBy: entry.createdBy || null,
      })),
      { ordered: false }
    );
    return docs;
  } catch (error) {
    logger.error('Notification dispatch failed:', error.message);
    return [];
  }
};

const notifyGuest = async ({
  guestId,
  hotelId = null,
  type = NOTIFICATION_TYPE.SYSTEM,
  title,
  message,
  link = null,
  metadata = {},
  createdBy = null,
}) => {
  if (!guestId) return [];
  return notifySafely({
    recipientId: guestId,
    recipientType: NOTIFICATION_RECIPIENT_TYPE.GUEST,
    recipientRole: ROLES.GUEST,
    hotelId,
    type,
    title,
    message,
    link,
    metadata,
    createdBy,
  });
};

const notifyStaffUser = async ({
  userId,
  role = null,
  hotelId = null,
  type = NOTIFICATION_TYPE.SYSTEM,
  title,
  message,
  link = null,
  metadata = {},
  createdBy = null,
}) => {
  if (!userId) return [];
  return notifySafely({
    recipientId: userId,
    recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
    recipientRole: role,
    hotelId,
    type,
    title,
    message,
    link,
    metadata,
    createdBy,
  });
};

const notifyHotelStaffRoles = async ({
  hotelId,
  roles = [],
  permissionGroups = [],
  type = NOTIFICATION_TYPE.SYSTEM,
  title,
  message,
  link = null,
  metadata = {},
  excludeUserId = null,
  createdBy = null,
}) => {
  try {
    if (!hotelId || ((!Array.isArray(roles) || roles.length === 0) && (!Array.isArray(permissionGroups) || permissionGroups.length === 0))) {
      return [];
    }

    const orClauses = [];
    if (Array.isArray(roles) && roles.length > 0) {
      orClauses.push({ role: { $in: roles } });
    }
    if (Array.isArray(permissionGroups) && permissionGroups.length > 0) {
      orClauses.push({ role: ROLES.STAFF, permissionGroups: { $in: permissionGroups } });
      // Backward compatibility for unmigrated legacy staff records
      const legacyMatch = [];
      if (permissionGroups.includes(PERMISSION_GROUPS.FRONT_DESK)) legacyMatch.push(LEGACY_ROLES.RECEPTIONIST);
      if (permissionGroups.includes(PERMISSION_GROUPS.HOUSEKEEPING)) legacyMatch.push(LEGACY_ROLES.HOUSEKEEPING);
      if (permissionGroups.includes(PERMISSION_GROUPS.OPERATIONS)) legacyMatch.push(LEGACY_ROLES.MANAGER);
      if (legacyMatch.length > 0) {
        orClauses.push({ role: { $in: legacyMatch } });
      }
    }

    const staff = await User.find({
      isActive: true,
      hotelIds: hotelId,
      $or: orClauses,
      ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {}),
    })
      .select('_id role')
      .lean();

    if (staff.length === 0) return [];

    return notifySafely(
      staff.map((member) => ({
        recipientId: member._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: member.role,
        hotelId,
        type,
        title,
        message,
        link,
        metadata,
        createdBy,
      }))
    );
  } catch (error) {
    logger.error('Hotel staff notification lookup failed:', error.message);
    return [];
  }
};

const listMyNotifications = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, NOTIFICATION_ALLOWED_SORT_FIELDS, '-createdAt');
  const { recipientId, recipientType } = resolveActorRecipient(actor);

  const filter = { recipientId, recipientType };

  const isReadFilter = parseBooleanQuery(query.isRead);
  if (isReadFilter !== undefined) {
    filter.isRead = isReadFilter;
  }

  if (query.type) filter.type = query.type;

  if (query.hotelId) {
    const hotelId = assertObjectId(query.hotelId, 'hotel');
    if (![ROLES.SUPER_ADMIN, ROLES.GUEST].includes(actor.role)) {
      assertActorHotelAccess(actor, hotelId);
    }
    filter.hotelId = hotelId;
  } else if (![ROLES.SUPER_ADMIN, ROLES.GUEST].includes(actor.role)) {
    const actorHotels = (actor.hotelIds || []).map((id) => String(id));
    filter.$or = [{ hotelId: null }, { hotelId: { $in: actorHotels } }];
  }

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    filter.createdAt = range;
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    const searchCond = [{ title: term }, { message: term }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
      delete filter.$or;
    } else {
      filter.$or = searchCond;
    }
  }

  const [notifications, totalCount, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate('hotelId', 'name slug')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId, recipientType, isRead: false }),
  ]);

  return {
    notifications: notifications.map(presentNotification),
    unreadCount,
    page,
    limit,
    totalCount,
  };
};

const getUnreadCount = async (query, actor) => {
  const { recipientId, recipientType } = resolveActorRecipient(actor);
  const filter = { recipientId, recipientType, isRead: false };

  if (query.hotelId) {
    const hotelId = assertObjectId(query.hotelId, 'hotel');
    if (![ROLES.SUPER_ADMIN, ROLES.GUEST].includes(actor.role)) {
      assertActorHotelAccess(actor, hotelId);
    }
    filter.hotelId = hotelId;
  }
  if (query.type) filter.type = query.type;

  const unreadCount = await Notification.countDocuments(filter);
  return { unreadCount };
};

const getNotificationById = async (notificationId, actor) => {
  const id = assertObjectId(notificationId, 'notification');
  const notification = await Notification.findById(id).populate('hotelId', 'name slug');
  if (!notification) throw new AppError('Notification not found.', 404);

  const { recipientId, recipientType } = resolveActorRecipient(actor);
  if (
    String(notification.recipientId) !== recipientId ||
    notification.recipientType !== recipientType
  ) {
    throw new AppError('Access denied. You can only access your own notifications.', 403);
  }

  return presentNotification(notification);
};

const markNotificationRead = async (notificationId, actor) => {
  const id = assertObjectId(notificationId, 'notification');
  const notification = await Notification.findById(id).populate('hotelId', 'name slug');
  if (!notification) throw new AppError('Notification not found.', 404);

  const { recipientId, recipientType } = resolveActorRecipient(actor);
  if (
    String(notification.recipientId) !== recipientId ||
    notification.recipientType !== recipientType
  ) {
    throw new AppError('Access denied. You can only modify your own notifications.', 403);
  }

  const before = { isRead: notification.isRead, readAt: notification.readAt };
  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return {
    notification: presentNotification(notification),
    before,
    after: { isRead: notification.isRead, readAt: notification.readAt },
  };
};

const markAllNotificationsRead = async (query, actor) => {
  const { recipientId, recipientType } = resolveActorRecipient(actor);
  const filter = { recipientId, recipientType, isRead: false };

  if (query.hotelId) {
    const hotelId = assertObjectId(query.hotelId, 'hotel');
    if (![ROLES.SUPER_ADMIN, ROLES.GUEST].includes(actor.role)) {
      assertActorHotelAccess(actor, hotelId);
    }
    filter.hotelId = hotelId;
  }
  if (query.type) filter.type = query.type;

  const now = new Date();
  const result = await Notification.updateMany(filter, {
    $set: { isRead: true, readAt: now },
  });

  return {
    modifiedCount: result.modifiedCount || 0,
    readAt: now,
  };
};

const sendNotification = async (payload, actor) => {
  const targetType =
    payload.recipientType || NOTIFICATION_RECIPIENT_TYPE.USER;
  const recipientId = assertObjectId(payload.recipientId, 'recipient');

  if (
    actor.role === ROLES.STAFF &&
    !hasPermission(actor, PERMISSIONS.MAINTENANCE_SUPERVISE) &&
    targetType !== NOTIFICATION_RECIPIENT_TYPE.GUEST
  ) {
    throw new AppError('Front desk staff may only send notifications to guests.', 403);
  }

  let hotelId = payload.hotelId ? assertObjectId(payload.hotelId, 'hotel') : null;
  if (actor.role !== ROLES.SUPER_ADMIN) {
    if (!hotelId && (actor.hotelIds || []).length === 1) {
      hotelId = String(actor.hotelIds[0]);
    }
    if (!hotelId) {
      throw new AppError('hotelId is required for hotel-scoped notifications.', 422);
    }
    assertActorHotelAccess(actor, hotelId);
  }

  if (hotelId) {
    const hotelExists = await Hotel.exists({ _id: hotelId });
    if (!hotelExists) throw new AppError('Selected hotel does not exist.', 404);
  }

  let recipientRole = null;
  if (targetType === NOTIFICATION_RECIPIENT_TYPE.GUEST) {
    const guest = await Guest.findById(recipientId).select('_id isActive hotelId hotelIds').lean();
    if (!guest || guest.isActive === false) {
      throw new AppError('Recipient guest not found or inactive.', 404);
    }
    if (actor.role !== ROLES.SUPER_ADMIN && hotelId) {
      const guestHotels = new Set(
        [guest.hotelId, ...(guest.hotelIds || [])].filter(Boolean).map(String)
      );
      if (guestHotels.size > 0 && !guestHotels.has(String(hotelId))) {
        throw new AppError('Recipient guest does not belong to this hotel.', 403);
      }
    }
    recipientRole = ROLES.GUEST;
  } else {
    const user = await User.findById(recipientId).select('_id role hotelIds isActive').lean();
    if (!user || user.isActive === false) {
      throw new AppError('Recipient user not found or inactive.', 404);
    }
    if (actor.role !== ROLES.SUPER_ADMIN) {
      const userHotels = (user.hotelIds || []).map(String);
      if (!userHotels.includes(String(hotelId))) {
        throw new AppError('Recipient staff member is not assigned to this hotel.', 403);
      }
    }
    recipientRole = user.role;
  }

  const doc = await Notification.create({
    recipientId,
    recipientType: targetType,
    recipientRole,
    hotelId,
    type: payload.type || NOTIFICATION_TYPE.SYSTEM,
    title: payload.title,
    message: payload.message,
    link: payload.link ?? null,
    metadata: payload.metadata || {},
    createdBy: actor.id,
  });

  await doc.populate('hotelId', 'name slug');
  return presentNotification(doc);
};

module.exports = {
  presentNotification,
  notifySafely,
  notifyGuest,
  notifyStaffUser,
  notifyHotelStaffRoles,
  listMyNotifications,
  getUnreadCount,
  getNotificationById,
  markNotificationRead,
  markAllNotificationsRead,
  sendNotification,
};
