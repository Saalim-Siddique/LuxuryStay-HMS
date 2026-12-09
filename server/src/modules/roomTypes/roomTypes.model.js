'use strict';

const mongoose = require('mongoose');
const {
  mediaItemSchema,
  seoSchema,
  syncLegacyGalleryFields,
} = require('../../utils/mediaSchema');

const slugify = (value = '') =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);

const roomTypeSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Room type name is required.'],
      trim: true,
      maxlength: [100, 'Room type name cannot exceed 100 characters.'],
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 100,
    },
    category: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Suite & Room',
    },
    tagline: {
      type: String,
      trim: true,
      maxlength: 220,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    maxOccupancy: {
      type: Number,
      required: [true, 'Maximum occupancy is required.'],
      min: [1, 'Maximum occupancy must be at least 1.'],
      max: [20, 'Maximum occupancy cannot exceed 20.'],
    },
    basePrice: {
      type: Number,
      required: [true, 'Base price is required.'],
      min: [0, 'Base price cannot be negative.'],
    },
    coverImage: { type: String, trim: true, default: null },
    images: { type: [String], default: [] },
    media: { type: [mediaItemSchema], default: [] },
    amenities: { type: [String], default: [] },
    size: {
      type: Number,
      min: [0, 'Room size cannot be negative.'],
      default: null,
    },
    bedConfiguration: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    view: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    floorRange: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    seo: {
      type: seoSchema,
      default: () => ({}),
    },
    isActive: {
      type: Boolean,
      default: true,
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

// Room type names are unique within a hotel.
roomTypeSchema.index({ hotelId: 1, name: 1 }, { unique: true });
roomTypeSchema.index({ hotelId: 1, slug: 1 }, { unique: true, sparse: true });
roomTypeSchema.index({ hotelId: 1, isActive: 1, displayOrder: 1 });
roomTypeSchema.index({ hotelId: 1, basePrice: 1 });

roomTypeSchema.pre('validate', function syncRoomTypeCmsFields() {
  if (this.name && !this.slug) {
    this.slug = slugify(this.name);
  }
  syncLegacyGalleryFields(this, { coverField: 'coverImage', imagesField: 'images' });
});

roomTypeSchema.statics.slugify = slugify;

module.exports = mongoose.models.RoomType || mongoose.model('RoomType', roomTypeSchema);
