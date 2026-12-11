'use strict';

const mongoose = require('mongoose');
const Room = require('./rooms.model');
const Hotel = require('../hotels/hotels.model');
const RoomType = require('../roomTypes/roomTypes.model');
const AppError = require('../../utils/AppError');
const { ROLES, PERMISSIONS, ROOM_STATUS, HOUSEKEEPING_STATUS, hasPermission } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');
const { uploadImageFile, deleteStoredImage } = require('../../utils/mediaStorage');
const { normalizeManagedMediaList } = require('../../utils/mediaSchema');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');

const ROOM_TYPE_SELECT = 'name basePrice maxOccupancy bedConfiguration coverImage images';

const ROOM_ALLOWED_SORT_FIELDS = [
  'roomNumber',
  'floor',
  'status',
  'housekeepingStatus',
  'createdAt',
  'updatedAt',
];

const ALLOWED_ROOM_STATUS_TRANSITIONS = Object.freeze({
  [ROOM_STATUS.AVAILABLE]: [
    ROOM_STATUS.RESERVED,
    ROOM_STATUS.OCCUPIED,
    ROOM_STATUS.MAINTENANCE,
    ROOM_STATUS.OUT_OF_ORDER,
  ],
  [ROOM_STATUS.RESERVED]: [
    ROOM_STATUS.AVAILABLE,
    ROOM_STATUS.OCCUPIED,
    ROOM_STATUS.MAINTENANCE,
    ROOM_STATUS.OUT_OF_ORDER,
  ],
  [ROOM_STATUS.OCCUPIED]: [ROOM_STATUS.AVAILABLE],
  [ROOM_STATUS.MAINTENANCE]: [ROOM_STATUS.AVAILABLE, ROOM_STATUS.OUT_OF_ORDER],
  [ROOM_STATUS.OUT_OF_ORDER]: [ROOM_STATUS.AVAILABLE, ROOM_STATUS.MAINTENANCE],
});

const presentRoom = (room) => {
  const obj = typeof room.toJSON === 'function' ? room.toJSON() : { ...room };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const roomTypeRef =
    obj.roomTypeId && typeof obj.roomTypeId === 'object' && obj.roomTypeId.name ? obj.roomTypeId : null;

  const media = normalizeManagedMediaList(obj.media || []);
  const images =
    media.length > 0
      ? media.map((m) => m.url)
      : (Array.isArray(obj.images) ? obj.images : []).map(normalizeCloudinaryImageUrl).filter(Boolean);
  const coverImage =
    media.find((m) => m.isPrimary)?.url ||
    normalizeCloudinaryImageUrl(obj.coverImage) ||
    images[0] ||
    null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id || hotelRef.id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    roomTypeId: roomTypeRef ? String(roomTypeRef._id || roomTypeRef.id) : String(obj.roomTypeId),
    ...(roomTypeRef
      ? {
          roomType: {
            id: String(roomTypeRef._id || roomTypeRef.id),
            name: roomTypeRef.name,
            basePrice: roomTypeRef.basePrice,
            maxOccupancy: roomTypeRef.maxOccupancy,
            bedConfiguration: roomTypeRef.bedConfiguration ?? null,
            coverImage: normalizeCloudinaryImageUrl(roomTypeRef.coverImage) || null,
            images: (Array.isArray(roomTypeRef.images) ? roomTypeRef.images : [])
              .map(normalizeCloudinaryImageUrl)
              .filter(Boolean),
          },
        }
      : {}),
    roomNumber: obj.roomNumber,
    floor: obj.floor ?? null,
    status: obj.status,
    housekeepingStatus: obj.housekeepingStatus,
    notes: obj.notes ?? null,
    coverImage,
    images,
    media,
    isActive: obj.isActive !== false,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const normalizeRoomNumber = (roomNumber = '') => String(roomNumber).trim().toUpperCase();

const buildRoomHotelFilter = (actor, requestedHotelId = null) => {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return requestedHotelId ? { hotelId: requestedHotelId } : {};
  }

  const actorHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    if (!actorHotels.includes(String(requestedHotelId))) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { hotelId: requestedHotelId };
  }

  if (actorHotels.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  return { hotelId: { $in: actorHotels } };
};

