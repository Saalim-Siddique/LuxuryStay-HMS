'use strict';

const Settings = require('./settings.model');
const Hotel = require('../hotels/hotels.model');
const AppError = require('../../utils/AppError');
const { ROLES, DEFAULT_SETTINGS } = require('../../config/constants');
const { assertObjectId, assertActorHotelAccess } = require('../../utils/queryHelpers');
const {
  normalizePricingPolicy,
  mergePricingPolicyUpdate,
} = require('../pricing/pricing.service');

const resolveHotelIdForSettings = (requestedHotelId, actor) => {
  if (requestedHotelId) {
    const id = assertObjectId(requestedHotelId, 'hotel');
    assertActorHotelAccess(actor, id);
    return id;
  }

  if (actor.role !== ROLES.SUPER_ADMIN && Array.isArray(actor.hotelIds) && actor.hotelIds.length === 1) {
    return String(actor.hotelIds[0]);
  }

  throw new AppError('A hotelId is required to access hotel settings.', 400);
};

const presentHotelSettings = (hotel, settingsDoc = null, systemSettingsDoc = null) => {
  const s = settingsDoc && typeof settingsDoc.toJSON === 'function' ? settingsDoc.toJSON() : settingsDoc || {};
  const sys =
    systemSettingsDoc && typeof systemSettingsDoc.toJSON === 'function'
      ? systemSettingsDoc.toJSON()
      : systemSettingsDoc || null;
  const systemDefaultPolicy = sys ? normalizePricingPolicy(sys.defaultPricingPolicy || sys) : null;
  const policy = s.bookingPolicy || {};

  const pricingPolicy = normalizePricingPolicy(
    {
      ...s,
      ...(s.taxRate === undefined && hotel?.taxRate !== undefined && Number(hotel.taxRate) > 0
        ? { taxRate: Number(hotel.taxRate) }
        : {}),
    },
    systemDefaultPolicy
  );

  const checkInTime = hotel.checkInTime || s.checkInTime || DEFAULT_SETTINGS.CHECK_IN_TIME;
  const checkOutTime = hotel.checkOutTime || s.checkOutTime || DEFAULT_SETTINGS.CHECK_OUT_TIME;
  const currency =
    hotel.currency || s.defaultCurrency || sys?.defaultCurrency || DEFAULT_SETTINGS.DEFAULT_CURRENCY;
  const effectiveTaxRate = pricingPolicy.standardTax.enabled ? pricingPolicy.standardTax.rate : 0;

  return {
    id: s._id ? String(s._id) : null,
    hotelId: String(hotel._id),
    hotelName: hotel.name,
    slug: hotel.slug,
    profile: {
      name: hotel.name,
      description: hotel.description || '',
      phone: hotel.phone,
      email: hotel.email,
      website: hotel.website || null,
      address: hotel.address || {},
    },
    checkInTime,
    checkOutTime,
    currency,
    defaultCurrency: currency,
    taxRate: effectiveTaxRate,
    serviceChargeRate: pricingPolicy.serviceCharge.rate,
    resortFeePerNight: pricingPolicy.resortFee.amount,
    cityTaxPerGuestNight: pricingPolicy.cityTax.amount,
    invoicePrefix: s.invoicePrefix || DEFAULT_SETTINGS.INVOICE_PREFIX,
    bookingPrefix: s.bookingPrefix || DEFAULT_SETTINGS.BOOKING_PREFIX,
    bookingPolicy: {
      minAdvanceBookingHours:
        policy.minAdvanceBookingHours ?? DEFAULT_SETTINGS.MIN_ADVANCE_BOOKING_HOURS,
      maxAdvanceBookingDays:
        policy.maxAdvanceBookingDays ?? DEFAULT_SETTINGS.MAX_ADVANCE_BOOKING_DAYS,
      cancellationWindowHours: pricingPolicy.cancellationFee.freeCancellationHours,
      cancellationFeePercent: pricingPolicy.cancellationFee.percentage,
    },
    pricingPolicy,
    emailNotifications: s.emailNotifications !== undefined ? Boolean(s.emailNotifications) : true,
    smsNotifications: s.smsNotifications !== undefined ? Boolean(s.smsNotifications) : false,
    autoAssignHousekeepingOnCheckout:
      s.autoAssignHousekeepingOnCheckout !== undefined
        ? Boolean(s.autoAssignHousekeepingOnCheckout)
        : true,
    requireSupervisorVerificationForHousekeeping:
      s.requireSupervisorVerificationForHousekeeping !== undefined
        ? Boolean(s.requireSupervisorVerificationForHousekeeping)
        : true,
    maintenanceAutoBlockRoom:
      s.maintenanceAutoBlockRoom !== undefined ? Boolean(s.maintenanceAutoBlockRoom) : true,
    allowWalkInCheckIn:
      s.allowWalkInCheckIn !== undefined ? Boolean(s.allowWalkInCheckIn) : true,
    updatedBy: s.updatedBy ? String(s.updatedBy) : null,
    updatedAt: s.updatedAt || hotel.updatedAt || null,
  };
};

