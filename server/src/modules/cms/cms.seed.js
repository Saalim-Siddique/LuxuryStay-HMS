'use strict';

const CmsSiteConfig = require('./cmsSiteConfig.model');
const Hotel = require('../hotels/hotels.model');
const RoomType = require('../roomTypes/roomTypes.model');
const logger = require('../../utils/logger');
const { CMS_SCOPE, CMS_STATUS } = require('../../config/constants');
const { buildDefaultGlobalSiteConfig } = require('./cms.defaults');

const createSeedInsert = async (Model, fields) => {
  const document = new Model(fields);
  await document.validate();

  const insert = document.toObject();
  delete insert._id;
  delete insert.__v;
  insert.createdAt = new Date();
  insert.updatedAt = insert.createdAt;

  return insert;
};

const upsertSeedDocument = async (Model, filter, identityFilter, insert) => {
  try {
    const result = await Model.updateOne(
      filter,
      { $setOnInsert: insert },
      { upsert: true, runValidators: true, timestamps: false }
    );
    return result.upsertedCount > 0;
  } catch (error) {
    if (error.code !== 11000 || !(await Model.exists(identityFilter))) throw error;
    return false;
  }
};

/**
 * seedDefaultCms – Idempotent bootstrapper for global CMS defaults.
 * Never overwrites administrator edits; resumes partial default seeds without
 * adding defaults to a database that contains only custom global content.
 */
const seedDefaultCms = async () => {
  try {
    const existingGlobalConfig = await CmsSiteConfig.exists({
      scope: CMS_SCOPE.GLOBAL,
    });
    if (!existingGlobalConfig) {
      const defaults = buildDefaultGlobalSiteConfig();
      const insert = await createSeedInsert(CmsSiteConfig, {
        scope: CMS_SCOPE.GLOBAL,
        hotelId: null,
        status: CMS_STATUS.PUBLISHED,
        hasUnpublishedChanges: false,
        draftData: defaults,
        publishedData: defaults,
        publishedAt: new Date(),
      });
      const created = await upsertSeedDocument(
        CmsSiteConfig,
        { scope: CMS_SCOPE.GLOBAL },
        { scope: CMS_SCOPE.GLOBAL },
        insert
      );
      if (created) logger.info('✅ Initial global CMS site configuration seeded.');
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
    logger.error('CMS bootstrap failed:', error.message);
    throw error;
  }
};

module.exports = { seedDefaultCms };
