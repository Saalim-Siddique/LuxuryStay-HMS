'use strict';

const Hotel = require('../hotels/hotels.model');
const Room = require('../rooms/rooms.model');
const RoomType = require('../roomTypes/roomTypes.model');
const Booking = require('../bookings/bookings.model');
const Invoice = require('../invoices/invoices.model');
const Payment = require('../payments/payments.model');
const Guest = require('../guests/guests.model');
const HousekeepingTask = require('../housekeeping/housekeeping.model');
const MaintenanceRequest = require('../maintenance/maintenance.model');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSIONS,
  BOOKING_STATUS,
  BOOKING_SOURCE,
  ROOM_STATUS,
  INVOICE_STATUS,
  PAYMENT_STATUS,
  HOUSEKEEPING_TASK_STATUS,
  HOUSEKEEPING_TASK_TYPE,
  HOUSEKEEPING_PRIORITY,
  MAINTENANCE_STATUS,
  MAINTENANCE_PRIORITY,
  MAINTENANCE_CATEGORY,
  hasPermission,
} = require('../../config/constants');
const { paginate } = require('../../utils/pagination');
const { roundCurrency } = require('../../utils/transaction');
const {
  MS_PER_DAY,
  startOfUtcDay,
  resolveDateRange,
  resolveHotelAggregationFilter,
  round2,
  computeOverlapNights,
  computeFinancialSummary,
  computeOccupancyMetrics,
  toObjectId,
} = require('../../utils/analyticsHelpers');

const assertReportAccess = (actor) => {
  if (!actor || !hasPermission(actor, PERMISSIONS.REPORT_READ)) {
    throw new AppError('Access denied. Insufficient permissions to access reports.', 403);
  }
};

const getAuthorizedHotelsList = async (actor, requestedHotelId = null) => {
  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, requestedHotelId);
  let hotelQuery = {};
  if (scopedHotelId) {
    hotelQuery = { _id: toObjectId(scopedHotelId) };
  } else if (actor.role !== ROLES.SUPER_ADMIN) {
    hotelQuery = { _id: { $in: (actor.hotelIds || []).map(toObjectId) } };
  }

  const hotels = await Hotel.find(hotelQuery)
    .select('name slug currency isActive address.city address.country')
    .sort({ name: 1 })
    .lean();

  return { hotelFilter, scopedHotelId, hotels };
};

const countMap = (rows = [], keys = []) => {
  const result = {};
  for (const k of keys) result[k] = 0;
  for (const r of rows) {
    if (r._id !== null && r._id !== undefined) result[r._id] = r.count;
  }
  return result;
};

