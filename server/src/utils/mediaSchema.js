'use strict';

const mongoose = require('mongoose');
const { isCloudinaryImageUrl } = require('./imagePolicy');

const mediaItemSchema = new mongoose.Schema(
  {
    mediaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MediaAsset',
      default: null,
    },
    url: {
      type: String,
      required: [true, 'Image URL is required.'],
      trim: true,
      maxlength: 1000,
    },
    publicId: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    alt: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    caption: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const seoSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 320,
      default: '',
    },
    ogImage: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  { _id: false }
);

/**
 * Normalizes mixed gallery inputs (plain URLs or structured media objects),
 * ensures stable ordering and exactly one primary image when items exist.
 */
const normalizeMediaList = (items = []) => {
  if (!Array.isArray(items)) return [];

  const cleaned = items
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const url = entry.trim();
        if (!url) return null;
        return {
          mediaId: null,
          url,
          publicId: null,
          alt: '',
          caption: '',
          isPrimary: idx === 0,
          order: idx,
        };
      }
      if (!entry || typeof entry !== 'object') return null;
      const url = String(entry.url || '').trim();
      if (!url) return null;
      return {
        mediaId:
          entry.mediaId && mongoose.isValidObjectId(entry.mediaId)
            ? entry.mediaId
            : null,
        url,
        publicId: entry.publicId ? String(entry.publicId).trim() : null,
        alt: entry.alt ? String(entry.alt).trim().slice(0, 240) : '',
        caption: entry.caption ? String(entry.caption).trim().slice(0, 400) : '',
        isPrimary: Boolean(entry.isPrimary),
        order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : idx,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));

  if (cleaned.length > 0 && !cleaned.some((item) => item.isPrimary)) {
    cleaned[0].isPrimary = true;
  } else if (cleaned.length > 0) {
    let seenPrimary = false;
    for (const item of cleaned) {
      if (item.isPrimary && !seenPrimary) {
        seenPrimary = true;
      } else {
        item.isPrimary = false;
      }
    }
  }

  return cleaned;
};

const normalizeManagedMediaList = (items = []) =>
  normalizeMediaList(items).filter((item) => isCloudinaryImageUrl(item.url));

/**
 * Keeps legacy `coverImage` and `images: [String]` synced with `media: [mediaItemSchema]`.
 */
const syncLegacyGalleryFields = (doc, { coverField = 'coverImage', imagesField = 'images' } = {}) => {
  const rawMedia = Array.isArray(doc.media) ? doc.media : [];
  const media = normalizeManagedMediaList(rawMedia);
  if (rawMedia.length > 0) {
    if (media.length !== rawMedia.length) return;
    doc.media = media;
    const primary = media.find((m) => m.isPrimary) || media[0];
    if (coverField) doc[coverField] = primary?.url || null;
    if (imagesField) doc[imagesField] = media.map((m) => m.url);
    return;
  }

  const rawImages = Array.isArray(doc[imagesField]) ? doc[imagesField] : [];
  const legacyImages = normalizeManagedMediaList(
    rawImages.map((url, idx) => ({
      url,
      isPrimary: coverField && doc[coverField] ? url === doc[coverField] : idx === 0,
      order: idx,
    }))
  );
  if (rawImages.length > 0 && legacyImages.length !== rawImages.length) return;
  if (legacyImages.length > 0) {
    doc.media = legacyImages;
    const primary = legacyImages.find((m) => m.isPrimary) || legacyImages[0];
    if (coverField) doc[coverField] = primary?.url || null;
    if (imagesField) doc[imagesField] = legacyImages.map((m) => m.url);
    return;
  }

  const legacyCover = coverField
    ? normalizeManagedMediaList([{ url: doc[coverField], isPrimary: true, order: 0 }])
    : [];
  if (legacyCover.length > 0) {
    doc.media = legacyCover;
    const primary = legacyCover[0];
    if (coverField) doc[coverField] = primary?.url || null;
    if (imagesField) doc[imagesField] = [primary.url];
    return;
  }
};

module.exports = {
  mediaItemSchema,
  seoSchema,
  normalizeMediaList,
  normalizeManagedMediaList,
  syncLegacyGalleryFields,
};
