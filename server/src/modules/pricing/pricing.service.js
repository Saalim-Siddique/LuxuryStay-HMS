'use strict';

const AppError = require('../../utils/AppError');
const {
  ADDITIONAL_SERVICE_LINE_CATEGORIES,
  DEFAULT_PRICING_POLICY,
  DEFAULT_SETTINGS,
  PRICING_POLICY_ENUMS,
} = require('../../config/constants');

const roundCurrency = (value) => {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

const {
  SERVICE_CHARGE_APPLIES_TO,
  RESORT_FEE_BASIS,
  CITY_TAX_BASIS,
  CANCELLATION_FEE_BASIS,
  DISCOUNT_APPLICATION,
  DISCOUNT_TAX_APPLICATION,
} = PRICING_POLICY_ENUMS;

const VALID_SERVICE_CATEGORIES = new Set(ADDITIONAL_SERVICE_LINE_CATEGORIES);

const toBoolean = (value, fallback) => {
  if (value === undefined || value === null) return Boolean(fallback);
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return Boolean(value);
};

const toNumber = (value, fallback = 0) => {
  if (value === undefined || value === null || value === '') return Number(fallback || 0);
  const num = Number(value);
  return Number.isFinite(num) ? num : Number(fallback || 0);
};

const sanitizeEligibleCategories = (categories, fallback = ADDITIONAL_SERVICE_LINE_CATEGORIES) => {
  if (!Array.isArray(categories)) return [...fallback];
  const filtered = [...new Set(categories.map((c) => String(c).trim()).filter((c) => VALID_SERVICE_CATEGORIES.has(c)))];
  return filtered;
};

const cloneDefaultPricingPolicy = () => ({
  standardTax: { ...DEFAULT_PRICING_POLICY.standardTax },
  serviceCharge: { ...DEFAULT_PRICING_POLICY.serviceCharge },
  resortFee: { ...DEFAULT_PRICING_POLICY.resortFee },
  cityTax: { ...DEFAULT_PRICING_POLICY.cityTax },
  cancellationFee: { ...DEFAULT_PRICING_POLICY.cancellationFee },
  calculationPreferences: {
    ...DEFAULT_PRICING_POLICY.calculationPreferences,
    eligibleServiceCategories: [...DEFAULT_PRICING_POLICY.calculationPreferences.eligibleServiceCategories],
  },
});

/**
 * Normalizes a pricing policy from raw Settings/Hotel fields and optional system defaults.
 * Mirrors synchronized fields (taxability flags, service-charge eligibility, cancellation hours)
 * so there is one canonical interpretation everywhere in the system.
 */
const normalizePricingPolicy = (rawSource = {}, systemDefaults = null) => {
  const base = systemDefaults ? normalizePricingPolicy(systemDefaults, null) : cloneDefaultPricingPolicy();
  const raw = rawSource?.pricingPolicy ? rawSource.pricingPolicy : rawSource || {};

  const legacyTaxRate =
    rawSource?.taxRate !== undefined && rawSource?.taxRate !== null
      ? toNumber(rawSource.taxRate, base.standardTax.rate)
      : rawSource?.defaultTaxRate !== undefined && rawSource?.defaultTaxRate !== null
      ? toNumber(rawSource.defaultTaxRate, base.standardTax.rate)
      : undefined;

  const legacyServiceChargeRate =
    rawSource?.serviceChargeRate !== undefined && rawSource?.serviceChargeRate !== null
      ? toNumber(rawSource.serviceChargeRate, base.serviceCharge.rate)
      : rawSource?.defaultServiceChargeRate !== undefined && rawSource?.defaultServiceChargeRate !== null
      ? toNumber(rawSource.defaultServiceChargeRate, base.serviceCharge.rate)
      : undefined;

  const legacyResortFee =
    rawSource?.resortFeePerNight !== undefined && rawSource?.resortFeePerNight !== null
      ? toNumber(rawSource.resortFeePerNight, base.resortFee.amount)
      : undefined;

  const legacyCityTax =
    rawSource?.cityTaxPerGuestNight !== undefined && rawSource?.cityTaxPerGuestNight !== null
      ? toNumber(rawSource.cityTaxPerGuestNight, base.cityTax.amount)
      : undefined;

  const bookingPolicy = rawSource?.bookingPolicy || {};
  const legacyCancelHours =
    bookingPolicy.cancellationWindowHours ??
    rawSource?.defaultCancellationWindowHours ??
    undefined;
  const legacyCancelPercent =
    bookingPolicy.cancellationFeePercent ??
    rawSource?.defaultCancellationFeePercent ??
    undefined;

  const rawStdTax = raw.standardTax || {};
  const rawSvc = raw.serviceCharge || {};
  const rawResort = raw.resortFee || {};
  const rawCity = raw.cityTax || {};
  const rawCancel = raw.cancellationFee || {};
  const rawPrefs = raw.calculationPreferences || {};

  const taxRate = toNumber(rawStdTax.rate, legacyTaxRate !== undefined ? legacyTaxRate : base.standardTax.rate);
  const stdTaxEnabled =
    rawStdTax.enabled !== undefined
      ? toBoolean(rawStdTax.enabled, false)
      : legacyTaxRate !== undefined
      ? legacyTaxRate > 0
      : base.standardTax.enabled;

  const svcTaxable = toBoolean(
    rawStdTax.applyToServiceCharge ?? rawSvc.taxable,
    base.standardTax.applyToServiceCharge
  );
  const resortTaxable = toBoolean(
    rawStdTax.applyToResortFee ?? rawResort.taxable,
    base.standardTax.applyToResortFee
  );
  const cityTaxable = toBoolean(
    rawStdTax.applyToCityTax ?? rawCity.taxable,
    base.standardTax.applyToCityTax
  );

  const includeServicesInSvc =
    rawPrefs.includeAdditionalServicesInServiceCharge !== undefined
      ? toBoolean(rawPrefs.includeAdditionalServicesInServiceCharge, false)
      : rawSvc.appliesTo !== undefined
      ? rawSvc.appliesTo === SERVICE_CHARGE_APPLIES_TO.ROOM_AND_SERVICES
      : base.calculationPreferences.includeAdditionalServicesInServiceCharge;

  const appliesTo = includeServicesInSvc
    ? SERVICE_CHARGE_APPLIES_TO.ROOM_AND_SERVICES
    : SERVICE_CHARGE_APPLIES_TO.ROOM_ONLY;

  const cityBasis = Object.values(CITY_TAX_BASIS).includes(rawCity.basis)
    ? rawCity.basis
    : base.cityTax.basis;
  const rawExemptChildren = toBoolean(rawCity.exemptChildren, base.cityTax.exemptChildren);
  const exemptChildren = cityBasis === CITY_TAX_BASIS.PER_GUEST_PER_NIGHT ? rawExemptChildren : false;

  const resortBasis = Object.values(RESORT_FEE_BASIS).includes(rawResort.basis)
    ? rawResort.basis
    : base.resortFee.basis;

  const cancelBasis = Object.values(CANCELLATION_FEE_BASIS).includes(rawCancel.basis)
    ? rawCancel.basis
    : base.cancellationFee.basis;

  const discountApplication = Object.values(DISCOUNT_APPLICATION).includes(rawPrefs.discountApplication)
    ? rawPrefs.discountApplication
    : base.calculationPreferences.discountApplication;

  const discountTaxApplication = Object.values(DISCOUNT_TAX_APPLICATION).includes(rawPrefs.discountTaxApplication)
    ? rawPrefs.discountTaxApplication
    : base.calculationPreferences.discountTaxApplication;

  return {
    standardTax: {
      enabled: stdTaxEnabled,
      rate: roundCurrency(Math.max(0, Math.min(100, taxRate))),
      applyToServiceCharge: svcTaxable,
      applyToResortFee: resortTaxable,
      applyToCityTax: cityTaxable,
      applyToAdditionalServices: toBoolean(
        rawStdTax.applyToAdditionalServices,
        base.standardTax.applyToAdditionalServices
      ),
    },
    serviceCharge: {
      enabled: toBoolean(rawSvc.enabled, base.serviceCharge.enabled),
      rate: roundCurrency(
        Math.max(
          0,
          Math.min(
            100,
            toNumber(
              rawSvc.rate,
              legacyServiceChargeRate !== undefined ? legacyServiceChargeRate : base.serviceCharge.rate
            )
          )
        )
      ),
      appliesTo,
      taxable: svcTaxable,
    },
    resortFee: {
      enabled: toBoolean(rawResort.enabled, base.resortFee.enabled),
      amount: roundCurrency(
        Math.max(0, toNumber(rawResort.amount, legacyResortFee !== undefined ? legacyResortFee : base.resortFee.amount))
      ),
      basis: resortBasis,
      taxable: resortTaxable,
    },
    cityTax: {
      enabled: toBoolean(rawCity.enabled, base.cityTax.enabled),
      amount: roundCurrency(
        Math.max(0, toNumber(rawCity.amount, legacyCityTax !== undefined ? legacyCityTax : base.cityTax.amount))
      ),
      basis: cityBasis,
      exemptChildren,
      taxable: cityTaxable,
    },
    cancellationFee: {
      enabled: toBoolean(rawCancel.enabled, base.cancellationFee.enabled),
      percentage: roundCurrency(
        Math.max(
          0,
          Math.min(
            100,
            toNumber(
              rawCancel.percentage,
              legacyCancelPercent !== undefined ? legacyCancelPercent : base.cancellationFee.percentage
            )
          )
        )
      ),
      basis: cancelBasis,
      freeCancellationHours: Math.max(
        0,
        Math.min(
          720,
          Math.round(
            toNumber(
              rawCancel.freeCancellationHours,
              legacyCancelHours !== undefined ? legacyCancelHours : base.cancellationFee.freeCancellationHours
            )
          )
        )
      ),
    },
    calculationPreferences: {
      includeAdditionalServicesInServiceCharge: includeServicesInSvc,
      discountApplication,
      discountTaxApplication,
      eligibleServiceCategories: sanitizeEligibleCategories(
        rawPrefs.eligibleServiceCategories,
        base.calculationPreferences.eligibleServiceCategories
      ),
    },
  };
};

/**
 * Merges a partial settings/policy update onto an existing normalized policy,
 * enforcing cross-field consistency and rejecting contradictory combinations.
 */
const mergePricingPolicyUpdate = ({ currentPolicy, incomingPolicy = {}, legacyPayload = {} }) => {
  const base = normalizePricingPolicy(currentPolicy);
  const inc = incomingPolicy || {};

  const nextStdTax = { ...base.standardTax, ...(inc.standardTax || {}) };
  if (legacyPayload.taxRate !== undefined && inc.standardTax?.rate === undefined) {
    nextStdTax.rate = Number(legacyPayload.taxRate);
    if (inc.standardTax?.enabled === undefined) {
      nextStdTax.enabled = Number(legacyPayload.taxRate) > 0;
    }
  }

  const nextSvc = { ...base.serviceCharge, ...(inc.serviceCharge || {}) };
  if (legacyPayload.serviceChargeRate !== undefined && inc.serviceCharge?.rate === undefined) {
    nextSvc.rate = Number(legacyPayload.serviceChargeRate);
  }

  const nextResort = { ...base.resortFee, ...(inc.resortFee || {}) };
  if (legacyPayload.resortFeePerNight !== undefined && inc.resortFee?.amount === undefined) {
    nextResort.amount = Number(legacyPayload.resortFeePerNight);
  }

  const nextCity = { ...base.cityTax, ...(inc.cityTax || {}) };
  if (legacyPayload.cityTaxPerGuestNight !== undefined && inc.cityTax?.amount === undefined) {
    nextCity.amount = Number(legacyPayload.cityTaxPerGuestNight);
  }

  const nextCancel = { ...base.cancellationFee, ...(inc.cancellationFee || {}) };
  const incomingBookingPolicy = legacyPayload.bookingPolicy || {};
  const legacyWindow =
    incomingBookingPolicy.cancellationWindowHours ?? legacyPayload.cancellationWindowHours;
  const legacyFeePct =
    incomingBookingPolicy.cancellationFeePercent ?? legacyPayload.cancellationFeePercent;
  if (legacyWindow !== undefined && inc.cancellationFee?.freeCancellationHours === undefined) {
    nextCancel.freeCancellationHours = Number(legacyWindow);
  }
  if (legacyFeePct !== undefined && inc.cancellationFee?.percentage === undefined) {
    nextCancel.percentage = Number(legacyFeePct);
  }

  const nextPrefs = {
    ...base.calculationPreferences,
    ...(inc.calculationPreferences || {}),
  };

  // Keep mirrored taxability controls consistent regardless of which section updated them
  if (inc.standardTax?.applyToServiceCharge !== undefined && inc.serviceCharge?.taxable === undefined) {
    nextSvc.taxable = Boolean(inc.standardTax.applyToServiceCharge);
  } else if (inc.serviceCharge?.taxable !== undefined && inc.standardTax?.applyToServiceCharge === undefined) {
    nextStdTax.applyToServiceCharge = Boolean(inc.serviceCharge.taxable);
  }

  if (inc.standardTax?.applyToResortFee !== undefined && inc.resortFee?.taxable === undefined) {
    nextResort.taxable = Boolean(inc.standardTax.applyToResortFee);
  } else if (inc.resortFee?.taxable !== undefined && inc.standardTax?.applyToResortFee === undefined) {
    nextStdTax.applyToResortFee = Boolean(inc.resortFee.taxable);
  }

  if (inc.standardTax?.applyToCityTax !== undefined && inc.cityTax?.taxable === undefined) {
    nextCity.taxable = Boolean(inc.standardTax.applyToCityTax);
  } else if (inc.cityTax?.taxable !== undefined && inc.standardTax?.applyToCityTax === undefined) {
    nextStdTax.applyToCityTax = Boolean(inc.cityTax.taxable);
  }

  // Keep service-charge appliesTo & calculationPreferences.includeAdditionalServicesInServiceCharge synchronized
  if (
    inc.calculationPreferences?.includeAdditionalServicesInServiceCharge !== undefined &&
    inc.serviceCharge?.appliesTo === undefined
  ) {
    nextSvc.appliesTo = inc.calculationPreferences.includeAdditionalServicesInServiceCharge
      ? SERVICE_CHARGE_APPLIES_TO.ROOM_AND_SERVICES
      : SERVICE_CHARGE_APPLIES_TO.ROOM_ONLY;
  } else if (
    inc.serviceCharge?.appliesTo !== undefined &&
    inc.calculationPreferences?.includeAdditionalServicesInServiceCharge === undefined
  ) {
    nextPrefs.includeAdditionalServicesInServiceCharge =
      inc.serviceCharge.appliesTo === SERVICE_CHARGE_APPLIES_TO.ROOM_AND_SERVICES;
  }

  if (
    nextCity.basis === CITY_TAX_BASIS.PER_CHILD_PER_NIGHT &&
    inc.cityTax?.exemptChildren === true
  ) {
    throw new AppError(
      'Children cannot be marked exempt when City Tax is calculated per child per night.',
      422,
      [{ field: 'pricingPolicy.cityTax.exemptChildren', message: 'Incompatible with perChildPerNight basis.' }]
    );
  }

  return normalizePricingPolicy({
    standardTax: nextStdTax,
    serviceCharge: nextSvc,
    resortFee: nextResort,
    cityTax: nextCity,
    cancellationFee: nextCancel,
    calculationPreferences: nextPrefs,
  });
};

/**
 * Fallback snapshot builder for legacy records created prior to Phase 7 policy snapshots.
 * Uses only the booking/invoice's historical taxRate with optional fees disabled.
 */
const buildLegacySnapshotPolicy = ({ taxRate = 0 } = {}) => {
  const numericTax = roundCurrency(Math.max(0, Math.min(100, Number(taxRate || 0))));
  const base = cloneDefaultPricingPolicy();
  base.standardTax.enabled = numericTax > 0;
  base.standardTax.rate = numericTax;
  return base;
};

/**
 * Single authoritative calculation engine used across availability previews,
 * booking creation, booking modification, walk-in check-in, and invoice recalculation.
 */
const calculateStayPricing = ({
  policy: rawPolicy,
  currency = DEFAULT_SETTINGS.DEFAULT_CURRENCY,
  ratePerNight = 0,
  totalNights = 1,
  adults = 1,
  children = 0,
  roomsCount = 1,
  roomSubtotalOverride = null,
  additionalServices = [],
  discountAmount = 0,
  amountPaid = 0,
}) => {
  const policy = normalizePricingPolicy(rawPolicy);
  const nights = Math.max(1, Math.round(Number(totalNights || 1)));
  const adultCount = Math.max(1, Math.round(Number(adults || 1)));
  const childCount = Math.max(0, Math.round(Number(children || 0)));
  const totalGuests = adultCount + childCount;
  const rooms = Math.max(1, Math.round(Number(roomsCount || 1)));

  const nightlyRate = roundCurrency(Math.max(0, Number(ratePerNight || 0)));
  const roomSubtotal =
    roomSubtotalOverride !== null && roomSubtotalOverride !== undefined
      ? roundCurrency(Math.max(0, Number(roomSubtotalOverride)))
      : roundCurrency(nightlyRate * nights * rooms);

  const eligibleCategories = new Set(
    policy.calculationPreferences.eligibleServiceCategories || ADDITIONAL_SERVICE_LINE_CATEGORIES
  );

  let additionalServicesSubtotal = 0;
  let eligibleAdditionalServicesTotal = 0;
  let taxableAdditionalServicesTotal = 0;

  for (const item of additionalServices || []) {
    const qty = Number(item.quantity ?? 1);
    const unit = roundCurrency(item.unitPrice ?? 0);
    const lineTotal = roundCurrency(
      item.total !== undefined && item.total !== null ? Number(item.total) : qty * unit
    );
    if (lineTotal < 0) {
      throw new AppError('Additional service charge cannot be negative.', 422);
    }
    additionalServicesSubtotal = roundCurrency(additionalServicesSubtotal + lineTotal);

    const cat = item.category || 'service';
    const isEligibleForSvc =
      item.eligibleForServiceCharge !== false && eligibleCategories.has(cat);
    if (isEligibleForSvc) {
      eligibleAdditionalServicesTotal = roundCurrency(eligibleAdditionalServicesTotal + lineTotal);
    }

    const isItemTaxable = item.isTaxable !== false;
    if (isItemTaxable) {
      taxableAdditionalServicesTotal = roundCurrency(taxableAdditionalServicesTotal + lineTotal);
    }
  }

  const discount = roundCurrency(Number(discountAmount || 0));
  if (discount < 0) {
    throw new AppError('Discount amount cannot be negative.', 422);
  }

  const subtotal = roundCurrency(roomSubtotal + additionalServicesSubtotal);

  // 1. Service Charge
  const svcPolicy = policy.serviceCharge;
  const includeServicesInSvc =
    policy.calculationPreferences.includeAdditionalServicesInServiceCharge ||
    svcPolicy.appliesTo === SERVICE_CHARGE_APPLIES_TO.ROOM_AND_SERVICES;

  const rawServiceChargeBase = includeServicesInSvc
    ? roundCurrency(roomSubtotal + eligibleAdditionalServicesTotal)
    : roomSubtotal;

  const discountBeforeService =
    policy.calculationPreferences.discountApplication === DISCOUNT_APPLICATION.BEFORE_SERVICE_CHARGE;

  const serviceChargeBase = discountBeforeService
    ? roundCurrency(Math.max(0, rawServiceChargeBase - discount))
    : rawServiceChargeBase;

  const effectiveServiceChargeRate = svcPolicy.enabled ? Number(svcPolicy.rate || 0) : 0;
  const serviceChargeAmount =
    svcPolicy.enabled && effectiveServiceChargeRate > 0
      ? roundCurrency(serviceChargeBase * (effectiveServiceChargeRate / 100))
      : 0;

  // 2. Resort Fee
  const resortPolicy = policy.resortFee;
  let resortFeeUnits = 0;
  if (resortPolicy.enabled && resortPolicy.amount > 0) {
    resortFeeUnits =
      resortPolicy.basis === RESORT_FEE_BASIS.PER_GUEST_PER_NIGHT
        ? totalGuests * nights
        : rooms * nights;
  }
  const resortFeeAmount =
    resortPolicy.enabled && resortPolicy.amount > 0
      ? roundCurrency(resortPolicy.amount * resortFeeUnits)
      : 0;

  // 3. City Tax
  const cityPolicy = policy.cityTax;
  let cityTaxBillableGuests = 0;
  if (cityPolicy.enabled && cityPolicy.amount > 0) {
    if (cityPolicy.basis === CITY_TAX_BASIS.PER_ADULT_PER_NIGHT) {
      cityTaxBillableGuests = adultCount;
    } else if (cityPolicy.basis === CITY_TAX_BASIS.PER_CHILD_PER_NIGHT) {
      cityTaxBillableGuests = childCount;
    } else {
      cityTaxBillableGuests = cityPolicy.exemptChildren ? adultCount : totalGuests;
    }
  }
  const cityTaxUnits = cityTaxBillableGuests * nights;
  const cityTaxAmount =
    cityPolicy.enabled && cityPolicy.amount > 0
      ? roundCurrency(cityPolicy.amount * cityTaxUnits)
      : 0;

  // 4. Standard Tax
  const stdTaxPolicy = policy.standardTax;
  const effectiveTaxRate = stdTaxPolicy.enabled ? Number(stdTaxPolicy.rate || 0) : 0;
  const taxableComponents = [];
  let rawTaxableBase = roomSubtotal;
  taxableComponents.push('room');

  if (stdTaxPolicy.applyToAdditionalServices && taxableAdditionalServicesTotal > 0) {
    rawTaxableBase = roundCurrency(rawTaxableBase + taxableAdditionalServicesTotal);
    taxableComponents.push('additionalServices');
  }
  if (stdTaxPolicy.applyToServiceCharge && serviceChargeAmount > 0) {
    rawTaxableBase = roundCurrency(rawTaxableBase + serviceChargeAmount);
    taxableComponents.push('serviceCharge');
  }
  if (stdTaxPolicy.applyToResortFee && resortFeeAmount > 0) {
    rawTaxableBase = roundCurrency(rawTaxableBase + resortFeeAmount);
    taxableComponents.push('resortFee');
  }
  if (stdTaxPolicy.applyToCityTax && cityTaxAmount > 0) {
    rawTaxableBase = roundCurrency(rawTaxableBase + cityTaxAmount);
    taxableComponents.push('cityTax');
  }

  const discountBeforeTax =
    policy.calculationPreferences.discountTaxApplication === DISCOUNT_TAX_APPLICATION.BEFORE_TAX;

  const taxableBase = discountBeforeTax
    ? roundCurrency(Math.max(0, rawTaxableBase - discount))
    : rawTaxableBase;

  const taxAmount =
    stdTaxPolicy.enabled && effectiveTaxRate > 0
      ? roundCurrency(taxableBase * (effectiveTaxRate / 100))
      : 0;

  const feesTotal = roundCurrency(serviceChargeAmount + resortFeeAmount + cityTaxAmount);
  const grossBeforeDiscount = roundCurrency(subtotal + feesTotal + taxAmount);

  if (discount > grossBeforeDiscount) {
    throw new AppError('Discount amount cannot exceed total charges.', 422, [
      { field: 'discountAmount', message: 'Discount cannot exceed the total charge.' },
    ]);
  }

  const totalAmount = roundCurrency(Math.max(0, grossBeforeDiscount - discount));
  const paid = roundCurrency(Math.max(0, Number(amountPaid || 0)));
  const balanceDue = roundCurrency(Math.max(0, totalAmount - paid));
  const refundableCredit = roundCurrency(Math.max(0, paid - totalAmount));

  return {
    currency: String(currency || DEFAULT_SETTINGS.DEFAULT_CURRENCY).toUpperCase(),
    ratePerNight: nightlyRate,
    totalNights: nights,
    adults: adultCount,
    children: childCount,
    roomsCount: rooms,
    roomSubtotal,
    additionalServicesSubtotal,
    subtotal,
    serviceChargeAmount,
    resortFeeAmount,
    cityTaxAmount,
    feesTotal,
    taxRate: effectiveTaxRate,
    taxAmount,
    discountAmount: discount,
    totalAmount,
    amountPaid: paid,
    balanceDue,
    refundableCredit,
    breakdown: {
      roomSubtotal,
      additionalServicesSubtotal,
      subtotal,
      serviceCharge: {
        enabled: svcPolicy.enabled,
        rate: svcPolicy.rate,
        effectiveRate: effectiveServiceChargeRate,
        appliesTo: svcPolicy.appliesTo,
        baseAmount: serviceChargeBase,
        amount: serviceChargeAmount,
        taxable: stdTaxPolicy.applyToServiceCharge,
      },
      resortFee: {
        enabled: resortPolicy.enabled,
        rate: resortPolicy.amount,
        basis: resortPolicy.basis,
        units: resortFeeUnits,
        amount: resortFeeAmount,
        taxable: stdTaxPolicy.applyToResortFee,
      },
      cityTax: {
        enabled: cityPolicy.enabled,
        rate: cityPolicy.amount,
        basis: cityPolicy.basis,
        exemptChildren: cityPolicy.exemptChildren,
        billableGuests: cityTaxBillableGuests,
        units: cityTaxUnits,
        amount: cityTaxAmount,
        taxable: stdTaxPolicy.applyToCityTax,
      },
      standardTax: {
        enabled: stdTaxPolicy.enabled,
        rate: stdTaxPolicy.rate,
        effectiveRate: effectiveTaxRate,
        taxableBase,
        amount: taxAmount,
        taxableComponents,
      },
      feesTotal,
      discountAmount: discount,
      discountApplication: policy.calculationPreferences.discountApplication,
      discountTaxApplication: policy.calculationPreferences.discountTaxApplication,
      totalAmount,
    },
    cancellationPolicy: {
      enabled: policy.cancellationFee.enabled,
      percentage: policy.cancellationFee.percentage,
      basis: policy.cancellationFee.basis,
      freeCancellationHours: policy.cancellationFee.freeCancellationHours,
    },
    policy,
  };
};

const buildBookingPricingSnapshot = ({
  policy,
  currency,
  calcResult,
  source = 'booking_creation',
  capturedAt = new Date(),
}) => ({
  policyVersion: 1,
  capturedAt,
  source,
  currency: calcResult?.currency || currency || DEFAULT_SETTINGS.DEFAULT_CURRENCY,
  policy: normalizePricingPolicy(policy || calcResult?.policy),
  inputs: {
    ratePerNight: calcResult.ratePerNight,
    totalNights: calcResult.totalNights,
    adults: calcResult.adults,
    children: calcResult.children,
    roomsCount: calcResult.roomsCount || 1,
    discountAmount: calcResult.discountAmount || 0,
  },
  breakdown: calcResult.breakdown,
});

/**
 * Evaluates cancellation window & fee strictly from the booking's saved snapshot
 * (falling back to legacy tax-only snapshot if created before Phase 7).
 */
const evaluateCancellationFee = ({ booking, now = new Date() }) => {
  const snapshotPolicy = booking?.pricingSnapshot?.policy
    ? normalizePricingPolicy(booking.pricingSnapshot.policy)
    : buildLegacySnapshotPolicy({ taxRate: booking?.taxRate || 0 });

  const cancelPolicy = snapshotPolicy.cancellationFee;
  const freeHours = Number(cancelPolicy.freeCancellationHours ?? DEFAULT_SETTINGS.CANCELLATION_WINDOW_HOURS);
  const checkInMs = new Date(booking.checkInDate).getTime();
  const deadlineMs = checkInMs - freeHours * 60 * 60 * 1000;
  const withinFreeWindow = now.getTime() < deadlineMs;

  const roomSubtotal = roundCurrency(
    booking?.pricingSnapshot?.breakdown?.roomSubtotal ??
      booking?.subtotal ??
      Number(booking?.ratePerNight || 0) * Number(booking?.totalNights || 1)
  );
  const discountAmount = roundCurrency(booking?.discountAmount || 0);
  const totalBookingAmount = roundCurrency(
    booking?.pricingSnapshot?.breakdown?.totalAmount ?? booking?.totalAmount ?? 0
  );

  let basisAmount = roomSubtotal;
  if (cancelPolicy.basis === CANCELLATION_FEE_BASIS.DISCOUNTED_ROOM_SUBTOTAL) {
    basisAmount = roundCurrency(Math.max(0, roomSubtotal - discountAmount));
  } else if (cancelPolicy.basis === CANCELLATION_FEE_BASIS.TOTAL_BOOKING_AMOUNT) {
    basisAmount = totalBookingAmount;
  }

  const feeApplicable = !withinFreeWindow && Boolean(cancelPolicy.enabled) && Number(cancelPolicy.percentage || 0) > 0;
  const feeAmount = feeApplicable
    ? roundCurrency(basisAmount * (Number(cancelPolicy.percentage) / 100))
    : 0;

  return {
    evaluatedAt: now,
    withinFreeWindow,
    freeCancellationHours: freeHours,
    freeCancellationDeadline: new Date(deadlineMs),
    enabled: Boolean(cancelPolicy.enabled),
    percentage: Number(cancelPolicy.percentage || 0),
    basis: cancelPolicy.basis,
    basisAmount,
    feeAmount,
    policy: cancelPolicy,
  };
};

module.exports = {
  roundCurrency,
  cloneDefaultPricingPolicy,
  normalizePricingPolicy,
  mergePricingPolicyUpdate,
  buildLegacySnapshotPolicy,
  calculateStayPricing,
  buildBookingPricingSnapshot,
  evaluateCancellationFee,
};