// ── 1. Occupancy Report ──────────────────────────────────────────────────────
const getOccupancyReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, hotels } = await getAuthorizedHotelsList(actor, query.hotelId || null);

  const rangeStartDay = startOfUtcDay(dateRange.from);
  const rangeEndExclusive = new Date(startOfUtcDay(dateRange.to).getTime() + MS_PER_DAY);

  const [summary, currentOccupiedCount, roomTypes, activeRooms, overlappingBookings] =
    await Promise.all([
      computeOccupancyMetrics({ hotelFilter, dateRange }),
      Room.countDocuments({
        ...hotelFilter,
        isActive: { $ne: false },
        status: ROOM_STATUS.OCCUPIED,
      }),
      RoomType.find({ ...hotelFilter, isActive: { $ne: false } })
        .select('hotelId name basePrice')
        .lean(),
      Room.find({ ...hotelFilter, isActive: { $ne: false } })
        .select('hotelId roomTypeId')
        .lean(),
      Booking.find({
        ...hotelFilter,
        status: {
          $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CHECKED_OUT],
        },
        checkInDate: { $lt: rangeEndExclusive },
        checkOutDate: { $gt: rangeStartDay },
      })
        .select('hotelId roomTypeId checkInDate checkOutDate ratePerNight')
        .lean(),
    ]);

  const byHotel = await Promise.all(
    hotels.map(async (h) => {
      const metrics = await computeOccupancyMetrics({ hotelFilter: { hotelId: h._id }, dateRange });
      const occupiedNow = await Room.countDocuments({
        hotelId: h._id,
        isActive: { $ne: false },
        status: ROOM_STATUS.OCCUPIED,
      });
      return {
        hotelId: String(h._id),
        name: h.name,
        city: h.address?.city || '',
        currency: h.currency || 'USD',
        currentOccupiedRooms: occupiedNow,
        currentOccupancyRate:
          metrics.activeRoomsCount > 0
            ? round2((occupiedNow / metrics.activeRoomsCount) * 100)
            : 0,
        ...metrics,
      };
    })
  );

  // RoomType breakdown
  const roomCountByType = {};
  for (const r of activeRooms) {
    const rtId = String(r.roomTypeId);
    roomCountByType[rtId] = (roomCountByType[rtId] || 0) + 1;
  }

  const bookingStatsByType = {};
  for (const b of overlappingBookings) {
    const rtId = String(b.roomTypeId);
    const nights = computeOverlapNights(
      b.checkInDate,
      b.checkOutDate,
      rangeStartDay,
      rangeEndExclusive
    );
    if (!bookingStatsByType[rtId]) {
      bookingStatsByType[rtId] = { bookedNights: 0, bookingsCount: 0, roomRevenue: 0 };
    }
    bookingStatsByType[rtId].bookedNights += nights;
    bookingStatsByType[rtId].bookingsCount += 1;
    bookingStatsByType[rtId].roomRevenue += Number(b.ratePerNight || 0) * nights;
  }

  const byRoomType = roomTypes.map((rt) => {
    const rtId = String(rt._id);
    const roomsCount = roomCountByType[rtId] || 0;
    const stats = bookingStatsByType[rtId] || { bookedNights: 0, bookingsCount: 0, roomRevenue: 0 };
    const availableNights = roomsCount * summary.periodDays;
    return {
      roomTypeId: rtId,
      hotelId: String(rt.hotelId),
      name: rt.name,
      basePrice: roundCurrency(rt.basePrice),
      roomsCount,
      bookingsCount: stats.bookingsCount,
      availableRoomNights: availableNights,
      bookedRoomNights: stats.bookedNights,
      occupancyRate:
        availableNights > 0
          ? round2(Math.min(100, (stats.bookedNights / availableNights) * 100))
          : 0,
      roomRevenue: roundCurrency(stats.roomRevenue),
    };
  });

  return {
    dateRange,
    summary: {
      ...summary,
      currentOccupiedRooms: currentOccupiedCount,
      currentOccupancyRate:
        summary.activeRoomsCount > 0
          ? round2((currentOccupiedCount / summary.activeRoomsCount) * 100)
          : 0,
    },
    byHotel,
    byRoomType,
  };
};

