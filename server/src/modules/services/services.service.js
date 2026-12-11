'use strict';

const Service = require('./services.model');
const Hotel = require('../hotels/hotels.model');
const AppError = require('../../utils/AppError');
const { ROLES, PERMISSIONS, SERVICE_CATEGORY, hasPermission } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');
const { roundCurrency } = require('../../utils/transaction');
const { normalizeManagedMediaList } = require('../../utils/mediaSchema');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');

const canWriteServices = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.SERVICE_WRITE));
const canReadServices = (actor) =>
  !actor || actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.SERVICE_READ);
const SERVICE_ALLOWED_SORT_FIELDS = ['name', 'category', 'price', 'displayOrder', 'isActive', 'createdAt', 'updatedAt'];

const CATEGORY_ALIASES = Object.freeze({
  room_service: SERVICE_CATEGORY.ROOM_SERVICE,
  roomservice: SERVICE_CATEGORY.ROOM_SERVICE,
  laundry: SERVICE_CATEGORY.LAUNDRY,
  restaurant: SERVICE_CATEGORY.RESTAURANT,
  dining: SERVICE_CATEGORY.DINING,
  spa: SERVICE_CATEGORY.SPA,
  airport_transfer: SERVICE_CATEGORY.TRANSPORT,
  airporttransfer: SERVICE_CATEGORY.TRANSPORT,
  transport: SERVICE_CATEGORY.TRANSPORT,
  activity: SERVICE_CATEGORY.ACTIVITY,
  other: SERVICE_CATEGORY.OTHER,
});

const normalizeServiceCategory = (value) => {
  if (!value) return null;
  const raw = String(value).trim();
  if (Object.values(SERVICE_CATEGORY).includes(raw)) return raw;
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  return CATEGORY_ALIASES[key] || CATEGORY_ALIASES[key.replace(/_/g, '')] || null;
};