const validateRoomTypeForHotel = async (roomTypeId, hotelId) => {
  const roomType = await RoomType.findById(roomTypeId).select('_id hotelId isActive name').lean();
  if (!roomType) {
    throw new AppError('Selected room type does not exist.', 404, [
      { field: 'roomTypeId', message: 'The selected room type could not be found.' },
    ]);
  }
  if (String(roomType.hotelId) !== String(hotelId)) {
    throw new AppError('The selected room type belongs to a different hotel.', 400, [
      { field: 'roomTypeId', message: 'Room type must belong to the same hotel as the room.' },
    ]);
  }
  if (roomType.isActive === false) {
    throw new AppError('Cannot assign an inactive room type to a room.', 400, [
      { field: 'roomTypeId', message: 'Select an active room type.' },
    ]);
  }
  return roomType;
};

const assertUniqueRoomNumber = async (hotelId, roomNumber, excludeRoomId = null) => {
  const normalized = normalizeRoomNumber(roomNumber);
  const exists = await Room.exists({
    hotelId,
    roomNumber: normalized,
    ...(excludeRoomId ? { _id: { $ne: excludeRoomId } } : {}),
  });

  if (exists) {
    throw new AppError('A room with that room number already exists in this hotel.', 409, [
      { field: 'roomNumber', message: 'Room number must be unique within the hotel.' },
    ]);
  }
};

/**
 * Checks whether changing room status or deactivating a room conflicts with
 * an active check-in or booking record when those Phase 3 models are present.
 */
const assertNoActiveOccupancyConflict = async (room, nextStatus = null, nextActive = null) => {
  const CheckIn = mongoose.models.CheckIn;
  const Booking = mongoose.models.Booking;

  if (CheckIn) {
    const activeCheckIn = await CheckIn.exists({ roomId: room._id, checkOutTime: null });
    if (activeCheckIn) {
      if (nextActive === false) {
        throw new AppError('Cannot deactivate a room with an active guest check-in.', 409);
      }
      if (nextStatus && nextStatus !== ROOM_STATUS.OCCUPIED) {
        throw new AppError(
          'Cannot change room status away from occupied while an active check-in exists.',
          409
        );
      }
    }
  }

  if (Booking) {
    const checkedInBooking = await Booking.exists({ roomId: room._id, status: 'checkedIn' });
    if (checkedInBooking) {
      if (nextActive === false) {
        throw new AppError('Cannot deactivate a room with a checked-in booking.', 409);
      }
      if (nextStatus && nextStatus !== ROOM_STATUS.OCCUPIED) {
        throw new AppError(
          'Cannot change room status away from occupied while a checked-in booking exists.',
          409
        );
      }
    }

    const now = new Date();
    const activeConfirmedBooking = await Booking.exists({
      roomId: room._id,
      status: 'confirmed',
      checkInDate: { $lte: now },
      checkOutDate: { $gt: now },
    });
    if (activeConfirmedBooking) {
      if (nextActive === false) {
        throw new AppError('Cannot deactivate a room with an active confirmed reservation.', 409);
      }
      if (
        nextStatus &&
        [ROOM_STATUS.MAINTENANCE, ROOM_STATUS.OUT_OF_ORDER, ROOM_STATUS.AVAILABLE].includes(nextStatus)
      ) {
        throw new AppError(
          'Cannot change room status while an active confirmed booking occupies the current dates.',
          409
        );
      }
    }
  }
};

const validateRoomStatusTransition = async (room, nextStatus) => {
  if (!nextStatus || nextStatus === room.status) return;

  if (
    room.isActive === false &&
    [ROOM_STATUS.AVAILABLE, ROOM_STATUS.RESERVED, ROOM_STATUS.OCCUPIED].includes(nextStatus)
  ) {
    throw new AppError(
      'Cannot set an inactive room to available, reserved, or occupied. Activate the room first.',
      400
    );
  }

  const allowedTargets = ALLOWED_ROOM_STATUS_TRANSITIONS[room.status] || [];
  if (!allowedTargets.includes(nextStatus)) {
    throw new AppError(
      `Invalid room status transition from "${room.status}" to "${nextStatus}".`,
      400
    );
  }

  await assertNoActiveOccupancyConflict(room, nextStatus, null);
};