// ── 2. Revenue Report ────────────────────────────────────────────────────────
const getRevenueReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, hotels } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const groupBy = query.groupBy === 'day' ? 'day' : 'month';
  const dateFormat = groupBy === 'day' ? '%Y-%m-%d' : '%Y-%m';

  const dateBounds = { $gte: dateRange.from, $lte: dateRange.to };

  const [summary, invoiceSeries, paymentSeries, refundSeries, byHotel] = await Promise.all([
    computeFinancialSummary({ hotelFilter, dateRange }),
    Invoice.aggregate([
      {
        $match: {
          ...hotelFilter,
          status: { $ne: INVOICE_STATUS.VOID },
          createdAt: dateBounds,
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
          billedRevenue: { $sum: '$totalAmount' },
          subtotalRevenue: { $sum: '$subtotal' },
          taxAmount: { $sum: '$taxAmount' },
          discountAmount: { $sum: '$discountAmount' },
          invoiceCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...hotelFilter,
          status: {
            $in: [
              PAYMENT_STATUS.COMPLETED,
              PAYMENT_STATUS.PARTIALLY_REFUNDED,
              PAYMENT_STATUS.REFUNDED,
            ],
          },
          paidAt: dateBounds,
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$paidAt' } },
          grossPaymentsReceived: { $sum: '$amount' },
          paymentCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      { $match: { ...hotelFilter, refundedAmount: { $gt: 0 } } },
      { $unwind: '$refundHistory' },
      { $match: { 'refundHistory.refundedAt': dateBounds } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$refundHistory.refundedAt' } },
          refunds: { $sum: '$refundHistory.amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Promise.all(
      hotels.map(async (h) => {
        const fin = await computeFinancialSummary({ hotelFilter: { hotelId: h._id }, dateRange });
        return {
          hotelId: String(h._id),
          name: h.name,
          currency: h.currency || 'USD',
          ...fin,
        };
      })
    ),
  ]);

  const periodsMap = {};
  const ensurePeriod = (p) => {
    if (!periodsMap[p]) {
      periodsMap[p] = {
        period: p,
        invoiceCount: 0,
        billedRevenue: 0,
        subtotalRevenue: 0,
        taxAmount: 0,
        discountAmount: 0,
        paymentCount: 0,
        grossPaymentsReceived: 0,
        refunds: 0,
        netPaymentsReceived: 0,
      };
    }
    return periodsMap[p];
  };

  for (const row of invoiceSeries) {
    const entry = ensurePeriod(row._id);
    entry.invoiceCount = row.invoiceCount;
    entry.billedRevenue = roundCurrency(row.billedRevenue);
    entry.subtotalRevenue = roundCurrency(row.subtotalRevenue);
    entry.taxAmount = roundCurrency(row.taxAmount);
    entry.discountAmount = roundCurrency(row.discountAmount);
  }
  for (const row of paymentSeries) {
    const entry = ensurePeriod(row._id);
    entry.paymentCount = row.paymentCount;
    entry.grossPaymentsReceived = roundCurrency(row.grossPaymentsReceived);
  }
  for (const row of refundSeries) {
    const entry = ensurePeriod(row._id);
    entry.refunds = roundCurrency(row.refunds);
  }

  const series = Object.values(periodsMap)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((entry) => ({
      ...entry,
      netPaymentsReceived: roundCurrency(Math.max(0, entry.grossPaymentsReceived - entry.refunds)),
    }));

  return {
    dateRange,
    groupBy,
    summary,
    series,
    byHotel,
  };
};

// ── 3. Booking & Cancellation Report ─────────────────────────────────────────
const getBookingReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const baseMatch = {
    ...hotelFilter,
    createdAt: { $gte: dateRange.from, $lte: dateRange.to },
  };
  if (query.status) baseMatch.status = query.status;
  if (query.source) baseMatch.source = query.source;

  const [statusRows, sourceRows, totalsAgg, docs, totalCount] = await Promise.all([
    Booking.aggregate([{ $match: baseMatch }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.aggregate([{ $match: baseMatch }, { $group: { _id: '$source', count: { $sum: 1 } } }]),
    Booking.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          averageStayNights: { $avg: '$totalNights' },
          activeBookedValue: {
            $sum: {
              $cond: [
                { $in: ['$status', [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW]] },
                0,
                '$totalAmount',
              ],
            },
          },
          cancelledValue: {
            $sum: {
              $cond: [{ $eq: ['$status', BOOKING_STATUS.CANCELLED] }, '$totalAmount', 0],
            },
          },
        },
      },
    ]),
    Booking.find(baseMatch)
      .populate('hotelId', 'name slug currency')
      .populate('guestId', 'firstName lastName email')
      .populate('roomTypeId', 'name')
      .populate('roomId', 'roomNumber')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Booking.countDocuments(baseMatch),
  ]);

  const byStatus = countMap(statusRows, Object.values(BOOKING_STATUS));
  const bySource = countMap(sourceRows, Object.values(BOOKING_SOURCE));
  const row = totalsAgg[0] || {};
  const totalBookings = row.totalBookings || 0;
  const cancellationCount = byStatus[BOOKING_STATUS.CANCELLED] || 0;
  const noShowCount = byStatus[BOOKING_STATUS.NO_SHOW] || 0;

  return {
    dateRange,
    summary: {
      totalBookings,
      byStatus,
      bySource,
      cancellationCount,
      cancellationRate:
        totalBookings > 0 ? round2((cancellationCount / totalBookings) * 100) : 0,
      noShowCount,
      noShowRate: totalBookings > 0 ? round2((noShowCount / totalBookings) * 100) : 0,
      averageStayNights: row.averageStayNights ? round2(row.averageStayNights) : 0,
      activeBookedValue: roundCurrency(row.activeBookedValue || 0),
      cancelledValue: roundCurrency(row.cancelledValue || 0),
    },
    bookings: docs.map((b) => ({
      id: String(b._id),
      bookingNumber: b.bookingNumber,
      hotelId: String(b.hotelId?._id || b.hotelId),
      hotelName: b.hotelId?.name || null,
      guestName: b.guestId
        ? `${b.guestId.firstName || ''} ${b.guestId.lastName || ''}`.trim()
        : null,
      roomTypeName: b.roomTypeId?.name || null,
      roomNumber: b.roomId?.roomNumber || null,
      checkInDate: b.checkInDate,
      checkOutDate: b.checkOutDate,
      totalNights: b.totalNights,
      status: b.status,
      source: b.source,
      totalAmount: roundCurrency(b.totalAmount),
      amountPaid: roundCurrency(b.amountPaid),
      balanceDue: roundCurrency(b.balanceDue),
      currency: b.currency || b.hotelId?.currency || 'USD',
      cancelledAt: b.cancelledAt || null,
      cancellationReason: b.cancellationReason || null,
      createdAt: b.createdAt,
    })),
    page,
    limit,
    totalCount,
  };
};

// ── 4. Payment & Refund Summary Report ───────────────────────────────────────
const getPaymentReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const listMatch = {
    ...hotelFilter,
    paidAt: { $gte: dateRange.from, $lte: dateRange.to },
  };
  if (query.method) listMatch.method = query.method;
  if (query.status) listMatch.status = query.status;

  const [financialSummary, methodRows, statusRows, docs, totalCount] = await Promise.all([
    computeFinancialSummary({ hotelFilter, dateRange }),
    Payment.aggregate([
      {
        $match: {
          ...hotelFilter,
          paidAt: { $gte: dateRange.from, $lte: dateRange.to },
          status: {
            $in: [
              PAYMENT_STATUS.COMPLETED,
              PAYMENT_STATUS.PARTIALLY_REFUNDED,
              PAYMENT_STATUS.REFUNDED,
            ],
          },
        },
      },
      {
        $group: {
          _id: '$method',
          count: { $sum: 1 },
          grossAmount: { $sum: '$amount' },
          refundedAmount: { $sum: '$refundedAmount' },
        },
      },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...hotelFilter,
          paidAt: { $gte: dateRange.from, $lte: dateRange.to },
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          amount: { $sum: '$amount' },
          refundedAmount: { $sum: '$refundedAmount' },
        },
      },
    ]),
    Payment.find(listMatch)
      .populate('hotelId', 'name')
      .populate('guestId', 'firstName lastName email')
      .populate('bookingId', 'bookingNumber')
      .populate('invoiceId', 'invoiceNumber')
      .sort({ paidAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(listMatch),
  ]);

  const byMethod = methodRows.map((m) => ({
    method: m._id,
    count: m.count,
    grossAmount: roundCurrency(m.grossAmount),
    refundedAmount: roundCurrency(m.refundedAmount),
    netAmount: roundCurrency(Math.max(0, m.grossAmount - m.refundedAmount)),
  }));

  const byStatus = statusRows.map((s) => ({
    status: s._id,
    count: s.count,
    amount: roundCurrency(s.amount),
    refundedAmount: roundCurrency(s.refundedAmount),
  }));

  return {
    dateRange,
    summary: {
      paymentCount: financialSummary.paymentCount,
      grossPaymentsReceived: financialSummary.grossPaymentsReceived,
      refundsCount: financialSummary.refundsCount,
      refundsInPeriod: financialSummary.refundsInPeriod,
      refundedOnPeriodPayments: financialSummary.refundedOnPeriodPayments,
      netPaymentsReceived: financialSummary.netPaymentsReceived,
      failedPaymentsCount: financialSummary.failedPaymentsCount,
      failedPaymentsAmount: financialSummary.failedPaymentsAmount,
      invoicedBalanceDue: financialSummary.invoicedBalanceDue,
      unbilledBookingBalanceDue: financialSummary.unbilledBookingBalanceDue,
      outstandingBalance: financialSummary.outstandingBalance,
      byMethod,
      byStatus,
    },
    payments: docs.map((p) => ({
      id: String(p._id),
      referenceNumber: p.referenceNumber,
      hotelId: String(p.hotelId?._id || p.hotelId),
      hotelName: p.hotelId?.name || null,
      bookingNumber: p.bookingId?.bookingNumber || null,
      invoiceNumber: p.invoiceId?.invoiceNumber || null,
      guestName: p.guestId
        ? `${p.guestId.firstName || ''} ${p.guestId.lastName || ''}`.trim()
        : null,
      amount: roundCurrency(p.amount),
      refundedAmount: roundCurrency(p.refundedAmount),
      netAmount: roundCurrency(Math.max(0, (p.amount || 0) - (p.refundedAmount || 0))),
      currency: p.currency || 'USD',
      method: p.method,
      status: p.status,
      paidAt: p.paidAt,
      refundedAt: p.refundedAt || null,
    })),
    page,
    limit,
    totalCount,
  };
};

