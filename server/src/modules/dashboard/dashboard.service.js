'use strict';

const mongoose = require('mongoose');
const Hotel = require('../hotels/hotels.model');
const User = require('../users/users.model');
const Guest = require('../guests/guests.model');
const Room = require('../rooms/rooms.model');
const Booking = require('../bookings/bookings.model');
const Invoice = require('../invoices/invoices.model');
const Payment = require('../payments/payments.model');
const HousekeepingTask = require('../housekeeping/housekeeping.model');
const MaintenanceRequest = require('../maintenance/maintenance.model');
const ServiceRequest = require('../serviceRequests/serviceRequests.model');
const Feedback = require('../feedback/feedback.model');
const Notification = require('../notifications/notifications.model');
const AuditLog = require('../auditLogs/auditLogs.model');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  STAFF_ROLES,
  PERMISSIONS,
  BOOKING_STATUS,
  ROOM_STATUS,
  HOUSEKEEPING_STATUS,
  HOUSEKEEPING_TASK_STATUS,
  MAINTENANCE_STATUS,
  SERVICE_REQUEST_STATUS,
  INVOICE_STATUS,
  PAYMENT_STATUS,
  NOTIFICATION_RECIPIENT_TYPE,
  hasPermission,
  normalizeRoleAndGroups,
} = require('../../config/constants');
const { roundCurrency } = require('../../utils/transaction');
const {
  startOfUtcDay,
  endOfUtcDay,
  resolveDateRange,
  resolveHotelAggregationFilter,
  round2,
  computeFinancialSummary,
  computeOccupancyMetrics,
  toObjectId,
} = require('../../utils/analyticsHelpers');

const countMap = (rows = [], keys = []) => {
  const result = {};
  for (const k of keys) result[k] = 0;
  for (const r of rows) {
    if (r._id !== null && r._id !== undefined) {
      result[r._id] = r.count;
    }
  }
  return result;
};