const createRoom = async (payload, verifiedHotelId) => {
  if (!verifiedHotelId) {
    throw new AppError('Hotel identifier (hotelId) is required to create a room.', 422, [
      { field: 'hotelId', message: 'Select a valid hotel.' },
    ]);
  }

  const hotel = await Hotel.findById(verifiedHotelId).select('_id isActive').lean();
  if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
  if (hotel.isActive === false) throw new AppError('Cannot create a room under an inactive hotel.', 400);

  await validateRoomTypeForHotel(payload.roomTypeId, verifiedHotelId);
  await assertUniqueRoomNumber(verifiedHotelId, payload.roomNumber);

  const initialStatus = payload.status || ROOM_STATUS.AVAILABLE;
  if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(initialStatus)) {
    throw new AppError(
      `A new room cannot be created directly with status "${initialStatus}".`,
      400
    );
  }

  const room = await Room.create({
    hotelId: verifiedHotelId,
    roomTypeId: payload.roomTypeId,
    roomNumber: normalizeRoomNumber(payload.roomNumber),
    floor: payload.floor ?? null,
    status: initialStatus,
    housekeepingStatus: payload.housekeepingStatus || HOUSEKEEPING_STATUS.CLEAN,
    notes: payload.notes ?? null,
    isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
  });

  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: ROOM_TYPE_SELECT },
  ]);

  return presentRoom(room);
};

const listRooms = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, ROOM_ALLOWED_SORT_FIELDS, 'roomNumber');

  const filter = buildRoomHotelFilter(actor, query.hotelId || null);

  if (query.roomTypeId) filter.roomTypeId = query.roomTypeId;
  if (query.status) filter.status = query.status;
  if (query.housekeepingStatus) filter.housekeepingStatus = query.housekeepingStatus;
  if (query.floor !== undefined && query.floor !== '') filter.floor = Number(query.floor);

  const activeFilter = parseBooleanQuery(query.isActive);
  if (activeFilter !== undefined) filter.isActive = activeFilter;

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ roomNumber: term }, { notes: term }];
  }

  const [rooms, totalCount] = await Promise.all([
    Room.find(filter)
      .populate('hotelId', 'name slug')
      .populate('roomTypeId', ROOM_TYPE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Room.countDocuments(filter),
  ]);

  return {
    rooms: rooms.map(presentRoom),
    page,
    limit,
    totalCount,
  };
};

const listAvailableRooms = async (query) => {
  if (query.checkInDate || query.checkOutDate || query.adults || query.children) {
    const { checkRoomAvailability } = require('../bookings/bookings.service');
    return checkRoomAvailability(query);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, ROOM_ALLOWED_SORT_FIELDS, 'roomNumber');

  const activeHotels = await Hotel.find({
    isActive: true,
    ...(query.hotelId ? { _id: query.hotelId } : {}),
  })
    .select('_id')
    .lean();

  const activeHotelIds = activeHotels.map((h) => h._id);
  if (activeHotelIds.length === 0) {
    return { rooms: [], page, limit, totalCount: 0 };
  }

  const filter = {
    hotelId: { $in: activeHotelIds },
    isActive: true,
    status: ROOM_STATUS.AVAILABLE,
    housekeepingStatus: HOUSEKEEPING_STATUS.CLEAN,
  };

  if (query.roomTypeId) filter.roomTypeId = query.roomTypeId;
  if (query.floor !== undefined && query.floor !== '') filter.floor = Number(query.floor);

  const [rooms, totalCount] = await Promise.all([
    Room.find(filter)
      .populate('hotelId', 'name slug')
      .populate('roomTypeId', ROOM_TYPE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Room.countDocuments(filter),
  ]);

  return {
    rooms: rooms.map(presentRoom),
    page,
    limit,
    totalCount,
  };
};

const getRoomById = async (roomId, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id)
    .populate('hotelId', 'name slug')
    .populate('roomTypeId', ROOM_TYPE_SELECT);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId._id || room.hotelId);
  return presentRoom(room);
};