// ── 5. Room Performance Report ───────────────────────────────────────────────
const getRoomPerformanceReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const rangeStartDay = startOfUtcDay(dateRange.from);
  const rangeEndExclusive = new Date(startOfUtcDay(dateRange.to).getTime() + MS_PER_DAY);
  const periodDays = Math.max(
    1,
    Math.round((rangeEndExclusive.getTime() - rangeStartDay.getTime()) / MS_PER_DAY)
  );

  const roomMatch = {
    ...hotelFilter,
    isActive: { $ne: false },
    ...(query.roomTypeId ? { roomTypeId: toObjectId(query.roomTypeId) } : {}),
  };

  const [allRooms, totalCount, overlappingBookings] = await Promise.all([
    Room.find(roomMatch)
      .populate('hotelId', 'name currency')
      .populate('roomTypeId', 'name basePrice')
      .sort({ hotelId: 1, roomNumber: 1 })
      .lean(),
    Room.countDocuments(roomMatch),
    Booking.find({
      ...hotelFilter,
      roomId: { $ne: null },
      status: {
        $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CHECKED_OUT],
      },
      checkInDate: { $lt: rangeEndExclusive },
      checkOutDate: { $gt: rangeStartDay },
    })
      .select('roomId checkInDate checkOutDate ratePerNight')
      .lean(),
  ]);

  const statsByRoom = {};
  for (const b of overlappingBookings) {
    const rId = String(b.roomId);
    const nights = computeOverlapNights(
      b.checkInDate,
      b.checkOutDate,
      rangeStartDay,
      rangeEndExclusive
    );
    if (nights <= 0) continue;
    if (!statsByRoom[rId]) {
      statsByRoom[rId] = { bookingsCount: 0, bookedNights: 0, roomRevenue: 0 };
    }
    statsByRoom[rId].bookingsCount += 1;
    statsByRoom[rId].bookedNights += nights;
    statsByRoom[rId].roomRevenue += Number(b.ratePerNight || 0) * nights;
  }

  let totalBookedNights = 0;
  let totalRoomRevenue = 0;
  const enrichedRooms = allRooms.map((r) => {
    const s = statsByRoom[String(r._id)] || { bookingsCount: 0, bookedNights: 0, roomRevenue: 0 };
    totalBookedNights += s.bookedNights;
    totalRoomRevenue = roundCurrency(totalRoomRevenue + s.roomRevenue);
    const utilizationRate = round2(Math.min(100, (s.bookedNights / periodDays) * 100));
    return {
      roomId: String(r._id),
      hotelId: String(r.hotelId?._id || r.hotelId),
      hotelName: r.hotelId?.name || null,
      roomNumber: r.roomNumber,
      floor: r.floor,
      roomTypeName: r.roomTypeId?.name || null,
      basePrice: roundCurrency(r.roomTypeId?.basePrice || 0),
      status: r.status,
      housekeepingStatus: r.housekeepingStatus,
      bookingsCount: s.bookingsCount,
      bookedNights: s.bookedNights,
      utilizationRate,
      roomRevenue: roundCurrency(s.roomRevenue),
      currency: r.hotelId?.currency || 'USD',
    };
  });

  const totalAvailableNights = allRooms.length * periodDays;
  const averageUtilizationRate =
    totalAvailableNights > 0
      ? round2(Math.min(100, (totalBookedNights / totalAvailableNights) * 100))
      : 0;

  return {
    dateRange,
    summary: {
      totalActiveRooms: allRooms.length,
      periodDays,
      totalAvailableNights,
      totalBookedNights,
      averageUtilizationRate,
      totalRoomRevenue,
    },
    rooms: enrichedRooms.slice(skip, skip + limit),
    page,
    limit,
    totalCount,
  };
};

