'use strict';

const mongoose = require('mongoose');
const Hotel = require('./hotels.model');
const AppError = require('../../utils/AppError');
const { ROLES } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { escapeRegex, parseBooleanQuery, assertObjectId, assertActorHotelAccess } = require('../../utils/queryHelpers');
const { normalizeManagedMediaList } = require('../../utils/mediaSchema');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');
const { uploadImageFile, deleteStoredImage } = require('../../utils/mediaStorage');

const HOTEL_ALLOWED_SORT_FIELDS = ['name', 'starRating', 'displayOrder', 'isFeatured', 'createdAt', 'updatedAt'];

const HOTEL_EDITABLE_FIELDS = [
  'name',
  'description',
  'tagline',
  'propertyType',
  'region',
  'editorialStory',
  'highlights',
  'policies',
  'phone',
  'email',
  'website',
  'starRating',
  'coverImage',
  'images',
  'media',
  'amenities',
  'isFeatured',
  'displayOrder',
  'seo',
  'checkInTime',
  'checkOutTime',
  'currency',
  'taxRate',
];

const HOTEL_SETTINGS_FIELDS = ['checkInTime', 'checkOutTime', 'currency', 'taxRate', 'phone', 'email', 'website'];

const presentHotel = (hotel) => {
  const obj = typeof hotel.toJSON === 'function' ? hotel.toJSON() : { ...hotel };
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
    name: obj.name,
    slug: obj.slug,
    description: obj.description || '',
    tagline: obj.tagline || '',
    propertyType: obj.propertyType || '',
    region: obj.region || '',
    editorialStory: obj.editorialStory || '',
    highlights: Array.isArray(obj.highlights) ? obj.highlights : [],
    policies: {
      cancellation: obj.policies?.cancellation || '',
      children: obj.policies?.children || '',
      pets: obj.policies?.pets || '',
    },
    address: obj.address || {},
    phone: obj.phone,
    email: obj.email,
    website: obj.website || null,
    starRating: obj.starRating,
    coverImage,
    images,
    media,
    amenities: obj.amenities || [],
    isFeatured: Boolean(obj.isFeatured),
    displayOrder: Number(obj.displayOrder || 0),
    seo: {
      title: obj.seo?.title || '',
      description: obj.seo?.description || '',
      ogImage: normalizeCloudinaryImageUrl(obj.seo?.ogImage),
    },
    checkInTime: obj.checkInTime,
    checkOutTime: obj.checkOutTime,
    currency: obj.currency,
    taxRate: obj.taxRate,
    isActive: obj.isActive !== false,
    createdBy: obj.createdBy ? String(obj.createdBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const presentPublicHotel = (hotel) => {
  const full = presentHotel(hotel);
  return {
    id: full.id,
    _id: full._id,
    name: full.name,
    slug: full.slug,
    description: full.description,
    tagline: full.tagline,
    propertyType: full.propertyType,
    region: full.region,
    editorialStory: full.editorialStory,
    highlights: full.highlights,
    policies: full.policies,
    address: full.address,
    phone: full.phone,
    email: full.email,
    website: full.website,
    starRating: full.starRating,
    coverImage: full.coverImage,
    images: full.images,
    media: full.media,
    amenities: full.amenities,
    isFeatured: full.isFeatured,
    displayOrder: full.displayOrder,
    seo: full.seo,
    checkInTime: full.checkInTime,
    checkOutTime: full.checkOutTime,
    currency: full.currency,
  };
};

const resolveUniqueSlug = async ({ requestedSlug, name, excludeId = null }) => {
  if (requestedSlug) {
    const normalized = Hotel.slugify(requestedSlug);
    if (!normalized) {
      throw new AppError('Invalid hotel slug.', 422);
    }
    const existing = await Hotel.findOne({
      slug: normalized,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
      .select('_id')
      .lean();
    if (existing) {
      throw new AppError('A hotel with that slug already exists.', 409, [
        { field: 'slug', message: 'This hotel slug is already in use.' },
      ]);
    }
    return normalized;
  }

  const base = Hotel.slugify(name);
  if (!base) {
    throw new AppError('A URL slug could not be generated from the hotel name.', 422);
  }

  let candidate = base;
  let counter = 2;
  while (
    await Hotel.exists({
      slug: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
  ) {
    candidate = `${base.slice(0, 82)}-${counter}`;
    counter += 1;
  }
  return candidate;
};

const mergeAddress = (existing = {}, incoming = {}) => ({
  street: incoming.street !== undefined ? incoming.street : existing.street || '',
  city: incoming.city !== undefined ? incoming.city : existing.city || '',
  state: incoming.state !== undefined ? incoming.state : existing.state || '',
  country: incoming.country !== undefined ? incoming.country : existing.country || '',
  postalCode: incoming.postalCode !== undefined ? incoming.postalCode : existing.postalCode || '',
});

const buildHotelListFilter = (query = {}, actor = null, { publicOnly = false } = {}) => {
  const filter = {};

  if (publicOnly) {
    filter.isActive = true;
  } else if (actor && actor.role !== ROLES.SUPER_ADMIN) {
    const allowedIds = (actor.hotelIds || []).map((id) => String(id));
    filter._id = { $in: allowedIds };
  }

  if (!publicOnly) {
    const activeFilter = parseBooleanQuery(query.isActive);
    if (activeFilter !== undefined) filter.isActive = activeFilter;
  }

  if (query.city) {
    filter['address.city'] = new RegExp(escapeRegex(String(query.city).trim()), 'i');
  }
  if (query.country) {
    filter['address.country'] = new RegExp(escapeRegex(String(query.country).trim()), 'i');
  }
  if (query.currency) {
    filter.currency = String(query.currency).trim().toUpperCase();
  }
  if (query.starRating) {
    filter.starRating = Number(query.starRating);
  } else if (query.minStarRating) {
    filter.starRating = { $gte: Number(query.minStarRating) };
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [
      { name: term },
      { slug: term },
      { 'address.city': term },
      { 'address.country': term },
      ...(!publicOnly ? [{ email: term }] : []),
    ];
  }

  return filter;
};

const createHotel = async (payload, actor) => {
  const slug = await resolveUniqueSlug({ requestedSlug: payload.slug, name: payload.name });
  const Settings = mongoose.models.Settings;
  const systemSettings = Settings ? await Settings.findOne({ scope: 'system' }).lean() : null;
  const defaultTaxRate =
    systemSettings?.defaultPricingPolicy?.standardTax?.enabled
      ? Number(systemSettings.defaultPricingPolicy.standardTax.rate ?? 0)
      : Number(systemSettings?.defaultTaxRate ?? 0);

  const hotel = await Hotel.create({
    name: payload.name,
    slug,
    description: payload.description ?? '',
    tagline: payload.tagline ?? '',
    propertyType: payload.propertyType ?? '',
    region: payload.region ?? '',
    editorialStory: payload.editorialStory ?? '',
    highlights: Array.isArray(payload.highlights) ? payload.highlights : [],
    policies: payload.policies || {},
    address: mergeAddress({}, payload.address || {}),
    phone: payload.phone,
    email: payload.email,
    website: payload.website ?? null,
    starRating: payload.starRating ?? 5,
    coverImage: normalizeCloudinaryImageUrl(payload.coverImage) || null,
    images: Array.isArray(payload.images)
      ? payload.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
      : [],
    media: Array.isArray(payload.media) ? normalizeManagedMediaList(payload.media) : [],
    amenities: Array.isArray(payload.amenities) ? payload.amenities : [],
    isFeatured: payload.isFeatured !== undefined ? Boolean(payload.isFeatured) : false,
    displayOrder: Number(payload.displayOrder || 0),
    seo: {
      ...(payload.seo || {}),
      ogImage: normalizeCloudinaryImageUrl(payload.seo?.ogImage),
    },
    checkInTime: payload.checkInTime ?? '14:00',
    checkOutTime: payload.checkOutTime ?? '11:00',
    currency: payload.currency
      ? String(payload.currency).trim().toUpperCase()
      : systemSettings?.defaultCurrency || 'PKR',
    taxRate: payload.taxRate !== undefined ? payload.taxRate : defaultTaxRate,
    isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
    createdBy: actor?.id || null,
  });

  return presentHotel(hotel);
};

const listHotels = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, HOTEL_ALLOWED_SORT_FIELDS, '-createdAt');
  const filter = buildHotelListFilter(query, actor, { publicOnly: false });

  const [hotels, totalCount] = await Promise.all([
    Hotel.find(filter).sort(sort).skip(skip).limit(limit),
    Hotel.countDocuments(filter),
  ]);

  return {
    hotels: hotels.map(presentHotel),
    page,
    limit,
    totalCount,
  };
};

const listPublicHotels = async (query) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, HOTEL_ALLOWED_SORT_FIELDS, 'name');
  const filter = buildHotelListFilter(query, null, { publicOnly: true });

  const [hotels, totalCount] = await Promise.all([
    Hotel.find(filter).sort(sort).skip(skip).limit(limit),
    Hotel.countDocuments(filter),
  ]);

  return {
    hotels: hotels.map(presentPublicHotel),
    page,
    limit,
    totalCount,
  };
};

const normalizeCityLabel = (rawCity) => {
  const collapsed = String(rawCity || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  if (collapsed === collapsed.toLowerCase() || collapsed === collapsed.toUpperCase()) {
    return collapsed.replace(/\b\p{L}/gu, (ch) => ch.toLocaleUpperCase());
  }
  return collapsed;
};

const getPublicHotelCities = async () => {
  const rows = await Hotel.find({ isActive: true }).select('address.city').lean();
  const cityMap = new Map();
  rows.forEach((row) => {
    const clean = normalizeCityLabel(row?.address?.city);
    if (!clean) return;
    const key = clean.toLocaleLowerCase();
    if (!cityMap.has(key)) {
      cityMap.set(key, clean);
    }
  });
  return [...cityMap.values()].sort((a, b) => a.localeCompare(b));
};

const getPublicHotelBySlug = async (slug) => {
  const hotel = await Hotel.findOne({ slug: String(slug).trim().toLowerCase(), isActive: true });
  if (!hotel) throw new AppError('Hotel not found.', 404);
  return presentPublicHotel(hotel);
};

const getHotelById = async (hotelId, actor) => {
  const id = assertObjectId(hotelId, 'hotel');
  assertActorHotelAccess(actor, id);

  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);
  return presentHotel(hotel);
};

const updateHotel = async (hotelId, payload, actor) => {
  const id = assertObjectId(hotelId, 'hotel');
  assertActorHotelAccess(actor, id);

  if (payload.isActive !== undefined && actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError('Only a Super Admin can activate or deactivate a hotel.', 403);
  }

  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const before = presentHotel(hotel);

  if (payload.slug !== undefined) {
    hotel.slug = await resolveUniqueSlug({
      requestedSlug: payload.slug,
      name: payload.name || hotel.name,
      excludeId: hotel._id,
    });
  }

  for (const field of HOTEL_EDITABLE_FIELDS) {
    if (payload[field] !== undefined) {
      if (field === 'currency') {
        hotel[field] = String(payload[field]).trim().toUpperCase();
      } else if (field === 'media') {
        const normalizedMedia = normalizeManagedMediaList(payload.media);
        hotel.media = normalizedMedia;
        if (normalizedMedia.length === 0) {
          hotel.coverImage = null;
          hotel.images = [];
        } else {
          const primary = normalizedMedia.find((m) => m.isPrimary) || normalizedMedia[0];
          hotel.coverImage = primary?.url || null;
          hotel.images = normalizedMedia.map((m) => m.url);
        }
      } else if (field === 'policies') {
        hotel.policies = {
          cancellation: payload.policies?.cancellation ?? hotel.policies?.cancellation ?? '',
          children: payload.policies?.children ?? hotel.policies?.children ?? '',
          pets: payload.policies?.pets ?? hotel.policies?.pets ?? '',
        };
      } else if (field === 'seo') {
        hotel.seo = {
          title: payload.seo?.title ?? hotel.seo?.title ?? '',
          description: payload.seo?.description ?? hotel.seo?.description ?? '',
          ogImage:
            payload.seo?.ogImage !== undefined
              ? normalizeCloudinaryImageUrl(payload.seo.ogImage)
              : hotel.seo?.ogImage ?? '',
        };
      } else if (field === 'coverImage') {
        hotel.coverImage = normalizeCloudinaryImageUrl(payload.coverImage) || null;
      } else if (field === 'images') {
        hotel.images = Array.isArray(payload.images)
          ? payload.images.map(normalizeCloudinaryImageUrl).filter(Boolean)
          : [];
      } else if (field === 'isFeatured') {
        hotel.isFeatured = Boolean(payload.isFeatured);
      } else if (field === 'displayOrder') {
        hotel.displayOrder = Number(payload.displayOrder || 0);
      } else {
        hotel[field] = payload[field];
      }
    }
  }

  if (payload.address !== undefined) {
    hotel.address = mergeAddress(hotel.address, payload.address);
  }

  if (payload.isActive !== undefined && actor.role === ROLES.SUPER_ADMIN) {
    hotel.isActive = Boolean(payload.isActive);
  }

  await hotel.save();

  const Settings = mongoose.models.Settings;
  if (Settings) {
    const syncFields = {
      checkInTime: hotel.checkInTime,
      checkOutTime: hotel.checkOutTime,
      defaultCurrency: hotel.currency,
      taxRate: hotel.taxRate,
    };
    if (payload.taxRate !== undefined) {
      syncFields['pricingPolicy.standardTax.rate'] = Number(hotel.taxRate);
      syncFields['pricingPolicy.standardTax.enabled'] = Number(hotel.taxRate) > 0;
    }
    await Settings.updateOne(
      { scope: 'hotel', hotelId: hotel._id },
      { $set: syncFields }
    );
  }
  const after = presentHotel(hotel);

  return { hotel: after, before, after };
};

const setHotelStatus = async (hotelId, isActive) => {
  const id = assertObjectId(hotelId, 'hotel');
  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const before = { isActive: hotel.isActive };
  hotel.isActive = Boolean(isActive);
  await hotel.save();

  const Settings = mongoose.models.Settings;
  if (Settings) {
    await Settings.updateOne(
      { scope: 'hotel', hotelId: hotel._id },
      {
        $set: {
          checkInTime: hotel.checkInTime,
          checkOutTime: hotel.checkOutTime,
          defaultCurrency: hotel.currency,
          taxRate: hotel.taxRate,
        },
      }
    );
  }

  return {
    hotel: presentHotel(hotel),
    before,
    after: { isActive: hotel.isActive },
  };
};

const getHotelSettings = async (hotelId, actor) => {
  const hotel = await getHotelById(hotelId, actor);
  return {
    hotelId: hotel.id,
    name: hotel.name,
    checkInTime: hotel.checkInTime,
    checkOutTime: hotel.checkOutTime,
    currency: hotel.currency,
    taxRate: hotel.taxRate,
    phone: hotel.phone,
    email: hotel.email,
    website: hotel.website,
    address: hotel.address,
  };
};

const uploadHotelCover = async (hotelId, file, actor) => {
  const id = assertObjectId(hotelId, 'hotel');
  assertActorHotelAccess(actor, id);
  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const uploaded = await uploadImageFile(file, { folder: `hotels/${hotel.slug || id}/cover` });
  const oldMedia = Array.isArray(hotel.media) ? hotel.media[0] : null;
  hotel.media = [{
    mediaId: null,
    url: uploaded.url,
    publicId: uploaded.publicId,
    alt: `${hotel.name} cover image`,
    caption: '',
    isPrimary: true,
    order: 0,
  }];
  hotel.coverImage = uploaded.url;
  hotel.images = [uploaded.url];
  await hotel.save();

  if (oldMedia?.publicId && oldMedia.publicId !== uploaded.publicId) {
    await deleteStoredImage({ provider: oldMedia.provider || 'cloudinary', publicId: oldMedia.publicId }).catch(() => {});
  }
  return presentHotel(hotel);
};

const removeHotelCover = async (hotelId, actor) => {
  const id = assertObjectId(hotelId, 'hotel');
  assertActorHotelAccess(actor, id);
  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);
  const oldMedia = Array.isArray(hotel.media) ? hotel.media[0] : null;
  hotel.media = [];
  hotel.coverImage = null;
  hotel.images = [];
  await hotel.save();
  if (oldMedia?.publicId) {
    await deleteStoredImage({ provider: 'cloudinary', publicId: oldMedia.publicId }).catch(() => {});
  }
  return presentHotel(hotel);
};

const updateHotelSettings = async (hotelId, payload, actor) => {
  const id = assertObjectId(hotelId, 'hotel');
  assertActorHotelAccess(actor, id);

  const hotel = await Hotel.findById(id);
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const before = {
    checkInTime: hotel.checkInTime,
    checkOutTime: hotel.checkOutTime,
    currency: hotel.currency,
    taxRate: hotel.taxRate,
    phone: hotel.phone,
    email: hotel.email,
    website: hotel.website,
    address: hotel.address,
  };

  for (const field of HOTEL_SETTINGS_FIELDS) {
    if (payload[field] !== undefined) {
      hotel[field] = field === 'currency' ? String(payload[field]).trim().toUpperCase() : payload[field];
    }
  }

  if (payload.address !== undefined) {
    hotel.address = mergeAddress(hotel.address, payload.address);
  }

  await hotel.save();

  const Settings = mongoose.models.Settings;
  if (Settings) {
    const syncFields = {
      checkInTime: hotel.checkInTime,
      checkOutTime: hotel.checkOutTime,
      defaultCurrency: hotel.currency,
      taxRate: hotel.taxRate,
    };
    if (payload.taxRate !== undefined) {
      syncFields['pricingPolicy.standardTax.rate'] = Number(hotel.taxRate);
      syncFields['pricingPolicy.standardTax.enabled'] = Number(hotel.taxRate) > 0;
    }
    await Settings.updateOne(
      { scope: 'hotel', hotelId: hotel._id },
      { $set: syncFields }
    );
  }

  const settings = {
    hotelId: String(hotel._id),
    name: hotel.name,
    checkInTime: hotel.checkInTime,
    checkOutTime: hotel.checkOutTime,
    currency: hotel.currency,
    taxRate: hotel.taxRate,
    phone: hotel.phone,
    email: hotel.email,
    website: hotel.website,
    address: hotel.address,
  };

  return { settings, before, after: settings };
};

module.exports = {
  presentHotel,
  createHotel,
  listHotels,
  listPublicHotels,
  getPublicHotelCities,
  getPublicHotelBySlug,
  getHotelById,
  updateHotel,
  uploadHotelCover,
  removeHotelCover,
  setHotelStatus,
  getHotelSettings,
  updateHotelSettings,
};
