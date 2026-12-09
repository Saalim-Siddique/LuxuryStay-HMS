'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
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

// Stable IDs make independent serverless instances converge on the same upsert.
const getStableSeedId = (identity) =>
  new mongoose.Types.ObjectId(
    crypto
      .createHash('sha256')
      .update(`luxurystay-cms-seed:${identity}`)
      .digest('hex')
      .slice(0, 24)
  );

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

    const existingGlobalItems = await CmsContentItem.countDocuments({
      scope: CMS_SCOPE.GLOBAL,
    });
    const items = buildDefaultGlobalContentItems().map((item) => ({
      ...item,
      _id: getStableSeedId(`global-content:${item.type}:${item.slug}`),
      publishedAt: item.status === CMS_STATUS.PUBLISHED ? new Date() : null,
    }));
    const hasExistingDefault = existingGlobalItems > 0
      ? await CmsContentItem.exists({
          scope: CMS_SCOPE.GLOBAL,
          hotelId: null,
          $or: items.map(({ type, slug }) => ({ type, slug })),
        })
      : false;

    if (existingGlobalItems === 0 || hasExistingDefault) {
      let seededCount = 0;
      for (const item of items) {
        const identityFilter = {
          scope: CMS_SCOPE.GLOBAL,
          hotelId: null,
          type: item.type,
          slug: item.slug,
        };
        if (await CmsContentItem.exists(identityFilter)) continue;

        const insert = await createSeedInsert(CmsContentItem, item);
        const created = await upsertSeedDocument(
          CmsContentItem,
          { _id: item._id },
          identityFilter,
          insert
        );
        if (created) seededCount += 1;
      }

      if (seededCount > 0) {
        logger.info(`✅ Seeded ${seededCount} default global CMS content items.`);
      }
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
