'use strict';

const RoomType = require('./roomTypes.model');
const Hotel = require('../hotels/hotels.model');
const Room = require('../rooms/rooms.model');
const AppError = require('../../utils/AppError');
const { ROLES, ROOM_STATUS } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');
const { normalizeManagedMediaList } = require('../../utils/mediaSchema');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');
const { uploadImageFile, deleteStoredImage } = require('../../utils/mediaStorage');

const ROOM_TYPE_ALLOWED_SORT_FIELDS = ['name', 'basePrice', 'maxOccupancy', 'size', 'displayOrder', 'createdAt', 'updatedAt'];

const ROOM_TYPE_EDITABLE_FIELDS = [
  'name',
  'slug',
  'category',
  'tagline',
  'description',
  'maxOccupancy',
  'basePrice',
  'coverImage',
  'images',
  'media',
  'amenities',
  'size',
  'bedConfiguration',
  'view',
  'floorRange',
  'isFeatured',
  'displayOrder',
  'seo',
];

const presentRoomType = (roomType) => {
  const obj = typeof roomType.toJSON === 'function' ? roomType.toJSON() : { ...roomType };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const media =
    Array.isArray(obj.media) && obj.media.length > 0
      ? normalizeManagedMediaList(obj.media)
      : normalizeManagedMediaList(
          (obj.images || []).map((url, idx) => ({
            url,
            isPrimary: obj.coverImage ? url === obj.coverImage : idx === 0,
            order: idx,
          }))
        );
  const primaryMedia = media.find((m) => m.isPrimary) || media[0] || null;
  const coverImage = normalizeCloudinaryImageUrl(obj.coverImage) || primaryMedia?.url || null;
  const images =
    Array.isArray(obj.images) && obj.images.length > 0
      ? obj.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
      : media.map((m) => m.url);

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id || hotelRef.id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    name: obj.name,
    slug: obj.slug || RoomType.slugify(obj.name || ''),
    category: obj.category || 'Suite & Room',
    tagline: obj.tagline || '',
    description: obj.description || '',
    maxOccupancy: obj.maxOccupancy,
    basePrice: obj.basePrice,
    coverImage,
    images,
    media,
    amenities: obj.amenities || [],
    size: obj.size ?? null,
    bedConfiguration: obj.bedConfiguration ?? null,
    view: obj.view || '',
    floorRange: obj.floorRange || '',
    isFeatured: Boolean(obj.isFeatured),
    displayOrder: Number(obj.displayOrder || 0),
    seo: {
      title: obj.seo?.title || '',
      description: obj.seo?.description || '',
      ogImage: normalizeCloudinaryImageUrl(obj.seo?.ogImage),
    },
    isActive: obj.isActive !== false,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const buildRoomTypeHotelFilter = (actor, requestedHotelId = null) => {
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

const assertUniqueRoomTypeName = async (hotelId, name, excludeId = null) => {
  const escaped = escapeRegex(String(name).trim());
  const duplicate = await RoomType.exists({
    hotelId,
    name: new RegExp(`^${escaped}$`, 'i'),
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });

  if (duplicate) {
    throw new AppError('A room type with that name already exists in this hotel.', 409, [
      { field: 'name', message: 'Room type name must be unique within the hotel.' },
    ]);
  }
};

const createRoomType = async (payload, verifiedHotelId) => {
  if (!verifiedHotelId) {
    throw new AppError('Hotel identifier (hotelId) is required to create a room type.', 422, [
      { field: 'hotelId', message: 'Select a valid hotel.' },
    ]);
  }

  const hotel = await Hotel.findById(verifiedHotelId).select('_id isActive').lean();
  if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
  if (hotel.isActive === false) throw new AppError('Cannot create a room type for an inactive hotel.', 400);

  await assertUniqueRoomTypeName(verifiedHotelId, payload.name);

  const roomType = await RoomType.create({
    hotelId: verifiedHotelId,
    name: payload.name,
    ...(payload.slug ? { slug: RoomType.slugify(payload.slug) } : {}),
    category: payload.category ?? 'Suite & Room',
    tagline: payload.tagline ?? '',
    description: payload.description ?? '',
    maxOccupancy: Number(payload.maxOccupancy),
    basePrice: Number(payload.basePrice),
    coverImage: normalizeCloudinaryImageUrl(payload.coverImage) || null,
    images: Array.isArray(payload.images)
      ? payload.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
      : [],
    media: Array.isArray(payload.media) ? normalizeManagedMediaList(payload.media) : [],
    amenities: Array.isArray(payload.amenities) ? payload.amenities : [],
    size: payload.size ?? null,
    bedConfiguration: payload.bedConfiguration ?? null,
    view: payload.view ?? '',
    floorRange: payload.floorRange ?? '',
    isFeatured: payload.isFeatured !== undefined ? Boolean(payload.isFeatured) : false,
    displayOrder: Number(payload.displayOrder || 0),
    seo: {
      ...(payload.seo || {}),
      ogImage: normalizeCloudinaryImageUrl(payload.seo?.ogImage),
    },
    isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
  });

  return presentRoomType(roomType);
};

const buildRoomTypeQueryFilters = (query = {}) => {
  const filter = {};

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.basePrice = {};
    if (query.minPrice !== undefined) filter.basePrice.$gte = Number(query.minPrice);
    if (query.maxPrice !== undefined) filter.basePrice.$lte = Number(query.maxPrice);
  }

  if (query.minOccupancy !== undefined) {
    filter.maxOccupancy = { $gte: Number(query.minOccupancy) };
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ name: term }, { description: term }, { bedConfiguration: term }, { amenities: term }];
  }

  return filter;
};

