'use strict';

const mongoose = require('mongoose');
const AppError = require('./AppError');
const {
  ROLES,
  BOOKING_STATUS,
  INVOICE_STATUS,
  INVOICE_LINE_CATEGORY,
  PAYMENT_STATUS,
} = require('../config/constants');
const { roundCurrency } = require('./transaction');
const { assertObjectId } = require('./queryHelpers');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const startOfUtcDay = (date = new Date()) => {
  const d = new Date(date);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
};

const endOfUtcDay = (date = new Date()) => {
  const d = new Date(date);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
};

const resolveDateRange = (query = {}, { defaultDays = 30 } = {}) => {
  const rawFrom = query.from || query.startDate || null;
  const rawTo = query.to || query.endDate || null;
  const isDefault = !rawFrom && !rawTo;

  const today = new Date();
  let from;
  let to;

  if (rawFrom) {
    const parsedFrom = new Date(rawFrom);
    if (Number.isNaN(parsedFrom.getTime())) {
      throw new AppError('Invalid start date (from/startDate).', 422);
    }
    from = /^\d{4}-\d{2}-\d{2}$/.test(String(rawFrom).trim())
      ? startOfUtcDay(parsedFrom)
      : parsedFrom;
  } else {
    const d = startOfUtcDay(today);
    d.setUTCDate(d.getUTCDate() - (defaultDays - 1));
    from = d;
  }

  if (rawTo) {
    const parsedTo = new Date(rawTo);
    if (Number.isNaN(parsedTo.getTime())) {
      throw new AppError('Invalid end date (to/endDate).', 422);
    }
    to = /^\d{4}-\d{2}-\d{2}$/.test(String(rawTo).trim()) ? endOfUtcDay(parsedTo) : parsedTo;
  } else {
    to = endOfUtcDay(today);
  }

  if (from.getTime() > to.getTime()) {
    throw new AppError('Start date must be on or before end date.', 422);
  }

  const dayCount = Math.max(
    1,
    Math.ceil((endOfUtcDay(to).getTime() - startOfUtcDay(from).getTime() + 1) / MS_PER_DAY)
  );

  return {
    from,
    to,
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    dayCount,
    isDefault,
  };
};

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

/**
 * Resolves hotel scope as a MongoDB filter (`{}` or `{ hotelId: ... }`)
 * for aggregation pipelines (using real ObjectIds).
 */
const resolveHotelAggregationFilter = (actor, requestedHotelId = null) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access hotel-level analytics.', 403);
  }

  if (actor.role === ROLES.SUPER_ADMIN) {
    if (requestedHotelId) {
      const id = assertObjectId(requestedHotelId, 'hotel');
      return { hotelFilter: { hotelId: toObjectId(id) }, scopedHotelId: id, unrestricted: false };
    }
    return { hotelFilter: {}, scopedHotelId: null, unrestricted: true };
  }

  const assigned = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    const id = assertObjectId(requestedHotelId, 'hotel');
    if (!assigned.includes(id)) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { hotelFilter: { hotelId: toObjectId(id) }, scopedHotelId: id, unrestricted: false };
  }

  if (assigned.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  if (assigned.length === 1) {
    return {
      hotelFilter: { hotelId: toObjectId(assigned[0]) },
      scopedHotelId: assigned[0],
      unrestricted: false,
    };
  }

  return {
    hotelFilter: { hotelId: { $in: assigned.map(toObjectId) } },
    scopedHotelId: null,
    unrestricted: false,
  };
};

