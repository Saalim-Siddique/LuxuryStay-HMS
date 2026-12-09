'use strict';

const mongoose = require('mongoose');
const { INVOICE_STATUS, INVOICE_LINE_CATEGORY } = require('../../config/constants');

const lineItemSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: [true, 'Line item description is required.'],
      trim: true,
      maxlength: 250,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required.'],
      min: [1, 'Quantity must be at least 1.'],
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required.'],
      min: [0, 'Unit price cannot be negative.'],
    },
    total: {
      type: Number,
      required: [true, 'Line item total is required.'],
      min: [0, 'Line item total cannot be negative.'],
    },
    category: {
      type: String,
      enum: {
        values: Object.values(INVOICE_LINE_CATEGORY),
        message: 'Invalid line item category.',
      },
      default: INVOICE_LINE_CATEGORY.SERVICE,
    },
    serviceDate: {
      type: Date,
      default: Date.now,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    addedByName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    serviceRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceRequest',
      default: null,
    },
    eligibleForServiceCharge: {
      type: Boolean,
      default: true,
    },
    isTaxable: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: [true, 'Invoice number is required.'],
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
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking is required.'],
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      required: [true, 'Guest is required.'],
      index: true,
    },
    // Immutable snapshots captured at invoice generation so later profile/price edits never alter historical invoices.
    hotelSnapshot: {
      name: { type: String, default: '' },
      slug: { type: String, default: '' },
      address: { type: mongoose.Schema.Types.Mixed, default: {} },
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
      currency: { type: String, default: 'USD' },
      taxRate: { type: Number, default: 0 },
    },
    guestSnapshot: {
      firstName: { type: String, default: '' },
      lastName: { type: String, default: '' },
      fullName: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: null },
      address: { type: mongoose.Schema.Types.Mixed, default: {} },
      idType: { type: String, default: null },
      idNumber: { type: String, default: null },
    },
    bookingSnapshot: {
      bookingNumber: { type: String, default: '' },
      roomId: { type: mongoose.Schema.Types.ObjectId, default: null },
      roomNumber: { type: String, default: null },
      roomTypeName: { type: String, default: '' },
      checkInDate: { type: Date, default: null },
      checkOutDate: { type: Date, default: null },
      totalNights: { type: Number, default: 1 },
      adults: { type: Number, default: 1 },
      children: { type: Number, default: 0 },
      ratePerNight: { type: Number, default: 0 },
      source: { type: String, default: 'online' },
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
    lineItems: {
      type: [lineItemSchema],
      default: [],
    },
    subtotal: {
      type: Number,
      required: true,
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
      required: true,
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
      required: true,
      min: [0, 'Total amount cannot be negative.'],
    },
    amountPaid: {
      type: Number,
      default: 0,
      min: [0, 'Amount paid cannot be negative.'],
    },
    balanceDue: {
      type: Number,
      required: true,
      min: [0, 'Balance due cannot be negative.'],
    },
    refundableCredit: {
      type: Number,
      default: 0,
      min: [0, 'Refundable credit cannot be negative.'],
    },
    isCancellationInvoice: {
      type: Boolean,
      default: false,
    },
    pricingSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(INVOICE_STATUS),
        message: 'Invalid invoice status.',
      },
      default: INVOICE_STATUS.DRAFT,
    },
    issuedAt: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    voidReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    voidedAt: {
      type: Date,
      default: null,
    },
    voidedBy: {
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
    generatedBy: {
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

invoiceSchema.index({ hotelId: 1, status: 1 });
invoiceSchema.index({ guestId: 1, createdAt: -1 });
// Prevent duplicate non-void invoices for the same booking/stay.
invoiceSchema.index(
  { bookingId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: {
        $in: [
          INVOICE_STATUS.DRAFT,
          INVOICE_STATUS.ISSUED,
          INVOICE_STATUS.PARTIALLY_PAID,
          INVOICE_STATUS.PAID,
        ],
      },
    },
  }
);

module.exports = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
