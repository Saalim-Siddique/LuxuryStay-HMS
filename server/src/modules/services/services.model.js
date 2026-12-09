'use strict';

const mongoose = require('mongoose');
const { SERVICE_CATEGORY } = require('../../config/constants');
const { mediaItemSchema } = require('../../utils/mediaSchema');

const serviceSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Service name is required.'],
      trim: true,
      maxlength: [120, 'Service name cannot exceed 120 characters.'],
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters.'],
      default: '',
    },
    subtitle: {
      type: String,
      trim: true,
      maxlength: [180, 'Subtitle cannot exceed 180 characters.'],
      default: '',
    },
    location: {
      type: String,
      trim: true,
      maxlength: [140, 'Location cannot exceed 140 characters.'],
      default: '',
    },
    category: {
      type: String,
      enum: {
        values: Object.values(SERVICE_CATEGORY),
        message: 'Invalid service category.',
      },
      required: [true, 'Service category is required.'],
      default: SERVICE_CATEGORY.OTHER,
    },
    price: {
      type: Number,
      required: [true, 'Service price is required.'],
      min: [0, 'Service price cannot be negative.'],
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    unit: {
      type: String,
      trim: true,
      maxlength: 60,
      default: 'per request',
    },
    image: {
      type: String,
      trim: true,
      default: null,
    },
    media: {
      type: mediaItemSchema,
      default: null,
    },
    showOnPublicWebsite: {
      type: Boolean,
      default: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    requiresActiveStay: {
      type: Boolean,
      default: true,
    },
    eligibleForServiceCharge: {
      type: Boolean,
      default: true,
    },
    isTaxable: {
      type: Boolean,
      default: true,
    },
    availabilityHours: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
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
    updatedBy: {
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
        delete ret.normalizedName;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        delete ret.normalizedName;
        return ret;
      },
    },
  }
);

serviceSchema.index({ hotelId: 1, normalizedName: 1 }, { unique: true });
serviceSchema.index({ hotelId: 1, category: 1 });
serviceSchema.index({ hotelId: 1, isActive: 1, isAvailable: 1 });

serviceSchema.pre('validate', function syncNormalizedName() {
  if (this.name) {
    this.normalizedName = String(this.name).trim().toLowerCase();
  }
});

module.exports = mongoose.models.Service || mongoose.model('Service', serviceSchema);
