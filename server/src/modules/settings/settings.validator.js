'use strict';

const { body, param, query } = require('express-validator');
const {
  ADDITIONAL_SERVICE_LINE_CATEGORIES,
  PRICING_POLICY_ENUMS,
} = require('../../config/constants');

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const PREFIX_PATTERN = /^[A-Za-z0-9-]{2,12}$/;
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;

const buildPricingPolicyValidators = (rootField) => [
  body(rootField).optional().isObject().withMessage(`${rootField} must be an object.`),
  // Standard Tax
  body(`${rootField}.standardTax`).optional().isObject().withMessage('standardTax must be an object.'),
  body(`${rootField}.standardTax.enabled`).optional().isBoolean().withMessage('standardTax.enabled must be a boolean.'),
  body(`${rootField}.standardTax.rate`)
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Standard tax percentage must be between 0 and 100.'),
  body(`${rootField}.standardTax.applyToServiceCharge`)
    .optional()
    .isBoolean()
    .withMessage('standardTax.applyToServiceCharge must be a boolean.'),
  body(`${rootField}.standardTax.applyToResortFee`)
    .optional()
    .isBoolean()
    .withMessage('standardTax.applyToResortFee must be a boolean.'),
  body(`${rootField}.standardTax.applyToCityTax`)
    .optional()
    .isBoolean()
    .withMessage('standardTax.applyToCityTax must be a boolean.'),
  body(`${rootField}.standardTax.applyToAdditionalServices`)
    .optional()
    .isBoolean()
    .withMessage('standardTax.applyToAdditionalServices must be a boolean.'),
  // Service Charge
  body(`${rootField}.serviceCharge`).optional().isObject().withMessage('serviceCharge must be an object.'),
  body(`${rootField}.serviceCharge.enabled`).optional().isBoolean().withMessage('serviceCharge.enabled must be a boolean.'),
  body(`${rootField}.serviceCharge.rate`)
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Service charge percentage must be between 0 and 100.'),
  body(`${rootField}.serviceCharge.appliesTo`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.SERVICE_CHARGE_APPLIES_TO))
    .withMessage('Invalid service charge applicability.'),
  body(`${rootField}.serviceCharge.taxable`)
    .optional()
    .isBoolean()
    .withMessage('serviceCharge.taxable must be a boolean.'),
  // Resort Fee
  body(`${rootField}.resortFee`).optional().isObject().withMessage('resortFee must be an object.'),
  body(`${rootField}.resortFee.enabled`).optional().isBoolean().withMessage('resortFee.enabled must be a boolean.'),
  body(`${rootField}.resortFee.amount`)
    .optional()
    .isFloat({ min: 0, max: 100000 })
    .withMessage('Resort fee amount must be 0 or greater.'),
  body(`${rootField}.resortFee.basis`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.RESORT_FEE_BASIS))
    .withMessage('Invalid resort fee calculation basis.'),
  body(`${rootField}.resortFee.taxable`)
    .optional()
    .isBoolean()
    .withMessage('resortFee.taxable must be a boolean.'),
  // City Tax
  body(`${rootField}.cityTax`).optional().isObject().withMessage('cityTax must be an object.'),
  body(`${rootField}.cityTax.enabled`).optional().isBoolean().withMessage('cityTax.enabled must be a boolean.'),
  body(`${rootField}.cityTax.amount`)
    .optional()
    .isFloat({ min: 0, max: 10000 })
    .withMessage('City tax amount must be 0 or greater.'),
  body(`${rootField}.cityTax.basis`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.CITY_TAX_BASIS))
    .withMessage('Invalid city tax calculation basis.'),
  body(`${rootField}.cityTax.exemptChildren`)
    .optional()
    .isBoolean()
    .withMessage('cityTax.exemptChildren must be a boolean.'),
  body(`${rootField}.cityTax.taxable`)
    .optional()
    .isBoolean()
    .withMessage('cityTax.taxable must be a boolean.'),
  // Cancellation Fee
  body(`${rootField}.cancellationFee`).optional().isObject().withMessage('cancellationFee must be an object.'),
  body(`${rootField}.cancellationFee.enabled`)
    .optional()
    .isBoolean()
    .withMessage('cancellationFee.enabled must be a boolean.'),
  body(`${rootField}.cancellationFee.percentage`)
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Cancellation fee percentage must be between 0 and 100.'),
  body(`${rootField}.cancellationFee.basis`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.CANCELLATION_FEE_BASIS))
    .withMessage('Invalid cancellation fee calculation basis.'),
  body(`${rootField}.cancellationFee.freeCancellationHours`)
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('Free cancellation deadline must be between 0 and 720 hours.'),
  // Calculation Preferences
  body(`${rootField}.calculationPreferences`)
    .optional()
    .isObject()
    .withMessage('calculationPreferences must be an object.'),
  body(`${rootField}.calculationPreferences.includeAdditionalServicesInServiceCharge`)
    .optional()
    .isBoolean()
    .withMessage('includeAdditionalServicesInServiceCharge must be a boolean.'),
  body(`${rootField}.calculationPreferences.discountApplication`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.DISCOUNT_APPLICATION))
    .withMessage('Invalid discount application order.'),
  body(`${rootField}.calculationPreferences.discountTaxApplication`)
    .optional()
    .isIn(Object.values(PRICING_POLICY_ENUMS.DISCOUNT_TAX_APPLICATION))
    .withMessage('Invalid discount tax application order.'),
  body(`${rootField}.calculationPreferences.eligibleServiceCategories`)
    .optional()
    .isArray()
    .withMessage('eligibleServiceCategories must be an array.'),
  body(`${rootField}.calculationPreferences.eligibleServiceCategories.*`)
    .optional()
    .isIn(ADDITIONAL_SERVICE_LINE_CATEGORIES)
    .withMessage('Invalid eligible service category.'),
];

