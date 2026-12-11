'use strict';

const MediaAsset = require('./cmsMedia.model');
const CmsSiteConfig = require('./cmsSiteConfig.model');
const CmsContentItem = require('./cmsContentItem.model');
const Hotel = require('../hotels/hotels.model');
const RoomType = require('../roomTypes/roomTypes.model');
const Service = require('../services/services.model');
const Feedback = require('../feedback/feedback.model');
const AppError = require('../../utils/AppError');
const {
  CMS_CONTENT_TYPE,
  CMS_SCOPE,
  CMS_STATUS,
  ROLES,
} = require('../../config/constants');
const { paginate } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');
const { normalizeManagedMediaList } = require('../../utils/mediaSchema');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');
const { uploadImageFile, deleteStoredImage } = require('../../utils/mediaStorage');
const {
  buildDefaultGlobalSiteConfig,
  buildDefaultHotelSiteConfig,
} = require('./cms.defaults');

const isPlainObject = (val) =>
  Boolean(val) &&
  typeof val === 'object' &&
  !Array.isArray(val) &&
  !(val instanceof Date) &&
  !val._bsontype;

const deepMerge = (base = {}, override = {}) => {
  const output = { ...base };
  for (const [key, val] of Object.entries(override || {})) {
    if (isPlainObject(val) && isPlainObject(output[key])) {
      output[key] = deepMerge(output[key], val);
    } else if (val !== undefined) {
      output[key] = val;
    }
  }
  return output;
};

const normalizeGlobalSiteConfig = (source = {}) => {
  const defaults = buildDefaultGlobalSiteConfig();
  const config = deepMerge(defaults, source);
  const savedSections = new Map(
    (Array.isArray(source.sections) ? source.sections : [])
      .filter((section) => section?.id)
      .map((section) => [section.id, section])
  );

  config.sections = defaults.sections.map((sectionDefaults) => {
    const saved = savedSections.get(sectionDefaults.id) || {};
    const section = deepMerge(sectionDefaults, saved);

    section.id = sectionDefaults.id;
    section.type = sectionDefaults.type;
    section.anchorId = sectionDefaults.anchorId;
    section.order = sectionDefaults.order;
    section.isVisible = true;

    if (Array.isArray(sectionDefaults.cards)) {
      const savedCards = new Map(
        (Array.isArray(saved.cards) ? saved.cards : [])
          .filter((card) => card?.id)
          .map((card) => [card.id, card])
      );
      section.cards = sectionDefaults.cards.map((cardDefaults) => {
        const card = deepMerge(cardDefaults, savedCards.get(cardDefaults.id) || {});
        card.id = cardDefaults.id;
        return card;
      });
    } else {
      delete section.cards;
    }

    return section;
  });

  return config;
};

const isImageField = (key = '') => {
  const normalized = String(key).replace(/[^a-z]/gi, '');
  if (/(alt|caption|description|title|text|label|name)$/i.test(normalized)) {
    return false;
  }
  return /(image|photo|gallery|media|banner|thumbnail)/i.test(normalized);
};

const sanitizeImageField = (value) => {
  if (Array.isArray(value)) {
    return value
      .map(sanitizeImageField)
      .filter((item) => item !== null && item !== '');
  }
  if (typeof value === 'string') {
    return normalizeCloudinaryImageUrl(value) || '';
  }
  if (!isPlainObject(value)) return null;

  if (Object.prototype.hasOwnProperty.call(value, 'url')) {
    const url = normalizeCloudinaryImageUrl(value.url);
    if (!url) return null;
    return {
      ...value,
      url,
    };
  }
  return sanitizeCmsImages(value);
};

const sanitizeCmsImages = (value) => {
  if (Array.isArray(value)) return value.map(sanitizeCmsImages);
  if (!isPlainObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      isImageField(key) ? sanitizeImageField(entry) : sanitizeCmsImages(entry),
    ])
  );
};

const replaceMediaReferencesInValue = (value, previous, replacement) => {
  if (Array.isArray(value)) {
    let changed = false;
    const result = value.map((entry) => {
      const updated = replaceMediaReferencesInValue(entry, previous, replacement);
      changed = changed || updated.changed;
      return updated.value;
    });
    return { value: result, changed };
  }
  if (!isPlainObject(value)) {
    if (typeof value === 'string') {
      if (value === previous.url) return { value: replacement.url, changed: true };
      if (value === previous.publicId) return { value: replacement.publicId, changed: true };
    }
    return { value, changed: false };
  }

  const result = { ...value };
  let changed = false;
  const linkedById = String(value.mediaId || '') === String(previous._id);
  if (linkedById) {
    result.url = replacement.url;
    result.publicId = replacement.publicId;
    changed = true;
  }
  for (const [key, entry] of Object.entries(result)) {
    if (key === 'mediaId') continue;
    if (typeof entry === 'string' && entry === previous.url) {
      result[key] = replacement.url;
      changed = true;
    } else if (typeof entry === 'string' && entry === previous.publicId) {
      result[key] = replacement.publicId;
      changed = true;
    } else {
      const updated = replaceMediaReferencesInValue(entry, previous, replacement);
      result[key] = updated.value;
      changed = changed || updated.changed;
    }
  }
  return { value: result, changed };
};