// ── 6. Guest Trends & Booking History Report ─────────────────────────────────
const getGuestTrendsReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, scopedHotelId } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const bookingPeriodMatch = {
    ...hotelFilter,
    createdAt: { $gte: dateRange.from, $lte: dateRange.to },
  };

  let guestScopeMatch = {};
  if (scopedHotelId) {
    const oid = toObjectId(scopedHotelId);
    guestScopeMatch = { $or: [{ hotelId: oid }, { hotelIds: oid }] };
  } else if (actor.role !== ROLES.SUPER_ADMIN) {
    const oids = (actor.hotelIds || []).map(toObjectId);
    guestScopeMatch = { $or: [{ hotelId: { $in: oids } }, { hotelIds: { $in: oids } }] };
  }

  const [
    totalActiveGuestsInScope,
    newGuestsInPeriod,
    guestHistoryAgg,
    allTimeRepeatAgg,
  ] = await Promise.all([
    Guest.countDocuments({ ...guestScopeMatch, isActive: { $ne: false } }),
    Guest.countDocuments({
      ...guestScopeMatch,
      createdAt: { $gte: dateRange.from, $lte: dateRange.to },
    }),
    Booking.aggregate([
      { $match: bookingPeriodMatch },
      {
        $group: {
          _id: '$guestId',
          bookingsCount: { $sum: 1 },
          completedStays: {
            $sum: { $cond: [{ $eq: ['$status', BOOKING_STATUS.CHECKED_OUT] }, 1, 0] },
          },
          cancelledCount: {
            $sum: { $cond: [{ $eq: ['$status', BOOKING_STATUS.CANCELLED] }, 1, 0] },
          },
          totalNights: {
            $sum: {
              $cond: [
                { $in: ['$status', [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW]] },
                0,
                '$totalNights',
              ],
            },
          },
          totalBookedValue: {
            $sum: {
              $cond: [
                { $in: ['$status', [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW]] },
                0,
                '$totalAmount',
              ],
            },
          },
          totalPaid: { $sum: '$amountPaid' },
          balanceDue: {
            $sum: {
              $cond: [
                { $in: ['$status', [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW]] },
                0,
                '$balanceDue',
              ],
            },
          },
          lastBookingAt: { $max: '$createdAt' },
        },
      },
      { $sort: { totalBookedValue: -1, bookingsCount: -1 } },
    ]),
    Booking.aggregate([
      {
        $match: {
          ...hotelFilter,
          status: { $nin: [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW] },
        },
      },
      { $group: { _id: '$guestId', count: { $sum: 1 } } },
      { $match: { count: { $gte: 2 } } },
      { $count: 'repeatGuests' },
    ]),
  ]);

  const totalGuestsInPeriod = guestHistoryAgg.length;
  const pagedAgg = guestHistoryAgg.slice(skip, skip + limit);
  const guestIds = pagedAgg.map((g) => g._id);
  const guestDocs = guestIds.length
    ? await Guest.find({ _id: { $in: guestIds } })
        .select('firstName lastName email loyaltyPoints')
        .lean()
    : [];
  const guestMap = new Map(guestDocs.map((g) => [String(g._id), g]));

  const totalSpendInPeriod = guestHistoryAgg.reduce(
    (sum, g) => sum + Number(g.totalBookedValue || 0),
    0
  );

  return {
    dateRange,
    summary: {
      totalActiveGuestsInScope,
      newGuestsInPeriod,
      guestsWithBookingsInPeriod: totalGuestsInPeriod,
      repeatGuestsAllTime: allTimeRepeatAgg[0]?.repeatGuests || 0,
      repeatGuestsInPeriod: guestHistoryAgg.filter((g) => g.bookingsCount >= 2).length,
      averageSpendPerActiveGuest:
        totalGuestsInPeriod > 0
          ? roundCurrency(totalSpendInPeriod / totalGuestsInPeriod)
          : 0,
    },
    guests: pagedAgg.map((row) => {
      const g = guestMap.get(String(row._id));
      return {
        guestId: String(row._id),
        fullName: g ? `${g.firstName || ''} ${g.lastName || ''}`.trim() : 'Guest',
        email: g?.email || null,
        loyaltyPoints: g?.loyaltyPoints || 0,
        bookingsCount: row.bookingsCount,
        completedStays: row.completedStays,
        cancelledCount: row.cancelledCount,
        totalNights: row.totalNights,
        totalBookedValue: roundCurrency(row.totalBookedValue),
        totalPaid: roundCurrency(row.totalPaid),
        balanceDue: roundCurrency(row.balanceDue),
        lastBookingAt: row.lastBookingAt,
      };
    }),
    page,
    limit,
    totalCount: totalGuestsInPeriod,
  };
};