const normalizeAddressFields = (address = {}) => ({
  street: String(address.street || '').trim(),
  city: String(address.city || '').trim(),
  state: String(address.state || '').trim(),
  country: String(address.country || '').trim(),
  postalCode: String(address.postalCode || '').trim(),
});

const mergeAddress = (existing = {}, incoming = {}) =>
  normalizeAddressFields({
    street: incoming.street !== undefined ? incoming.street : existing.street || '',
    city: incoming.city !== undefined ? incoming.city : existing.city || '',
    state: incoming.state !== undefined ? incoming.state : existing.state || '',
    country: incoming.country !== undefined ? incoming.country : existing.country || '',
    postalCode: incoming.postalCode !== undefined ? incoming.postalCode : existing.postalCode || '',
  });

const presentSystemSettings = (settingsDoc = null) => {
  const s = settingsDoc && typeof settingsDoc.toJSON === 'function' ? settingsDoc.toJSON() : settingsDoc || {};
  const defaultPricingPolicy = normalizePricingPolicy(s.defaultPricingPolicy || s);
  return {
    id: s._id ? String(s._id) : null,
    scope: 'system',
    brandName: s.brandName || 'LuxuryStay Hospitality',
    supportEmail: s.supportEmail || 'concierge@luxurystay.com',
    supportPhone: s.supportPhone || null,
    supportAddress: normalizeAddressFields(s.supportAddress || {}),
    defaultCurrency: s.defaultCurrency || DEFAULT_SETTINGS.DEFAULT_CURRENCY,
    defaultTaxRate: defaultPricingPolicy.standardTax.enabled
      ? defaultPricingPolicy.standardTax.rate
      : 0,
    defaultServiceChargeRate: defaultPricingPolicy.serviceCharge.rate,
    defaultCancellationWindowHours: defaultPricingPolicy.cancellationFee.freeCancellationHours,
    defaultCancellationFeePercent: defaultPricingPolicy.cancellationFee.percentage,
    defaultPricingPolicy,
    auditRetentionDays: Number(s.auditRetentionDays ?? 730),
    notificationRetentionDays: Number(s.notificationRetentionDays ?? 90),
    allowGuestSelfRegistration:
      s.allowGuestSelfRegistration !== undefined ? Boolean(s.allowGuestSelfRegistration) : true,
    maintenanceAutoBlockRoom:
      s.maintenanceAutoBlockRoom !== undefined ? Boolean(s.maintenanceAutoBlockRoom) : true,
    requireSupervisorVerificationForHousekeeping:
      s.requireSupervisorVerificationForHousekeeping !== undefined
        ? Boolean(s.requireSupervisorVerificationForHousekeeping)
        : true,
    emailNotifications: s.emailNotifications !== undefined ? Boolean(s.emailNotifications) : true,
    smsNotifications: s.smsNotifications !== undefined ? Boolean(s.smsNotifications) : false,
    updatedBy: s.updatedBy ? String(s.updatedBy) : null,
    updatedAt: s.updatedAt || null,
  };
};

const getHotelSettings = async (requestedHotelId, actor) => {
  const hotelId = resolveHotelIdForSettings(requestedHotelId, actor);
  const hotel = await Hotel.findById(hotelId).lean();
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const [settings, systemSettings] = await Promise.all([
    Settings.findOne({ scope: 'hotel', hotelId }).lean(),
    Settings.findOne({ scope: 'system' }).lean(),
  ]);
  return presentHotelSettings(hotel, settings, systemSettings);
};

