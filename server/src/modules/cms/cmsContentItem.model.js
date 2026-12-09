'use strict';

const mongoose = require('mongoose');
const {
  CMS_CONTENT_TYPE,
  CMS_SCOPE,
  CMS_STATUS,
} = require('../../config/constants');
const { mediaItemSchema } = require('../../utils/mediaSchema');

const slugify = (value = '') =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);

const cmsContentItemSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: Object.values(CMS_SCOPE),
      required: true,
      default: CMS_SCOPE.GLOBAL,
    },
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      default: null,
    },
    type: {
      type: String,
      enum: Object.values(CMS_CONTENT_TYPE),
      required: [true, 'Content type is required.'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required.'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters.'],
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 100,
    },
    eyebrow: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    subtitle: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: '',
    },
    primaryImage: {
      type: mediaItemSchema,
      default: null,
    },
    gallery: {
      type: [mediaItemSchema],
      default: [],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: Object.values(CMS_STATUS),
      default: CMS_STATUS.DRAFT,
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

cmsContentItemSchema.index({
  scope: 1,
  hotelId: 1,
  type: 1,
  status: 1,
  isVisible: 1,
  displayOrder: 1,
});
cmsContentItemSchema.index({ scope: 1, hotelId: 1, type: 1, slug: 1 });

cmsContentItemSchema.pre('validate', function syncItemFields() {
  if (this.title && !this.slug) {
    this.slug = slugify(this.title) || `item-${Date.now()}`;
  }
  if (Array.isArray(this.gallery) && this.gallery.length > 0 && !this.primaryImage?.url) {
    const primary = this.gallery.find((img) => img.isPrimary) || this.gallery[0];
    if (primary) {
      this.primaryImage = {
        mediaId: primary.mediaId || null,
        url: primary.url,
        publicId: primary.publicId || null,
        alt: primary.alt || this.title,
        caption: primary.caption || '',
        isPrimary: true,
        order: 0,
      };
    }
  }
});

cmsContentItemSchema.statics.slugify = slugify;

module.exports =
  mongoose.models.CmsContentItem ||
  mongoose.model('CmsContentItem', cmsContentItemSchema, 'cms_content_items');