const presentService = (service) => {
  const obj = typeof service.toJSON === 'function' ? service.toJSON() : { ...service };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const media =
    normalizeManagedMediaList(
      obj.media ? [obj.media] : obj.image ? [obj.image] : []
    )[0] || null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef
      ? {
          hotel: {
            id: String(hotelRef._id),
            name: hotelRef.name,
            slug: hotelRef.slug,
            currency: hotelRef.currency,
          },
        }
      : {}),
    name: obj.name,
    description: obj.description || '',
    subtitle: obj.subtitle || '',
    location: obj.location || '',
    category: obj.category,
    price: roundCurrency(obj.price),
    currency: obj.currency || hotelRef?.currency || 'USD',
    unit: obj.unit || 'per request',
    image: media?.url || null,
    media,
    showOnPublicWebsite: obj.showOnPublicWebsite !== false,
    displayOrder: Number(obj.displayOrder || 0),
    isAvailable: obj.isAvailable !== false,
    requiresActiveStay: obj.requiresActiveStay !== false,
    eligibleForServiceCharge: obj.eligibleForServiceCharge !== false,
    isTaxable: obj.isTaxable !== false,
    availabilityHours: obj.availabilityHours ?? null,
    isActive: obj.isActive !== false,
    createdBy: obj.createdBy ? String(obj.createdBy) : null,
    updatedBy: obj.updatedBy ? String(obj.updatedBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const buildServiceHotelFilter = (actor, requestedHotelId = null) => {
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

const assertUniqueServiceName = async (hotelId, name, excludeId = null) => {
  const normalizedName = String(name || '').trim().toLowerCase();
  const exists = await Service.exists({
    hotelId,
    normalizedName,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });
  if (exists) {
    throw new AppError('A service with this name already exists in this hotel.', 409, [
      { field: 'name', message: 'Service name must be unique within the hotel.' },
    ]);
  }
};

const createService = async (payload, actor, verifiedHotelId = null) => {
  if (!canWriteServices(actor)) {
    throw new AppError('Only authorized staff or admins can create hotel services.', 403);
  }

  const targetHotelId = verifiedHotelId || payload.hotelId;
  if (!targetHotelId) {
    throw new AppError('Hotel identifier (hotelId) is required.', 422);
  }
  assertObjectId(targetHotelId, 'hotel');
  assertActorHotelAccess(actor, targetHotelId);

  const hotel = await Hotel.findById(targetHotelId).select('_id currency isActive').lean();
  if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
  if (hotel.isActive === false) {
    throw new AppError('Cannot create a service for an inactive hotel.', 400);
  }

  const category = normalizeServiceCategory(payload.category || SERVICE_CATEGORY.OTHER);
  if (!category) {
    throw new AppError('Invalid service category.', 422);
  }

  await assertUniqueServiceName(targetHotelId, payload.name);

  const service = await Service.create({
    hotelId: targetHotelId,
    name: String(payload.name).trim(),
    normalizedName: String(payload.name).trim().toLowerCase(),
    description: payload.description || '',
    subtitle: payload.subtitle || '',
    location: payload.location || '',
    category,
    price: roundCurrency(payload.price),
    currency: hotel.currency || 'USD',
    unit: payload.unit || 'per request',
    image: normalizeCloudinaryImageUrl(payload.media?.url || payload.image) || null,
    media: normalizeManagedMediaList(payload.media ? [payload.media] : [payload.image])[0] || null,
    showOnPublicWebsite:
      payload.showOnPublicWebsite !== undefined ? Boolean(payload.showOnPublicWebsite) : true,
    displayOrder: Number(payload.displayOrder || 0),
    isAvailable: payload.isAvailable !== undefined ? Boolean(payload.isAvailable) : true,
    requiresActiveStay:
      payload.requiresActiveStay !== undefined ? Boolean(payload.requiresActiveStay) : true,
    eligibleForServiceCharge:
      payload.eligibleForServiceCharge !== undefined
        ? Boolean(payload.eligibleForServiceCharge)
        : true,
    isTaxable: payload.isTaxable !== undefined ? Boolean(payload.isTaxable) : true,
    availabilityHours: payload.availabilityHours ?? null,
    isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
    createdBy: actor.id,
    updatedBy: actor.id,
  });

  await service.populate('hotelId', 'name slug currency');
  return presentService(service);
};

const listServices = async (query, actor = null) => {
  if (!canReadServices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access hotel service management.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, SERVICE_ALLOWED_SORT_FIELDS, 'name');
  const conditions = [];

  const isGuestOrPublic = !actor || actor.role === ROLES.GUEST;
  if (isGuestOrPublic) {
    const activeHotels = await Hotel.find({
      isActive: true,
      ...(query.hotelId ? { _id: assertObjectId(query.hotelId, 'hotel') } : {}),
    })
      .select('_id')
      .lean();
    const activeIds = activeHotels.map((h) => h._id);
    if (activeIds.length === 0) {
      return { services: [], page, limit, totalCount: 0 };
    }
    conditions.push({ hotelId: { $in: activeIds }, isActive: true });
    if (!actor) {
      conditions.push({ showOnPublicWebsite: { $ne: false } });
    }
    const availFilter = parseBooleanQuery(query.isAvailable);
    conditions.push({ isAvailable: availFilter !== undefined ? availFilter : true });
  } else {
    conditions.push(buildServiceHotelFilter(actor, query.hotelId || null));
    const activeFilter = parseBooleanQuery(query.isActive);
    if (activeFilter !== undefined) conditions.push({ isActive: activeFilter });
    const availFilter = parseBooleanQuery(query.isAvailable);
    if (availFilter !== undefined) conditions.push({ isAvailable: availFilter });
  }

  if (query.category) {
    const cat = normalizeServiceCategory(query.category);
    conditions.push({ category: cat || query.category });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [{ name: term }, { description: term }, { unit: term }],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [services, totalCount] = await Promise.all([
    Service.find(filter)
      .populate('hotelId', 'name slug currency')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Service.countDocuments(filter),
  ]);

  return {
    services: services.map(presentService),
    page,
    limit,
    totalCount,
  };
};

const getServiceById = async (serviceId, actor) => {
  if (!canReadServices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access hotel service records.', 403);
  }

  const id = assertObjectId(serviceId, 'service');
  const service = await Service.findById(id).populate('hotelId', 'name slug currency isActive');
  if (!service) throw new AppError('Service not found.', 404);

  if (actor.role === ROLES.GUEST) {
    if (service.isActive === false || service.hotelId?.isActive === false) {
      throw new AppError('Service is not available.', 404);
    }
  } else {
    assertActorHotelAccess(actor, service.hotelId._id || service.hotelId);
  }

  return presentService(service);
};

const updateService = async (serviceId, payload, actor) => {
  if (!canWriteServices(actor)) {
    throw new AppError('Only authorized staff or admins can update hotel services.', 403);
  }

  const id = assertObjectId(serviceId, 'service');
  const service = await Service.findById(id);
  if (!service) throw new AppError('Service not found.', 404);

  assertActorHotelAccess(actor, service.hotelId);
  const before = presentService(service);

  if (payload.name !== undefined) {
    const cleanName = String(payload.name).trim();
    if (cleanName.toLowerCase() !== service.normalizedName) {
      await assertUniqueServiceName(service.hotelId, cleanName, service._id);
    }
    service.name = cleanName;
    service.normalizedName = cleanName.toLowerCase();
  }

  if (payload.category !== undefined) {
    const category = normalizeServiceCategory(payload.category);
    if (!category) throw new AppError('Invalid service category.', 422);
    service.category = category;
  }

  if (payload.description !== undefined) service.description = payload.description;
  if (payload.subtitle !== undefined) service.subtitle = payload.subtitle;
  if (payload.location !== undefined) service.location = payload.location;
  if (payload.price !== undefined) service.price = roundCurrency(payload.price);
  if (payload.unit !== undefined) service.unit = payload.unit;
  if (payload.media !== undefined) {
    service.media =
      normalizeManagedMediaList(payload.media ? [payload.media] : [])[0] || null;
    service.image = service.media?.url || null;
  } else if (payload.image !== undefined) {
    service.image = normalizeCloudinaryImageUrl(payload.image) || null;
  }
  if (payload.showOnPublicWebsite !== undefined) {
    service.showOnPublicWebsite = Boolean(payload.showOnPublicWebsite);
  }
  if (payload.displayOrder !== undefined) {
    service.displayOrder = Number(payload.displayOrder || 0);
  }
  if (payload.isAvailable !== undefined) service.isAvailable = Boolean(payload.isAvailable);
  if (payload.requiresActiveStay !== undefined) {
    service.requiresActiveStay = Boolean(payload.requiresActiveStay);
  }
  if (payload.eligibleForServiceCharge !== undefined) {
    service.eligibleForServiceCharge = Boolean(payload.eligibleForServiceCharge);
  }
  if (payload.isTaxable !== undefined) {
    service.isTaxable = Boolean(payload.isTaxable);
  }
  if (payload.availabilityHours !== undefined) service.availabilityHours = payload.availabilityHours;
  if (payload.isActive !== undefined) service.isActive = Boolean(payload.isActive);
  service.updatedBy = actor.id;

  await service.save();
  await service.populate('hotelId', 'name slug currency');
  const after = presentService(service);

  return { service: after, before, after };
};

const setServiceActive = async (serviceId, isActive, actor) => {
  if (!canWriteServices(actor)) {
    throw new AppError('Only authorized staff or admins can activate or deactivate services.', 403);
  }

  const id = assertObjectId(serviceId, 'service');
  const service = await Service.findById(id);
  if (!service) throw new AppError('Service not found.', 404);

  assertActorHotelAccess(actor, service.hotelId);

  const before = { isActive: service.isActive };
  service.isActive = Boolean(isActive);
  service.updatedBy = actor.id;
  await service.save();
  await service.populate('hotelId', 'name slug currency');

  return {
    service: presentService(service),
    before,
    after: { isActive: service.isActive },
  };
};

module.exports = {
  normalizeServiceCategory,
  presentService,
  createService,
  listServices,
  getServiceById,
  updateService,
  setServiceActive,
};