const updateHotelSettings = async (requestedHotelId, payload, actor) => {
  const hotelId = resolveHotelIdForSettings(requestedHotelId, actor);
  const hotel = await Hotel.findById(hotelId);
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const systemSettings = await Settings.findOne({ scope: 'system' }).lean();
  const systemDefaultPolicy = systemSettings
    ? normalizePricingPolicy(systemSettings.defaultPricingPolicy || systemSettings)
    : null;

  let settings = await Settings.findOne({ scope: 'hotel', hotelId });
  if (!settings) {
    const initialPolicy = normalizePricingPolicy(
      {
        ...(hotel.taxRate !== undefined && hotel.taxRate !== null && Number(hotel.taxRate) > 0
          ? { taxRate: Number(hotel.taxRate) }
          : {}),
      },
      systemDefaultPolicy
    );
    settings = new Settings({
      scope: 'hotel',
      hotelId: hotel._id,
      checkInTime: hotel.checkInTime || DEFAULT_SETTINGS.CHECK_IN_TIME,
      checkOutTime: hotel.checkOutTime || DEFAULT_SETTINGS.CHECK_OUT_TIME,
      defaultCurrency:
        hotel.currency || systemSettings?.defaultCurrency || DEFAULT_SETTINGS.DEFAULT_CURRENCY,
      taxRate: initialPolicy.standardTax.enabled ? initialPolicy.standardTax.rate : 0,
      serviceChargeRate: initialPolicy.serviceCharge.rate,
      resortFeePerNight: initialPolicy.resortFee.amount,
      cityTaxPerGuestNight: initialPolicy.cityTax.amount,
      bookingPolicy: {
        cancellationWindowHours: initialPolicy.cancellationFee.freeCancellationHours,
        cancellationFeePercent: initialPolicy.cancellationFee.percentage,
      },
      pricingPolicy: initialPolicy,
    });
  }

  const before = presentHotelSettings(hotel, settings, systemSettings);

  // Sync hotel profile/contact and shared operational fields onto Hotel
  if (payload.name !== undefined) hotel.name = payload.name;
  if (payload.description !== undefined) hotel.description = payload.description ?? '';
  if (payload.phone !== undefined) hotel.phone = payload.phone;
  if (payload.email !== undefined) hotel.email = payload.email;
  if (payload.website !== undefined) hotel.website = payload.website ?? null;
  if (payload.address !== undefined) {
    hotel.address = mergeAddress(hotel.address, payload.address);
  }

  if (payload.checkInTime !== undefined) {
    hotel.checkInTime = payload.checkInTime;
    settings.checkInTime = payload.checkInTime;
  }
  if (payload.checkOutTime !== undefined) {
    hotel.checkOutTime = payload.checkOutTime;
    settings.checkOutTime = payload.checkOutTime;
  }

  const incomingCurrency = payload.defaultCurrency ?? payload.currency;
  if (incomingCurrency !== undefined) {
    const normalized = String(incomingCurrency).trim().toUpperCase();
    hotel.currency = normalized;
    settings.defaultCurrency = normalized;
  }

  const currentNormalizedPolicy = normalizePricingPolicy(
    {
      ...(typeof settings.toObject === 'function' ? settings.toObject() : settings),
      ...(settings.taxRate === undefined && hotel.taxRate !== undefined ? { taxRate: hotel.taxRate } : {}),
    },
    systemDefaultPolicy
  );

  const nextPricingPolicy = mergePricingPolicyUpdate({
    currentPolicy: currentNormalizedPolicy,
    incomingPolicy: payload.pricingPolicy || {},
    legacyPayload: payload,
  });

  const effectiveTaxRate = nextPricingPolicy.standardTax.enabled
    ? nextPricingPolicy.standardTax.rate
    : 0;

  settings.pricingPolicy = nextPricingPolicy;
  settings.taxRate = effectiveTaxRate;
  hotel.taxRate = effectiveTaxRate;
  settings.serviceChargeRate = nextPricingPolicy.serviceCharge.rate;
  settings.resortFeePerNight = nextPricingPolicy.resortFee.amount;
  settings.cityTaxPerGuestNight = nextPricingPolicy.cityTax.amount;

  const directSettingFields = [
    'emailNotifications',
    'smsNotifications',
    'autoAssignHousekeepingOnCheckout',
    'requireSupervisorVerificationForHousekeeping',
    'maintenanceAutoBlockRoom',
    'allowWalkInCheckIn',
  ];
  for (const field of directSettingFields) {
    if (payload[field] !== undefined) {
      settings[field] = payload[field];
    }
  }

  if (payload.invoicePrefix !== undefined) {
    settings.invoicePrefix = String(payload.invoicePrefix).trim().toUpperCase();
  }
  if (payload.bookingPrefix !== undefined) {
    settings.bookingPrefix = String(payload.bookingPrefix).trim().toUpperCase();
  }

  const incomingPolicy = payload.bookingPolicy || {};
  const existingPolicy = settings.bookingPolicy ? settings.bookingPolicy.toObject() : {};
  const minAdvance =
    incomingPolicy.minAdvanceBookingHours ??
    payload.minAdvanceBookingHours ??
    existingPolicy.minAdvanceBookingHours ??
    DEFAULT_SETTINGS.MIN_ADVANCE_BOOKING_HOURS;
  const maxAdvance =
    incomingPolicy.maxAdvanceBookingDays ??
    payload.maxAdvanceBookingDays ??
    existingPolicy.maxAdvanceBookingDays ??
    DEFAULT_SETTINGS.MAX_ADVANCE_BOOKING_DAYS;

  if (Number(minAdvance) > Number(maxAdvance) * 24) {
    throw new AppError(
      'minAdvanceBookingHours cannot exceed maxAdvanceBookingDays.',
      422
    );
  }

  settings.bookingPolicy = {
    minAdvanceBookingHours: Number(minAdvance),
    maxAdvanceBookingDays: Number(maxAdvance),
    cancellationWindowHours: nextPricingPolicy.cancellationFee.freeCancellationHours,
    cancellationFeePercent: nextPricingPolicy.cancellationFee.percentage,
  };

  settings.updatedBy = actor.id;

  await hotel.save();
  await settings.save();

  const after = presentHotelSettings(hotel, settings, systemSettings);
  return { settings: after, before, after, hotelId: String(hotel._id) };
};