const updateRoom = async (roomId, payload, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  if (payload.isActive !== undefined && ![ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(actor.role)) {
    throw new AppError('Only a Hotel Admin or Super Admin can activate or deactivate rooms.', 403);
  }

  const before = presentRoom(room);

  if (payload.roomTypeId !== undefined && String(payload.roomTypeId) !== String(room.roomTypeId)) {
    if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(room.status)) {
      throw new AppError('Cannot change room type while the room is occupied or reserved.', 409);
    }
    await validateRoomTypeForHotel(payload.roomTypeId, room.hotelId);
    room.roomTypeId = payload.roomTypeId;
  }

  if (payload.roomNumber !== undefined) {
    const normalized = normalizeRoomNumber(payload.roomNumber);
    if (normalized !== room.roomNumber) {
      await assertUniqueRoomNumber(room.hotelId, normalized, room._id);
      room.roomNumber = normalized;
    }
  }

  if (payload.status !== undefined) {
    await validateRoomStatusTransition(room, payload.status);
    room.status = payload.status;
  }

  if (payload.isActive !== undefined) {
    const nextActive = Boolean(payload.isActive);
    if (!nextActive && [ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(room.status)) {
      throw new AppError('Cannot deactivate an occupied or reserved room.', 409);
    }
    if (!nextActive) {
      await assertNoActiveOccupancyConflict(room, null, false);
    }
    room.isActive = nextActive;
  }

  if (payload.floor !== undefined) room.floor = payload.floor;
  if (payload.notes !== undefined) room.notes = payload.notes;
  if (payload.media !== undefined) {
    const normalizedMedia = normalizeManagedMediaList(payload.media);
    room.media = normalizedMedia;
    room.images = normalizedMedia.map((m) => m.url);
    room.coverImage = normalizedMedia.find((m) => m.isPrimary)?.url || normalizedMedia[0]?.url || null;
  } else {
    if (payload.coverImage !== undefined) {
      room.coverImage = normalizeCloudinaryImageUrl(payload.coverImage) || null;
    }
    if (payload.images !== undefined) {
      room.images = Array.isArray(payload.images)
        ? payload.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
        : [];
    }
  }

  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: ROOM_TYPE_SELECT },
  ]);

  const after = presentRoom(room);
  return { room: after, before, after };
};

const assignRoomType = async (roomId, roomTypeId, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(room.status)) {
    throw new AppError('Cannot reassign room type while the room is occupied or reserved.', 409);
  }
  await assertNoActiveOccupancyConflict(room, null, null);
  await validateRoomTypeForHotel(roomTypeId, room.hotelId);

  const before = { roomTypeId: String(room.roomTypeId) };
  room.roomTypeId = roomTypeId;
  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
  ]);

  const after = { roomTypeId: String(room.roomTypeId) };
  return { room: presentRoom(room), before, after };
};

const updateRoomStatus = async (roomId, nextStatus, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);
  await validateRoomStatusTransition(room, nextStatus);

  const before = { status: room.status };
  if (room.status !== nextStatus) {
    room.status = nextStatus;
    await room.save();
  }

  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
  ]);

  return {
    room: presentRoom(room),
    before,
    after: { status: room.status },
  };
};

const updateHousekeepingStatus = async (roomId, nextHousekeepingStatus, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  const isSupervisor = hasPermission(actor, PERMISSIONS.HOUSEKEEPING_SUPERVISE);
  if (!isSupervisor && [HOUSEKEEPING_STATUS.CLEAN, HOUSEKEEPING_STATUS.OUT_OF_SERVICE].includes(nextHousekeepingStatus)) {
    throw new AppError(
      'Only an authorized supervisor can mark a room clean or out of service.',
      403
    );
  }

  if (nextHousekeepingStatus === HOUSEKEEPING_STATUS.CLEAN) {
    const HousekeepingTask = mongoose.models.HousekeepingTask;
    if (HousekeepingTask) {
      const unverifiedTask = await HousekeepingTask.exists({
        roomId: room._id,
        status: { $in: ['pending', 'inProgress', 'completed'] },
      });
      if (unverifiedTask) {
        throw new AppError(
          'Room cannot be marked clean while open or unverified housekeeping tasks exist. Verify the tasks first.',
          409
        );
      }
    }
  }

  const before = { housekeepingStatus: room.housekeepingStatus };
  if (room.housekeepingStatus !== nextHousekeepingStatus) {
    room.housekeepingStatus = nextHousekeepingStatus;
    await room.save();
  }

  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
  ]);

  return {
    room: presentRoom(room),
    before,
    after: { housekeepingStatus: room.housekeepingStatus },
  };
};

const setRoomActive = async (roomId, isActive, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  const nextActive = Boolean(isActive);
  if (!nextActive) {
    if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(room.status)) {
      throw new AppError('Cannot deactivate an occupied or reserved room.', 409);
    }
    await assertNoActiveOccupancyConflict(room, null, false);
  } else {
    const [hotel, roomType] = await Promise.all([
      Hotel.findById(room.hotelId).select('isActive').lean(),
      RoomType.findById(room.roomTypeId).select('isActive').lean(),
    ]);
    if (!hotel || hotel.isActive === false) {
      throw new AppError('Cannot activate a room belonging to an inactive hotel.', 400);
    }
    if (!roomType || roomType.isActive === false) {
      throw new AppError('Cannot activate a room whose room type is inactive.', 400);
    }
  }

  const before = { isActive: room.isActive };
  room.isActive = nextActive;
  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
  ]);

  return {
    room: presentRoom(room),
    before,
    after: { isActive: room.isActive },
  };
};