const listRoomTypes = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, ROOM_TYPE_ALLOWED_SORT_FIELDS, 'basePrice');

  const scopeFilter = buildRoomTypeHotelFilter(actor, query.hotelId || null);
  const filter = {
    ...scopeFilter,
    ...buildRoomTypeQueryFilters(query),
  };

  const activeFilter = parseBooleanQuery(query.isActive);
  if (activeFilter !== undefined) filter.isActive = activeFilter;

  const [roomTypes, totalCount] = await Promise.all([
    RoomType.find(filter).populate('hotelId', 'name slug').sort(sort).skip(skip).limit(limit),
    RoomType.countDocuments(filter),
  ]);

  return {
    roomTypes: roomTypes.map(presentRoomType),
    page,
    limit,
    totalCount,
  };
};

const listPublicRoomTypes = async (query) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, ROOM_TYPE_ALLOWED_SORT_FIELDS, 'basePrice');

  const activeHotels = await Hotel.find({
    isActive: true,
    ...(query.hotelId ? { _id: query.hotelId } : {}),
  })
    .select('_id')
    .lean();

  const activeHotelIds = activeHotels.map((h) => h._id);
  if (activeHotelIds.length === 0) {
    return { roomTypes: [], page, limit, totalCount: 0 };
  }

  const filter = {
    hotelId: { $in: activeHotelIds },
    isActive: true,
    ...buildRoomTypeQueryFilters(query),
  };

  const [roomTypes, totalCount] = await Promise.all([
    RoomType.find(filter).populate('hotelId', 'name slug').sort(sort).skip(skip).limit(limit),
    RoomType.countDocuments(filter),
  ]);

  return {
    roomTypes: roomTypes.map(presentRoomType),
    page,
    limit,
    totalCount,
  };
};

const getRoomTypeById = async (roomTypeId, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id).populate('hotelId', 'name slug');
  if (!roomType) throw new AppError('Room type not found.', 404);

  assertActorHotelAccess(actor, roomType.hotelId._id || roomType.hotelId);
  return presentRoomType(roomType);
};