const hotelIdParamValidator = [
  param('hotelId').isMongoId().withMessage('Invalid hotel identifier.'),
];

const hotelSettingsQueryValidator = [
  query('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
];

const commonHotelSettingsValidators = [
  body('hotelId').optional().isMongoId().withMessage('Invalid hotel identifier.'),
  // Hotel profile & contact fields
  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Hotel name must be between 2 and 120 characters.'),
  body('description')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 3000 })
    .withMessage('Description cannot exceed 3000 characters.'),
  body('phone')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 3, max: 30 })
    .withMessage('Phone must be between 3 and 30 characters.'),
  body('email')
    .optional()
    .isEmail()
    .withMessage('Enter a valid hotel email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('website')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Website cannot exceed 200 characters.'),
  body('address').optional().isObject().withMessage('Address must be an object.'),
  body('address.street').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('address.city').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.state').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('address.country').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('address.postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  // Check-in / Check-out times
  body('checkInTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-in time must use HH:MM (24-hour) format.'),
  body('checkOutTime')
    .optional()
    .matches(TIME_PATTERN)
    .withMessage('Check-out time must use HH:MM (24-hour) format.'),
  // Currency, tax & service charges
  body('currency')
    .optional()
    .isString()
    .trim()
    .matches(CURRENCY_PATTERN)
    .withMessage('Currency must be a 3-letter ISO code.'),
  body('defaultCurrency')
    .optional()
    .isString()
    .trim()
    .matches(CURRENCY_PATTERN)
    .withMessage('Default currency must be a 3-letter ISO code.'),
  body('taxRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Tax rate must be between 0 and 100.'),
  body('serviceChargeRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Service charge rate must be between 0 and 100.'),
  body('resortFeePerNight')
    .optional()
    .isFloat({ min: 0, max: 100000 })
    .withMessage('Resort fee per night must be 0 or greater.'),
  body('cityTaxPerGuestNight')
    .optional()
    .isFloat({ min: 0, max: 10000 })
    .withMessage('City tax per guest night must be 0 or greater.'),
  // Booking & cancellation policies (nested or shorthand)
  body('bookingPolicy').optional().isObject().withMessage('bookingPolicy must be an object.'),
  body('bookingPolicy.minAdvanceBookingHours')
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('minAdvanceBookingHours must be between 0 and 720.'),
  body('bookingPolicy.maxAdvanceBookingDays')
    .optional()
    .isInt({ min: 1, max: 1095 })
    .withMessage('maxAdvanceBookingDays must be between 1 and 1095.'),
  body('bookingPolicy.cancellationWindowHours')
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('cancellationWindowHours must be between 0 and 720.'),
  body('bookingPolicy.cancellationFeePercent')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('cancellationFeePercent must be between 0 and 100.'),
  body('minAdvanceBookingHours')
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('minAdvanceBookingHours must be between 0 and 720.'),
  body('maxAdvanceBookingDays')
    .optional()
    .isInt({ min: 1, max: 1095 })
    .withMessage('maxAdvanceBookingDays must be between 1 and 1095.'),
  body('cancellationWindowHours')
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('cancellationWindowHours must be between 0 and 720.'),
  body('cancellationFeePercent')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('cancellationFeePercent must be between 0 and 100.'),
  // Operational preferences & prefixes
  body('invoicePrefix')
    .optional()
    .isString()
    .trim()
    .matches(PREFIX_PATTERN)
    .withMessage('Invoice prefix must be 2 to 12 alphanumeric or hyphen characters.'),
  body('bookingPrefix')
    .optional()
    .isString()
    .trim()
    .matches(PREFIX_PATTERN)
    .withMessage('Booking prefix must be 2 to 12 alphanumeric or hyphen characters.'),
  body('emailNotifications').optional().isBoolean().withMessage('emailNotifications must be a boolean.'),
  body('smsNotifications').optional().isBoolean().withMessage('smsNotifications must be a boolean.'),
  body('autoAssignHousekeepingOnCheckout')
    .optional()
    .isBoolean()
    .withMessage('autoAssignHousekeepingOnCheckout must be a boolean.'),
  body('requireSupervisorVerificationForHousekeeping')
    .optional()
    .isBoolean()
    .withMessage('requireSupervisorVerificationForHousekeeping must be a boolean.'),
  body('maintenanceAutoBlockRoom')
    .optional()
    .isBoolean()
    .withMessage('maintenanceAutoBlockRoom must be a boolean.'),
  body('allowWalkInCheckIn')
    .optional()
    .isBoolean()
    .withMessage('allowWalkInCheckIn must be a boolean.'),
  ...buildPricingPolicyValidators('pricingPolicy'),
  body().custom((value) => {
    const updatableKeys = [
      'name',
      'description',
      'phone',
      'email',
      'website',
      'address',
      'checkInTime',
      'checkOutTime',
      'currency',
      'defaultCurrency',
      'taxRate',
      'serviceChargeRate',
      'resortFeePerNight',
      'cityTaxPerGuestNight',
      'bookingPolicy',
      'pricingPolicy',
      'minAdvanceBookingHours',
      'maxAdvanceBookingDays',
      'cancellationWindowHours',
      'cancellationFeePercent',
      'invoicePrefix',
      'bookingPrefix',
      'emailNotifications',
      'smsNotifications',
      'autoAssignHousekeepingOnCheckout',
      'requireSupervisorVerificationForHousekeeping',
      'maintenanceAutoBlockRoom',
      'allowWalkInCheckIn',
    ];
    const hasField = updatableKeys.some((key) => value && value[key] !== undefined);
    if (!hasField) {
      throw new Error('Provide at least one hotel setting field to update.');
    }
    return true;
  }),
];

