'use strict';

const mongoose = require('mongoose');
const { CMS_SCOPE } = require('../../config/constants');

const mediaAssetSchema = new mongoose.Schema(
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
    provider: {
      type: String,
      enum: ['cloudinary', 'local', 'static'],
      default: 'cloudinary',
    },
    url: {
      type: String,
      required: [true, 'Media URL is required.'],
      trim: true,
      maxlength: 1000,
    },
    publicId: {
      type: String,
      required: [true, 'Media publicId is required.'],
      trim: true,
      maxlength: 500,
    },
    folder: {
      type: String,
      trim: true,
      maxlength: 200,
      default: 'general',
    },
    originalName: {
      type: String,
      trim: true,
      maxlength: 260,
      default: '',
    },
    mimeType: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'image/jpeg',
    },
    format: {
      type: String,
      trim: true,
      maxlength: 20,
      default: null,
    },
    bytes: {
      type: Number,
      min: 0,
      default: 0,
    },
    width: {
      type: Number,
      min: 0,
      default: null,
    },
    height: {
      type: Number,
      min: 0,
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
    tags: {
      type: [String],
      default: [],
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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

mediaAssetSchema.index({ scope: 1, hotelId: 1, isActive: 1, createdAt: -1 });
mediaAssetSchema.index({ tags: 1 });

module.exports =
  mongoose.models.MediaAsset ||
  mongoose.model('MediaAsset', mediaAssetSchema, 'cms_media');