const getMediaReferenceDocuments = async (asset) => {
  const imageConditions = [
    { coverImage: asset.url },
    { images: asset.url },
    { 'seo.ogImage': asset.url },
    { image: asset.url },
    { 'media.url': asset.url },
    { 'media.publicId': asset.publicId },
    { 'media.mediaId': asset._id },
  ];
  const contentConditions = [
    { 'primaryImage.url': asset.url },
    { 'primaryImage.publicId': asset.publicId },
    { 'primaryImage.mediaId': asset._id },
    { 'gallery.url': asset.url },
    { 'gallery.publicId': asset.publicId },
    { 'gallery.mediaId': asset._id },
  ];
  const [siteConfigs, contentItems, hotels, roomTypes, services] = await Promise.all([
    CmsSiteConfig.find({}),
    CmsContentItem.find({}),
    Hotel.find({ $or: imageConditions }),
    RoomType.find({ $or: imageConditions }),
    Service.find({ $or: imageConditions }),
  ]);
  return { siteConfigs, contentItems, hotels, roomTypes, services };
};

const transformMediaReferences = async (asset, replacement = null) => {
  const groups = await getMediaReferenceDocuments(asset);
  let referenceCount = 0;
  for (const documents of Object.values(groups)) {
    for (const doc of documents) {
      const original = doc.toObject({ depopulate: true, virtuals: false });
      const updated = replaceMediaReferencesInValue(
        original,
        asset,
        replacement || asset
      );
      if (!updated.changed) continue;
      referenceCount += 1;
      if (!replacement) continue;

      for (const [key, value] of Object.entries(updated.value)) {
        if (['_id', '__v', 'createdAt', 'updatedAt'].includes(key)) continue;
        if (JSON.stringify(original[key]) !== JSON.stringify(value)) {
          doc.set(key, value);
        }
      }
      await doc.save();
    }
  }
  return referenceCount;
};

