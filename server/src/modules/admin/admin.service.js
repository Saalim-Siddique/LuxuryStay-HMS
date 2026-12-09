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
const AuditLog = require('../auditLogs/auditLogs.model');
const Notification = require('../notifications/notifications.model');
const { getSystemSettings } = require('../settings/settings.service');
const {
  STAFF_ROLES,
  BOOKING_STATUS,
  HOUSEKEEPING_TASK_STATUS,
  MAINTENANCE_STATUS,
  SERVICE_REQUEST_STATUS,
} = require('../../config/constants');
const { computeFinancialSummary } = require('../../utils/analyticsHelpers');

const DB_STATES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

const getPlatformSummary = async () => {
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalHotels,
    activeHotels,
    staffByRoleRows,
    activeStaffCount,
    totalStaffCount,
    totalGuests,
    activeGuests,
    totalRooms,
    activeRooms,
    activeBookings,
    openHousekeeping,
    openMaintenance,
    openServiceRequests,
    auditLast24h,
    auditLast7d,
    financialsAllTime,
    systemSettings,
  ] = await Promise.all([
    Hotel.countDocuments({}),
    Hotel.countDocuments({ isActive: true }),
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    User.countDocuments({ isActive: true }),
    User.countDocuments({}),
    Guest.countDocuments({}),
    Guest.countDocuments({ isActive: { $ne: false } }),
    Room.countDocuments({}),
    Room.countDocuments({ isActive: { $ne: false } }),
    Booking.countDocuments({
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN] },
    }),
    HousekeepingTask.countDocuments({
      status: { $in: [HOUSEKEEPING_TASK_STATUS.PENDING, HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] },
    }),
    MaintenanceRequest.countDocuments({
      status: {
        $in: [
          MAINTENANCE_STATUS.OPEN,
          MAINTENANCE_STATUS.ASSIGNED,
          MAINTENANCE_STATUS.IN_PROGRESS,
          MAINTENANCE_STATUS.ON_HOLD,
        ],
      },
    }),
    ServiceRequest.countDocuments({
      status: {
        $in: [
          SERVICE_REQUEST_STATUS.PENDING,
          SERVICE_REQUEST_STATUS.ACCEPTED,
          SERVICE_REQUEST_STATUS.ASSIGNED,
          SERVICE_REQUEST_STATUS.IN_PROGRESS,
        ],
      },
    }),
    AuditLog.countDocuments({ createdAt: { $gte: last24h } }),
    AuditLog.countDocuments({ createdAt: { $gte: last7d } }),
    computeFinancialSummary({ hotelFilter: {}, dateRange: null }),
    getSystemSettings(),
  ]);

  const staffByRole = {};
  for (const role of STAFF_ROLES) staffByRole[role] = 0;
  for (const row of staffByRoleRows) {
    if (row._id) staffByRole[row._id] = row.count;
  }

  return {
    hotels: {
      total: totalHotels,
      active: activeHotels,
      inactive: Math.max(0, totalHotels - activeHotels),
    },
    staff: {
      total: totalStaffCount,
      active: activeStaffCount,
      inactive: Math.max(0, totalStaffCount - activeStaffCount),
      byRole: staffByRole,
    },
    guests: {
      total: totalGuests,
      active: activeGuests,
    },
    rooms: {
      total: totalRooms,
      active: activeRooms,
    },
    activeBookings,
    operationalQueues: {
      openHousekeepingTasks: openHousekeeping,
      openMaintenanceTickets: openMaintenance,
      openServiceRequests,
    },
    auditActivity: {
      eventsLast24h: auditLast24h,
      eventsLast7d: auditLast7d,
    },
    financialsAllTime,
    systemSettings,
  };
};

const getSystemHealth = async () => {
  const dbState = DB_STATES[mongoose.connection.readyState] || 'unknown';
  const mem = process.memoryUsage();
  const toMB = (bytes) => Math.round((bytes / (1024 * 1024)) * 100) / 100;

  const [
    hotels,
    users,
    guests,
    rooms,
    bookings,
    invoices,
    payments,
    housekeeping,
    maintenance,
    serviceRequests,
    feedback,
    notifications,
    auditLogs,
  ] = await Promise.all([
    Hotel.countDocuments({}),
    User.countDocuments({}),
    Guest.countDocuments({}),
    Room.countDocuments({}),
    Booking.countDocuments({}),
    Invoice.countDocuments({}),
    Payment.countDocuments({}),
    HousekeepingTask.countDocuments({}),
    MaintenanceRequest.countDocuments({}),
    ServiceRequest.countDocuments({}),
    Feedback.countDocuments({}),
    Notification.countDocuments({}),
    AuditLog.countDocuments({}),
  ]);

  return {
    status: dbState === 'connected' ? 'healthy' : 'degraded',
    database: {
      state: dbState,
    },
    runtime: {
      environment: process.env.NODE_ENV || 'development',
      nodeVersion: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMB: {
        rss: toMB(mem.rss),
        heapTotal: toMB(mem.heapTotal),
        heapUsed: toMB(mem.heapUsed),
      },
    },
    collectionCounts: {
      hotels,
      users,
      guests,
      rooms,
      bookings,
      invoices,
      payments,
      housekeeping,
      maintenance,
      serviceRequests,
      feedback,
      notifications,
      auditLogs,
    },
    timestamp: new Date().toISOString(),
  };
};

module.exports = {
  getPlatformSummary,
  getSystemHealth,
};
