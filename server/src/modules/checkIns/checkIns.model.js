'use strict';

const mongoose = require('mongoose');

const companionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Companion name is required.'],
      trim: true,
      maxlength: 120,
    },
    idType: {
      type: String,
      enum: {
        values: ['passport', 'nationalId', 'driversLicense', 'other'],
        message: 'Invalid companion identification type.',
      },
      default: 'other',
    },
    idNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: null,
    },
  },
  { _id: true }
);

const checkInSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking is required.'],
      unique: true,
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      required: [true, 'Guest is required.'],
      index: true,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: [true, 'Room is required.'],
    },
    checkInTime: {
      type: Date,
      required: [true, 'Check-in time is required.'],
      default: Date.now,
    },
    checkOutTime: {
      type: Date,
      default: null,
    },
    isWalkIn: {
      type: Boolean,
      default: false,
    },
    keyCardNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: null,
    },
    idVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    idType: {
      type: String,
      enum: {
        values: ['passport', 'nationalId', 'driversLicense', 'other'],
        message: 'Invalid identification document type.',
      },
      required: [true, 'Identification type is required for check-in.'],
    },
    idNumber: {
      type: String,
      required: [true, 'Identification number is required for check-in.'],
      trim: true,
      maxlength: 60,
    },
    idExpiry: {
      type: Date,
      default: null,
    },
    companions: {
      type: [companionSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    checkedInBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Responsible check-in staff member is required.'],
    },
    checkedOutBy: {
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
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

checkInSchema.index({ hotelId: 1, roomId: 1 });
checkInSchema.index({ hotelId: 1, checkInTime: -1 });
checkInSchema.index({ hotelId: 1, checkOutTime: 1 });
checkInSchema.index({ guestId: 1, checkInTime: -1 });
// Guarantee at the DB index level that a room can never hold two concurrent active check-ins.
checkInSchema.index(
  { roomId: 1 },
  { unique: true, partialFilterExpression: { checkOutTime: null } }
);

module.exports = mongoose.models.CheckIn || mongoose.model('CheckIn', checkInSchema);
