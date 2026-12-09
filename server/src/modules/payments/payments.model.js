'use strict';

const mongoose = require('mongoose');
const { PAYMENT_METHOD, PAYMENT_STATUS } = require('../../config/constants');

const refundEntrySchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Refund amount must be positive.'],
    },
    reason: {
      type: String,
      required: [true, 'Refund reason is required.'],
      trim: true,
      maxlength: 500,
    },
    referenceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    refundedAt: {
      type: Date,
      default: Date.now,
    },
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { _id: true }
);

const paymentSchema = new mongoose.Schema(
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
      index: true,
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
      index: true,
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      required: [true, 'Guest is required.'],
      index: true,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required.'],
      min: [0.01, 'Payment amount must be greater than zero.'],
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    method: {
      type: String,
      required: [true, 'Payment method is required.'],
      enum: {
        values: Object.values(PAYMENT_METHOD),
        message: 'Invalid payment method.',
      },
    },
    status: {
      type: String,
      enum: {
        values: Object.values(PAYMENT_STATUS),
        message: 'Invalid payment status.',
      },
      default: PAYMENT_STATUS.COMPLETED,
    },
    transactionId: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    referenceNumber: {
      type: String,
      required: [true, 'Payment reference number is required.'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Responsible staff member is required.'],
    },
    refundedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Refunded amount cannot be negative.'],
    },
    refundReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    refundedAt: {
      type: Date,
      default: null,
    },
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    refundHistory: {
      type: [refundEntrySchema],
      default: [],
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

paymentSchema.index({ hotelId: 1, status: 1 });
paymentSchema.index({ guestId: 1, createdAt: -1 });
paymentSchema.index(
  { bookingId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
paymentSchema.index(
  { transactionId: 1 },
  { unique: true, partialFilterExpression: { transactionId: { $type: 'string' } } }
);

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