const uploadRoomMedia = async (roomId, files, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);
  assertActorHotelAccess(actor, room.hotelId);
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('No room images were provided.', 422);
  }

  const existing = normalizeManagedMediaList(room.media || []);
  const uploadedItems = [];
  for (const file of files) {
    const uploaded = await uploadImageFile(file, {
      folder: `rooms/${room.hotelId}/unit-${id}`,
    });
    uploadedItems.push({
      mediaId: null,
      url: uploaded.url,
      publicId: uploaded.publicId,
      alt: `Room ${room.roomNumber} photograph`,
      caption: '',
      isPrimary: existing.length === 0 && uploadedItems.length === 0,
      order: existing.length + uploadedItems.length,
    });
  }

  room.media = normalizeManagedMediaList([...existing, ...uploadedItems]);
  room.images = room.media.map((item) => item.url);
  room.coverImage = room.media.find((item) => item.isPrimary)?.url || room.media[0]?.url || null;
  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: ROOM_TYPE_SELECT },
  ]);
  return presentRoom(room);
};

const replaceRoomMedia = async (roomId, targetPublicId, file, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);
  assertActorHotelAccess(actor, room.hotelId);
  if (!file) throw new AppError('Replacement image file is required.', 422);

  const decodedPublicId = decodeURIComponent(String(targetPublicId || '')).replace(/^public-id-/, '');
  const currentMedia = normalizeManagedMediaList(room.media || []);
  const targetIndex = currentMedia.findIndex((item) => item.publicId === decodedPublicId);
  if (targetIndex === -1) {
    throw new AppError('The selected room image was not found.', 404);
  }

  const uploaded = await uploadImageFile(file, {
    folder: `rooms/${room.hotelId}/unit-${id}`,
  });

  const existingItem = currentMedia[targetIndex];
  const nextMedia = [...currentMedia];
  nextMedia[targetIndex] = {
    mediaId: null,
    url: uploaded.url,
    publicId: uploaded.publicId,
    alt: existingItem.alt || `Room ${room.roomNumber} photograph`,
    caption: existingItem.caption || '',
    isPrimary: Boolean(existingItem.isPrimary),
    order: existingItem.order ?? targetIndex,
  };

  room.media = normalizeManagedMediaList(nextMedia);
  room.images = room.media.map((item) => item.url);
  room.coverImage = room.media.find((item) => item.isPrimary)?.url || room.media[0]?.url || null;
  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: ROOM_TYPE_SELECT },
  ]);

  if (decodedPublicId && decodedPublicId !== uploaded.publicId) {
    await deleteStoredImage({ provider: 'cloudinary', publicId: decodedPublicId }).catch(() => {});
  }
  return presentRoom(room);
};

const removeRoomMedia = async (roomId, publicId, actor) => {
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id);
  if (!room) throw new AppError('Room not found.', 404);
  assertActorHotelAccess(actor, room.hotelId);

  const decodedPublicId = decodeURIComponent(String(publicId || '')).replace(/^public-id-/, '');
  const removed = (room.media || []).find((item) => item.publicId === decodedPublicId);
  if (!removed) throw new AppError('The selected room image was not found.', 404);

  room.media = normalizeManagedMediaList(
    (room.media || []).filter((item) => item.publicId !== decodedPublicId)
  );
  room.images = room.media.map((item) => item.url);
  room.coverImage = room.media.find((item) => item.isPrimary)?.url || room.media[0]?.url || null;
  await room.save();
  await room.populate([
    { path: 'hotelId', select: 'name slug' },
    { path: 'roomTypeId', select: ROOM_TYPE_SELECT },
  ]);
  await deleteStoredImage({ provider: 'cloudinary', publicId: decodedPublicId }).catch(() => {});
  return presentRoom(room);
};

module.exports = {
  ALLOWED_ROOM_STATUS_TRANSITIONS,
  presentRoom,
  createRoom,
  listRooms,
  listAvailableRooms,
  getRoomById,
  updateRoom,
  uploadRoomMedia,
  replaceRoomMedia,
  removeRoomMedia,
  assignRoomType,
  updateRoomStatus,
  updateHousekeepingStatus,
  setRoomActive,
};