const round2 = (value) => {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

const computeOverlapNights = (checkInDate, checkOutDate, rangeStartDay, rangeEndExclusive) => {
  const startMs = Math.max(startOfUtcDay(checkInDate).getTime(), rangeStartDay.getTime());
  const endMs = Math.min(startOfUtcDay(checkOutDate).getTime(), rangeEndExclusive.getTime());
  if (endMs <= startMs) return 0;
  return Math.round((endMs - startMs) / MS_PER_DAY);
};

/**
 * Computes revenue, payments, refunds, and outstanding balance from real DB
 * Invoice, Payment, and Booking records without modifying any financial data.
 */
const computeFinancialSummary = async ({ hotelFilter = {}, dateRange = null } = {}) => {
  const Invoice = mongoose.models.Invoice;
  const Payment = mongoose.models.Payment;
  const Booking = mongoose.models.Booking;

  const dateBounds = dateRange ? { $gte: dateRange.from, $lte: dateRange.to } : null;

  // 1. Invoices (exclude VOID)
  const invoiceMatch = {
    ...hotelFilter,
    status: { $ne: INVOICE_STATUS.VOID },
    ...(dateBounds ? { createdAt: dateBounds } : {}),
  };

  const [invoiceAgg, lineItemAgg, voidedAgg, allOpenInvoicesAgg] = await Promise.all([
    Invoice.aggregate([
      { $match: invoiceMatch },
      {
        $group: {
          _id: null,
          invoiceCount: { $sum: 1 },
          billedRevenue: { $sum: '$totalAmount' },
          subtotalRevenue: { $sum: '$subtotal' },
          taxAmount: { $sum: '$taxAmount' },
          discountAmount: { $sum: '$discountAmount' },
          amountPaidOnInvoices: { $sum: '$amountPaid' },
          invoicedBalanceDue: { $sum: '$balanceDue' },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: invoiceMatch },
      { $unwind: { path: '$lineItems', preserveNullAndEmptyArrays: false } },
      {
        $group: {
          _id: '$lineItems.category',
          total: { $sum: '$lineItems.total' },
        },
      },
    ]),
    Invoice.aggregate([
      {
        $match: {
          ...hotelFilter,
          status: INVOICE_STATUS.VOID,
          ...(dateBounds ? { createdAt: dateBounds } : {}),
        },
      },
      { $group: { _id: null, count: { $sum: 1 }, voidedAmount: { $sum: '$totalAmount' } } },
    ]),
    // Total current unpaid balance across all non-void invoices in hotel scope (regardless of period filter)
    Invoice.aggregate([
      { $match: { ...hotelFilter, status: { $ne: INVOICE_STATUS.VOID }, balanceDue: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          openInvoicesCount: { $sum: 1 },
          totalOpenInvoiceBalance: { $sum: '$balanceDue' },
          invoicedBookingIds: { $addToSet: '$bookingId' },
        },
      },
    ]),
  ]);

  // Also grab all non-void invoice bookingIds so we don't double-count unbilled balances
  const allNonVoidInvoiceBookings = await Invoice.distinct('bookingId', {
    ...hotelFilter,
    status: { $ne: INVOICE_STATUS.VOID },
  });

  const unbilledBookingsAgg = await Booking.aggregate([
    {
      $match: {
        ...hotelFilter,
        status: {
          $in: [
            BOOKING_STATUS.PENDING,
            BOOKING_STATUS.CONFIRMED,
            BOOKING_STATUS.CHECKED_IN,
            BOOKING_STATUS.CHECKED_OUT,
          ],
        },
        balanceDue: { $gt: 0 },
        ...(allNonVoidInvoiceBookings.length > 0
          ? { _id: { $nin: allNonVoidInvoiceBookings } }
          : {}),
      },
    },
    {
      $group: {
        _id: null,
        unbilledCount: { $sum: 1 },
        unbilledBalanceDue: { $sum: '$balanceDue' },
      },
    },
  ]);

  // 2. Payments & Refunds
  const settledStatuses = [
    PAYMENT_STATUS.COMPLETED,
    PAYMENT_STATUS.PARTIALLY_REFUNDED,
    PAYMENT_STATUS.REFUNDED,
  ];
  const paymentMatch = {
    ...hotelFilter,
    status: { $in: settledStatuses },
    ...(dateBounds ? { paidAt: dateBounds } : {}),
  };

  const refundMatch = {
    ...hotelFilter,
    refundedAmount: { $gt: 0 },
  };

  const [paymentAgg, refundPeriodAgg, failedPaymentAgg] = await Promise.all([
    Payment.aggregate([
      { $match: paymentMatch },
      {
        $group: {
          _id: null,
          paymentCount: { $sum: 1 },
          grossPaymentsReceived: { $sum: '$amount' },
          refundedOnPeriodPayments: { $sum: '$refundedAmount' },
        },
      },
    ]),
    Payment.aggregate([
      { $match: refundMatch },
      { $unwind: '$refundHistory' },
      ...(dateBounds ? [{ $match: { 'refundHistory.refundedAt': dateBounds } }] : []),
      {
        $group: {
          _id: null,
          refundCount: { $sum: 1 },
          totalRefunded: { $sum: '$refundHistory.amount' },
        },
      },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...hotelFilter,
          status: PAYMENT_STATUS.FAILED,
          ...(dateBounds ? { paidAt: dateBounds } : {}),
        },
      },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
  ]);

  const invRow = invoiceAgg[0] || {};
  const payRow = paymentAgg[0] || {};
  const refRow = refundPeriodAgg[0] || {};
  const openInvRow = allOpenInvoicesAgg[0] || {};
  const unbilledRow = unbilledBookingsAgg[0] || {};

  let roomRevenue = 0;
  let serviceRevenue = 0;
  let serviceChargeRevenue = 0;
  let resortFeeRevenue = 0;
  let cityTaxRevenue = 0;
  let cancellationFeeRevenue = 0;

  for (const li of lineItemAgg) {
    if (li._id === INVOICE_LINE_CATEGORY.ROOM) {
      roomRevenue = roundCurrency(roomRevenue + li.total);
    } else if (li._id === INVOICE_LINE_CATEGORY.SERVICE_CHARGE) {
      serviceChargeRevenue = roundCurrency(serviceChargeRevenue + li.total);
    } else if (li._id === INVOICE_LINE_CATEGORY.RESORT_FEE) {
      resortFeeRevenue = roundCurrency(resortFeeRevenue + li.total);
    } else if (li._id === INVOICE_LINE_CATEGORY.CITY_TAX) {
      cityTaxRevenue = roundCurrency(cityTaxRevenue + li.total);
    } else if (li._id === INVOICE_LINE_CATEGORY.CANCELLATION_FEE) {
      cancellationFeeRevenue = roundCurrency(cancellationFeeRevenue + li.total);
    } else if (
      ![INVOICE_LINE_CATEGORY.TAX, INVOICE_LINE_CATEGORY.DISCOUNT].includes(li._id)
    ) {
      serviceRevenue = roundCurrency(serviceRevenue + li.total);
    }
  }
  const feeRevenue = roundCurrency(
    serviceChargeRevenue + resortFeeRevenue + cityTaxRevenue + cancellationFeeRevenue
  );

  const grossPaymentsReceived = roundCurrency(payRow.grossPaymentsReceived || 0);
  const refundsInPeriod = roundCurrency(refRow.totalRefunded || 0);
  const refundedOnPeriodPayments = roundCurrency(payRow.refundedOnPeriodPayments || 0);
  const netPaymentsReceived = roundCurrency(
    Math.max(0, grossPaymentsReceived - refundsInPeriod)
  );
  const invoicedBalanceDue = roundCurrency(invRow.invoicedBalanceDue || 0);
  const totalOpenInvoiceBalance = roundCurrency(openInvRow.totalOpenInvoiceBalance || 0);
  const unbilledBookingBalanceDue = roundCurrency(unbilledRow.unbilledBalanceDue || 0);
  const outstandingBalance = roundCurrency(totalOpenInvoiceBalance + unbilledBookingBalanceDue);

  return {
    invoiceCount: invRow.invoiceCount || 0,
    billedRevenue: roundCurrency(invRow.billedRevenue || 0),
    subtotalRevenue: roundCurrency(invRow.subtotalRevenue || 0),
    roomRevenue,
    serviceRevenue,
    feeRevenue,
    serviceChargeRevenue,
    resortFeeRevenue,
    cityTaxRevenue,
    cancellationFeeRevenue,
    taxAmount: roundCurrency(invRow.taxAmount || 0),
    discountAmount: roundCurrency(invRow.discountAmount || 0),
    voidedInvoicesCount: voidedAgg[0]?.count || 0,
    voidedInvoicesAmount: roundCurrency(voidedAgg[0]?.voidedAmount || 0),
    paymentCount: payRow.paymentCount || 0,
    grossPaymentsReceived,
    refundsCount: refRow.refundCount || 0,
    refundsInPeriod,
    refundedOnPeriodPayments,
    netPaymentsReceived,
    failedPaymentsCount: failedPaymentAgg[0]?.count || 0,
    failedPaymentsAmount: roundCurrency(failedPaymentAgg[0]?.amount || 0),
    periodInvoiceBalanceDue: invoicedBalanceDue,
    openInvoicesCount: openInvRow.openInvoicesCount || 0,
    invoicedBalanceDue: totalOpenInvoiceBalance,
    unbilledBookingBalanceDue,
    outstandingBalance,
  };
};

/**
 * Computes period occupancy, ADR, and RevPAR from real Room and Booking records.
 */
const computeOccupancyMetrics = async ({ hotelFilter = {}, dateRange }) => {
  const Room = mongoose.models.Room;
  const Booking = mongoose.models.Booking;

  const rangeStartDay = startOfUtcDay(dateRange.from);
  const rangeEndExclusive = new Date(startOfUtcDay(dateRange.to).getTime() + MS_PER_DAY);
  const periodDays = Math.max(
    1,
    Math.round((rangeEndExclusive.getTime() - rangeStartDay.getTime()) / MS_PER_DAY)
  );

  const [activeRoomsCount, overlappingBookings] = await Promise.all([
    Room.countDocuments({ ...hotelFilter, isActive: { $ne: false } }),
    Booking.find({
      ...hotelFilter,
      status: {
        $in: [
          BOOKING_STATUS.CONFIRMED,
          BOOKING_STATUS.CHECKED_IN,
          BOOKING_STATUS.CHECKED_OUT,
        ],
      },
      checkInDate: { $lt: rangeEndExclusive },
      checkOutDate: { $gt: rangeStartDay },
    })
      .select('checkInDate checkOutDate ratePerNight totalNights subtotal status')
      .lean(),
  ]);

  let bookedRoomNights = 0;
  let proratedRoomRevenue = 0;

  for (const b of overlappingBookings) {
    const overlapNights = computeOverlapNights(
      b.checkInDate,
      b.checkOutDate,
      rangeStartDay,
      rangeEndExclusive
    );
    if (overlapNights > 0) {
      bookedRoomNights += overlapNights;
      proratedRoomRevenue += Number(b.ratePerNight || 0) * overlapNights;
    }
  }

  proratedRoomRevenue = roundCurrency(proratedRoomRevenue);
  const availableRoomNights = activeRoomsCount * periodDays;
  const occupancyRate =
    availableRoomNights > 0
      ? round2(Math.min(100, (bookedRoomNights / availableRoomNights) * 100))
      : 0;
  const adr = bookedRoomNights > 0 ? roundCurrency(proratedRoomRevenue / bookedRoomNights) : 0;
  const revpar =
    availableRoomNights > 0 ? roundCurrency(proratedRoomRevenue / availableRoomNights) : 0;

  return {
    activeRoomsCount,
    periodDays,
    availableRoomNights,
    bookedRoomNights,
    occupancyRate,
    proratedRoomRevenue,
    adr,
    revpar,
    overlappingBookingsCount: overlappingBookings.length,
  };
};

module.exports = {
  MS_PER_DAY,
  startOfUtcDay,
  endOfUtcDay,
  resolveDateRange,
  toObjectId,
  resolveHotelAggregationFilter,
  round2,
  computeOverlapNights,
  computeFinancialSummary,
  computeOccupancyMetrics,
};
