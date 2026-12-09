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
    .slice(0, 80);

const hotelSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Hotel name is required.'],
      trim: true,
      maxlength: [120, 'Hotel name cannot exceed 120 characters.'],
    },
    slug: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 90,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    tagline: {
      type: String,
      trim: true,
      maxlength: 220,
      default: '',
    },
    propertyType: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    region: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    editorialStory: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: '',
    },
    highlights: {
      type: [String],
      default: [],
    },
    policies: {
      cancellation: { type: String, trim: true, maxlength: 600, default: '' },
      children: { type: String, trim: true, maxlength: 600, default: '' },
      pets: { type: String, trim: true, maxlength: 600, default: '' },
    },
    address: {
      street: { type: String, trim: true, maxlength: 200, default: '' },
      city: { type: String, required: [true, 'City is required.'], trim: true, maxlength: 100 },
      state: { type: String, trim: true, maxlength: 100, default: '' },
      country: { type: String, required: [true, 'Country is required.'], trim: true, maxlength: 100 },
      postalCode: { type: String, trim: true, maxlength: 20, default: '' },
    },
    phone: {
      type: String,
      required: [true, 'Hotel phone is required.'],
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      required: [true, 'Hotel email is required.'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Hotel email must be a valid email address.'],
    },
    website: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
    },
    starRating: {
      type: Number,
      min: [1, 'Star rating must be at least 1.'],
      max: [5, 'Star rating cannot exceed 5.'],
      default: 5,
    },
    coverImage: { type: String, trim: true, default: null },
    images: { type: [String], default: [] },
    media: { type: [mediaItemSchema], default: [] },
    amenities: { type: [String], default: [] },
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
    checkInTime: {
      type: String,
      default: '14:00',
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Check-in time must use HH:MM format.'],
    },
    checkOutTime: {
      type: String,
      default: '11:00',
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Check-out time must use HH:MM format.'],
    },
    currency: {
      type: String,
      default: 'PKR',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    taxRate: {
      type: Number,
      min: [0, 'Tax rate cannot be negative.'],
      max: [100, 'Tax rate cannot exceed 100.'],
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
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

// ── Indexes ──────────────────────────────────────────────────────────────────
hotelSchema.index({ isActive: 1 });
hotelSchema.index({ 'address.city': 1, 'address.country': 1 });
hotelSchema.index({ name: 1 });

// ── Derived slug & gallery sync ──────────────────────────────────────────────
hotelSchema.pre('validate', function generateSlug() {
  // The required-name validator reports a missing name; do not mask it here.
  if (!this.name) return;
  if (!this.slug) this.slug = slugify(this.name);
  if (!this.slug) throw new Error('A URL slug could not be generated from the hotel name.');
  syncLegacyGalleryFields(this, { coverField: 'coverImage', imagesField: 'images' });
});

hotelSchema.statics.slugify = slugify;

module.exports = mongoose.models.Hotel || mongoose.model('Hotel', hotelSchema);