const presentMediaAsset = (doc) => {
  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    scope: obj.scope,
    hotelId: obj.hotelId ? String(obj.hotelId) : null,
    provider: obj.provider || 'cloudinary',
    url: normalizeCloudinaryImageUrl(obj.url),
    publicId: obj.publicId,
    folder: obj.folder || 'general',
    originalName: obj.originalName || '',
    mimeType: obj.mimeType || 'image/jpeg',
    format: obj.format || null,
    bytes: Number(obj.bytes || 0),
    width: obj.width ?? null,
    height: obj.height ?? null,
    alt: obj.alt || '',
    caption: obj.caption || '',
    tags: Array.isArray(obj.tags) ? obj.tags : [],
    uploadedBy: obj.uploadedBy ? String(obj.uploadedBy) : null,
    isActive: obj.isActive !== false,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const presentSiteConfig = (doc, scope = CMS_SCOPE.GLOBAL) => {
  const fallback =
    scope === CMS_SCOPE.GLOBAL
      ? buildDefaultGlobalSiteConfig()
      : buildDefaultHotelSiteConfig();

  if (!doc) {
    return {
      id: null,
      scope,
      hotelId: null,
      status: CMS_STATUS.PUBLISHED,
      hasUnpublishedChanges: false,
      draftData: fallback,
      publishedData: fallback,
      publishedAt: null,
      updatedAt: null,
    };
  }

  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const mergeConfig =
    scope === CMS_SCOPE.GLOBAL ? normalizeGlobalSiteConfig : (data) => deepMerge(fallback, data || {});
  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    scope: obj.scope,
    hotelId: obj.hotelId ? String(obj.hotelId) : null,
    status: obj.status || CMS_STATUS.DRAFT,
    hasUnpublishedChanges: Boolean(obj.hasUnpublishedChanges),
    draftData: sanitizeCmsImages(mergeConfig(obj.draftData || {})),
    publishedData: obj.publishedData
      ? sanitizeCmsImages(mergeConfig(obj.publishedData))
      : null,
    publishedAt: obj.publishedAt || null,
    publishedBy: obj.publishedBy ? String(obj.publishedBy) : null,
    updatedBy: obj.updatedBy ? String(obj.updatedBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const presentContentItem = (doc) => {
  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name
      ? obj.hotelId
      : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    scope: obj.scope,
    hotelId: hotelRef
      ? String(hotelRef._id || hotelRef.id)
      : obj.hotelId
      ? String(obj.hotelId)
      : null,
    ...(hotelRef
      ? {
          hotel: {
            id: String(hotelRef._id || hotelRef.id),
            name: hotelRef.name,
            slug: hotelRef.slug,
          },
        }
      : {}),
    type: obj.type,
    title: obj.title,
    slug: obj.slug,
    eyebrow: obj.eyebrow || '',
    subtitle: obj.subtitle || '',
    description: obj.description || '',
    primaryImage: sanitizeImageField(obj.primaryImage),
    gallery: Array.isArray(obj.gallery)
      ? normalizeManagedMediaList(obj.gallery)
      : [],
    metadata: sanitizeCmsImages(obj.metadata || {}),
    status: obj.status || CMS_STATUS.DRAFT,
    isVisible: obj.isVisible !== false,
    isFeatured: Boolean(obj.isFeatured),
    displayOrder: Number(obj.displayOrder || 0),
    publishedAt: obj.publishedAt || null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const assertGlobalCmsAdmin = (actor) => {
  if (!actor || actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError(
      'Only a Super Admin can manage global website CMS content.',
      403
    );
  }
};

const resolveCmsScope = (actor, { scope, hotelId } = {}) => {
  const resolvedScope =
    scope || (hotelId ? CMS_SCOPE.HOTEL : actor.role === ROLES.SUPER_ADMIN ? CMS_SCOPE.GLOBAL : CMS_SCOPE.HOTEL);

  if (resolvedScope === CMS_SCOPE.GLOBAL) {
    assertGlobalCmsAdmin(actor);
    return { scope: CMS_SCOPE.GLOBAL, hotelId: null };
  }

  let targetHotelId = hotelId;
  if (!targetHotelId && actor.role !== ROLES.SUPER_ADMIN && Array.isArray(actor.hotelIds) && actor.hotelIds.length === 1) {
    targetHotelId = String(actor.hotelIds[0]);
  }
  if (!targetHotelId) {
    throw new AppError('hotelId is required for hotel-scoped CMS resources.', 422);
  }

  const validHotelId = assertObjectId(targetHotelId, 'hotel');
  assertActorHotelAccess(actor, validHotelId);
  return { scope: CMS_SCOPE.HOTEL, hotelId: validHotelId };
};

// ── Public Site & Hotel Resolvers (Published Only unless Authorized Preview) ──

const groupItemsByType = (items = []) => {
  const grouped = {
    experience: [],
    offer: [],
    facility: [],
    testimonial: [],
    banner: [],
    gallery_plate: [],
    info_block: [],
  };
  for (const item of items) {
    if (grouped[item.type]) {
      grouped[item.type].push(item);
    }
  }
  return grouped;
};

const getPublicSiteCms = async ({ preview = false, actor = null } = {}) => {
  const isDraftPreview = Boolean(preview && actor && actor.role === ROLES.SUPER_ADMIN);

  const configDoc = await CmsSiteConfig.findOne({ scope: CMS_SCOPE.GLOBAL }).lean();
  const fallback = buildDefaultGlobalSiteConfig();

  let siteConfig;
  if (!configDoc) {
    siteConfig = fallback;
  } else if (isDraftPreview) {
    siteConfig = normalizeGlobalSiteConfig(
      configDoc.draftData || configDoc.publishedData || {}
    );
  } else if (configDoc.publishedData) {
    siteConfig = normalizeGlobalSiteConfig(configDoc.publishedData);
  } else {
    siteConfig = fallback;
  }

  siteConfig = sanitizeCmsImages(siteConfig);

  return {
    previewMode: isDraftPreview,
    status: configDoc?.status || CMS_STATUS.PUBLISHED,
    siteConfig,
    items: [],
    contentByType: groupItemsByType(),
  };
};

const getPublicHotelCms = async (slug, { preview = false, actor = null } = {}) => {
  const normalizedSlug = String(slug || '').trim().toLowerCase();
  const hotel = await Hotel.findOne({ slug: normalizedSlug, isActive: true });
  if (!hotel) throw new AppError('Hotel not found.', 404);

  let isDraftPreview = false;
  if (preview && actor) {
    if (actor.role === ROLES.SUPER_ADMIN) {
      isDraftPreview = true;
    } else if (
      actor.role === ROLES.HOTEL_ADMIN &&
      (actor.hotelIds || []).some((id) => String(id) === String(hotel._id))
    ) {
      isDraftPreview = true;
    }
  }

  const fallback = buildDefaultHotelSiteConfig();
  const [configDoc, cmsItems, services, roomTypes, reviews] = await Promise.all([
    CmsSiteConfig.findOne({ scope: CMS_SCOPE.HOTEL, hotelId: hotel._id }).lean(),
    CmsContentItem.find({
      scope: CMS_SCOPE.HOTEL,
      hotelId: hotel._id,
      ...(isDraftPreview ? {} : { status: CMS_STATUS.PUBLISHED, isVisible: true }),
    })
      .sort({ displayOrder: 1, createdAt: 1 })
      .lean(),
    Service.find({
      hotelId: hotel._id,
      isActive: true,
      isAvailable: true,
      ...(isDraftPreview ? {} : { showOnPublicWebsite: { $ne: false } }),
    })
      .sort({ displayOrder: 1, name: 1 })
      .lean(),
    RoomType.find({ hotelId: hotel._id, isActive: true })
      .sort({ displayOrder: 1, basePrice: 1 })
      .lean(),
    Feedback.find({
      hotelId: hotel._id,
      isPublic: true,
      moderationStatus: 'published',
    })
      .populate('guestId', 'firstName lastName')
      .sort({ isFeatured: -1, createdAt: -1 })
      .limit(12)
      .lean(),
  ]);

  let hotelConfig;
  if (!configDoc) {
    hotelConfig = fallback;
  } else if (isDraftPreview) {
    hotelConfig = deepMerge(fallback, configDoc.draftData || configDoc.publishedData || {});
  } else if (configDoc.publishedData) {
    hotelConfig = deepMerge(fallback, configDoc.publishedData);
  } else {
    hotelConfig = fallback;
  }

  const presentedItems = cmsItems.map(presentContentItem);
  hotelConfig = sanitizeCmsImages(hotelConfig);

  return {
    previewMode: isDraftPreview,
    hotelId: String(hotel._id),
    hotelSlug: hotel.slug,
    hotelConfig,
    items: presentedItems,
    contentByType: groupItemsByType(presentedItems),
    publicServices: services.map((s) => ({
      id: String(s._id),
      name: s.name,
      subtitle: s.subtitle || '',
      description: s.description || '',
      location: s.location || '',
      category: s.category,
      price: s.price,
      currency: s.currency || hotel.currency || 'USD',
      unit: s.unit || 'per request',
      image: normalizeCloudinaryImageUrl(s.media?.url || s.image),
      availabilityHours: s.availabilityHours || null,
      displayOrder: Number(s.displayOrder || 0),
    })),
    roomTypesCount: roomTypes.length,
    featuredReviews: reviews.map((r) => {
      const first = r.guestId?.firstName || 'Guest';
      const lastInitial = r.guestId?.lastName ? `${r.guestId.lastName[0]}.` : '';
      return {
        id: String(r._id),
        guestDisplayName: `${first} ${lastInitial}`.trim(),
        overallRating: r.overallRating,
        title: r.title,
        comment: r.comment,
        isFeatured: Boolean(r.isFeatured),
        managementReply: r.managementReply || '',
        createdAt: r.createdAt || null,
      };
    }),
  };
};

// ── Admin Config Operations ──────────────────────────────────────────────────

const ensureConfigDoc = async (scope, hotelId = null) => {
  const filter =
    scope === CMS_SCOPE.GLOBAL
      ? { scope: CMS_SCOPE.GLOBAL }
      : { scope: CMS_SCOPE.HOTEL, hotelId };

  let doc = await CmsSiteConfig.findOne(filter);
  if (!doc) {
    const defaults =
      scope === CMS_SCOPE.GLOBAL
        ? buildDefaultGlobalSiteConfig()
        : buildDefaultHotelSiteConfig();
    doc = await CmsSiteConfig.create({
      scope,
      hotelId: scope === CMS_SCOPE.GLOBAL ? null : hotelId,
      status: CMS_STATUS.PUBLISHED,
      hasUnpublishedChanges: false,
      draftData: defaults,
      publishedData: defaults,
      publishedAt: new Date(),
    });
  }
  return doc;
};

const getConfig = async (actor, { scope, hotelId } = {}) => {
  const target = resolveCmsScope(actor, { scope, hotelId });
  if (target.hotelId) {
    const exists = await Hotel.exists({ _id: target.hotelId });
    if (!exists) throw new AppError('Hotel not found.', 404);
  }
  const doc = await ensureConfigDoc(target.scope, target.hotelId);
  return presentSiteConfig(doc, target.scope);
};

const saveDraftConfig = async (actor, { scope, hotelId, draftData } = {}) => {
  const target = resolveCmsScope(actor, { scope, hotelId });
  if (!draftData || typeof draftData !== 'object') {
    throw new AppError('draftData object is required.', 422);
  }

  const doc = await ensureConfigDoc(target.scope, target.hotelId);
  const fallback =
    target.scope === CMS_SCOPE.GLOBAL
      ? buildDefaultGlobalSiteConfig()
      : buildDefaultHotelSiteConfig();

  const mergedDraft = deepMerge(doc.draftData || fallback, sanitizeCmsImages(draftData));
  const normalizedDraft =
    target.scope === CMS_SCOPE.GLOBAL
      ? normalizeGlobalSiteConfig(mergedDraft)
      : mergedDraft;
  doc.draftData = normalizedDraft;
  doc.hasUnpublishedChanges = true;
  doc.updatedBy = actor.id;
  await doc.save();

  return presentSiteConfig(doc, target.scope);
};

const publishConfig = async (actor, { scope, hotelId } = {}) => {
  const target = resolveCmsScope(actor, { scope, hotelId });
  const doc = await ensureConfigDoc(target.scope, target.hotelId);

  doc.publishedData = JSON.parse(JSON.stringify(doc.draftData || {}));
  doc.status = CMS_STATUS.PUBLISHED;
  doc.hasUnpublishedChanges = false;
  doc.publishedAt = new Date();
  doc.publishedBy = actor.id;
  doc.updatedBy = actor.id;
  await doc.save();

  return presentSiteConfig(doc, target.scope);
};

const unpublishConfig = async (actor, { scope, hotelId } = {}) => {
  const target = resolveCmsScope(actor, { scope, hotelId });
  const doc = await ensureConfigDoc(target.scope, target.hotelId);

  doc.status = CMS_STATUS.DRAFT;
  doc.publishedData = null;
  doc.hasUnpublishedChanges = true;
  doc.updatedBy = actor.id;
  await doc.save();

  return presentSiteConfig(doc, target.scope);
};

const discardDraftConfig = async (actor, { scope, hotelId } = {}) => {
  const target = resolveCmsScope(actor, { scope, hotelId });
  const doc = await ensureConfigDoc(target.scope, target.hotelId);
  const fallback =
    target.scope === CMS_SCOPE.GLOBAL
      ? buildDefaultGlobalSiteConfig()
      : buildDefaultHotelSiteConfig();

  doc.draftData = JSON.parse(JSON.stringify(doc.publishedData || fallback));
  doc.hasUnpublishedChanges = false;
  doc.updatedBy = actor.id;
  await doc.save();

  return presentSiteConfig(doc, target.scope);
};

// ── Admin Content Items CRUD ─────────────────────────────────────────────────

const listContentItems = async (query = {}, actor) => {
  const { page, limit, skip } = paginate(query);
  const filter = {};

  if (actor.role === ROLES.SUPER_ADMIN) {
    if (query.scope) filter.scope = query.scope;
    if (query.hotelId) filter.hotelId = assertObjectId(query.hotelId, 'hotel');
  } else {
    const allowedHotelIds = (actor.hotelIds || []).map((id) => String(id));
    if (query.scope === CMS_SCOPE.GLOBAL) {
      throw new AppError('Only a Super Admin can view global CMS content items.', 403);
    }
    if (query.hotelId) {
      assertActorHotelAccess(actor, query.hotelId);
      filter.hotelId = assertObjectId(query.hotelId, 'hotel');
    } else {
      filter.hotelId = { $in: allowedHotelIds };
    }
    filter.scope = CMS_SCOPE.HOTEL;
  }

  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;

  const vis = parseBooleanQuery(query.isVisible);
  if (vis !== undefined) filter.isVisible = vis;

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ title: term }, { subtitle: term }, { description: term }, { eyebrow: term }];
  }

  const [docs, totalCount] = await Promise.all([
    CmsContentItem.find(filter)
      .populate('hotelId', 'name slug')
      .sort({ displayOrder: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    CmsContentItem.countDocuments(filter),
  ]);

  return {
    items: docs.map(presentContentItem),
    page,
    limit,
    totalCount,
  };
};

const buildPrimaryAndGallery = (payload, existing = null) => {
  let gallery =
    payload.gallery !== undefined
      ? normalizeManagedMediaList(payload.gallery)
      : existing?.gallery
      ? normalizeManagedMediaList(existing.gallery)
      : [];

  let primaryImage =
    payload.primaryImage !== undefined
      ? payload.primaryImage
      : existing?.primaryImage || null;

  const clearImage =
    payload.primaryImage === null ||
    (payload.gallery !== undefined &&
      gallery.length === 0 &&
      payload.primaryImage === undefined);

  if (clearImage) {
    primaryImage = null;
    gallery = [];
  } else if (gallery.length > 0) {
    const primary = gallery.find((img) => img.isPrimary) || gallery[0];
    primaryImage = {
      mediaId: primary.mediaId || null,
      url: primary.url,
      publicId: primary.publicId || null,
      alt: primary.alt || '',
      caption: primary.caption || '',
      isPrimary: true,
      order: 0,
    };
  } else if (primaryImage && primaryImage.url) {
    gallery = normalizeManagedMediaList([{ ...primaryImage, isPrimary: true, order: 0 }]);
    primaryImage = gallery[0] || null;
  } else {
    primaryImage = null;
  }

  return { primaryImage, gallery };
};

const createContentItem = async (payload, actor) => {
  const target = resolveCmsScope(actor, {
    scope: payload.scope,
    hotelId: payload.hotelId,
  });

  if (target.hotelId) {
    const hotelExists = await Hotel.exists({ _id: target.hotelId });
    if (!hotelExists) throw new AppError('Hotel not found.', 404);
  }

  const { primaryImage, gallery } = buildPrimaryAndGallery(payload);
  const nextStatus =
    payload.status === CMS_STATUS.PUBLISHED ? CMS_STATUS.PUBLISHED : CMS_STATUS.DRAFT;

  const count = await CmsContentItem.countDocuments({
    scope: target.scope,
    hotelId: target.hotelId,
    type: payload.type,
  });

  const doc = await CmsContentItem.create({
    scope: target.scope,
    hotelId: target.hotelId,
    type: payload.type,
    title: payload.title,
    slug: payload.slug ? CmsContentItem.slugify(payload.slug) : undefined,
    eyebrow: payload.eyebrow ?? '',
    subtitle: payload.subtitle ?? '',
    description: payload.description ?? '',
    primaryImage,
    gallery,
    metadata:
      payload.metadata && typeof payload.metadata === 'object'
        ? sanitizeCmsImages(payload.metadata)
        : {},
    status: nextStatus,
    isVisible: payload.isVisible !== undefined ? Boolean(payload.isVisible) : true,
    isFeatured: payload.isFeatured !== undefined ? Boolean(payload.isFeatured) : false,
    displayOrder:
      payload.displayOrder !== undefined ? Number(payload.displayOrder) : count,
    publishedAt: nextStatus === CMS_STATUS.PUBLISHED ? new Date() : null,
    createdBy: actor.id,
    updatedBy: actor.id,
    publishedBy: nextStatus === CMS_STATUS.PUBLISHED ? actor.id : null,
  });

  await doc.populate('hotelId', 'name slug');
  return presentContentItem(doc);
};

const assertContentItemAccess = async (id, actor) => {
  const itemId = assertObjectId(id, 'content item');
  const doc = await CmsContentItem.findById(itemId);
  if (!doc) throw new AppError('Content item not found.', 404);

  if (doc.scope === CMS_SCOPE.GLOBAL) {
    assertGlobalCmsAdmin(actor);
  } else {
    assertActorHotelAccess(actor, doc.hotelId);
  }
  return doc;
};

const updateContentItem = async (id, payload, actor) => {
  const doc = await assertContentItemAccess(id, actor);
  const before = presentContentItem(doc);

  if (payload.title !== undefined) doc.title = payload.title;
  if (payload.slug !== undefined) doc.slug = CmsContentItem.slugify(payload.slug);
  if (payload.eyebrow !== undefined) doc.eyebrow = payload.eyebrow ?? '';
  if (payload.subtitle !== undefined) doc.subtitle = payload.subtitle ?? '';
  if (payload.description !== undefined) doc.description = payload.description ?? '';
  if (payload.metadata !== undefined && typeof payload.metadata === 'object') {
    doc.metadata = {
      ...(doc.metadata || {}),
      ...sanitizeCmsImages(payload.metadata),
    };
  }
  if (payload.isVisible !== undefined) doc.isVisible = Boolean(payload.isVisible);
  if (payload.isFeatured !== undefined) doc.isFeatured = Boolean(payload.isFeatured);
  if (payload.displayOrder !== undefined) doc.displayOrder = Number(payload.displayOrder || 0);

  if (payload.gallery !== undefined || payload.primaryImage !== undefined) {
    const { primaryImage, gallery } = buildPrimaryAndGallery(payload, doc);
    doc.primaryImage = primaryImage;
    doc.gallery = gallery;
  }

  if (payload.status !== undefined) {
    doc.status =
      payload.status === CMS_STATUS.PUBLISHED ? CMS_STATUS.PUBLISHED : CMS_STATUS.DRAFT;
    if (doc.status === CMS_STATUS.PUBLISHED && !doc.publishedAt) {
      doc.publishedAt = new Date();
      doc.publishedBy = actor.id;
    }
  }

  doc.updatedBy = actor.id;
  await doc.save();
  await doc.populate('hotelId', 'name slug');

  const after = presentContentItem(doc);
  return { item: after, before, after };
};

const setContentItemStatus = async (id, status, actor) => {
  const doc = await assertContentItemAccess(id, actor);
  const before = { status: doc.status };
  doc.status = status;
  if (status === CMS_STATUS.PUBLISHED) {
    doc.publishedAt = new Date();
    doc.publishedBy = actor.id;
  }
  doc.updatedBy = actor.id;
  await doc.save();
  await doc.populate('hotelId', 'name slug');
  return {
    item: presentContentItem(doc),
    before,
    after: { status: doc.status },
  };
};

const reorderContentItems = async (payload, actor) => {
  const target = resolveCmsScope(actor, {
    scope: payload.scope,
    hotelId: payload.hotelId,
  });

  const orderedIds = Array.isArray(payload.orderedIds) ? payload.orderedIds : [];
  if (orderedIds.length === 0) {
    throw new AppError('orderedIds array is required.', 422);
  }

  const bulkOps = orderedIds.map((itemId, index) => ({
    updateOne: {
      filter: {
        _id: assertObjectId(itemId, 'content item'),
        scope: target.scope,
        hotelId: target.hotelId,
        ...(payload.type ? { type: payload.type } : {}),
      },
      update: {
        $set: { displayOrder: index, updatedBy: actor.id },
      },
    },
  }));

  await CmsContentItem.bulkWrite(bulkOps);

  const docs = await CmsContentItem.find({
    scope: target.scope,
    hotelId: target.hotelId,
    ...(payload.type ? { type: payload.type } : {}),
  }).sort({ displayOrder: 1, createdAt: 1 });

  return docs.map(presentContentItem);
};

const deleteContentItem = async (id, actor) => {
  const doc = await assertContentItemAccess(id, actor);
  const snapshot = presentContentItem(doc);
  await CmsContentItem.deleteOne({ _id: doc._id });
  return snapshot;
};

// ── Media Library Operations ─────────────────────────────────────────────────

const listMedia = async (query = {}, actor) => {
  const { page, limit, skip } = paginate(query);
  const filter = {
    isActive: true,
    provider: 'cloudinary',
    url: /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i,
    tags: { $ne: 'demo-seed' },
    folder: { $not: /demo-pk/i },
  };

  if (actor.role === ROLES.SUPER_ADMIN) {
    if (query.scope) filter.scope = query.scope;
    if (query.hotelId) filter.hotelId = assertObjectId(query.hotelId, 'hotel');
  } else {
    if (query.scope === CMS_SCOPE.GLOBAL) {
      throw new AppError('Only a Super Admin can access global media assets.', 403);
    }
    const allowedHotelIds = (actor.hotelIds || []).map((id) => String(id));
    if (query.hotelId) {
      assertActorHotelAccess(actor, query.hotelId);
      filter.hotelId = assertObjectId(query.hotelId, 'hotel');
    } else {
      filter.hotelId = { $in: allowedHotelIds };
    }
    filter.scope = CMS_SCOPE.HOTEL;
  }

  if (query.tag) {
    filter.tags = String(query.tag).trim().toLowerCase();
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ originalName: term }, { alt: term }, { caption: term }, { tags: term }];
  }

  const [docs, totalCount] = await Promise.all([
    MediaAsset.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    MediaAsset.countDocuments(filter),
  ]);

  return {
    media: docs.map(presentMediaAsset),
    page,
    limit,
    totalCount,
  };
};

const parseTags = (rawTags) => {
  if (!rawTags) return [];
  if (Array.isArray(rawTags)) {
    return rawTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  }
  return String(rawTags)
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
};

const uploadMediaBatch = async (files = [], body = {}, actor) => {
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('Please choose at least one image file to upload.', 422);
  }

  const target = resolveCmsScope(actor, {
    scope: body.scope,
    hotelId: body.hotelId,
  });

  if (target.hotelId) {
    const exists = await Hotel.exists({ _id: target.hotelId });
    if (!exists) throw new AppError('Hotel not found.', 404);
  }

  const folderSuffix = body.folder
    ? String(body.folder).trim().replace(/[^a-zA-Z0-9_-]/g, '')
    : 'library';
  const folder =
    target.scope === CMS_SCOPE.GLOBAL
      ? `global/${folderSuffix}`
      : `hotels/${target.hotelId}/${folderSuffix}`;

  const tags = parseTags(body.tags);
  const createdAssets = [];

  for (const file of files) {
    const uploaded = await uploadImageFile(file, { folder });
    const doc = await MediaAsset.create({
      scope: target.scope,
      hotelId: target.hotelId,
      provider: uploaded.provider,
      url: uploaded.url,
      publicId: uploaded.publicId,
      folder: uploaded.folder,
      originalName: uploaded.originalName || file.originalname || 'image',
      mimeType: uploaded.mimeType,
      format: uploaded.format,
      bytes: uploaded.bytes,
      width: uploaded.width,
      height: uploaded.height,
      alt: body.alt ? String(body.alt).trim().slice(0, 240) : '',
      caption: body.caption ? String(body.caption).trim().slice(0, 400) : '',
      tags,
      uploadedBy: actor.id,
      isActive: true,
    });
    createdAssets.push(presentMediaAsset(doc));
  }

  return createdAssets;
};