const updateRoomType = async (roomTypeId, payload, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new AppError('Room type not found.', 404);

  assertActorHotelAccess(actor, roomType.hotelId);

  if (payload.isActive !== undefined && ![ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(actor.role)) {
    throw new AppError('Only a Hotel Admin or Super Admin can activate or deactivate room types.', 403);
  }

  if (payload.name !== undefined) {
    await assertUniqueRoomTypeName(roomType.hotelId, payload.name, roomType._id);
  }

  const before = presentRoomType(roomType);

  for (const field of ROOM_TYPE_EDITABLE_FIELDS) {
    if (payload[field] !== undefined) {
      if (field === 'maxOccupancy' || field === 'basePrice') {
        roomType[field] = Number(payload[field]);
      } else if (field === 'slug') {
        roomType.slug = RoomType.slugify(payload.slug);
      } else if (field === 'media') {
        const normalizedMedia = normalizeManagedMediaList(payload.media);
        roomType.media = normalizedMedia;
        if (normalizedMedia.length === 0) {
          roomType.coverImage = null;
          roomType.images = [];
        } else {
          const primary = normalizedMedia.find((m) => m.isPrimary) || normalizedMedia[0];
          roomType.coverImage = primary?.url || null;
          roomType.images = normalizedMedia.map((m) => m.url);
        }
      } else if (field === 'seo') {
        roomType.seo = {
          title: payload.seo?.title ?? roomType.seo?.title ?? '',
          description: payload.seo?.description ?? roomType.seo?.description ?? '',
          ogImage:
            payload.seo?.ogImage !== undefined
              ? normalizeCloudinaryImageUrl(payload.seo.ogImage)
              : roomType.seo?.ogImage ?? '',
        };
      } else if (field === 'coverImage') {
        roomType.coverImage = normalizeCloudinaryImageUrl(payload.coverImage) || null;
      } else if (field === 'images') {
        roomType.images = Array.isArray(payload.images)
          ? payload.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
          : [];
      } else if (field === 'isFeatured') {
        roomType.isFeatured = Boolean(payload.isFeatured);
      } else if (field === 'displayOrder') {
        roomType.displayOrder = Number(payload.displayOrder || 0);
      } else {
        roomType[field] = payload[field];
      }
    }
  }

  if (payload.isActive !== undefined) {
    if (payload.isActive === false) {
      const busyRoom = await Room.exists({
        roomTypeId: roomType._id,
        isActive: true,
        status: { $in: [ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED] },
      });
      if (busyRoom) {
        throw new AppError(
          'Cannot deactivate this room type while rooms of this type are occupied or reserved.',
          409
        );
      }
    }
    roomType.isActive = Boolean(payload.isActive);
  }

  await roomType.save();
  const after = presentRoomType(roomType);
  return { roomType: after, before, after };
};

const uploadRoomTypeMedia = async (roomTypeId, files, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new AppError('Room type not found.', 404);
  assertActorHotelAccess(actor, roomType.hotelId);
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('No room images were provided.', 422);
  }

  const existing = normalizeManagedMediaList(roomType.media || []);
  const uploadedItems = [];
  for (const file of files) {
    const uploaded = await uploadImageFile(file, {
      folder: `rooms/${roomType.slug || roomType.hotelId}/${roomTypeId}`,
    });
    uploadedItems.push({
      mediaId: null,
      url: uploaded.url,
      publicId: uploaded.publicId,
      alt: `${roomType.name} room photograph`,
      caption: '',
      isPrimary: existing.length === 0 && uploadedItems.length === 0,
      order: existing.length + uploadedItems.length,
    });
  }

  roomType.media = normalizeManagedMediaList([...existing, ...uploadedItems]);
  roomType.images = roomType.media.map((item) => item.url);
  roomType.coverImage = roomType.media.find((item) => item.isPrimary)?.url || roomType.media[0]?.url || null;
  await roomType.save();
  return presentRoomType(roomType);
};

