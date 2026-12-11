'use strict';

const mongoose = require('mongoose');
const {
  ADDITIONAL_SERVICE_LINE_CATEGORIES,
  DEFAULT_PRICING_POLICY,
  DEFAULT_SETTINGS,
  PRICING_POLICY_ENUMS,
} = require('../../config/constants');

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const PREFIX_PATTERN = /^[A-Z0-9-]{2,12}$/;

const pricingPolicySchema = new mongoose.Schema(
  {
    standardTax: {
      enabled: { type: Boolean, default: DEFAULT_PRICING_POLICY.standardTax.enabled },
      rate: {
        type: Number,
        min: [0, 'Standard tax rate cannot be negative.'],
        max: [100, 'Standard tax rate cannot exceed 100.'],
        default: DEFAULT_PRICING_POLICY.standardTax.rate,
      },
      applyToServiceCharge: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.standardTax.applyToServiceCharge,
      },
      applyToResortFee: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.standardTax.applyToResortFee,
      },
      applyToCityTax: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.standardTax.applyToCityTax,
      },
      applyToAdditionalServices: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.standardTax.applyToAdditionalServices,
      },
    },
    serviceCharge: {
      enabled: { type: Boolean, default: DEFAULT_PRICING_POLICY.serviceCharge.enabled },
      rate: {
        type: Number,
        min: [0, 'Service charge percentage cannot be negative.'],
        max: [100, 'Service charge percentage cannot exceed 100.'],
        default: DEFAULT_PRICING_POLICY.serviceCharge.rate,
      },
      appliesTo: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.SERVICE_CHARGE_APPLIES_TO),
        default: DEFAULT_PRICING_POLICY.serviceCharge.appliesTo,
      },
      taxable: { type: Boolean, default: DEFAULT_PRICING_POLICY.serviceCharge.taxable },
    },
    resortFee: {
      enabled: { type: Boolean, default: DEFAULT_PRICING_POLICY.resortFee.enabled },
      amount: {
        type: Number,
        min: [0, 'Resort fee amount cannot be negative.'],
        default: DEFAULT_PRICING_POLICY.resortFee.amount,
      },
      basis: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.RESORT_FEE_BASIS),
        default: DEFAULT_PRICING_POLICY.resortFee.basis,
      },
      taxable: { type: Boolean, default: DEFAULT_PRICING_POLICY.resortFee.taxable },
    },
    cityTax: {
      enabled: { type: Boolean, default: DEFAULT_PRICING_POLICY.cityTax.enabled },
      amount: {
        type: Number,
        min: [0, 'City tax amount cannot be negative.'],
        default: DEFAULT_PRICING_POLICY.cityTax.amount,
      },
      basis: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.CITY_TAX_BASIS),
        default: DEFAULT_PRICING_POLICY.cityTax.basis,
      },
      exemptChildren: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.cityTax.exemptChildren,
      },
      taxable: { type: Boolean, default: DEFAULT_PRICING_POLICY.cityTax.taxable },
    },
    cancellationFee: {
      enabled: { type: Boolean, default: DEFAULT_PRICING_POLICY.cancellationFee.enabled },
      percentage: {
        type: Number,
        min: [0, 'Cancellation fee percentage cannot be negative.'],
        max: [100, 'Cancellation fee percentage cannot exceed 100.'],
        default: DEFAULT_PRICING_POLICY.cancellationFee.percentage,
      },
      basis: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.CANCELLATION_FEE_BASIS),
        default: DEFAULT_PRICING_POLICY.cancellationFee.basis,
      },
      freeCancellationHours: {
        type: Number,
        min: [0, 'Free cancellation hours cannot be negative.'],
        max: [720, 'Free cancellation hours cannot exceed 720.'],
        default: DEFAULT_PRICING_POLICY.cancellationFee.freeCancellationHours,
      },
    },
    calculationPreferences: {
      includeAdditionalServicesInServiceCharge: {
        type: Boolean,
        default: DEFAULT_PRICING_POLICY.calculationPreferences.includeAdditionalServicesInServiceCharge,
      },
      discountApplication: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.DISCOUNT_APPLICATION),
        default: DEFAULT_PRICING_POLICY.calculationPreferences.discountApplication,
      },
      discountTaxApplication: {
        type: String,
        enum: Object.values(PRICING_POLICY_ENUMS.DISCOUNT_TAX_APPLICATION),
        default: DEFAULT_PRICING_POLICY.calculationPreferences.discountTaxApplication,
      },
      eligibleServiceCategories: {
        type: [String],
        enum: ADDITIONAL_SERVICE_LINE_CATEGORIES,
        default: () => [...ADDITIONAL_SERVICE_LINE_CATEGORIES],
      },
    },
  },
  { _id: false }
);

const bookingPolicySchema = new mongoose.Schema(
  {
    minAdvanceBookingHours: {
      type: Number,
      min: [0, 'Minimum advance booking hours cannot be negative.'],
      max: [720, 'Minimum advance booking hours cannot exceed 720.'],
      default: DEFAULT_SETTINGS.MIN_ADVANCE_BOOKING_HOURS,
    },
    maxAdvanceBookingDays: {
      type: Number,
      min: [1, 'Maximum advance booking days must be at least 1.'],
      max: [1095, 'Maximum advance booking days cannot exceed 1095.'],
      default: DEFAULT_SETTINGS.MAX_ADVANCE_BOOKING_DAYS,
    },
    cancellationWindowHours: {
      type: Number,
      min: [0, 'Cancellation window hours cannot be negative.'],
      max: [720, 'Cancellation window hours cannot exceed 720.'],
      default: DEFAULT_SETTINGS.CANCELLATION_WINDOW_HOURS,
    },
    cancellationFeePercent: {
      type: Number,
      min: [0, 'Cancellation fee percentage cannot be negative.'],
      max: [100, 'Cancellation fee percentage cannot exceed 100.'],
      default: DEFAULT_SETTINGS.CANCELLATION_FEE_PERCENT,
    },
  },
  { _id: false }
);

const settingsSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: ['hotel', 'system'],
      default: 'hotel',
      required: true,
    },
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      default: null,
    },
    // ── Hotel operational & billing settings ──────────────────────────────────
    checkInTime: {
      type: String,
      default: DEFAULT_SETTINGS.CHECK_IN_TIME,
      match: [TIME_PATTERN, 'Check-in time must use HH:MM format.'],
    },
    checkOutTime: {
      type: String,
      default: DEFAULT_SETTINGS.CHECK_OUT_TIME,
      match: [TIME_PATTERN, 'Check-out time must use HH:MM format.'],
    },
    defaultCurrency: {
      type: String,
      default: DEFAULT_SETTINGS.DEFAULT_CURRENCY,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    taxRate: {
      type: Number,
      min: [0, 'Tax rate cannot be negative.'],
      max: [100, 'Tax rate cannot exceed 100.'],
      default: DEFAULT_SETTINGS.TAX_RATE,
    },
    serviceChargeRate: {
      type: Number,
      min: [0, 'Service charge rate cannot be negative.'],
      max: [100, 'Service charge rate cannot exceed 100.'],
      default: DEFAULT_SETTINGS.SERVICE_CHARGE_RATE,
    },
    resortFeePerNight: {
      type: Number,
      min: [0, 'Resort fee cannot be negative.'],
      default: 0,
    },
    cityTaxPerGuestNight: {
      type: Number,
      min: [0, 'City tax cannot be negative.'],
      default: 0,
    },
    invoicePrefix: {
      type: String,
      default: DEFAULT_SETTINGS.INVOICE_PREFIX,
      uppercase: true,
      trim: true,
      match: [PREFIX_PATTERN, 'Invoice prefix must be 2-12 alphanumeric/hyphen characters.'],
    },
    bookingPrefix: {
      type: String,
      default: DEFAULT_SETTINGS.BOOKING_PREFIX,
      uppercase: true,
      trim: true,
      match: [PREFIX_PATTERN, 'Booking prefix must be 2-12 alphanumeric/hyphen characters.'],
    },
    bookingPolicy: {
      type: bookingPolicySchema,
      default: () => ({}),
    },
    pricingPolicy: {
      type: pricingPolicySchema,
      default: () => ({}),
    },
    emailNotifications: {
      type: Boolean,
      default: true,
    },
    smsNotifications: {
      type: Boolean,
      default: false,
    },
    autoAssignHousekeepingOnCheckout: {
      type: Boolean,
      default: true,
    },
    requireSupervisorVerificationForHousekeeping: {
      type: Boolean,
      default: true,
    },
    maintenanceAutoBlockRoom: {
      type: Boolean,
      default: true,
    },
    allowWalkInCheckIn: {
      type: Boolean,
      default: true,
    },
    // ── Platform / system-wide settings (scope: 'system') ─────────────────────
    brandName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'LuxuryStay Hospitality',
    },
    supportEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: 'concierge@luxurystay.com',
    },
    supportPhone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: null,
    },
    supportAddress: {
      street: { type: String, trim: true, maxlength: 200, default: '' },
      city: { type: String, trim: true, maxlength: 100, default: '' },
      state: { type: String, trim: true, maxlength: 100, default: '' },
      country: { type: String, trim: true, maxlength: 100, default: '' },
      postalCode: { type: String, trim: true, maxlength: 20, default: '' },
    },
    defaultTaxRate: {
      type: Number,
      min: [0, 'Default tax rate cannot be negative.'],
      max: [100, 'Default tax rate cannot exceed 100.'],
      default: DEFAULT_SETTINGS.TAX_RATE,
    },
    defaultServiceChargeRate: {
      type: Number,
      min: [0, 'Default service charge rate cannot be negative.'],
      max: [100, 'Default service charge rate cannot exceed 100.'],
      default: DEFAULT_SETTINGS.SERVICE_CHARGE_RATE,
    },
    defaultCancellationWindowHours: {
      type: Number,
      min: [0, 'Default cancellation window hours cannot be negative.'],
      max: [720, 'Default cancellation window hours cannot exceed 720.'],
      default: DEFAULT_SETTINGS.CANCELLATION_WINDOW_HOURS,
    },
    defaultCancellationFeePercent: {
      type: Number,
      min: [0, 'Default cancellation fee cannot be negative.'],
      max: [100, 'Default cancellation fee cannot exceed 100.'],
      default: DEFAULT_SETTINGS.CANCELLATION_FEE_PERCENT,
    },
    defaultPricingPolicy: {
      type: pricingPolicySchema,
      default: () => ({}),
    },
    auditRetentionDays: {
      type: Number,
      min: [30, 'Audit retention must be at least 30 days.'],
      max: [3650, 'Audit retention cannot exceed 3650 days.'],
      default: 730,
    },
    notificationRetentionDays: {
      type: Number,
      min: [7, 'Notification retention must be at least 7 days.'],
      max: [730, 'Notification retention cannot exceed 730 days.'],
      default: 90,
    },
    allowGuestSelfRegistration: {
      type: Boolean,
      default: true,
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
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

settingsSchema.index(
  { hotelId: 1 },
  { unique: true, partialFilterExpression: { scope: 'hotel', hotelId: { $type: 'objectId' } } }
);
settingsSchema.index(
  { scope: 1 },
  { unique: true, partialFilterExpression: { scope: 'system' } }
);

module.exports = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);
