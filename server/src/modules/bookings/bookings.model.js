'use strict';

const mongoose = require('mongoose');
const { BOOKING_STATUS, BOOKING_SOURCE } = require('../../config/constants');

const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: {
      type: String,
      required: [true, 'Booking number is required.'],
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
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
      index: true,
    },
    roomTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomType',
      required: [true, 'Room type is required.'],
      index: true,
    },
    checkInDate: {
      type: Date,
      required: [true, 'Check-in date is required.'],
    },
    checkOutDate: {
      type: Date,
      required: [true, 'Check-out date is required.'],
    },
    adults: {
      type: Number,
      required: [true, 'Number of adults is required.'],
      min: [1, 'At least 1 adult is required.'],
      max: [20, 'Adults count cannot exceed 20.'],
    },
    children: {
      type: Number,
      default: 0,
      min: [0, 'Children count cannot be negative.'],
      max: [20, 'Children count cannot exceed 20.'],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(BOOKING_STATUS),
        message: 'Invalid booking status.',
      },
      default: BOOKING_STATUS.PENDING,
    },
    source: {
      type: String,
      enum: {
        values: Object.values(BOOKING_SOURCE),
        message: 'Invalid booking source.',
      },
      default: BOOKING_SOURCE.ONLINE,
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    taxRate: {
      type: Number,
      default: 0,
      min: [0, 'Tax rate cannot be negative.'],
      max: [100, 'Tax rate cannot exceed 100.'],
    },
    ratePerNight: {
      type: Number,
      required: [true, 'Rate per night is required.'],
      min: [0, 'Rate per night cannot be negative.'],
    },
    totalNights: {
      type: Number,
      required: [true, 'Total nights is required.'],
      min: [1, 'Minimum stay is 1 night.'],
    },
    subtotal: {
      type: Number,
      required: [true, 'Subtotal is required.'],
      min: [0, 'Subtotal cannot be negative.'],
    },
    serviceChargeAmount: {
      type: Number,
      default: 0,
      min: [0, 'Service charge amount cannot be negative.'],
    },
    resortFeeAmount: {
      type: Number,
      default: 0,
      min: [0, 'Resort fee amount cannot be negative.'],
    },
    cityTaxAmount: {
      type: Number,
      default: 0,
      min: [0, 'City tax amount cannot be negative.'],
    },
    feesTotal: {
      type: Number,
      default: 0,
      min: [0, 'Fees total cannot be negative.'],
    },
    taxAmount: {
      type: Number,
      required: [true, 'Tax amount is required.'],
      min: [0, 'Tax amount cannot be negative.'],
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
    totalAmount: {
      type: Number,
      required: [true, 'Total amount is required.'],
      min: [0, 'Total amount cannot be negative.'],
    },
    depositAmount: {
      type: Number,
      default: 0,
      min: [0, 'Deposit amount cannot be negative.'],
    },
    amountPaid: {
      type: Number,
      default: 0,
      min: [0, 'Amount paid cannot be negative.'],
    },
    balanceDue: {
      type: Number,
      required: [true, 'Balance due is required.'],
      min: [0, 'Balance due cannot be negative.'],
    },
    refundableCredit: {
      type: Number,
      default: 0,
      min: [0, 'Refundable credit cannot be negative.'],
    },
    cancellationFeeAmount: {
      type: Number,
      default: 0,
      min: [0, 'Cancellation fee amount cannot be negative.'],
    },
    cancellationSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    pricingSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    repricingHistory: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    specialRequests: {
      type: String,
      trim: true,
      maxlength: [2000, 'Special requests cannot exceed 2000 characters.'],
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelledByGuest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    confirmedAt: {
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

bookingSchema.index({ hotelId: 1, status: 1 });
bookingSchema.index({ hotelId: 1, roomId: 1, checkInDate: 1, checkOutDate: 1 });
bookingSchema.index({ guestId: 1, createdAt: -1 });
bookingSchema.index({ checkInDate: 1, checkOutDate: 1 });

bookingSchema.pre('validate', function validateDateOrder() {
  if (this.checkInDate && this.checkOutDate) {
    if (new Date(this.checkOutDate).getTime() <= new Date(this.checkInDate).getTime()) {
      throw new Error('Check-out date must be later than check-in date.');
    }
  }
});

module.exports = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
