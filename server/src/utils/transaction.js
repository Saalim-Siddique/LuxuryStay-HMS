'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('./AppError');
const { DEFAULT_SETTINGS } = require('../config/constants');
const { normalizePricingPolicy } = require('../modules/pricing/pricing.service');
const logger = require('./logger');

const lockSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);
lockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false }
);

const ConcurrencyLock =
  mongoose.models.ConcurrencyLock || mongoose.model('ConcurrencyLock', lockSchema, 'concurrencyLocks');
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema, 'counters');

let transactionsSupportedCache = null;

const isUnsupportedTransactionError = (error) => {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 20 ||
    error.codeName === 'IllegalOperation' ||
    msg.includes('transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('transactions are not supported') ||
    msg.includes('replica set')
  );
};

const sessionOpts = (session) => (session ? { session } : {});

/**
 * Executes `workFn(session)` inside a MongoDB multi-document transaction when
 * supported by the connected deployment (replica set / Atlas / mongos).
 *
 * When connected to a standalone mongod (where transactions are unavailable),
 * falls back cleanly to executing `workFn(null)` so callers combine this with
 * `withResourceLock` and conditional atomic updates.
 */
const runWithTransaction = async (workFn) => {
  if (transactionsSupportedCache === false) {
    return workFn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    transactionsSupportedCache = true;
    return result;
  } catch (error) {
    if (isUnsupportedTransactionError(error)) {
      if (transactionsSupportedCache !== false) {
        logger.warn(
          'MongoDB transactions are unavailable on this standalone server; using atomic lock/conditional fallback.'
        );
      }
      transactionsSupportedCache = false;
      if (session) {
        await session.endSession().catch(() => {});
        session = null;
      }
      return workFn(null);
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const acquireSingleLock = async (key, owner, ttlMs, maxAttempts = 50) => {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);
    try {
      const acquired = await ConcurrencyLock.findOneAndUpdate(
        {
          _id: key,
          $or: [{ expiresAt: { $lte: now } }, { owner }],
        },
        { $set: { owner, expiresAt } },
        { upsert: true, returnDocument: 'after' }
      );
      if (acquired && acquired.owner === owner) {
        return true;
      }
    } catch (error) {
      // E11000 happens when another concurrent request currently owns the active lock.
      if (error.code !== 11000) throw error;
    }

    await sleep(20 + Math.floor(Math.random() * 25));
  }

  throw new AppError(
    'This resource is currently being processed by another request. Please try again.',
    409
  );
};

/**
 * Serializes concurrent operations touching the same logical resource key(s)
 * across requests using an atomic MongoDB lock collection. Keys are sorted to
 * guarantee deadlock-free acquisition when locking multiple resources.
 */
const withResourceLock = async (keys, workFn, { ttlMs = 15000, maxAttempts = 50 } = {}) => {
  const uniqueKeys = [...new Set((Array.isArray(keys) ? keys : [keys]).filter(Boolean).map(String))].sort();
  if (uniqueKeys.length === 0) return workFn();

  const owner = crypto.randomUUID();
  const acquiredKeys = [];

  try {
    for (const key of uniqueKeys) {
      await acquireSingleLock(key, owner, ttlMs, maxAttempts);
      acquiredKeys.push(key);
    }
    return await workFn();
  } finally {
    if (acquiredKeys.length > 0) {
      await ConcurrencyLock.deleteMany({ _id: { $in: acquiredKeys }, owner }).catch(() => {});
    }
  }
};

const nextSequence = async (counterKey, session = null) => {
  const doc = await Counter.findOneAndUpdate(
    { _id: String(counterKey) },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', ...sessionOpts(session) }
  );
  return doc.seq;
};

const roundCurrency = (value) => {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

const formatDateCompact = (date = new Date()) => {
  const d = new Date(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
};

const getHotelPolicyConfig = async (hotelId, hotelDoc = null, session = null) => {
  const Hotel = mongoose.models.Hotel;
  const Settings = mongoose.models.Settings;

  const hotel =
    hotelDoc ||
    (Hotel ? await Hotel.findById(hotelId, null, sessionOpts(session)).lean() : null);

  const settings = Settings
    ? await Settings.findOne({ scope: 'hotel', hotelId }, null, sessionOpts(session)).lean()
    : null;

  const systemSettings = Settings
    ? await Settings.findOne({ scope: 'system' }, null, sessionOpts(session)).lean()
    : null;

  const systemDefaultPolicy = systemSettings
    ? normalizePricingPolicy(systemSettings.defaultPricingPolicy || systemSettings)
    : null;

  const mergedSource = settings
    ? {
        ...settings,
        ...(settings.taxRate === undefined && hotel?.taxRate !== undefined
          ? { taxRate: hotel.taxRate }
          : {}),
      }
    : {
        ...(hotel?.taxRate !== undefined && hotel?.taxRate !== null && Number(hotel.taxRate) > 0
          ? { taxRate: Number(hotel.taxRate) }
          : {}),
      };

  const pricingPolicy = normalizePricingPolicy(mergedSource, systemDefaultPolicy);
  const effectiveTaxRate = pricingPolicy.standardTax.enabled ? pricingPolicy.standardTax.rate : 0;

  const policy = settings?.bookingPolicy || {};

  return {
    currency:
      hotel?.currency ||
      settings?.defaultCurrency ||
      systemSettings?.defaultCurrency ||
      DEFAULT_SETTINGS.DEFAULT_CURRENCY,
    taxRate: effectiveTaxRate,
    serviceChargeRate: pricingPolicy.serviceCharge.rate,
    resortFeePerNight: pricingPolicy.resortFee.amount,
    cityTaxPerGuestNight: pricingPolicy.cityTax.amount,
    bookingPrefix: settings?.bookingPrefix || DEFAULT_SETTINGS.BOOKING_PREFIX,
    invoicePrefix: settings?.invoicePrefix || DEFAULT_SETTINGS.INVOICE_PREFIX,
    cancellationWindowHours: pricingPolicy.cancellationFee.freeCancellationHours,
    cancellationFeePercent: pricingPolicy.cancellationFee.percentage,
    minAdvanceBookingHours:
      policy.minAdvanceBookingHours ?? DEFAULT_SETTINGS.MIN_ADVANCE_BOOKING_HOURS,
    maxAdvanceBookingDays:
      policy.maxAdvanceBookingDays ?? DEFAULT_SETTINGS.MAX_ADVANCE_BOOKING_DAYS,
    loyaltyPointsPerDollar:
      settings?.loyaltyPointsPerDollar ?? DEFAULT_SETTINGS.LOYALTY_POINTS_PER_DOLLAR,
    pricingPolicy,
  };
};

const resetTransactionSupportCache = () => {
  transactionsSupportedCache = null;
};

module.exports = {
  ConcurrencyLock,
  Counter,
  sessionOpts,
  runWithTransaction,
  withResourceLock,
  nextSequence,
  roundCurrency,
  formatDateCompact,
  getHotelPolicyConfig,
  resetTransactionSupportCache,
};
