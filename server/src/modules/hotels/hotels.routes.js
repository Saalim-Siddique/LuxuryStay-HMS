'use strict';

const { Router } = require('express');

const controller = require('./hotels.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireSuperAdmin, requirePermission } = require('../../middleware/role.middleware');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { PERMISSIONS } = require('../../config/constants');
const { uploadMiddleware } = require('../../utils/mediaStorage');
const {
  hotelIdParamValidator,
  hotelSlugParamValidator,
  listHotelsValidator,
  createHotelValidator,
  updateHotelValidator,
  updateHotelStatusValidator,
  updateHotelSettingsValidator,
} = require('./hotels.validator');

const router = Router();

// ── Public discovery (active hotels only) ────────────────────────────────────
router.get('/public/cities', controller.listPublicCities);
router.get('/public', listHotelsValidator, validate, controller.listPublic);
router.get('/public/:slug', hotelSlugParamValidator, validate, controller.getBySlugPublic);

// ── Protected hotel management ───────────────────────────────────────────────
router.use(verifyToken);

router.get('/', requirePermission(PERMISSIONS.HOTEL_READ), listHotelsValidator, validate, controller.list);

router.post(
  '/',
  requireSuperAdmin,
  createHotelValidator,
  validate,
  auditLogger('hotel.created', 'hotels'),
  controller.create
);

router.get('/:id', requirePermission(PERMISSIONS.HOTEL_READ), hotelIdParamValidator, validate, controller.getOne);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.HOTEL_WRITE),
  updateHotelValidator,
  validate,
  auditLogger('hotel.updated', 'hotels'),
  controller.update
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.HOTEL_WRITE),
  updateHotelValidator,
  validate,
  auditLogger('hotel.updated', 'hotels'),
  controller.update
);

router.post(
  '/:id/cover-image',
  requirePermission(PERMISSIONS.HOTEL_WRITE, PERMISSIONS.MEDIA_WRITE),
  hotelIdParamValidator,
  validate,
  uploadMiddleware.single('image'),
  auditLogger('hotel.coverImageUploaded', 'hotels'),
  controller.uploadCover
);

router.delete(
  '/:id/cover-image',
  requirePermission(PERMISSIONS.HOTEL_WRITE, PERMISSIONS.MEDIA_WRITE),
  hotelIdParamValidator,
  validate,
  auditLogger('hotel.coverImageRemoved', 'hotels'),
  controller.removeCover
);

router.patch(
  '/:id/status',
  requireSuperAdmin,
  updateHotelStatusValidator,
  validate,
  auditLogger('hotel.statusChanged', 'hotels'),
  controller.updateStatus()
);

router.patch(
  '/:id/activate',
  requireSuperAdmin,
  hotelIdParamValidator,
  validate,
  auditLogger('hotel.activated', 'hotels'),
  controller.updateStatus(true)
);

router.patch(
  '/:id/deactivate',
  requireSuperAdmin,
  hotelIdParamValidator,
  validate,
  auditLogger('hotel.deactivated', 'hotels'),
  controller.updateStatus(false)
);

router.delete(
  '/:id',
  requireSuperAdmin,
  hotelIdParamValidator,
  validate,
  auditLogger('hotel.deactivated', 'hotels'),
  controller.updateStatus(false)
);

router.get(
  '/:id/settings',
  requirePermission(PERMISSIONS.HOTEL_READ),
  hotelIdParamValidator,
  validate,
  controller.getSettings
);

router.patch(
  '/:id/settings',
  requirePermission(PERMISSIONS.HOTEL_WRITE, PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsValidator,
  validate,
  auditLogger('hotel.settingsUpdated', 'hotels'),
  controller.updateSettings
);

router.put(
  '/:id/settings',
  requirePermission(PERMISSIONS.HOTEL_WRITE, PERMISSIONS.SETTINGS_WRITE),
  updateHotelSettingsValidator,
  validate,
  auditLogger('hotel.settingsUpdated', 'hotels'),
  controller.updateSettings
);

module.exports = router;