const updateHotelSettingsValidator = [
  ...hotelSettingsQueryValidator,
  ...commonHotelSettingsValidators,
];

const updateHotelSettingsByIdValidator = [
  ...hotelIdParamValidator,
  ...commonHotelSettingsValidators,
];

const updateSystemSettingsValidator = [
  body('brandName')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Brand name must be between 2 and 120 characters.'),
  body('supportEmail')
    .optional()
    .isEmail()
    .withMessage('Support email must be a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('supportPhone')
    .optional({ values: 'null' })
    .isString()
    .trim()
    .custom((val) => {
      if (val === '') return true;
      if (val.length < 3 || val.length > 30) {
        throw new Error('Support phone must be between 3 and 30 characters.');
      }
      if (!/^[+\d\s().-]+$/.test(val)) {
        throw new Error('Support phone contains unsupported characters.');
      }
      return true;
    }),
  body('supportAddress').optional().isObject().withMessage('Support address must be an object.'),
  body('supportAddress.street').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('supportAddress.city').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('supportAddress.state').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('supportAddress.country').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('supportAddress.postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  body('defaultCurrency')
    .optional()
    .isString()
    .trim()
    .matches(CURRENCY_PATTERN)
    .withMessage('Default currency must be a 3-letter ISO code.'),
  body('defaultTaxRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Default tax rate must be between 0 and 100.'),
  body('defaultServiceChargeRate')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Default service charge rate must be between 0 and 100.'),
  body('defaultCancellationWindowHours')
    .optional()
    .isInt({ min: 0, max: 720 })
    .withMessage('Default cancellation window hours must be between 0 and 720.'),
  body('defaultCancellationFeePercent')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Default cancellation fee percent must be between 0 and 100.'),
  body('auditRetentionDays')
    .optional()
    .isInt({ min: 30, max: 3650 })
    .withMessage('Audit retention days must be between 30 and 3650.'),
  body('notificationRetentionDays')
    .optional()
    .isInt({ min: 7, max: 730 })
    .withMessage('Notification retention days must be between 7 and 730.'),
  body('allowGuestSelfRegistration')
    .optional()
    .isBoolean()
    .withMessage('allowGuestSelfRegistration must be a boolean.'),
  body('maintenanceAutoBlockRoom')
    .optional()
    .isBoolean()
    .withMessage('maintenanceAutoBlockRoom must be a boolean.'),
  body('requireSupervisorVerificationForHousekeeping')
    .optional()
    .isBoolean()
    .withMessage('requireSupervisorVerificationForHousekeeping must be a boolean.'),
  body('emailNotifications')
    .optional()
    .isBoolean()
    .withMessage('emailNotifications must be a boolean.'),
  body('smsNotifications')
    .optional()
    .isBoolean()
    .withMessage('smsNotifications must be a boolean.'),
  ...buildPricingPolicyValidators('defaultPricingPolicy'),
  body().custom((value) => {
    const allowed = [
      'brandName',
      'supportEmail',
      'supportPhone',
      'supportAddress',
      'defaultCurrency',
      'defaultTaxRate',
      'defaultServiceChargeRate',
      'defaultCancellationWindowHours',
      'defaultCancellationFeePercent',
      'defaultPricingPolicy',
      'auditRetentionDays',
      'notificationRetentionDays',
      'allowGuestSelfRegistration',
      'maintenanceAutoBlockRoom',
      'requireSupervisorVerificationForHousekeeping',
      'emailNotifications',
      'smsNotifications',
    ];
    if (!allowed.some((key) => value && value[key] !== undefined)) {
      throw new Error('Provide at least one system setting field to update.');
    }
    return true;
  }),
];

module.exports = {
  hotelIdParamValidator,
  hotelSettingsQueryValidator,
  updateHotelSettingsValidator,
  updateHotelSettingsByIdValidator,
  updateSystemSettingsValidator,
};