const assertMediaAccess = async (id, actor) => {
  const mediaId = assertObjectId(id, 'media asset');
  const doc = await MediaAsset.findById(mediaId);
  if (!doc) throw new AppError('Media asset not found.', 404);

  if (doc.scope === CMS_SCOPE.GLOBAL) {
    assertGlobalCmsAdmin(actor);
  } else {
    assertActorHotelAccess(actor, doc.hotelId);
  }
  return doc;
};

const updateMediaMetadata = async (id, payload, actor) => {
  const doc = await assertMediaAccess(id, actor);
  if (payload.alt !== undefined) doc.alt = String(payload.alt || '').trim().slice(0, 240);
  if (payload.caption !== undefined) doc.caption = String(payload.caption || '').trim().slice(0, 400);
  if (payload.tags !== undefined) doc.tags = parseTags(payload.tags);
  await doc.save();
  return presentMediaAsset(doc);
};

const replaceMediaFile = async (id, file, body = {}, actor) => {
  if (!file) throw new AppError('A replacement image file is required.', 422);
  const doc = await assertMediaAccess(id, actor);

  const oldProvider = doc.provider;
  const oldPublicId = doc.publicId;
  const folder =
    doc.scope === CMS_SCOPE.GLOBAL
      ? `global/${doc.folder || 'library'}`
      : `hotels/${doc.hotelId}/library`;

  const uploaded = await uploadImageFile(file, { folder });

  const replacement = {
    _id: doc._id,
    url: uploaded.url,
    publicId: uploaded.publicId,
  };
  await transformMediaReferences(
    { _id: doc._id, url: doc.url, publicId: doc.publicId },
    replacement
  );

  doc.provider = uploaded.provider;
  doc.url = uploaded.url;
  doc.publicId = uploaded.publicId;
  doc.folder = uploaded.folder;
  doc.originalName = uploaded.originalName || file.originalname || doc.originalName;
  doc.mimeType = uploaded.mimeType;
  doc.format = uploaded.format;
  doc.bytes = uploaded.bytes;
  doc.width = uploaded.width;
  doc.height = uploaded.height;
  if (body.alt !== undefined) doc.alt = String(body.alt || '').trim().slice(0, 240);
  if (body.caption !== undefined) doc.caption = String(body.caption || '').trim().slice(0, 400);
  await doc.save();

  if (oldPublicId && oldPublicId !== uploaded.publicId) {
    await deleteStoredImage({ provider: oldProvider, publicId: oldPublicId });
  }

  return presentMediaAsset(doc);
};

const deleteMediaAsset = async (id, actor) => {
  const doc = await assertMediaAccess(id, actor);
  const snapshot = presentMediaAsset(doc);

  if (await transformMediaReferences(doc) > 0) {
    throw new AppError(
      'This image is still assigned to website content. Remove its assignments before deleting it.',
      409
    );
  }

  await deleteStoredImage({ provider: doc.provider, publicId: doc.publicId });
  await MediaAsset.deleteOne({ _id: doc._id });

  return snapshot;
};

module.exports = {
  getPublicSiteCms,
  getPublicHotelCms,
  getConfig,
  saveDraftConfig,
  publishConfig,
  unpublishConfig,
  discardDraftConfig,
  listContentItems,
  createContentItem,
  updateContentItem,
  setContentItemStatus,
  reorderContentItems,
  deleteContentItem,
  listMedia,
  uploadMediaBatch,
  updateMediaMetadata,
  replaceMediaFile,
  deleteMediaAsset,
};