// ── 7. Housekeeping Performance Report ───────────────────────────────────────
const getHousekeepingReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const match = {
    ...hotelFilter,
    createdAt: { $gte: dateRange.from, $lte: dateRange.to },
  };

  const [statusRows, typeRows, priorityRows, timingAgg, staffAgg] = await Promise.all([
    HousekeepingTask.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    HousekeepingTask.aggregate([
      { $match: match },
      { $group: { _id: '$taskType', count: { $sum: 1 } } },
    ]),
    HousekeepingTask.aggregate([
      { $match: match },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]),
    HousekeepingTask.aggregate([
      {
        $match: {
          ...match,
          startedAt: { $ne: null },
          completedAt: { $ne: null },
        },
      },
      {
        $group: {
          _id: null,
          avgDurationMs: { $avg: { $subtract: ['$completedAt', '$startedAt'] } },
        },
      },
    ]),
    HousekeepingTask.aggregate([
      { $match: { ...match, assignedTo: { $ne: null } } },
      {
        $group: {
          _id: '$assignedTo',
          assignedCount: { $sum: 1 },
          completedCount: {
            $sum: {
              $cond: [
                {
                  $in: [
                    '$status',
                    [HOUSEKEEPING_TASK_STATUS.COMPLETED, HOUSEKEEPING_TASK_STATUS.VERIFIED],
                  ],
                },
                1,
                0,
              ],
            },
          },
          verifiedCount: {
            $sum: {
              $cond: [{ $eq: ['$status', HOUSEKEEPING_TASK_STATUS.VERIFIED] }, 1, 0],
            },
          },
          pendingCount: {
            $sum: {
              $cond: [
                {
                  $in: [
                    '$status',
                    [HOUSEKEEPING_TASK_STATUS.PENDING, HOUSEKEEPING_TASK_STATUS.IN_PROGRESS],
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      { $sort: { completedCount: -1, assignedCount: -1 } },
    ]),
  ]);

  const byStatus = countMap(statusRows, Object.values(HOUSEKEEPING_TASK_STATUS));
  const byTaskType = countMap(typeRows, Object.values(HOUSEKEEPING_TASK_TYPE));
  const byPriority = countMap(priorityRows, Object.values(HOUSEKEEPING_PRIORITY));

  const totalTasks = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const completedOrVerified =
    (byStatus[HOUSEKEEPING_TASK_STATUS.COMPLETED] || 0) +
    (byStatus[HOUSEKEEPING_TASK_STATUS.VERIFIED] || 0);
  const verifiedCount = byStatus[HOUSEKEEPING_TASK_STATUS.VERIFIED] || 0;
  const avgMinutes = timingAgg[0]?.avgDurationMs
    ? round2(timingAgg[0].avgDurationMs / 60000)
    : 0;

  const totalStaffCount = staffAgg.length;
  const pagedStaff = staffAgg.slice(skip, skip + limit);
  const User = require('../users/users.model');
  const staffDocs = pagedStaff.length
    ? await User.find({ _id: { $in: pagedStaff.map((s) => s._id) } })
        .select('fullName email')
        .lean()
    : [];
  const staffMap = new Map(staffDocs.map((u) => [String(u._id), u]));

  return {
    dateRange,
    summary: {
      totalTasks,
      byStatus,
      byTaskType,
      byPriority,
      completionRate: totalTasks > 0 ? round2((completedOrVerified / totalTasks) * 100) : 0,
      verificationRate: totalTasks > 0 ? round2((verifiedCount / totalTasks) * 100) : 0,
      averageCompletionMinutes: avgMinutes,
    },
    staffPerformance: pagedStaff.map((row) => {
      const staff = staffMap.get(String(row._id));
      return {
        staffId: String(row._id),
        fullName: staff?.fullName || 'Housekeeping Staff',
        email: staff?.email || null,
        assignedCount: row.assignedCount,
        completedCount: row.completedCount,
        verifiedCount: row.verifiedCount,
        pendingCount: row.pendingCount,
        completionRate:
          row.assignedCount > 0 ? round2((row.completedCount / row.assignedCount) * 100) : 0,
      };
    }),
    page,
    limit,
    totalCount: totalStaffCount,
  };
};

// ── 8. Maintenance Performance Report ────────────────────────────────────────
const getMaintenanceReport = async (query = {}, actor) => {
  assertReportAccess(actor);
  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter } = await getAuthorizedHotelsList(actor, query.hotelId || null);
  const { page, limit, skip } = paginate(query);

  const match = {
    ...hotelFilter,
    createdAt: { $gte: dateRange.from, $lte: dateRange.to },
  };

  const [statusRows, priorityRows, categoryRows, roomBlockingCount, resolutionAgg, docs, totalCount] =
    await Promise.all([
      MaintenanceRequest.aggregate([
        { $match: match },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      MaintenanceRequest.aggregate([
        { $match: match },
        { $group: { _id: '$priority', count: { $sum: 1 } } },
      ]),
      MaintenanceRequest.aggregate([
        { $match: match },
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),
      MaintenanceRequest.countDocuments({ ...match, blocksRoom: true }),
      MaintenanceRequest.aggregate([
        { $match: { ...match, completedAt: { $ne: null } } },
        {
          $group: {
            _id: null,
            avgResolutionMs: { $avg: { $subtract: ['$completedAt', '$createdAt'] } },
          },
        },
      ]),
      MaintenanceRequest.find(match)
        .populate('hotelId', 'name')
        .populate('roomId', 'roomNumber')
        .populate('assignedTo', 'fullName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MaintenanceRequest.countDocuments(match),
    ]);

  const byStatus = countMap(statusRows, Object.values(MAINTENANCE_STATUS));
  const byPriority = countMap(priorityRows, Object.values(MAINTENANCE_PRIORITY));
  const byCategory = countMap(categoryRows, Object.values(MAINTENANCE_CATEGORY));
  const totalTickets = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const openBacklog =
    (byStatus[MAINTENANCE_STATUS.OPEN] || 0) +
    (byStatus[MAINTENANCE_STATUS.ASSIGNED] || 0) +
    (byStatus[MAINTENANCE_STATUS.IN_PROGRESS] || 0) +
    (byStatus[MAINTENANCE_STATUS.ON_HOLD] || 0);
  const completedCount = byStatus[MAINTENANCE_STATUS.COMPLETED] || 0;

  return {
    dateRange,
    summary: {
      totalTickets,
      openBacklog,
      roomBlockingTickets: roomBlockingCount,
      byStatus,
      byPriority,
      byCategory,
      resolutionRate: totalTickets > 0 ? round2((completedCount / totalTickets) * 100) : 0,
      averageResolutionHours: resolutionAgg[0]?.avgResolutionMs
        ? round2(resolutionAgg[0].avgResolutionMs / 3600000)
        : 0,
    },
    tickets: docs.map((t) => ({
      id: String(t._id),
      ticketNumber: t.ticketNumber,
      hotelId: String(t.hotelId?._id || t.hotelId),
      hotelName: t.hotelId?.name || null,
      roomNumber: t.roomId?.roomNumber || null,
      location: t.location,
      category: t.category,
      issue: t.issue,
      priority: t.priority,
      status: t.status,
      blocksRoom: Boolean(t.blocksRoom),
      assignedToName: t.assignedTo?.fullName || null,
      createdAt: t.createdAt,
      completedAt: t.completedAt || null,
      verifiedAt: t.verifiedAt || null,
    })),
    page,
    limit,
    totalCount,
  };
};

module.exports = {
  getOccupancyReport,
  getRevenueReport,
  getBookingReport,
  getPaymentReport,
  getRoomPerformanceReport,
  getGuestTrendsReport,
  getHousekeepingReport,
  getMaintenanceReport,
};