const getSystemSettings = async () => {
  const settings = await Settings.findOne({ scope: 'system' }).lean();
  return presentSystemSettings(settings);
};

const getPublicBrandSettings = async () => {
  const settings = await Settings.findOne({ scope: 'system' }).lean();
  const presented = presentSystemSettings(settings);
  return {
    id: presented.id,
    brandName: presented.brandName,
    supportEmail: presented.supportEmail,
    supportPhone: presented.supportPhone,
    supportAddress: presented.supportAddress,
    isConfigured: Boolean(settings?._id),
  };
};

const updateSystemSettings = async (payload, actor) => {
  if (!actor || actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError('Only Super Admin may modify global brand settings.', 403);
  }

  let settings = await Settings.findOne({ scope: 'system' });
  if (!settings) {
    settings = new Settings({ scope: 'system', hotelId: null });
  }

  const before = presentSystemSettings(settings);

  const allowedFields = [
    'auditRetentionDays',
    'notificationRetentionDays',
    'allowGuestSelfRegistration',
    'maintenanceAutoBlockRoom',
    'requireSupervisorVerificationForHousekeeping',
    'emailNotifications',
    'smsNotifications',
  ];

  for (const field of allowedFields) {
    if (payload[field] !== undefined) {
      settings[field] = payload[field];
    }
  }

  if (payload.brandName !== undefined) {
    settings.brandName = String(payload.brandName || '').trim();
  }
  if (payload.supportEmail !== undefined) {
    settings.supportEmail = String(payload.supportEmail || '').trim().toLowerCase();
  }
  if (payload.supportPhone !== undefined) {
    const trimmedPhone = String(payload.supportPhone || '').trim();
    settings.supportPhone = trimmedPhone || null;
  }
  if (payload.supportAddress !== undefined && payload.supportAddress !== null && typeof payload.supportAddress === 'object') {
    settings.supportAddress = mergeAddress(settings.supportAddress, payload.supportAddress);
  }

  if (payload.defaultCurrency !== undefined) {
    settings.defaultCurrency = String(payload.defaultCurrency).trim().toUpperCase();
  }

  const currentDefaultPolicy = normalizePricingPolicy(
    settings.defaultPricingPolicy || settings
  );
  const nextDefaultPolicy = mergePricingPolicyUpdate({
    currentPolicy: currentDefaultPolicy,
    incomingPolicy: payload.defaultPricingPolicy || {},
    legacyPayload: {
      taxRate: payload.defaultTaxRate,
      serviceChargeRate: payload.defaultServiceChargeRate,
      cancellationWindowHours: payload.defaultCancellationWindowHours,
      cancellationFeePercent: payload.defaultCancellationFeePercent,
    },
  });

  settings.defaultPricingPolicy = nextDefaultPolicy;
  settings.defaultTaxRate = nextDefaultPolicy.standardTax.enabled
    ? nextDefaultPolicy.standardTax.rate
    : 0;
  settings.defaultServiceChargeRate = nextDefaultPolicy.serviceCharge.rate;
  settings.defaultCancellationWindowHours =
    nextDefaultPolicy.cancellationFee.freeCancellationHours;
  settings.defaultCancellationFeePercent = nextDefaultPolicy.cancellationFee.percentage;

  settings.updatedBy = actor.id;
  await settings.save();

  const after = presentSystemSettings(settings);
  return { settings: after, before, after };
};

module.exports = {
  getHotelSettings,
  updateHotelSettings,
  getSystemSettings,
  getPublicBrandSettings,
  updateSystemSettings,
};
