'use strict';

const { Router } = require('express');

const controller = require('./settings.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireRole, requireSuperAdmin, requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { ROLES, PERMISSIONS } = require('../../config/constants');
const {
  hotelIdParamValidator,
  hotelSettingsQueryValidator,
  updateHotelSettingsValidator,
  updateHotelSettingsByIdValidator,
  updateSystemSettingsValidator,
} = require('./settings.validator');

const HOTEL_SETTINGS_ROLES = [ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN];

const router = Router();

router.get('/public/brand', controller.getPublicBrand);

router.use(verifyToken);

// ── System-wide settings (Super Admin only) ──────────────────────────────────
router.get('/system', requireSuperAdmin, controller.getSystemSettings);

router.patch(
  '/system',
  requireSuperAdmin,
  updateSystemSettingsValidator,
  validate,
  auditLogger('settings.systemUpdated', 'settings'),
  controller.updateSystemSettings
);

router.put(
  '/system',
  requireSuperAdmin,
  updateSystemSettingsValidator,
  validate,
  auditLogger('settings.systemUpdated', 'settings'),
  controller.updateSystemSettings
);

// ── Hotel-scoped settings (Hotel Admin & Super Admin only) ───────────────────
router.get(
  '/hotel/:hotelId',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_READ),
  hotelIdParamValidator,
  validate,
  controller.getHotelSettings
);

router.patch(
  '/hotel/:hotelId',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsByIdValidator,
  validate,
  auditLogger('settings.hotelUpdated', 'settings'),
  controller.updateHotelSettings
);

router.put(
  '/hotel/:hotelId',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsByIdValidator,
  validate,
  auditLogger('settings.hotelUpdated', 'settings'),
  controller.updateHotelSettings
);

router.get(
  '/',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_READ),
  hotelSettingsQueryValidator,
  validate,
  controller.getHotelSettings
);

router.patch(
  '/',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsValidator,
  validate,
  auditLogger('settings.hotelUpdated', 'settings'),
  controller.updateHotelSettings
);

router.put(
  '/',
  requireRole(HOTEL_SETTINGS_ROLES),
  requirePermission(PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsValidator,
  validate,
  auditLogger('settings.hotelUpdated', 'settings'),
  controller.updateHotelSettings
);

module.exports = router;
