'use strict';

/**
 * Root API router – aggregates all module route files.
 * Only modules implemented for the current phase are mounted; remaining
 * modules stay commented until their phase lands.
 */
const { Router } = require('express');
const mongoose = require('mongoose');

const { APP_NAME } = require('../config/env');

const router = Router();

const DB_STATES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

// ── Health check (public) ────────────────────────────────────────────────────
router.get('/health', (req, res) => {
  const database = DB_STATES[mongoose.connection.readyState] || 'unknown';
  const healthy = database === 'connected';

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    message: healthy
      ? `${APP_NAME} API is running.`
      : `${APP_NAME} API is running but the database is unavailable.`,
    data: {
      status: healthy ? 'ok' : 'degraded',
      service: APP_NAME,
      environment: process.env.NODE_ENV || 'development',
      database,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

// ── Auth ─────────────────────────────────────────────────────────────────────
router.use('/auth', require('../modules/auth/auth.routes'));

// ── Guests ───────────────────────────────────────────────────────────────────
router.use('/guests', require('../modules/guests/guests.routes'));

// ── Users ────────────────────────────────────────────────────────────────────
router.use('/users', require('../modules/users/users.routes'));

// ── Hotels ───────────────────────────────────────────────────────────────────
router.use('/hotels', require('../modules/hotels/hotels.routes'));

// ── Room Types ───────────────────────────────────────────────────────────────
router.use('/room-types', require('../modules/roomTypes/roomTypes.routes'));

// ── Rooms ────────────────────────────────────────────────────────────────────
router.use('/rooms', require('../modules/rooms/rooms.routes'));

// ── Bookings ─────────────────────────────────────────────────────────────────
router.use('/bookings', require('../modules/bookings/bookings.routes'));

// ── Check-Ins ────────────────────────────────────────────────────────────────
router.use('/check-ins', require('../modules/checkIns/checkIns.routes'));

// ── Payments ─────────────────────────────────────────────────────────────────
router.use('/payments', require('../modules/payments/payments.routes'));

// ── Invoices ─────────────────────────────────────────────────────────────────
router.use('/invoices', require('../modules/invoices/invoices.routes'));

// ── Services ─────────────────────────────────────────────────────────────────
router.use('/services', require('../modules/services/services.routes'));

// ── Service Requests ─────────────────────────────────────────────────────────
router.use('/service-requests', require('../modules/serviceRequests/serviceRequests.routes'));

// ── Housekeeping ──────────────────────────────────────────────────────────────
router.use('/housekeeping', require('../modules/housekeeping/housekeeping.routes'));

// ── Maintenance ───────────────────────────────────────────────────────────────
router.use('/maintenance', require('../modules/maintenance/maintenance.routes'));

// ── Feedback ─────────────────────────────────────────────────────────────────
router.use('/feedback', require('../modules/feedback/feedback.routes'));

// ── Notifications ─────────────────────────────────────────────────────────────
router.use('/notifications', require('../modules/notifications/notifications.routes'));

// ── Settings ─────────────────────────────────────────────────────────────────
router.use('/settings', require('../modules/settings/settings.routes'));

// ── Audit Logs ───────────────────────────────────────────────────────────────
router.use('/audit-logs', require('../modules/auditLogs/auditLogs.routes'));

// ── Dashboard Analytics ──────────────────────────────────────────────────────
router.use('/dashboard', require('../modules/dashboard/dashboard.routes'));

// ── Reporting ────────────────────────────────────────────────────────────────
router.use('/reports', require('../modules/reports/reports.routes'));

// ── System Administration ────────────────────────────────────────────────────
router.use('/admin', require('../modules/admin/admin.routes'));

// ── Content Management System (CMS) ──────────────────────────────────────────
router.use('/cms', require('../modules/cms/cms.routes'));

module.exports = router;