const getRoomStatusSummary = async (hotelFilter = {}) => {
  const [statusRows, hkRows] = await Promise.all([
    Room.aggregate([
      { $match: { ...hotelFilter, isActive: { $ne: false } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Room.aggregate([
      { $match: { ...hotelFilter, isActive: { $ne: false } } },
      { $group: { _id: '$housekeepingStatus', count: { $sum: 1 } } },
    ]),
  ]);

  const byStatus = countMap(statusRows, Object.values(ROOM_STATUS));
  const byHousekeepingStatus = countMap(hkRows, Object.values(HOUSEKEEPING_STATUS));
  const totalActive = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const currentOccupancyRate =
    totalActive > 0 ? round2((byStatus[ROOM_STATUS.OCCUPIED] / totalActive) * 100) : 0;

  return {
    totalActive,
    ...byStatus,
    currentOccupancyRate,
    housekeepingReadiness: byHousekeepingStatus,
  };
};

const getBookingStatusSummary = async (hotelFilter = {}, dateRange = null) => {
  const periodMatch = {
    ...hotelFilter,
    ...(dateRange ? { createdAt: { $gte: dateRange.from, $lte: dateRange.to } } : {}),
  };

  const [periodRows, allTimeTotal, activeNow] = await Promise.all([
    Booking.aggregate([
      { $match: periodMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Booking.countDocuments(hotelFilter),
    Booking.countDocuments({
      ...hotelFilter,
      status: { $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN] },
    }),
  ]);

  const byStatus = countMap(periodRows, Object.values(BOOKING_STATUS));
  const totalInPeriod = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const cancelledInPeriod = byStatus[BOOKING_STATUS.CANCELLED] || 0;
  const cancellationRate =
    totalInPeriod > 0 ? round2((cancelledInPeriod / totalInPeriod) * 100) : 0;

  return {
    totalInPeriod,
    allTimeTotal,
    activeNow,
    ...byStatus,
    cancellationRate,
  };
};

const getStaffSummary = async (hotelId = null) => {
  const match = hotelId ? { hotelIds: toObjectId(hotelId) } : {};
  const [statusRows, roleRows] = await Promise.all([
    User.aggregate([{ $match: match }, { $group: { _id: '$isActive', count: { $sum: 1 } } }]),
    User.aggregate([{ $match: match }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
  ]);

  let active = 0;
  let inactive = 0;
  for (const row of statusRows) {
    if (row._id === false) inactive += row.count;
    else active += row.count;
  }

  return {
    total: active + inactive,
    active,
    inactive,
    byRole: countMap(roleRows, STAFF_ROLES),
  };
};

const getHousekeepingTaskSummary = async (match = {}) => {
  const [statusRows, awaitingVerification] = await Promise.all([
    HousekeepingTask.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    HousekeepingTask.countDocuments({
      ...match,
      status: HOUSEKEEPING_TASK_STATUS.COMPLETED,
      verifiedBy: null,
    }),
  ]);

  const byStatus = countMap(statusRows, Object.values(HOUSEKEEPING_TASK_STATUS));
  const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const completedOrVerified =
    (byStatus[HOUSEKEEPING_TASK_STATUS.COMPLETED] || 0) +
    (byStatus[HOUSEKEEPING_TASK_STATUS.VERIFIED] || 0);

  return {
    total,
    ...byStatus,
    awaitingVerification,
    completionRate: total > 0 ? round2((completedOrVerified / total) * 100) : 0,
  };
};

const getMaintenanceSummary = async (match = {}) => {
  const [statusRows, roomBlockingOpen] = await Promise.all([
    MaintenanceRequest.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    MaintenanceRequest.countDocuments({
      ...match,
      blocksRoom: true,
      status: {
        $in: [
          MAINTENANCE_STATUS.OPEN,
          MAINTENANCE_STATUS.ASSIGNED,
          MAINTENANCE_STATUS.IN_PROGRESS,
          MAINTENANCE_STATUS.ON_HOLD,
        ],
      },
    }),
  ]);

  const byStatus = countMap(statusRows, Object.values(MAINTENANCE_STATUS));
  const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const openBacklog =
    (byStatus[MAINTENANCE_STATUS.OPEN] || 0) +
    (byStatus[MAINTENANCE_STATUS.ASSIGNED] || 0) +
    (byStatus[MAINTENANCE_STATUS.IN_PROGRESS] || 0) +
    (byStatus[MAINTENANCE_STATUS.ON_HOLD] || 0);

  return {
    total,
    openBacklog,
    roomBlockingOpen,
    ...byStatus,
  };
};

const getSuperAdminDashboard = async (query = {}, actor) => {
  if (actor.role !== ROLES.SUPER_ADMIN) {
    throw new AppError('Only Super Admin can access the platform dashboard.', 403);
  }

  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);

  const [
    totalHotels,
    activeHotels,
    staff,
    totalGuests,
    activeGuests,
    rooms,
    bookings,
    financials,
    occupancy,
    openMaintenance,
    pendingHousekeeping,
    openServiceRequests,
    hotelsList,
  ] = await Promise.all([
    Hotel.countDocuments(scopedHotelId ? { _id: toObjectId(scopedHotelId) } : {}),
    Hotel.countDocuments({
      isActive: true,
      ...(scopedHotelId ? { _id: toObjectId(scopedHotelId) } : {}),
    }),
    getStaffSummary(scopedHotelId),
    Guest.countDocuments({}),
    Guest.countDocuments({ isActive: { $ne: false } }),
    getRoomStatusSummary(hotelFilter),
    getBookingStatusSummary(hotelFilter, dateRange),
    computeFinancialSummary({ hotelFilter, dateRange }),
    computeOccupancyMetrics({ hotelFilter, dateRange }),
    MaintenanceRequest.countDocuments({
      ...hotelFilter,
      status: {
        $in: [
          MAINTENANCE_STATUS.OPEN,
          MAINTENANCE_STATUS.ASSIGNED,
          MAINTENANCE_STATUS.IN_PROGRESS,
          MAINTENANCE_STATUS.ON_HOLD,
        ],
      },
    }),
    HousekeepingTask.countDocuments({
      ...hotelFilter,
      status: { $in: [HOUSEKEEPING_TASK_STATUS.PENDING, HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] },
    }),
    ServiceRequest.countDocuments({
      ...hotelFilter,
      status: {
        $in: [
          SERVICE_REQUEST_STATUS.PENDING,
          SERVICE_REQUEST_STATUS.ACCEPTED,
          SERVICE_REQUEST_STATUS.ASSIGNED,
          SERVICE_REQUEST_STATUS.IN_PROGRESS,
        ],
      },
    }),
    Hotel.find(scopedHotelId ? { _id: toObjectId(scopedHotelId) } : {})
      .select('name slug currency isActive address.city address.country')
      .sort({ name: 1 })
      .lean(),
  ]);

  const recentActivity = await AuditLog.find(
    scopedHotelId ? { hotelId: toObjectId(scopedHotelId) } : {}
  )
    .select('action targetCollection actorEmail actorRole createdAt')
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();

  // Platform-wide per-hotel performance snapshot
  const hotelBreakdown = await Promise.all(
    hotelsList.map(async (h) => {
      const hFilter = { hotelId: h._id };
      const [hRooms, hBookings, hFin, hOcc] = await Promise.all([
        getRoomStatusSummary(hFilter),
        getBookingStatusSummary(hFilter, dateRange),
        computeFinancialSummary({ hotelFilter: hFilter, dateRange }),
        computeOccupancyMetrics({ hotelFilter: hFilter, dateRange }),
      ]);
      return {
        hotelId: String(h._id),
        name: h.name,
        slug: h.slug,
        city: h.address?.city || '',
        country: h.address?.country || '',
        currency: h.currency || 'PKR',
        isActive: h.isActive !== false,
        rooms: hRooms.totalActive,
        currentOccupancyRate: hRooms.currentOccupancyRate,
        periodOccupancyRate: hOcc.occupancyRate,
        bookingsInPeriod: hBookings.totalInPeriod,
        billedRevenue: hFin.billedRevenue,
        netPaymentsReceived: hFin.netPaymentsReceived,
        outstandingBalance: hFin.outstandingBalance,
      };
    })
  );

  return {
    role: ROLES.SUPER_ADMIN,
    dateRange,
    hotels: {
      total: totalHotels,
      active: activeHotels,
      inactive: Math.max(0, totalHotels - activeHotels),
    },
    staff,
    guests: {
      total: totalGuests,
      active: activeGuests,
      inactive: Math.max(0, totalGuests - activeGuests),
    },
    totalUsers: (staff?.total || 0) + (totalGuests || 0),
    rooms: {
      ...rooms,
      periodOccupancyRate: occupancy.occupancyRate,
      adr: occupancy.adr,
      revpar: occupancy.revpar,
    },
    bookings,
    financials,
    operations: {
      openMaintenanceTickets: openMaintenance,
      pendingHousekeepingTasks: pendingHousekeeping,
      openServiceRequests,
    },
    hotelBreakdown,
    recentActivity: recentActivity.map((item) => ({
      id: String(item._id),
      action: item.action,
      targetCollection: item.targetCollection,
      actorEmail: item.actorEmail,
      actorRole: item.actorRole,
      createdAt: item.createdAt,
    })),
  };
};

const getHotelAdminDashboard = async (query = {}, actor) => {
  if (![ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(actor.role)) {
    throw new AppError('Only Hotel Admin or Super Admin can access this dashboard.', 403);
  }

  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);
  if (!scopedHotelId) {
    throw new AppError('A single hotel context (hotelId) is required for the Hotel Admin dashboard.', 400);
  }

  const hotel = await Hotel.findById(scopedHotelId).select('name slug currency isActive').lean();
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const todayStart = startOfUtcDay(new Date());
  const todayEnd = endOfUtcDay(new Date());

  const [
    rooms,
    occupancy,
    bookings,
    financials,
    staff,
    guestsCount,
    housekeepingTasks,
    maintenance,
    feedbackAgg,
    arrivalsToday,
    departuresToday,
    pendingPaymentsCount,
  ] = await Promise.all([
    getRoomStatusSummary(hotelFilter),
    computeOccupancyMetrics({ hotelFilter, dateRange }),
    getBookingStatusSummary(hotelFilter, dateRange),
    computeFinancialSummary({ hotelFilter, dateRange }),
    getStaffSummary(scopedHotelId),
    Guest.countDocuments({
      $or: [{ hotelId: toObjectId(scopedHotelId) }, { hotelIds: toObjectId(scopedHotelId) }],
    }),
    getHousekeepingTaskSummary(hotelFilter),
    getMaintenanceSummary(hotelFilter),
    Feedback.aggregate([
      { $match: hotelFilter },
      {
        $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          averageRating: { $avg: '$overallRating' },
        },
      },
    ]),
    Booking.countDocuments({
      ...hotelFilter,
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
      checkInDate: { $gte: todayStart, $lte: todayEnd },
    }),
    Booking.countDocuments({
      ...hotelFilter,
      status: BOOKING_STATUS.CHECKED_IN,
      checkOutDate: { $gte: todayStart, $lte: todayEnd },
    }),
    Invoice.countDocuments({
      ...hotelFilter,
      status: { $in: [INVOICE_STATUS.ISSUED, INVOICE_STATUS.PARTIALLY_PAID] },
      balanceDue: { $gt: 0 },
    }),
  ]);

  return {
    role: ROLES.HOTEL_ADMIN,
    hotel: {
      id: String(hotel._id),
      name: hotel.name,
      slug: hotel.slug,
      currency: hotel.currency || 'PKR',
      isActive: hotel.isActive !== false,
    },
    dateRange,
    occupancy: {
      currentOccupancyRate: rooms.currentOccupancyRate,
      periodOccupancyRate: occupancy.occupancyRate,
      bookedRoomNights: occupancy.bookedRoomNights,
      availableRoomNights: occupancy.availableRoomNights,
      adr: occupancy.adr,
      revpar: occupancy.revpar,
    },
    rooms,
    bookings,
    arrivalsToday,
    departuresToday,
    pendingBookings: bookings[BOOKING_STATUS.PENDING] || 0,
    pendingPaymentsCount,
    pendingHousekeepingTasks:
      (housekeepingTasks[HOUSEKEEPING_TASK_STATUS.PENDING] || 0) +
      (housekeepingTasks[HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] || 0),
    cancellations: {
      countInPeriod: bookings[BOOKING_STATUS.CANCELLED] || 0,
      noShowInPeriod: bookings[BOOKING_STATUS.NO_SHOW] || 0,
      cancellationRate: bookings.cancellationRate,
    },
    financials,
    staff,
    guests: { total: guestsCount },
    housekeeping: housekeepingTasks,
    maintenance,
    feedback: {
      totalReviews: feedbackAgg[0]?.totalReviews || 0,
      averageRating: feedbackAgg[0]?.averageRating
        ? round2(feedbackAgg[0].averageRating)
        : 0,
    },
  };
};

const getManagerDashboard = async (query = {}, actor) => {
  if (!hasPermission(actor, PERMISSIONS.REPORT_READ)) {
    throw new AppError('Insufficient permissions to access the operations overview dashboard.', 403);
  }

  const dateRange = resolveDateRange(query, { defaultDays: 30 });
  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);
  if (!scopedHotelId) {
    throw new AppError('A single hotel context (hotelId) is required for the Manager dashboard.', 400);
  }

  const hotel = await Hotel.findById(scopedHotelId).select('name slug currency').lean();
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const todayStart = startOfUtcDay(new Date());
  const todayEnd = endOfUtcDay(new Date());

  const [
    rooms,
    occupancy,
    bookings,
    financials,
    housekeeping,
    maintenance,
    arrivalsToday,
    departuresToday,
    checkedInNow,
    feedbackAgg,
  ] = await Promise.all([
    getRoomStatusSummary(hotelFilter),
    computeOccupancyMetrics({ hotelFilter, dateRange }),
    getBookingStatusSummary(hotelFilter, dateRange),
    computeFinancialSummary({ hotelFilter, dateRange }),
    getHousekeepingTaskSummary(hotelFilter),
    getMaintenanceSummary(hotelFilter),
    Booking.countDocuments({
      ...hotelFilter,
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
      checkInDate: { $gte: todayStart, $lte: todayEnd },
    }),
    Booking.countDocuments({
      ...hotelFilter,
      status: BOOKING_STATUS.CHECKED_IN,
      checkOutDate: { $gte: todayStart, $lte: todayEnd },
    }),
    Booking.countDocuments({
      ...hotelFilter,
      status: BOOKING_STATUS.CHECKED_IN,
    }),
    Feedback.aggregate([
      { $match: hotelFilter },
      {
        $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          averageRating: { $avg: '$overallRating' },
          unrespondedCount: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ['$managementReply', null] }, { $eq: ['$managementReply', ''] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  return {
    role: ROLES.STAFF,
    hotel: {
      id: String(hotel._id),
      name: hotel.name,
      slug: hotel.slug,
      currency: hotel.currency || 'USD',
    },
    dateRange,
    operations: {
      arrivalsToday,
      departuresToday,
      checkedInNow,
      currentOccupancyRate: rooms.currentOccupancyRate,
      periodOccupancyRate: occupancy.occupancyRate,
      adr: occupancy.adr,
      revpar: occupancy.revpar,
    },
    rooms,
    bookings,
    financials,
    housekeeping,
    maintenance,
    feedback: {
      totalReviews: feedbackAgg[0]?.totalReviews || 0,
      averageRating: feedbackAgg[0]?.averageRating
        ? round2(feedbackAgg[0].averageRating)
        : 0,
      unrespondedCount: feedbackAgg[0]?.unrespondedCount || 0,
    },
  };
};

const getReceptionistDashboard = async (query = {}, actor) => {
  if (!hasPermission(actor, PERMISSIONS.BOOKING_READ)) {
    throw new AppError('Insufficient permissions for the front desk dashboard.', 403);
  }

  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);
  if (!scopedHotelId) {
    throw new AppError('A single hotel context (hotelId) is required for the front desk dashboard.', 400);
  }

  const todayStart = startOfUtcDay(new Date());
  const todayEnd = endOfUtcDay(new Date());

  const [
    rooms,
    arrivalsDocs,
    departuresDocs,
    pendingCheckInsCount,
    pendingCheckOutsCount,
    openServiceRequestsCount,
  ] = await Promise.all([
    getRoomStatusSummary(hotelFilter),
    Booking.find({
      ...hotelFilter,
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
      checkInDate: { $gte: todayStart, $lte: todayEnd },
    })
      .populate('guestId', 'firstName lastName email phone')
      .populate('roomId', 'roomNumber')
      .populate('roomTypeId', 'name')
      .sort({ checkInDate: 1 })
      .limit(20)
      .lean(),
    Booking.find({
      ...hotelFilter,
      status: BOOKING_STATUS.CHECKED_IN,
      checkOutDate: { $gte: todayStart, $lte: todayEnd },
    })
      .populate('guestId', 'firstName lastName email phone')
      .populate('roomId', 'roomNumber')
      .sort({ checkOutDate: 1 })
      .limit(20)
      .lean(),
    Booking.countDocuments({
      ...hotelFilter,
      status: BOOKING_STATUS.CONFIRMED,
      checkInDate: { $lte: todayEnd },
    }),
    Booking.countDocuments({
      ...hotelFilter,
      status: BOOKING_STATUS.CHECKED_IN,
      checkOutDate: { $lte: todayEnd },
    }),
    ServiceRequest.countDocuments({
      ...hotelFilter,
      status: {
        $in: [
          SERVICE_REQUEST_STATUS.PENDING,
          SERVICE_REQUEST_STATUS.ACCEPTED,
          SERVICE_REQUEST_STATUS.ASSIGNED,
          SERVICE_REQUEST_STATUS.IN_PROGRESS,
        ],
      },
    }),
  ]);

  const formatFrontDeskBooking = (b) => ({
    id: String(b._id),
    bookingNumber: b.bookingNumber,
    status: b.status,
    checkInDate: b.checkInDate,
    checkOutDate: b.checkOutDate,
    guestName: b.guestId
      ? `${b.guestId.firstName || ''} ${b.guestId.lastName || ''}`.trim()
      : null,
    roomNumber: b.roomId?.roomNumber || null,
    roomTypeName: b.roomTypeId?.name || null,
    balanceDue: roundCurrency(b.balanceDue || 0),
  });

  return {
    role: ROLES.STAFF,
    hotelId: scopedHotelId,
    date: todayStart.toISOString().slice(0, 10),
    currentOccupancy: {
      totalActiveRooms: rooms.totalActive,
      occupiedRooms: rooms[ROOM_STATUS.OCCUPIED] || 0,
      availableRooms: rooms[ROOM_STATUS.AVAILABLE] || 0,
      reservedRooms: rooms[ROOM_STATUS.RESERVED] || 0,
      maintenanceRooms:
        (rooms[ROOM_STATUS.MAINTENANCE] || 0) + (rooms[ROOM_STATUS.OUT_OF_ORDER] || 0),
      occupancyRate: rooms.currentOccupancyRate,
      cleanRooms: rooms.housekeepingReadiness[HOUSEKEEPING_STATUS.CLEAN] || 0,
      dirtyRooms: rooms.housekeepingReadiness[HOUSEKEEPING_STATUS.DIRTY] || 0,
    },
    arrivalsToday: {
      count: arrivalsDocs.length,
      items: arrivalsDocs.map(formatFrontDeskBooking),
    },
    departuresToday: {
      count: departuresDocs.length,
      items: departuresDocs.map(formatFrontDeskBooking),
    },
    pendingCheckIns: pendingCheckInsCount,
    pendingCheckOuts: pendingCheckOutsCount,
    openServiceRequests: openServiceRequestsCount,
  };
};

const getHousekeepingDashboard = async (query = {}, actor) => {
  if (!hasPermission(actor, PERMISSIONS.HOUSEKEEPING_READ)) {
    throw new AppError('Insufficient permissions for the housekeeping dashboard.', 403);
  }

  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);
  if (!scopedHotelId) {
    throw new AppError('A single hotel context (hotelId) is required for the housekeeping dashboard.', 400);
  }

  const taskMatch = { ...hotelFilter };
  if (!hasPermission(actor, PERMISSIONS.HOUSEKEEPING_SUPERVISE)) {
    taskMatch.assignedTo = toObjectId(actor.id);
  } else if (query.staffId) {
    taskMatch.assignedTo = toObjectId(query.staffId);
  }

  const [taskSummary, priorityRows, roomSummary, assignedRoomsList] = await Promise.all([
    getHousekeepingTaskSummary(taskMatch),
    HousekeepingTask.aggregate([
      { $match: taskMatch },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]),
    getRoomStatusSummary(hotelFilter),
    HousekeepingTask.find({
      ...taskMatch,
      status: { $in: [HOUSEKEEPING_TASK_STATUS.PENDING, HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] },
    })
      .populate('roomId', 'roomNumber floor status housekeepingStatus')
      .sort({ scheduledDate: 1, priority: -1 })
      .limit(15)
      .lean(),
  ]);

  const readiness = roomSummary.housekeepingReadiness || {};
  const totalRooms = roomSummary.totalActive;
  const cleanCount = readiness[HOUSEKEEPING_STATUS.CLEAN] || 0;

  return {
    role: ROLES.STAFF,
    hotelId: scopedHotelId,
    assignedTasks: taskSummary.total,
    pendingTasks: taskSummary[HOUSEKEEPING_TASK_STATUS.PENDING] || 0,
    inProgressTasks: taskSummary[HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] || 0,
    completedTasks:
      (taskSummary[HOUSEKEEPING_TASK_STATUS.COMPLETED] || 0) +
      (taskSummary[HOUSEKEEPING_TASK_STATUS.VERIFIED] || 0),
    awaitingVerificationTasks: taskSummary.awaitingVerification,
    verifiedTasks: taskSummary[HOUSEKEEPING_TASK_STATUS.VERIFIED] || 0,
    completionRate: taskSummary.completionRate,
    priorityBreakdown: countMap(priorityRows, ['low', 'medium', 'high', 'critical', 'urgent']),
    roomCleaningProgress: {
      totalActiveRooms: totalRooms,
      clean: cleanCount,
      dirty: readiness[HOUSEKEEPING_STATUS.DIRTY] || 0,
      inspecting: readiness[HOUSEKEEPING_STATUS.INSPECTING] || 0,
      outOfService: readiness[HOUSEKEEPING_STATUS.OUT_OF_SERVICE] || 0,
      cleanReadinessRate: totalRooms > 0 ? round2((cleanCount / totalRooms) * 100) : 0,
    },
    upcomingTasks: assignedRoomsList.map((t) => ({
      id: String(t._id),
      taskNumber: t.taskNumber,
      taskType: t.taskType,
      priority: t.priority,
      status: t.status,
      scheduledDate: t.scheduledDate,
      roomNumber: t.roomId?.roomNumber || null,
      floor: t.roomId?.floor ?? null,
      roomHousekeepingStatus: t.roomId?.housekeepingStatus || null,
    })),
  };
};

const getGuestDashboard = async (actor) => {
  if (actor.role !== ROLES.GUEST) {
    throw new AppError('Only guest accounts can access the guest dashboard.', 403);
  }

  const guestId = toObjectId(actor.guestId || actor.id);
  const todayStart = startOfUtcDay(new Date());

  const [
    guestDoc,
    upcomingDocs,
    currentStayDoc,
    pastStaysCount,
    invoiceAgg,
    paymentAgg,
    recentRequests,
    unreadNotificationsCount,
  ] = await Promise.all([
    Guest.findById(guestId).select('firstName lastName email loyaltyPoints').lean(),
    Booking.find({
      guestId,
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
      checkOutDate: { $gte: todayStart },
    })
      .populate('hotelId', 'name slug address.city address.country currency')
      .populate('roomTypeId', 'name')
      .populate('roomId', 'roomNumber')
      .sort({ checkInDate: 1 })
      .limit(10)
      .lean(),
    Booking.findOne({
      guestId,
      status: BOOKING_STATUS.CHECKED_IN,
    })
      .populate('hotelId', 'name slug address.city address.country currency checkInTime checkOutTime')
      .populate('roomTypeId', 'name')
      .populate('roomId', 'roomNumber floor')
      .sort({ checkInDate: -1 })
      .lean(),
    Booking.countDocuments({
      guestId,
      status: BOOKING_STATUS.CHECKED_OUT,
    }),
    Invoice.aggregate([
      { $match: { guestId, status: { $ne: INVOICE_STATUS.VOID } } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: '$totalAmount' },
          totalPaidOnInvoices: { $sum: '$amountPaid' },
          balanceDue: { $sum: '$balanceDue' },
          unpaidCount: { $sum: { $cond: [{ $gt: ['$balanceDue', 0] }, 1, 0] } },
          bookingIds: { $addToSet: '$bookingId' },
        },
      },
    ]),
    Payment.aggregate([
      {
        $match: {
          guestId,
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
          _id: null,
          grossPaid: { $sum: '$amount' },
          totalRefunded: { $sum: '$refundedAmount' },
        },
      },
    ]),
    ServiceRequest.find({ guestId })
      .populate('hotelId', 'name slug')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Notification.countDocuments({
      recipientId: guestId,
      recipientType: NOTIFICATION_RECIPIENT_TYPE.GUEST,
      isRead: false,
    }),
  ]);

  const invoicedBookingIds = invoiceAgg[0]?.bookingIds || [];
  const unbilledBookingBalanceAgg = await Booking.aggregate([
    {
      $match: {
        guestId,
        status: {
          $in: [
            BOOKING_STATUS.PENDING,
            BOOKING_STATUS.CONFIRMED,
            BOOKING_STATUS.CHECKED_IN,
            BOOKING_STATUS.CHECKED_OUT,
          ],
        },
        balanceDue: { $gt: 0 },
        ...(invoicedBookingIds.length > 0 ? { _id: { $nin: invoicedBookingIds } } : {}),
      },
    },
    { $group: { _id: null, balanceDue: { $sum: '$balanceDue' } } },
  ]);

  const invRow = invoiceAgg[0] || {};
  const payRow = paymentAgg[0] || {};
  const grossPaid = roundCurrency(payRow.grossPaid || 0);
  const totalRefunded = roundCurrency(payRow.totalRefunded || 0);
  const netPaid = roundCurrency(Math.max(0, grossPaid - totalRefunded));
  const invoicedBalanceDue = roundCurrency(invRow.balanceDue || 0);
  const unbilledBalanceDue = roundCurrency(unbilledBookingBalanceAgg[0]?.balanceDue || 0);

  const presentGuestBooking = (b) =>
    b
      ? {
          id: String(b._id),
          bookingNumber: b.bookingNumber,
          status: b.status,
          checkInDate: b.checkInDate,
          checkOutDate: b.checkOutDate,
          totalNights: b.totalNights,
          totalAmount: roundCurrency(b.totalAmount),
          amountPaid: roundCurrency(b.amountPaid),
          balanceDue: roundCurrency(b.balanceDue),
          currency: b.currency || b.hotelId?.currency || 'USD',
          hotel: b.hotelId
            ? {
                id: String(b.hotelId._id),
                name: b.hotelId.name,
                slug: b.hotelId.slug,
                city: b.hotelId.address?.city || '',
                country: b.hotelId.address?.country || '',
              }
            : null,
          roomType: b.roomTypeId ? b.roomTypeId.name : null,
          roomNumber: b.roomId ? b.roomId.roomNumber : null,
        }
      : null;

  return {
    role: ROLES.GUEST,
    guest: guestDoc
      ? {
          id: String(guestDoc._id),
          fullName: `${guestDoc.firstName || ''} ${guestDoc.lastName || ''}`.trim(),
          email: guestDoc.email,
          loyaltyPoints: guestDoc.loyaltyPoints || 0,
        }
      : null,
    upcomingReservations: {
      count: upcomingDocs.length,
      items: upcomingDocs.map(presentGuestBooking),
    },
    currentStay: presentGuestBooking(currentStayDoc),
    pastStaysCount,
    paymentBalance: {
      totalBilled: roundCurrency(invRow.totalBilled || 0),
      grossPaid,
      totalRefunded,
      netPaid,
      invoicedBalanceDue,
      unbilledBalanceDue,
      balanceDue: roundCurrency(invoicedBalanceDue + unbilledBalanceDue),
      unpaidInvoicesCount: invRow.unpaidCount || 0,
    },
    recentServiceRequests: recentRequests.map((sr) => ({
      id: String(sr._id),
      requestNumber: sr.requestNumber,
      serviceName: sr.serviceSnapshot?.name || 'Service',
      status: sr.status,
      quantity: sr.quantity,
      chargeableAmount: roundCurrency(sr.chargeableAmount),
      currency: sr.currency || 'USD',
      requestedAt: sr.requestedAt || sr.createdAt,
      hotelName: sr.hotelId?.name || null,
    })),
    unreadNotificationsCount,
  };
};

const getStaffDashboard = async (query = {}, actor) => {
  if (![ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN, ROLES.STAFF].includes(actor.role)) {
    throw new AppError('Insufficient permissions for the staff dashboard.', 403);
  }

  const { hotelFilter, scopedHotelId } = resolveHotelAggregationFilter(actor, query.hotelId || null);
  if (!scopedHotelId) {
    throw new AppError('A single hotel context (hotelId) is required for the staff dashboard.', 400);
  }

  const normalized = normalizeRoleAndGroups(actor);
  const canFrontDesk = hasPermission(actor, PERMISSIONS.BOOKING_READ);
  const canHousekeeping = hasPermission(actor, PERMISSIONS.HOUSEKEEPING_READ);
  const canOperations =
    hasPermission(actor, PERMISSIONS.SERVICE_REQUEST_READ) ||
    hasPermission(actor, PERMISSIONS.MAINTENANCE_SUPERVISE);

  const hotel = await Hotel.findById(scopedHotelId).select('name slug currency').lean();
  if (!hotel) throw new AppError('Hotel not found.', 404);

  const [frontDeskData, housekeepingData, operationsData] = await Promise.all([
    canFrontDesk ? getReceptionistDashboard(query, actor) : Promise.resolve(null),
    canHousekeeping ? getHousekeepingDashboard(query, actor) : Promise.resolve(null),
    canOperations
      ? (async () => {
          const [pendingServiceRequests, maintenanceSummary, recentServiceRequests, recentMaintenanceTasks] =
            await Promise.all([
              ServiceRequest.countDocuments({
                ...hotelFilter,
                status: {
                  $in: [
                    SERVICE_REQUEST_STATUS.PENDING,
                    SERVICE_REQUEST_STATUS.ACCEPTED,
                    SERVICE_REQUEST_STATUS.ASSIGNED,
                    SERVICE_REQUEST_STATUS.IN_PROGRESS,
                  ],
                },
              }),
              getMaintenanceSummary(hotelFilter),
              ServiceRequest.find({
                ...hotelFilter,
                status: {
                  $in: [
                    SERVICE_REQUEST_STATUS.PENDING,
                    SERVICE_REQUEST_STATUS.ACCEPTED,
                    SERVICE_REQUEST_STATUS.ASSIGNED,
                    SERVICE_REQUEST_STATUS.IN_PROGRESS,
                  ],
                },
              })
                .populate('bookingId', 'bookingNumber')
                .populate('serviceId', 'name')
                .sort({ requestedAt: -1 })
                .limit(8)
                .lean(),
              MaintenanceRequest.find({
                ...hotelFilter,
                status: {
                  $in: [
                    MAINTENANCE_STATUS.OPEN,
                    MAINTENANCE_STATUS.ASSIGNED,
                    MAINTENANCE_STATUS.IN_PROGRESS,
                    MAINTENANCE_STATUS.ON_HOLD,
                  ],
                },
              })
                .populate('roomId', 'roomNumber')
                .sort({ createdAt: -1 })
                .limit(8)
                .lean(),
            ]);

          return {
            pendingServiceRequests,
            openMaintenanceTickets: maintenanceSummary.openBacklog,
            maintenance: maintenanceSummary,
            recentServiceRequests: recentServiceRequests.map((sr) => ({
              id: String(sr._id),
              requestNumber: sr.requestNumber,
              serviceName: sr.serviceId?.name || sr.serviceSnapshot?.name || 'Service',
              bookingNumber: sr.bookingId?.bookingNumber || null,
              status: sr.status,
              requestedAt: sr.requestedAt || sr.createdAt,
            })),
            recentMaintenanceTasks: recentMaintenanceTasks.map((m) => ({
              id: String(m._id),
              ticketNumber: m.ticketNumber,
              location: m.location || (m.roomId?.roomNumber ? `Room ${m.roomId.roomNumber}` : 'Property'),
              issue: m.issue,
              priority: m.priority,
              status: m.status,
            })),
          };
        })()
      : Promise.resolve(null),
  ]);

  return {
    role: ROLES.STAFF,
    permissionGroups: normalized.permissionGroups,
    hotel: {
      id: String(hotel._id),
      name: hotel.name,
      slug: hotel.slug,
      currency: hotel.currency || 'PKR',
    },
    frontDesk: frontDeskData,
    housekeeping: housekeepingData,
    operations: operationsData,
  };
};

const getOverviewForRole = async (query = {}, actor) => {
  const normalizedRole = normalizeRoleAndGroups(actor).role;
  switch (normalizedRole) {
    case ROLES.SUPER_ADMIN:
      return getSuperAdminDashboard(query, actor);
    case ROLES.HOTEL_ADMIN:
      return getHotelAdminDashboard(query, actor);
    case ROLES.STAFF:
      return getStaffDashboard(query, actor);
    case ROLES.GUEST:
      return getGuestDashboard(actor);
    default:
      throw new AppError('Unsupported role for dashboard.', 403);
  }
};

module.exports = {
  getOverviewForRole,
  getSuperAdminDashboard,
  getHotelAdminDashboard,
  getStaffDashboard,
  getManagerDashboard,
  getReceptionistDashboard,
  getHousekeepingDashboard,
  getGuestDashboard,
};
