'use strict';

const mongoose = require('mongoose');

const ratingField = {
  type: Number,
  min: [1, 'Rating must be at least 1.'],
  max: [5, 'Rating cannot exceed 5.'],
  default: null,
};

const feedbackSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      required: [true, 'Guest is required.'],
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking is required.'],
      unique: true,
    },
    overallRating: {
      type: Number,
      required: [true, 'Overall rating is required.'],
      min: [1, 'Overall rating must be at least 1.'],
      max: [5, 'Overall rating cannot exceed 5.'],
    },
    ratings: {
      cleanliness: ratingField,
      service: ratingField,
      comfort: ratingField,
      location: ratingField,
      valueForMoney: ratingField,
    },
    title: {
      type: String,
      required: [true, 'Review title is required.'],
      trim: true,
      maxlength: [150, 'Title cannot exceed 150 characters.'],
    },
    comment: {
      type: String,
      required: [true, 'Review comment is required.'],
      trim: true,
      maxlength: [3000, 'Comment cannot exceed 3000 characters.'],
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isVerified: {
      type: Boolean,
      default: true,
    },
    moderationStatus: {
      type: String,
      enum: {
        values: ['published', 'hidden', 'flagged'],
        message: 'Invalid moderation status.',
      },
      default: 'published',
    },
    moderationNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    moderatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    moderatedAt: {
      type: Date,
      default: null,
    },
    managementReply: {
      type: String,
      trim: true,
      maxlength: [2000, 'Management reply cannot exceed 2000 characters.'],
      default: '',
    },
    repliedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    repliedAt: {
      type: Date,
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

feedbackSchema.index({ hotelId: 1, createdAt: -1 });
feedbackSchema.index({ hotelId: 1, isPublic: 1, moderationStatus: 1, createdAt: -1 });
feedbackSchema.index({ hotelId: 1, overallRating: -1 });
feedbackSchema.index({ guestId: 1, createdAt: -1 });

module.exports = mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema, 'feedback');