const replaceRoomTypeMedia = async (roomTypeId, targetPublicId, file, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new AppError('Room type not found.', 404);
  assertActorHotelAccess(actor, roomType.hotelId);
  if (!file) throw new AppError('Replacement image file is required.', 422);

  const decodedPublicId = decodeURIComponent(String(targetPublicId || '')).replace(/^public-id-/, '');
  const currentMedia = normalizeManagedMediaList(roomType.media || []);
  const targetIndex = currentMedia.findIndex((item) => item.publicId === decodedPublicId);
  if (targetIndex === -1) {
    throw new AppError('The selected room image was not found.', 404);
  }

  const uploaded = await uploadImageFile(file, {
    folder: `rooms/${roomType.slug || roomType.hotelId}/${roomTypeId}`,
  });

  const existingItem = currentMedia[targetIndex];
  const nextMedia = [...currentMedia];
  nextMedia[targetIndex] = {
    mediaId: null,
    url: uploaded.url,
    publicId: uploaded.publicId,
    alt: existingItem.alt || `${roomType.name} room photograph`,
    caption: existingItem.caption || '',
    isPrimary: Boolean(existingItem.isPrimary),
    order: existingItem.order ?? targetIndex,
  };

  roomType.media = normalizeManagedMediaList(nextMedia);
  roomType.images = roomType.media.map((item) => item.url);
  roomType.coverImage = roomType.media.find((item) => item.isPrimary)?.url || roomType.media[0]?.url || null;
  await roomType.save();
  if (decodedPublicId && decodedPublicId !== uploaded.publicId) {
    await deleteStoredImage({ provider: 'cloudinary', publicId: decodedPublicId }).catch(() => {});
  }
  return presentRoomType(roomType);
};

const removeRoomTypeMedia = async (roomTypeId, publicId, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new AppError('Room type not found.', 404);
  assertActorHotelAccess(actor, roomType.hotelId);
  const decodedPublicId = decodeURIComponent(String(publicId || '')).replace(/^public-id-/, '');
  const removed = (roomType.media || []).find((item) => item.publicId === decodedPublicId);
  if (!removed) throw new AppError('The selected room image was not found.', 404);

  roomType.media = normalizeManagedMediaList(
    (roomType.media || []).filter((item) => item.publicId !== decodedPublicId)
  );
  roomType.images = roomType.media.map((item) => item.url);
  roomType.coverImage = roomType.media.find((item) => item.isPrimary)?.url || roomType.media[0]?.url || null;
  await roomType.save();
  await deleteStoredImage({ provider: 'cloudinary', publicId: decodedPublicId }).catch(() => {});
  return presentRoomType(roomType);
};

const setRoomTypeStatus = async (roomTypeId, isActive, actor) => {
  const id = assertObjectId(roomTypeId, 'room type');
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new AppError('Room type not found.', 404);

  assertActorHotelAccess(actor, roomType.hotelId);

  const nextActive = Boolean(isActive);
  if (!nextActive) {
    const busyRoom = await Room.exists({
      roomTypeId: roomType._id,
      isActive: true,
      status: { $in: [ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED] },
    });
    if (busyRoom) {
      throw new AppError(
        'Cannot deactivate this room type while rooms of this type are occupied or reserved.',
        409
      );
    }
  } else {
    const hotel = await Hotel.findById(roomType.hotelId).select('isActive').lean();
    if (!hotel || hotel.isActive === false) {
      throw new AppError('Cannot activate a room type for an inactive hotel.', 400);
    }
  }

  const before = { isActive: roomType.isActive };
  roomType.isActive = nextActive;
  await roomType.save();

  return {
    roomType: presentRoomType(roomType),
    before,
    after: { isActive: roomType.isActive },
  };
};

module.exports = {
  presentRoomType,
  createRoomType,
  listRoomTypes,
  listPublicRoomTypes,
  getRoomTypeById,
  updateRoomType,
  uploadRoomTypeMedia,
  replaceRoomTypeMedia,
  removeRoomTypeMedia,
  setRoomTypeStatus,
};
