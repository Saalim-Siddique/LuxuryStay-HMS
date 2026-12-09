'use strict';

const mongoose = require('mongoose');
const {
  NOTIFICATION_TYPE,
  NOTIFICATION_RECIPIENT_TYPE,
} = require('../../config/constants');

const NOTIFICATION_RETENTION_DAYS = 90;

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Recipient is required.'],
      index: true,
    },
    recipientType: {
      type: String,
      enum: {
        values: Object.values(NOTIFICATION_RECIPIENT_TYPE),
        message: 'Invalid notification recipient type.',
      },
      required: [true, 'Recipient type is required.'],
    },
    recipientRole: {
      type: String,
      trim: true,
      default: null,
    },
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      default: null,
      index: true,
    },
    type: {
      type: String,
      enum: {
        values: Object.values(NOTIFICATION_TYPE),
        message: 'Invalid notification type.',
      },
      default: NOTIFICATION_TYPE.SYSTEM,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required.'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters.'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required.'],
      trim: true,
      maxlength: [1000, 'Message cannot exceed 1000 characters.'],
    },
    link: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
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
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ recipientId: 1, recipientType: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, recipientType: 1, createdAt: -1 });
notificationSchema.index({ hotelId: 1, type: 1, createdAt: -1 });
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 }
);

module.exports =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
