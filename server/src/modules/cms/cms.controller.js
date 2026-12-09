'use strict';

const cmsService = require('./cms.service');
const { CMS_SCOPE, CMS_STATUS } = require('../../config/constants');
const { success, created, paginated } = require('../../utils/apiResponse');

const getBaseUrl = (req) => `${req.protocol}://${req.get('host')}`;

const getPublicSite = async (req, res, next) => {
  try {
    const preview = req.query.preview === 'draft' || req.query.preview === 'true';
    const data = await cmsService.getPublicSiteCms({
      preview,
      actor: req.user || null,
    });
    return success(res, data, 'Public site CMS retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getPublicHotel = async (req, res, next) => {
  try {
    const preview = req.query.preview === 'draft' || req.query.preview === 'true';
    const data = await cmsService.getPublicHotelCms(req.params.slug, {
      preview,
      actor: req.user || null,
    });
    return success(res, data, 'Public hotel CMS retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getGlobalConfig = async (req, res, next) => {
  try {
    const config = await cmsService.getConfig(req.user, { scope: CMS_SCOPE.GLOBAL });
    return success(res, { config }, 'Global CMS configuration retrieved.');
  } catch (error) {
    return next(error);
  }
};

const saveGlobalDraft = async (req, res, next) => {
  try {
    const config = await cmsService.saveDraftConfig(req.user, {
      scope: CMS_SCOPE.GLOBAL,
      draftData: req.body.draftData || req.body,
    });
    res.locals.auditTargetId = config.id;
    return success(res, { config }, 'Global CMS draft saved.');
  } catch (error) {
    return next(error);
  }
};

const publishGlobal = async (req, res, next) => {
  try {
    const config = await cmsService.publishConfig(req.user, { scope: CMS_SCOPE.GLOBAL });
    res.locals.auditTargetId = config.id;
    return success(res, { config }, 'Global CMS changes published.');
  } catch (error) {
    return next(error);
  }
};

const unpublishGlobal = async (req, res, next) => {
  try {
    const config = await cmsService.unpublishConfig(req.user, { scope: CMS_SCOPE.GLOBAL });
    res.locals.auditTargetId = config.id;
    return success(res, { config }, 'Global CMS unpublished.');
  } catch (error) {
    return next(error);
  }
};

const discardGlobalDraft = async (req, res, next) => {
  try {
    const config = await cmsService.discardDraftConfig(req.user, { scope: CMS_SCOPE.GLOBAL });
    return success(res, { config }, 'Global CMS draft discarded.');
  } catch (error) {
    return next(error);
  }
};

const getHotelConfig = async (req, res, next) => {
  try {
    const config = await cmsService.getConfig(req.user, {
      scope: CMS_SCOPE.HOTEL,
      hotelId: req.params.hotelId,
    });
    return success(res, { config }, 'Hotel CMS configuration retrieved.');
  } catch (error) {
    return next(error);
  }
};

const saveHotelDraft = async (req, res, next) => {
  try {
    const config = await cmsService.saveDraftConfig(req.user, {
      scope: CMS_SCOPE.HOTEL,
      hotelId: req.params.hotelId,
      draftData: req.body.draftData || req.body,
    });
    res.locals.auditTargetId = config.id;
    res.locals.auditHotelId = req.params.hotelId;
    return success(res, { config }, 'Hotel CMS draft saved.');
  } catch (error) {
    return next(error);
  }
};

const publishHotel = async (req, res, next) => {
  try {
    const config = await cmsService.publishConfig(req.user, {
      scope: CMS_SCOPE.HOTEL,
      hotelId: req.params.hotelId,
    });
    res.locals.auditTargetId = config.id;
    res.locals.auditHotelId = req.params.hotelId;
    return success(res, { config }, 'Hotel CMS changes published.');
  } catch (error) {
    return next(error);
  }
};

const unpublishHotel = async (req, res, next) => {
  try {
    const config = await cmsService.unpublishConfig(req.user, {
      scope: CMS_SCOPE.HOTEL,
      hotelId: req.params.hotelId,
    });
    res.locals.auditTargetId = config.id;
    res.locals.auditHotelId = req.params.hotelId;
    return success(res, { config }, 'Hotel CMS unpublished.');
  } catch (error) {
    return next(error);
  }
};

const listItems = async (req, res, next) => {
  try {
    const result = await cmsService.listContentItems(req.query, req.user);
    return paginated(
      res,
      { items: result.items },
      result.page,
      result.limit,
      result.totalCount,
      'CMS content items retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const createItem = async (req, res, next) => {
  try {
    const item = await cmsService.createContentItem(req.body, req.user);
    res.locals.auditTargetId = item.id;
    res.locals.auditHotelId = item.hotelId || null;
    res.locals.auditChanges = { after: item };
    return created(res, { item }, 'CMS content item created.');
  } catch (error) {
    return next(error);
  }
};

const updateItem = async (req, res, next) => {
  try {
    const result = await cmsService.updateContentItem(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.item.id;
    res.locals.auditHotelId = result.item.hotelId || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { item: result.item }, 'CMS content item updated.');
  } catch (error) {
    return next(error);
  }
};

const publishItem = async (req, res, next) => {
  try {
    const result = await cmsService.setContentItemStatus(
      req.params.id,
      CMS_STATUS.PUBLISHED,
      req.user
    );
    res.locals.auditTargetId = result.item.id;
    res.locals.auditHotelId = result.item.hotelId || null;
    return success(res, { item: result.item }, 'Content item published.');
  } catch (error) {
    return next(error);
  }
};

const unpublishItem = async (req, res, next) => {
  try {
    const result = await cmsService.setContentItemStatus(
      req.params.id,
      CMS_STATUS.DRAFT,
      req.user
    );
    res.locals.auditTargetId = result.item.id;
    res.locals.auditHotelId = result.item.hotelId || null;
    return success(res, { item: result.item }, 'Content item unpublished.');
  } catch (error) {
    return next(error);
  }
};

const reorderItems = async (req, res, next) => {
  try {
    const items = await cmsService.reorderContentItems(req.body, req.user);
    return success(res, { items }, 'Content order updated.');
  } catch (error) {
    return next(error);
  }
};

const deleteItem = async (req, res, next) => {
  try {
    const deleted = await cmsService.deleteContentItem(req.params.id, req.user);
    res.locals.auditTargetId = deleted.id;
    res.locals.auditHotelId = deleted.hotelId || null;
    return success(res, { deleted }, 'CMS content item deleted.');
  } catch (error) {
    return next(error);
  }
};

const listMedia = async (req, res, next) => {
  try {
    const result = await cmsService.listMedia(req.query, req.user);
    return paginated(
      res,
      { media: result.media },
      result.page,
      result.limit,
      result.totalCount,
      'Media assets retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const uploadMedia = async (req, res, next) => {
  try {
    const files = req.files && req.files.length ? req.files : req.file ? [req.file] : [];
    const media = await cmsService.uploadMediaBatch(
      files,
      req.body,
      req.user,
      getBaseUrl(req)
    );
    res.locals.auditHotelId = req.body?.hotelId || null;
    return created(res, { media }, 'Image(s) uploaded.');
  } catch (error) {
    return next(error);
  }
};

const updateMedia = async (req, res, next) => {
  try {
    const media = await cmsService.updateMediaMetadata(req.params.id, req.body, req.user);
    return success(res, { media }, 'Media details updated.');
  } catch (error) {
    return next(error);
  }
};

const replaceMedia = async (req, res, next) => {
  try {
    const media = await cmsService.replaceMediaFile(
      req.params.id,
      req.file,
      req.body,
      req.user,
      getBaseUrl(req)
    );
    return success(res, { media }, 'Image replaced.');
  } catch (error) {
    return next(error);
  }
};

const deleteMedia = async (req, res, next) => {
  try {
    const deleted = await cmsService.deleteMediaAsset(req.params.id, req.user);
    res.locals.auditTargetId = deleted.id;
    res.locals.auditHotelId = deleted.hotelId || null;
    return success(res, { deleted }, 'Image deleted.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getPublicSite,
  getPublicHotel,
  getGlobalConfig,
  saveGlobalDraft,
  publishGlobal,
  unpublishGlobal,
  discardGlobalDraft,
  getHotelConfig,
  saveHotelDraft,
  publishHotel,
  unpublishHotel,
  listItems,
  createItem,
  updateItem,
  publishItem,
  unpublishItem,
  reorderItems,
  deleteItem,
  listMedia,
  uploadMedia,
  updateMedia,
  replaceMedia,
  deleteMedia,
};
