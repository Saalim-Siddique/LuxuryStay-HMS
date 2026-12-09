'use strict';

const mongoose = require('mongoose');
const { CMS_SCOPE, CMS_STATUS } = require('../../config/constants');

const cmsSiteConfigSchema = new mongoose.Schema(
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
    status: {
      type: String,
      enum: Object.values(CMS_STATUS),
      default: CMS_STATUS.DRAFT,
    },
    hasUnpublishedChanges: {
      type: Boolean,
      default: false,
    },
    draftData: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    publishedData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    publishedBy: {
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
        return ret;
      },
    },
  }
);

cmsSiteConfigSchema.index(
  { scope: 1 },
  { unique: true, partialFilterExpression: { scope: CMS_SCOPE.GLOBAL } }
);
cmsSiteConfigSchema.index(
  { hotelId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      scope: CMS_SCOPE.HOTEL,
      hotelId: { $type: 'objectId' },
    },
  }
);

module.exports =
  mongoose.models.CmsSiteConfig ||
  mongoose.model('CmsSiteConfig', cmsSiteConfigSchema, 'cms_site_configs');
