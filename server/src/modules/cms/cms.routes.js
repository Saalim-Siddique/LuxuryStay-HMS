'use strict';

const { Router } = require('express');

const controller = require('./cms.controller');
const {
  verifyToken,
  optionalVerifyToken,
} = require('../../middleware/auth.middleware');
const {
  requireRole,
  requireSuperAdmin,
  requirePermission,
} = require('../../middleware/role.middleware');
const { requireHotelAccess } = require('../../middleware/hotelScope.middleware');
const { sanitizeBody } = require('../../middleware/sanitize');
const { validate } = require('../../middleware/validate');
const { auditLogger } = require('../../middleware/auditLogger');
const { uploadMiddleware } = require('../../utils/mediaStorage');
const { PERMISSIONS, ROLES } = require('../../config/constants');
const {
  hotelIdParam,
  itemIdParam,
  mediaIdParam,
  slugParam,
  saveConfigValidator,
  listItemsValidator,
  createItemValidator,
  updateItemValidator,
  reorderItemsValidator,
  listMediaValidator,
  updateMediaValidator,
} = require('./cms.validator');

const CMS_ROLES = [ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN];
const router = Router();

// ── Public Website Endpoints (published only; ?preview=draft requires valid admin token) ──
router.get('/public/site', optionalVerifyToken, controller.getPublicSite);
router.get(
  '/public/hotels/:slug',
  optionalVerifyToken,
  slugParam,
  validate,
  controller.getPublicHotel
);

// ── Authenticated Admin CMS Endpoints ────────────────────────────────────────
router.use(verifyToken);

// Global site config (Super Admin ONLY)
router.get('/config/global', requireSuperAdmin, controller.getGlobalConfig);
router.put(
  '/config/global/draft',
  requireSuperAdmin,
  saveConfigValidator,
  validate,
  auditLogger('cms.globalDraftSaved', 'cms'),
  controller.saveGlobalDraft
);
router.post(
  '/config/global/publish',
  requireSuperAdmin,
  auditLogger('cms.globalPublished', 'cms'),
  controller.publishGlobal
);
router.post(
  '/config/global/unpublish',
  requireSuperAdmin,
  auditLogger('cms.globalUnpublished', 'cms'),
  controller.unpublishGlobal
);
router.post(
  '/config/global/discard-draft',
  requireSuperAdmin,
  controller.discardGlobalDraft
);

// Hotel-scoped config (Super Admin + assigned Hotel Admin ONLY)
router.get(
  '/config/hotel/:hotelId',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_READ),
  hotelIdParam,
  validate,
  requireHotelAccess,
  controller.getHotelConfig
);
router.put(
  '/config/hotel/:hotelId/draft',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_WRITE),
  hotelIdParam,
  saveConfigValidator,
  validate,
  requireHotelAccess,
  auditLogger('cms.hotelDraftSaved', 'cms'),
  controller.saveHotelDraft
);
router.post(
  '/config/hotel/:hotelId/publish',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_PUBLISH),
  hotelIdParam,
  validate,
  requireHotelAccess,
  auditLogger('cms.hotelPublished', 'cms'),
  controller.publishHotel
);
router.post(
  '/config/hotel/:hotelId/unpublish',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_PUBLISH),
  hotelIdParam,
  validate,
  requireHotelAccess,
  auditLogger('cms.hotelUnpublished', 'cms'),
  controller.unpublishHotel
);

// Content items CRUD (experiences, offers, facilities/dining, testimonials, banners, gallery, info blocks)
router.get(
  '/items',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_READ),
  listItemsValidator,
  validate,
  controller.listItems
);
router.post(
  '/items',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_WRITE),
  createItemValidator,
  validate,
  auditLogger('cms.itemCreated', 'cms'),
  controller.createItem
);
router.patch(
  '/items/reorder',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_WRITE),
  reorderItemsValidator,
  validate,
  auditLogger('cms.itemsReordered', 'cms'),
  controller.reorderItems
);
router.patch(
  '/items/:id',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_WRITE),
  updateItemValidator,
  validate,
  auditLogger('cms.itemUpdated', 'cms'),
  controller.updateItem
);
router.patch(
  '/items/:id/publish',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_PUBLISH),
  itemIdParam,
  validate,
  auditLogger('cms.itemPublished', 'cms'),
  controller.publishItem
);
router.patch(
  '/items/:id/unpublish',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_PUBLISH),
  itemIdParam,
  validate,
  auditLogger('cms.itemUnpublished', 'cms'),
  controller.unpublishItem
);
router.delete(
  '/items/:id',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_WRITE),
  itemIdParam,
  validate,
  auditLogger('cms.itemDeleted', 'cms'),
  controller.deleteItem
);

// Media library
router.get(
  '/media',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.CMS_READ),
  listMediaValidator,
  validate,
  controller.listMedia
);
router.post(
  '/media/upload',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.MEDIA_WRITE),
  uploadMiddleware.array('images', 10),
  sanitizeBody,
  auditLogger('cms.mediaUploaded', 'cms'),
  controller.uploadMedia
);
router.patch(
  '/media/:id',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.MEDIA_WRITE),
  updateMediaValidator,
  validate,
  auditLogger('cms.mediaUpdated', 'cms'),
  controller.updateMedia
);
router.post(
  '/media/:id/replace',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.MEDIA_WRITE),
  mediaIdParam,
  validate,
  uploadMiddleware.single('image'),
  sanitizeBody,
  auditLogger('cms.mediaReplaced', 'cms'),
  controller.replaceMedia
);
router.delete(
  '/media/:id',
  requireRole(CMS_ROLES),
  requirePermission(PERMISSIONS.MEDIA_WRITE),
  mediaIdParam,
  validate,
  auditLogger('cms.mediaDeleted', 'cms'),
  controller.deleteMedia
);

module.exports = router;
