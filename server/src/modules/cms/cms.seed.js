'use strict';

const CmsSiteConfig = require('./cmsSiteConfig.model');
const CmsContentItem = require('./cmsContentItem.model');
const Hotel = require('../hotels/hotels.model');
const RoomType = require('../roomTypes/roomTypes.model');
const logger = require('../../utils/logger');
const { CMS_SCOPE, CMS_STATUS } = require('../../config/constants');
const {
  buildDefaultGlobalSiteConfig,
  buildDefaultGlobalContentItems,
} = require('./cms.defaults');

/**
 * seedDefaultCms – Idempotent bootstrapper for global CMS defaults.
 * Never overwrites administrator edits; only populates initial CMS records
 * when the database has no global config or no global content items yet.
 */
const seedDefaultCms = async () => {
  try {
    const existingGlobalConfig = await CmsSiteConfig.exists({
      scope: CMS_SCOPE.GLOBAL,
    });
    if (!existingGlobalConfig) {
      const defaults = buildDefaultGlobalSiteConfig();
      await CmsSiteConfig.create({
        scope: CMS_SCOPE.GLOBAL,
        hotelId: null,
        status: CMS_STATUS.PUBLISHED,
        hasUnpublishedChanges: false,
        draftData: defaults,
        publishedData: defaults,
        publishedAt: new Date(),
      });
      logger.info('✅ Initial global CMS site configuration seeded.');
    }

    const existingGlobalItems = await CmsContentItem.countDocuments({
      scope: CMS_SCOPE.GLOBAL,
    });
    if (existingGlobalItems === 0) {
      const items = buildDefaultGlobalContentItems().map((item) => ({
        ...item,
        publishedAt: item.status === CMS_STATUS.PUBLISHED ? new Date() : null,
      }));
      await CmsContentItem.insertMany(items);
      logger.info(`✅ Seeded ${items.length} default global CMS content items.`);
    }

    // Ensure existing room types have slug and structured media initialized
    const roomTypesNeedingSync = await RoomType.find({
      $or: [{ slug: { $exists: false } }, { slug: '' }, { slug: null }],
    });
    for (const rt of roomTypesNeedingSync) {
      await rt.save();
    }

    // Ensure existing hotels have structured media synced from coverImage/images
    const hotelsNeedingSync = await Hotel.find({
      $and: [
        { $or: [{ media: { $exists: false } }, { media: { $size: 0 } }] },
        {
          $or: [
            { coverImage: { $nin: [null, ''] } },
            { 'images.0': { $exists: true } },
          ],
        },
      ],
    });
    for (const h of hotelsNeedingSync) {
      await h.save();
    }
  } catch (error) {
    logger.warn(`CMS bootstrap note: ${error.message}`);
  }
};

module.exports = { seedDefaultCms };
