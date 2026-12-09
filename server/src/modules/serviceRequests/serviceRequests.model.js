'use strict';

const mongoose = require('mongoose');
const { SERVICE_REQUEST_STATUS } = require('../../config/constants');

const serviceRequestHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    status: {
      type: String,
      enum: Object.values(SERVICE_REQUEST_STATUS),
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    changedByName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    changedByRole: {
      type: String,
      trim: true,
      maxlength: 40,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const serviceRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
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
      index: true,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service is required.'],
    },
    serviceSnapshot: {
      name: { type: String, required: true },
      category: { type: String, required: true },
      unit: { type: String, default: 'per request' },
      unitPrice: { type: Number, required: true, min: 0 },
      eligibleForServiceCharge: { type: Boolean, default: true },
      isTaxable: { type: Boolean, default: true },
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Quantity must be at least 1.'],
      max: [100, 'Quantity cannot exceed 100.'],
      default: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: [0, 'Unit price cannot be negative.'],
    },
    totalPrice: {
      type: Number,
      required: true,
      min: [0, 'Total price cannot be negative.'],
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    isComplimentary: {
      type: Boolean,
      default: false,
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, 'Discount amount cannot be negative.'],
    },
    discountReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null,
    },
    chargeableAmount: {
      type: Number,
      required: true,
      min: [0, 'Chargeable amount cannot be negative.'],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(SERVICE_REQUEST_STATUS),
        message: 'Invalid service request status.',
      },
      default: SERVICE_REQUEST_STATUS.PENDING,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    scheduledFor: {
      type: Date,
      default: null,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    handledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    completionNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    postedToInvoice: {
      type: Boolean,
      default: false,
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    invoiceLineItemId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    postedAt: {
      type: Date,
      default: null,
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    history: {
      type: [serviceRequestHistorySchema],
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

serviceRequestSchema.index({ hotelId: 1, status: 1, createdAt: -1 });
serviceRequestSchema.index({ guestId: 1, createdAt: -1 });
serviceRequestSchema.index({ bookingId: 1, status: 1 });
serviceRequestSchema.index({ assignedTo: 1, status: 1 });

module.exports =
  mongoose.models.ServiceRequest ||
  mongoose.model('ServiceRequest', serviceRequestSchema, 'serviceRequests');
