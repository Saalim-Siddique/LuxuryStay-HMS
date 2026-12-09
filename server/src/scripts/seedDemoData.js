'use strict';

/**
 * Idempotent Pakistan-Based Demo Data Seeder for LuxuryStay HMS.
 *
 * Usage:
 *   npm run seed:demo   (from server/)
 *   node src/scripts/seedDemoData.js
 *
 * Guarantees:
 * - Reuses existing Mongoose models and application services.
 * - Never deletes real records, never drops collections, never resets the database.
 * - Never modifies existing Super Admin or manually created accounts/hotels.
 * - Never modifies server/.env.
 * - Safe to execute multiple times: deterministic lookup keys prevent duplicates.
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

// Load and validate env before importing services that depend on it.
require('../config/env');
const connectDB = require('../config/db');
const { disconnectDB } = require('../config/db');
const logger = require('../utils/logger');
const {
  ROLES,
  PERMISSION_GROUPS,
  resolveUserPermissions,
  BOOKING_STATUS,
  BOOKING_SOURCE,
  INVOICE_STATUS,
  INVOICE_LINE_CATEGORY,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  HOUSEKEEPING_TASK_TYPE,
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_STATUS,
  HOUSEKEEPING_STATUS,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_PRIORITY,
  MAINTENANCE_STATUS,
  SERVICE_REQUEST_STATUS,
  NOTIFICATION_TYPE,
  NOTIFICATION_RECIPIENT_TYPE,
  CMS_SCOPE,
  CMS_STATUS,
  CMS_CONTENT_TYPE,
} = require('../config/constants');

// Models
const Hotel = require('../modules/hotels/hotels.model');
const RoomType = require('../modules/roomTypes/roomTypes.model');
const Room = require('../modules/rooms/rooms.model');
const User = require('../modules/users/users.model');
const Guest = require('../modules/guests/guests.model');
const Service = require('../modules/services/services.model');
const Settings = require('../modules/settings/settings.model');
const Booking = require('../modules/bookings/bookings.model');
const CheckIn = require('../modules/checkIns/checkIns.model');
const Invoice = require('../modules/invoices/invoices.model');
const Payment = require('../modules/payments/payments.model');
const ServiceRequest = require('../modules/serviceRequests/serviceRequests.model');
const HousekeepingTask = require('../modules/housekeeping/housekeeping.model');
const MaintenanceRequest = require('../modules/maintenance/maintenance.model');
const Feedback = require('../modules/feedback/feedback.model');
const Notification = require('../modules/notifications/notifications.model');
const AuditLog = require('../modules/auditLogs/auditLogs.model');
const MediaAsset = require('../modules/cms/cmsMedia.model');
const CmsSiteConfig = require('../modules/cms/cmsSiteConfig.model');
const CmsContentItem = require('../modules/cms/cmsContentItem.model');

// Services & Utils
const hotelsService = require('../modules/hotels/hotels.service');
const roomTypesService = require('../modules/roomTypes/roomTypes.service');
const roomsService = require('../modules/rooms/rooms.service');
const servicesService = require('../modules/services/services.service');
const settingsService = require('../modules/settings/settings.service');
const bookingsService = require('../modules/bookings/bookings.service');
const checkInsService = require('../modules/checkIns/checkIns.service');
const invoicesService = require('../modules/invoices/invoices.service');
const paymentsService = require('../modules/payments/payments.service');
const serviceRequestsService = require('../modules/serviceRequests/serviceRequests.service');
const housekeepingService = require('../modules/housekeeping/housekeeping.service');
const maintenanceService = require('../modules/maintenance/maintenance.service');
const feedbackService = require('../modules/feedback/feedback.service');
const { recordAudit } = require('../modules/auditLogs/auditLogs.service');
const { buildDefaultGlobalSiteConfig, buildDefaultHotelSiteConfig } = require('../modules/cms/cms.defaults');
const { uploadImageFile } = require('../utils/mediaStorage');
const { getHotelPolicyConfig, roundCurrency } = require('../utils/transaction');

const {
  DEMO_PASSWORD,
  IMAGE_CATALOG,
  HOTELS_CATALOG,
  DEMO_USERS,
  DEMO_GUESTS,
  buildPakistanGlobalSiteConfig,
  buildPakistanGlobalContentItems,
} = require('./demoData.catalog');

const CLIENT_PUBLIC_IMAGES_DIR = path.resolve(__dirname, '../../../client/public/images/public');
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const utcDayOffset = (days = 0, hour = 0) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, hour, 0, 0, 0));
};

const toActor = (userDoc) => ({
  id: String(userDoc._id),
  userId: String(userDoc._id),
  fullName: userDoc.fullName,
  email: userDoc.email,
  role: userDoc.role,
  permissionGroups: Array.isArray(userDoc.permissionGroups) ? userDoc.permissionGroups : [],
  permissions: resolveUserPermissions(userDoc),
  hotelIds: (userDoc.hotelIds || []).map(String),
  type: 'staff',
});

const toGuestActor = (guestDoc) => ({
  id: String(guestDoc._id),
  guestId: String(guestDoc._id),
  fullName: `${guestDoc.firstName} ${guestDoc.lastName}`.trim(),
  email: guestDoc.email,
  role: ROLES.GUEST,
  hotelIds: (guestDoc.hotelIds || []).map(String),
  type: 'guest',
});

// ── 1. Ensure Demo Super Admin (without touching existing Super Admin) ───────
const ensureDemoSuperAdmin = async () => {
  const def = DEMO_USERS.find((u) => u.role === ROLES.SUPER_ADMIN);
  let user = await User.findOne({ email: def.email });
  if (!user) {
    user = await User.create({
      fullName: def.fullName,
      email: def.email,
      username: def.username,
      passwordHash: DEMO_PASSWORD,
      role: ROLES.SUPER_ADMIN,
      hotelIds: [],
      phone: def.phone,
      isActive: true,
    });
  }
  return user;
};

// ── 2. Upload Curated Hospitality Images to Cloudinary (Deduplicated) ────────
const seedMediaLibrary = async (superAdminDoc) => {
  const mediaByKey = {};
  let newlyUploaded = 0;

  for (const entry of IMAGE_CATALOG) {
    let asset = await MediaAsset.findOne({
      scope: CMS_SCOPE.GLOBAL,
      hotelId: null,
      originalName: entry.fileName,
      isActive: true,
    });

    if (!asset) {
      const localPath = path.join(CLIENT_PUBLIC_IMAGES_DIR, entry.fileName);
      if (!fs.existsSync(localPath)) {
        throw new Error(`Missing source image file: ${localPath}`);
      }
      const buffer = await fs.promises.readFile(localPath);
      const uploaded = await uploadImageFile(
        {
          buffer,
          originalname: entry.fileName,
          mimetype: 'image/jpeg',
          size: buffer.length,
        },
        { folder: `global/demo-pk/${entry.folder}` }
      );

      asset = await MediaAsset.create({
        scope: CMS_SCOPE.GLOBAL,
        hotelId: null,
        provider: uploaded.provider,
        url: uploaded.url,
        publicId: uploaded.publicId,
        folder: uploaded.folder,
        originalName: entry.fileName,
        mimeType: uploaded.mimeType,
        format: uploaded.format,
        bytes: uploaded.bytes,
        width: uploaded.width,
        height: uploaded.height,
        alt: entry.alt,
        caption: entry.caption,
        tags: ['demo-seed', entry.folder],
        uploadedBy: superAdminDoc._id,
        isActive: true,
      });
      newlyUploaded += 1;
    }

    mediaByKey[entry.key] = asset;
  }

  const imgUrl = (key) => mediaByKey[key]?.url || `/images/public/${IMAGE_CATALOG.find((i) => i.key === key)?.fileName || 'hero-grand-courtyard.jpg'}`;
  const mediaItem = (key, order = 0, isPrimary = order === 0, customAlt = null, customCaption = null) => {
    const asset = mediaByKey[key];
    return {
      mediaId: asset?._id || null,
      url: imgUrl(key),
      publicId: asset?.publicId || null,
      alt: customAlt || asset?.alt || '',
      caption: customCaption || asset?.caption || '',
      isPrimary,
      order,
    };
  };

  return { mediaByKey, imgUrl, mediaItem, newlyUploaded };
};

// ── 3. System Settings, Hotels, and Per-Hotel Configurable Policies ──────────
const seedHotelsAndSettings = async (superAdminActor, mediaHelpers) => {
  const { imgUrl, mediaItem } = mediaHelpers;

  // Initialize system settings only if absent (or update if never configured)
  const existingSystemSettings = await Settings.findOne({ scope: 'system' });
  if (!existingSystemSettings) {
    await settingsService.updateSystemSettings(
      {
        brandName: 'LuxuryStay Hospitality',
        supportEmail: 'concierge@luxurystay.pk',
        supportPhone: '+92 51 111 589 879',
        defaultCurrency: 'PKR',
        loyaltyProgramName: 'LuxuryStay Privé Pakistan',
        allowGuestSelfRegistration: true,
        autoAssignHousekeepingOnCheckout: true,
        requireSupervisorVerificationForHousekeeping: true,
        maintenanceAutoBlockRoom: true,
        defaultPricingPolicy: {
          standardTax: {
            enabled: true,
            rate: 15,
            applyToServiceCharge: false,
            applyToResortFee: false,
            applyToCityTax: false,
            applyToAdditionalServices: true,
          },
          serviceCharge: {
            enabled: true,
            rate: 8,
            appliesTo: 'roomOnly',
            taxable: false,
          },
          cancellationFee: {
            enabled: true,
            percentage: 25,
            basis: 'roomSubtotal',
            freeCancellationHours: 24,
          },
        },
      },
      superAdminActor
    );
  }

  const hotelsByCode = {};
  let hotelsCreated = 0;

  for (const hDef of HOTELS_CATALOG) {
    const mediaList = hDef.imageKeys.map((k, idx) =>
      mediaItem(k, idx, idx === 0, `${hDef.name} — view ${idx + 1}`, hDef.tagline)
    );
    const seo = {
      title: hDef.seo.title,
      description: hDef.seo.description,
      ogImage: imgUrl(hDef.imageKeys[0]),
    };

    let hotelDoc = await Hotel.findOne({
      slug: { $in: [hDef.slug, ...(hDef.legacySlugs || [])] },
    });
    if (!hotelDoc) {
      const created = await hotelsService.createHotel(
        {
          name: hDef.name,
          slug: hDef.slug,
          tagline: hDef.tagline,
          propertyType: hDef.propertyType,
          region: hDef.region,
          description: hDef.description,
          editorialStory: hDef.editorialStory,
          highlights: hDef.highlights,
          policies: hDef.policies,
          address: hDef.address,
          phone: hDef.phone,
          email: hDef.email,
          website: hDef.website,
          starRating: hDef.starRating,
          media: mediaList,
          amenities: hDef.amenities,
          isFeatured: hDef.isFeatured,
          displayOrder: hDef.displayOrder,
          seo,
          checkInTime: hDef.checkInTime,
          checkOutTime: hDef.checkOutTime,
          currency: hDef.currency,
          taxRate: hDef.settings.pricingPolicy.standardTax.rate,
          isActive: true,
        },
        superAdminActor
      );
      hotelDoc = await Hotel.findById(created.id);
      hotelsCreated += 1;
    } else {
      await hotelsService.updateHotel(
        hotelDoc._id,
        {
          name: hDef.name,
          slug: hDef.slug,
          tagline: hDef.tagline,
          propertyType: hDef.propertyType,
          region: hDef.region,
          description: hDef.description,
          editorialStory: hDef.editorialStory,
          highlights: hDef.highlights,
          policies: hDef.policies,
          address: hDef.address,
          phone: hDef.phone,
          email: hDef.email,
          website: hDef.website,
          starRating: hDef.starRating,
          media: mediaList,
          amenities: hDef.amenities,
          isFeatured: hDef.isFeatured,
          displayOrder: hDef.displayOrder,
          seo,
          checkInTime: hDef.checkInTime,
          checkOutTime: hDef.checkOutTime,
          currency: hDef.currency,
        },
        superAdminActor
      );
      hotelDoc = await Hotel.findById(hotelDoc._id);
    }

    const existingHotelSettings = await Settings.findOne({ scope: 'hotel', hotelId: hotelDoc._id });
    if (!existingHotelSettings) {
      await settingsService.updateHotelSettings(
        hotelDoc._id,
        {
          checkInTime: hDef.checkInTime,
          checkOutTime: hDef.checkOutTime,
          currency: 'PKR',
          bookingPrefix: hDef.settings.bookingPrefix,
          invoicePrefix: hDef.settings.invoicePrefix,
          loyaltyPointsPerDollar: hDef.settings.loyaltyPointsPerDollar,
          pricingPolicy: hDef.settings.pricingPolicy,
          bookingPolicy: {
            minAdvanceBookingHours: 2,
            maxAdvanceBookingDays: 365,
          },
          autoAssignHousekeepingOnCheckout: true,
          requireSupervisorVerificationForHousekeeping: true,
          maintenanceAutoBlockRoom: true,
          allowWalkInCheckIn: true,
        },
        superAdminActor
      );
    }

    hotelsByCode[hDef.code] = hotelDoc;
  }

  return { hotelsByCode, hotelsCreated };
};

// ── 4. Staff Users & Guests ──────────────────────────────────────────────────
const seedStaffAndGuests = async (superAdminDoc, hotelsByCode) => {
  const usersByEmail = { [superAdminDoc.email]: superAdminDoc };
  const staffByHotelRole = {}; // e.g., staffByHotelRole['KHI:manager'] = [User, ...]
  let usersCreated = 0;

  for (const uDef of DEMO_USERS) {
    const hotelIds = uDef.hotelCodes.map((c) => hotelsByCode[c]._id);
    const emailCandidates = [uDef.email, ...(uDef.legacyEmails || [])];
    let user = await User.findOne({ email: { $in: emailCandidates } });
    if (!user) {
      user = await User.create({
        fullName: uDef.fullName,
        email: uDef.email,
        username: uDef.username,
        passwordHash: DEMO_PASSWORD,
        role: uDef.role,
        permissionGroups: Array.isArray(uDef.permissionGroups) ? uDef.permissionGroups : [],
        hotelIds,
        phone: uDef.phone,
        isActive: true,
        createdBy: superAdminDoc._id,
      });
      usersCreated += 1;
    } else if (uDef.role !== ROLES.SUPER_ADMIN) {
      // Sync demo user role, permission groups, email, and hotelIds without disturbing passwords
      const desiredIds = hotelIds.map(String);
      const currentIds = (user.hotelIds || []).map(String);
      const desiredGroups = Array.isArray(uDef.permissionGroups) ? uDef.permissionGroups : [];
      const currentGroups = Array.isArray(user.permissionGroups) ? user.permissionGroups : [];
      let dirty = false;

      if (user.role !== uDef.role) {
        if (!user.migratedFromRole && ['manager', 'receptionist', 'housekeeping'].includes(user.role)) {
          user.migratedFromRole = user.role;
        }
        user.role = uDef.role;
        dirty = true;
      }
      if (JSON.stringify(currentGroups) !== JSON.stringify(desiredGroups)) {
        user.permissionGroups = desiredGroups;
        dirty = true;
      }
      if (user.email !== uDef.email && !(await User.exists({ email: uDef.email, _id: { $ne: user._id } }))) {
        user.email = uDef.email;
        user.username = uDef.username;
        dirty = true;
      }
      if (JSON.stringify(currentIds) !== JSON.stringify(desiredIds)) {
        user.hotelIds = hotelIds;
        dirty = true;
      }
      if (dirty) {
        await user.save();
      }
    }

    usersByEmail[uDef.email] = user;
    for (const code of uDef.hotelCodes) {
      const key = `${code}:${uDef.role}`;
      if (!staffByHotelRole[key]) staffByHotelRole[key] = [];
      staffByHotelRole[key].push(user);
      if (uDef.groupTag) {
        const tagKey = `${code}:${uDef.role}:${uDef.groupTag}`;
        if (!staffByHotelRole[tagKey]) staffByHotelRole[tagKey] = [];
        staffByHotelRole[tagKey].push(user);
      }
    }
  }

  // Safely migrate any legacy secondary housekeeping demo accounts if present from prior seeds
  await User.updateMany(
    {
      email: { $in: ['hk.karachi2@luxurystay.pk', 'hk.lahore2@luxurystay.pk', 'hk.islamabad2@luxurystay.pk'] },
      role: 'housekeeping',
    },
    {
      $set: {
        role: ROLES.STAFF,
        permissionGroups: [PERMISSION_GROUPS.HOUSEKEEPING],
        migratedFromRole: 'housekeeping',
      },
    }
  );

  const guestsByKey = {};
  let guestsCreated = 0;

  for (const gDef of DEMO_GUESTS) {
    const hotelIds = gDef.hotelCodes.map((c) => hotelsByCode[c]._id);
    let guest = await Guest.findOne({ email: gDef.email });
    if (!guest) {
      guest = await Guest.create({
        firstName: gDef.firstName,
        lastName: gDef.lastName,
        email: gDef.email,
        username: gDef.username,
        passwordHash: DEMO_PASSWORD,
        phone: gDef.phone,
        gender: gDef.gender,
        nationality: gDef.nationality,
        idType: gDef.idType,
        idNumber: gDef.idNumber,
        address: gDef.address,
        loyaltyPoints: gDef.loyaltyPoints,
        preferences: gDef.preferences,
        isActive: true,
        hotelId: hotelIds[0] || null,
        hotelIds,
        createdBy: superAdminDoc._id,
      });
      guestsCreated += 1;
    }
    guestsByKey[gDef.key] = guest;
  }

  return { usersByEmail, staffByHotelRole, guestsByKey, usersCreated, guestsCreated };
};

// ── 5. Room Types, Individual Rooms & Hotel Services ─────────────────────────
const seedInventoryAndServices = async (superAdminActor, hotelsByCode, mediaHelpers) => {
  const { imgUrl, mediaItem } = mediaHelpers;
  const roomTypesByCode = {}; // KHI -> [RoomType, ...]
  const roomsByCodeAndNum = {}; // KHI:101 -> Room
  const servicesByCodeAndCat = {}; // KHI:restaurant -> Service
  let roomTypesCreated = 0;
  let roomsCreated = 0;
  let servicesCreated = 0;

  for (const hDef of HOTELS_CATALOG) {
    const hotel = hotelsByCode[hDef.code];
    roomTypesByCode[hDef.code] = [];

    for (const rtDef of hDef.roomTypes) {
      const mediaList = rtDef.imageKeys.map((k, idx) =>
        mediaItem(k, idx, idx === 0, `${rtDef.name} — ${hDef.name}`, rtDef.tagline)
      );
      const seo = {
        title: `${rtDef.name} at ${hDef.name} | LuxuryStay`,
        description: rtDef.description,
        ogImage: imgUrl(rtDef.imageKeys[0]),
      };

      let rtDoc = await RoomType.findOne({ hotelId: hotel._id, name: rtDef.name });
      if (!rtDoc) {
        const created = await roomTypesService.createRoomType(
          {
            name: rtDef.name,
            category: rtDef.category,
            tagline: rtDef.tagline,
            description: rtDef.description,
            maxOccupancy: rtDef.maxOccupancy,
            basePrice: rtDef.basePrice,
            size: rtDef.size,
            bedConfiguration: rtDef.bedConfiguration,
            view: rtDef.view,
            floorRange: rtDef.floorRange,
            amenities: rtDef.amenities,
            media: mediaList,
            isFeatured: rtDef.isFeatured,
            displayOrder: rtDef.displayOrder,
            seo,
            isActive: true,
          },
          hotel._id
        );
        rtDoc = await RoomType.findById(created.id);
        roomTypesCreated += 1;
      } else {
        await roomTypesService.updateRoomType(
          rtDoc._id,
          {
            category: rtDef.category,
            tagline: rtDef.tagline,
            description: rtDef.description,
            maxOccupancy: rtDef.maxOccupancy,
            basePrice: rtDef.basePrice,
            size: rtDef.size,
            bedConfiguration: rtDef.bedConfiguration,
            view: rtDef.view,
            floorRange: rtDef.floorRange,
            amenities: rtDef.amenities,
            media: mediaList,
            isFeatured: rtDef.isFeatured,
            displayOrder: rtDef.displayOrder,
            seo,
          },
          superAdminActor
        );
        rtDoc = await RoomType.findById(rtDoc._id);
      }
      roomTypesByCode[hDef.code].push(rtDoc);
    }

    for (const rDef of hDef.rooms) {
      const rtDoc = roomTypesByCode[hDef.code][rDef.rtIdx];
      let roomDoc = await Room.findOne({ hotelId: hotel._id, roomNumber: rDef.roomNumber });
      if (!roomDoc) {
        const created = await roomsService.createRoom(
          {
            roomTypeId: rtDoc._id,
            roomNumber: rDef.roomNumber,
            floor: rDef.floor,
            status: 'available',
            housekeepingStatus: HOUSEKEEPING_STATUS.CLEAN,
            isActive: true,
          },
          hotel._id
        );
        roomDoc = await Room.findById(created.id);
        roomsCreated += 1;
      }
      roomsByCodeAndNum[`${hDef.code}:${rDef.roomNumber}`] = roomDoc;
    }

    for (let sIdx = 0; sIdx < hDef.services.length; sIdx += 1) {
      const sDef = hDef.services[sIdx];
      const normalizedName = sDef.name.trim().toLowerCase();
      let svcDoc = await Service.findOne({ hotelId: hotel._id, normalizedName });
      const svcMedia = mediaItem(sDef.imageKey, 0, true, sDef.name, sDef.subtitle);
      if (!svcDoc) {
        const created = await servicesService.createService(
          {
            hotelId: String(hotel._id),
            name: sDef.name,
            subtitle: sDef.subtitle,
            description: sDef.subtitle,
            location: sDef.location,
            category: sDef.category,
            price: sDef.price,
            unit: sDef.unit,
            media: svcMedia,
            image: svcMedia.url,
            showOnPublicWebsite: true,
            displayOrder: sIdx + 1,
            isAvailable: true,
            requiresActiveStay: sDef.requiresActiveStay !== undefined ? sDef.requiresActiveStay : true,
            eligibleForServiceCharge: true,
            isTaxable: true,
            availabilityHours: sDef.availabilityHours,
          },
          superAdminActor,
          hotel._id
        );
        svcDoc = await Service.findById(created.id);
        servicesCreated += 1;
      } else {
        await servicesService.updateService(
          svcDoc._id,
          {
            subtitle: sDef.subtitle,
            description: sDef.subtitle,
            location: sDef.location,
            price: sDef.price,
            unit: sDef.unit,
            media: svcMedia,
            showOnPublicWebsite: true,
            displayOrder: sIdx + 1,
            availabilityHours: sDef.availabilityHours,
          },
          superAdminActor
        );
        svcDoc = await Service.findById(svcDoc._id);
      }
      servicesByCodeAndCat[`${hDef.code}:${sDef.category}`] = svcDoc;
    }
  }

  return {
    roomTypesByCode,
    roomsByCodeAndNum,
    servicesByCodeAndCat,
    roomTypesCreated,
    roomsCreated,
    servicesCreated,
  };
};

// ── 6. Global & Hotel-Specific CMS Content (Published) ───────────────────────
const seedCmsContent = async (superAdminDoc, hotelsByCode, mediaHelpers) => {
  const { imgUrl, mediaItem } = mediaHelpers;
  const now = new Date();

  // Global Site Config (preserve existing amenityCatalog)
  const defaultGlobal = buildDefaultGlobalSiteConfig();
  const pakistanGlobal = buildPakistanGlobalSiteConfig(imgUrl);
  const fullGlobalData = {
    ...defaultGlobal,
    ...pakistanGlobal,
    amenityCatalog: defaultGlobal.amenityCatalog,
  };

  let globalCfg = await CmsSiteConfig.findOne({ scope: CMS_SCOPE.GLOBAL });
  if (!globalCfg) {
    globalCfg = await CmsSiteConfig.create({
      scope: CMS_SCOPE.GLOBAL,
      hotelId: null,
      status: CMS_STATUS.PUBLISHED,
      hasUnpublishedChanges: false,
      draftData: fullGlobalData,
      publishedData: fullGlobalData,
      publishedAt: now,
      publishedBy: superAdminDoc._id,
      updatedBy: superAdminDoc._id,
    });
  } else {
    globalCfg.draftData = fullGlobalData;
    globalCfg.publishedData = JSON.parse(JSON.stringify(fullGlobalData));
    globalCfg.status = CMS_STATUS.PUBLISHED;
    globalCfg.hasUnpublishedChanges = false;
    globalCfg.publishedAt = now;
    globalCfg.publishedBy = superAdminDoc._id;
    globalCfg.updatedBy = superAdminDoc._id;
    await globalCfg.save();
  }

  // Global Content Items
  let cmsItemsUpserted = 0;
  const globalItems = buildPakistanGlobalContentItems(imgUrl);
  for (const item of globalItems) {
    await CmsContentItem.findOneAndUpdate(
      { scope: CMS_SCOPE.GLOBAL, hotelId: null, type: item.type, slug: item.slug },
      {
        $set: {
          ...item,
          publishedAt: now,
          updatedBy: superAdminDoc._id,
          publishedBy: superAdminDoc._id,
        },
        $setOnInsert: { createdBy: superAdminDoc._id },
      },
      { upsert: true, returnDocument: 'after' }
    );
    cmsItemsUpserted += 1;
  }

  // Hotel-scoped CMS Config + Content Items for each of the 7 Pakistani hotels
  for (const hDef of HOTELS_CATALOG) {
    const hotel = hotelsByCode[hDef.code];
    const baseHotelCfg = buildDefaultHotelSiteConfig();
    const hotelCfgData = {
      ...baseHotelCfg,
      seo: {
        title: hDef.seo.title,
        description: hDef.seo.description,
        ogImage: imgUrl(hDef.imageKeys[0]),
      },
      heroBanner: {
        showCustomBanner: true,
        eyebrow: hDef.region,
        headline: hDef.name,
        subtitle: hDef.tagline,
        image: imgUrl(hDef.imageKeys[0]),
        imageAlt: `${hDef.name} — ${hDef.address.city}`,
      },
      sidebar: {
        eyebrow: 'Direct PKR Booking',
        title: `Reserve at ${hDef.address.city}`,
        description: `Live PKR availability with transparent ${hDef.address.state} tax & fee breakdown.`,
        infoCardTitle: 'Check-in & Hotel Policies',
      },
    };

    await CmsSiteConfig.findOneAndUpdate(
      { scope: CMS_SCOPE.HOTEL, hotelId: hotel._id },
      {
        $set: {
          scope: CMS_SCOPE.HOTEL,
          hotelId: hotel._id,
          status: CMS_STATUS.PUBLISHED,
          hasUnpublishedChanges: false,
          draftData: hotelCfgData,
          publishedData: JSON.parse(JSON.stringify(hotelCfgData)),
          publishedAt: now,
          publishedBy: superAdminDoc._id,
          updatedBy: superAdminDoc._id,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const hotelItems = [
      {
        type: CMS_CONTENT_TYPE.FACILITY,
        slug: `${hDef.slug}-signature-dining`,
        eyebrow: 'On-Site Dining',
        title: hDef.services[0].name,
        subtitle: hDef.services[0].location,
        description: hDef.services[0].subtitle,
        primaryImage: mediaItem(hDef.imageKeys[2] || 'fine_dining', 0, true),
        metadata: { hours: hDef.services[0].availabilityHours, location: hDef.services[0].location },
        displayOrder: 0,
      },
      {
        type: CMS_CONTENT_TYPE.EXPERIENCE,
        slug: `${hDef.slug}-local-experience`,
        eyebrow: hDef.address.city,
        title: hDef.services[5].name,
        subtitle: `${hDef.address.city}, ${hDef.address.state}`,
        description: hDef.services[5].subtitle,
        primaryImage: mediaItem(hDef.imageKeys[1] || hDef.imageKeys[0], 0, true),
        metadata: { hours: hDef.services[5].availabilityHours, location: hDef.services[5].location },
        displayOrder: 0,
      },
      {
        type: CMS_CONTENT_TYPE.OFFER,
        slug: `${hDef.slug}-direct-stay-offer`,
        eyebrow: 'Direct Booking Benefit',
        title: `Early Arrival & Breakfast Privilege — ${hDef.address.city}`,
        subtitle: 'Complimentary morning breakfast & flexible check-in when available',
        description: `Book directly at ${hDef.name} for instant PKR confirmation, transparent tax breakdown, and priority room allocation.`,
        primaryImage: mediaItem(hDef.imageKeys[0], 0, true),
        metadata: { code: `${hDef.code}DIRECT`, badgeLabel: 'Direct Rate · PKR', ctaLabel: 'Reserve Offer' },
        displayOrder: 0,
      },
      {
        type: CMS_CONTENT_TYPE.BANNER,
        slug: `${hDef.slug}-welcome-banner`,
        eyebrow: 'Property Announcement',
        title: `Airport & Regional Transfers Available in ${hDef.address.city}`,
        subtitle: '24-hour concierge coordination',
        description: `Arrange chauffeur pickup (${hDef.services[4].name}) directly through our front desk after confirming your booking.`,
        primaryImage: mediaItem(hDef.imageKeys[0], 0, true),
        metadata: { badgeText: 'Concierge Service', ctaLabel: 'Book Your Stay' },
        displayOrder: 0,
      },
    ];

    for (const item of hotelItems) {
      await CmsContentItem.findOneAndUpdate(
        { scope: CMS_SCOPE.HOTEL, hotelId: hotel._id, type: item.type, slug: item.slug },
        {
          $set: {
            scope: CMS_SCOPE.HOTEL,
            hotelId: hotel._id,
            ...item,
            status: CMS_STATUS.PUBLISHED,
            isVisible: true,
            isFeatured: true,
            publishedAt: now,
            updatedBy: superAdminDoc._id,
            publishedBy: superAdminDoc._id,
          },
          $setOnInsert: { createdBy: superAdminDoc._id },
        },
        { upsert: true, returnDocument: 'after' }
      );
      cmsItemsUpserted += 1;
    }
  }

  return { cmsItemsUpserted };
};

// ── 7. Historical & Live Bookings, Check-Ins, Invoices, Payments & Refunds ───
const createHistoricalCheckedOutStay = async ({
  bookingNumber,
  invoiceNumber,
  paymentRef,
  refundRef = null,
  hkTaskNumber,
  srNumber = null,
  hotel,
  guest,
  room,
  roomType,
  staffHotelAdmin = null,
  staffManager,
  staffReception,
  staffHousekeeping,
  checkInOffsetDays,
  checkOutOffsetDays,
  adults,
  children = 0,
  discountAmount = 0,
  discountReason = null,
  paymentMethod = PAYMENT_METHOD.CARD,
  service = null,
  serviceQty = 1,
  partialRefundAmount = 0,
  partialRefundReason = null,
  feedbackData = null,
  source = BOOKING_SOURCE.ONLINE,
}) => {
  const existing = await Booking.findOne({ bookingNumber });
  if (existing) return { created: false, booking: existing };

  const checkInDate = utcDayOffset(checkInOffsetDays, 0);
  const checkOutDate = utcDayOffset(checkOutOffsetDays, 0);
  const checkInTime = utcDayOffset(checkInOffsetDays, 14);
  const checkOutTime = utcDayOffset(checkOutOffsetDays, 11);
  const totalNights = Math.round((checkOutDate.getTime() - checkInDate.getTime()) / MS_PER_DAY);

  const policyConfig = await getHotelPolicyConfig(hotel._id, hotel);
  const pricing = bookingsService.calculateBookingPricing({
    policy: policyConfig.pricingPolicy,
    currency: 'PKR',
    ratePerNight: roomType.basePrice,
    totalNights,
    adults,
    children,
    discountAmount,
    amountPaid: 0,
    snapshotSource: 'booking_creation',
    capturedAt: checkInDate,
  });

  const booking = await Booking.create({
    bookingNumber,
    hotelId: hotel._id,
    guestId: guest._id,
    roomId: room._id,
    roomTypeId: roomType._id,
    checkInDate,
    checkOutDate,
    adults,
    children,
    status: BOOKING_STATUS.CHECKED_OUT,
    source,
    ...pricing,
    discountReason,
    specialRequests: 'Historical verified stay (Pakistan demo data)',
    createdBy: staffReception._id,
    confirmedBy: staffReception._id,
    confirmedAt: checkInDate,
    createdAt: checkInDate,
    updatedAt: checkOutDate,
  });

  await Guest.updateOne({ _id: guest._id }, { $addToSet: { hotelIds: hotel._id } });

  const checkIn = await CheckIn.create({
    hotelId: hotel._id,
    bookingId: booking._id,
    guestId: guest._id,
    roomId: room._id,
    checkInTime,
    checkOutTime,
    isWalkIn: source === BOOKING_SOURCE.WALK_IN,
    keyCardNumber: `KC-${hotel.name.slice(11, 14).toUpperCase()}-${room.roomNumber}`,
    idVerified: true,
    idType: guest.idType || 'nationalId',
    idNumber: guest.idNumber || '42101-0000000-1',
    notes: 'Checked in smoothly; keys returned at check-out.',
    checkedInBy: staffReception._id,
    checkedOutBy: staffReception._id,
    createdAt: checkInTime,
    updatedAt: checkOutTime,
  });

  const lineItems = [
    {
      description: `${roomType.name} (${totalNights} night${totalNights === 1 ? '' : 's'} @ PKR ${Number(roomType.basePrice).toFixed(2)})`,
      quantity: totalNights,
      unitPrice: roomType.basePrice,
      total: pricing.subtotal,
      category: INVOICE_LINE_CATEGORY.ROOM,
      serviceDate: checkInDate,
      addedBy: staffReception._id,
      addedByName: staffReception.fullName,
      eligibleForServiceCharge: true,
      isTaxable: true,
    },
  ];

  let srDoc = null;
  if (service && srNumber) {
    const unitPrice = roundCurrency(service.price);
    const totalPrice = roundCurrency(unitPrice * serviceQty);
    srDoc = await ServiceRequest.create({
      requestNumber: srNumber,
      hotelId: hotel._id,
      guestId: guest._id,
      bookingId: booking._id,
      roomId: room._id,
      serviceId: service._id,
      serviceSnapshot: {
        name: service.name,
        category: service.category,
        unit: service.unit,
        unitPrice,
        eligibleForServiceCharge: service.eligibleForServiceCharge !== false,
        isTaxable: service.isTaxable !== false,
      },
      quantity: serviceQty,
      unitPrice,
      totalPrice,
      currency: 'PKR',
      isComplimentary: false,
      discountAmount: 0,
      chargeableAmount: totalPrice,
      status: SERVICE_REQUEST_STATUS.COMPLETED,
      requestedAt: utcDayOffset(checkInOffsetDays + 1, 16),
      assignedTo: staffReception._id,
      assignedBy: staffManager._id,
      assignedAt: utcDayOffset(checkInOffsetDays + 1, 16),
      handledBy: staffReception._id,
      completedAt: utcDayOffset(checkInOffsetDays + 1, 17),
      completedBy: staffReception._id,
      notes: 'Requested during stay',
      completionNotes: 'Delivered to guest satisfaction and posted to folio.',
      postedToInvoice: true,
      postedAt: utcDayOffset(checkInOffsetDays + 1, 17),
      postedBy: staffReception._id,
      history: [
        {
          action: 'serviceRequest.created',
          status: SERVICE_REQUEST_STATUS.PENDING,
          note: 'Submitted during stay',
          changedBy: guest._id,
          changedByName: `${guest.firstName} ${guest.lastName}`,
          changedByRole: ROLES.GUEST,
          timestamp: utcDayOffset(checkInOffsetDays + 1, 16),
        },
        {
          action: 'serviceRequest.completed',
          status: SERVICE_REQUEST_STATUS.COMPLETED,
          note: 'Completed and posted to folio',
          changedBy: staffReception._id,
          changedByName: staffReception.fullName,
          changedByRole: staffReception.role,
          timestamp: utcDayOffset(checkInOffsetDays + 1, 17),
        },
      ],
    });

    const invCat =
      service.category === 'laundry'
        ? INVOICE_LINE_CATEGORY.LAUNDRY
        : service.category === 'restaurant' || service.category === 'dining'
        ? INVOICE_LINE_CATEGORY.RESTAURANT
        : service.category === 'roomService'
        ? INVOICE_LINE_CATEGORY.FOOD
        : INVOICE_LINE_CATEGORY.SERVICE;

    lineItems.push({
      description: `${service.name} (${service.unit})`,
      quantity: serviceQty,
      unitPrice,
      total: totalPrice,
      category: invCat,
      serviceDate: utcDayOffset(checkInOffsetDays + 1, 17),
      addedBy: staffReception._id,
      addedByName: staffReception.fullName,
      serviceRequestId: srDoc._id,
      eligibleForServiceCharge: service.eligibleForServiceCharge !== false,
      isTaxable: service.isTaxable !== false,
      notes: `Request ${srNumber}`,
    });
  }

  const invoiceDoc = new Invoice({
    invoiceNumber,
    hotelId: hotel._id,
    bookingId: booking._id,
    guestId: guest._id,
    hotelSnapshot: {
      name: hotel.name,
      slug: hotel.slug,
      address: hotel.address,
      phone: hotel.phone,
      email: hotel.email,
      currency: 'PKR',
      taxRate: pricing.taxRate,
    },
    guestSnapshot: {
      firstName: guest.firstName,
      lastName: guest.lastName,
      fullName: `${guest.firstName} ${guest.lastName}`.trim(),
      email: guest.email,
      phone: guest.phone,
      address: guest.address,
      idType: guest.idType,
      idNumber: guest.idNumber,
    },
    bookingSnapshot: {
      bookingNumber: booking.bookingNumber,
      roomId: room._id,
      roomNumber: room.roomNumber,
      roomTypeName: roomType.name,
      checkInDate,
      checkOutDate,
      totalNights,
      adults,
      children,
      ratePerNight: roomType.basePrice,
      source,
    },
    pricingSnapshot: pricing.pricingSnapshot,
    currency: 'PKR',
    taxRate: pricing.taxRate,
    lineItems,
    subtotal: pricing.subtotal,
    serviceChargeAmount: pricing.serviceChargeAmount,
    resortFeeAmount: pricing.resortFeeAmount,
    cityTaxAmount: pricing.cityTaxAmount,
    feesTotal: pricing.feesTotal,
    taxAmount: pricing.taxAmount,
    discountAmount,
    discountReason,
    totalAmount: pricing.totalAmount,
    amountPaid: 0,
    balanceDue: pricing.totalAmount,
    status: INVOICE_STATUS.ISSUED,
    issuedAt: checkOutTime,
    dueDate: checkOutDate,
    generatedBy: staffReception._id,
    createdAt: checkOutTime,
    updatedAt: checkOutTime,
  });

  invoicesService.recalculateInvoiceTotals(invoiceDoc, { syncIssuedStatus: true });

  // Pay full invoice amount (or if partial refund follows, pay total + refund delta cleanly via discount/refund)
  const grossPaymentAmount = invoiceDoc.totalAmount;
  const paymentDoc = await Payment.create({
    hotelId: hotel._id,
    bookingId: booking._id,
    invoiceId: invoiceDoc._id,
    guestId: guest._id,
    amount: grossPaymentAmount,
    currency: 'PKR',
    method: paymentMethod,
    status: PAYMENT_STATUS.COMPLETED,
    referenceNumber: paymentRef,
    transactionId: `TXN-${paymentRef}`,
    notes: 'Full folio settlement at departure.',
    paidAt: checkOutTime,
    processedBy: staffReception._id,
    createdAt: checkOutTime,
    updatedAt: checkOutTime,
  });

  invoiceDoc.amountPaid = grossPaymentAmount;
  invoicesService.recalculateInvoiceTotals(invoiceDoc, { syncIssuedStatus: true });
  await invoiceDoc.save();

  // Optional partial refund (with matching invoice discount adjustment or remaining balance? Better: if partial refund is processed after check-out, let's apply a post-stay goodwill discount equal to the refund OR process refund leaving invoice partiallyPaid/paid consistently via paymentsService.processRefund!)
  if (partialRefundAmount > 0 && refundRef) {
    // Apply a post-stay goodwill discount on invoice first so refund leaves invoice PAID cleanly (netPaid == totalAmount)
    const adminActor = toActor(staffHotelAdmin || staffManager);
    const maxDisc = roundCurrency(Math.min(partialRefundAmount, invoiceDoc.totalAmount));
    await invoicesService.applyDiscount(
      invoiceDoc._id,
      {
        discountAmount: roundCurrency((invoiceDoc.discountAmount || 0) + maxDisc),
        reason: partialRefundReason || 'Post-stay goodwill adjustment',
      },
      adminActor
    );
    const refOutcome = await paymentsService.processRefund(
      paymentDoc._id,
      { amount: maxDisc, reason: partialRefundReason || 'Goodwill partial refund' },
      adminActor
    );
    await Payment.updateOne(
      { _id: paymentDoc._id },
      { $set: { refundedAt: checkOutTime, 'refundHistory.0.referenceNumber': refundRef, 'refundHistory.0.refundedAt': checkOutTime } }
    );
    void refOutcome;
  }

  // Reload latest invoice and sync booking totals
  const latestInv = await Invoice.findById(invoiceDoc._id);
  booking.subtotal = latestInv.subtotal;
  booking.serviceChargeAmount = latestInv.serviceChargeAmount;
  booking.resortFeeAmount = latestInv.resortFeeAmount;
  booking.cityTaxAmount = latestInv.cityTaxAmount;
  booking.feesTotal = latestInv.feesTotal;
  booking.taxAmount = latestInv.taxAmount;
  booking.discountAmount = latestInv.discountAmount;
  booking.totalAmount = latestInv.totalAmount;
  booking.amountPaid = latestInv.amountPaid;
  booking.depositAmount = latestInv.amountPaid;
  booking.balanceDue = latestInv.balanceDue;
  booking.refundableCredit = latestInv.refundableCredit || 0;
  await booking.save();

  if (srDoc) {
    srDoc.invoiceId = latestInv._id;
    await srDoc.save();
  }

  // Verified checkout housekeeping record for this historical departure
  if (!(await HousekeepingTask.exists({ taskNumber: hkTaskNumber }))) {
    await HousekeepingTask.create({
      taskNumber: hkTaskNumber,
      hotelId: hotel._id,
      roomId: room._id,
      bookingId: booking._id,
      checkInId: checkIn._id,
      assignedTo: staffHousekeeping._id,
      assignedBy: staffManager._id,
      assignedAt: checkOutTime,
      createdBy: staffReception._id,
      taskType: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
      priority: HOUSEKEEPING_PRIORITY.HIGH,
      status: HOUSEKEEPING_TASK_STATUS.VERIFIED,
      scheduledDate: checkOutDate,
      startedAt: utcDayOffset(checkOutOffsetDays, 12),
      completedAt: utcDayOffset(checkOutOffsetDays, 13),
      completedBy: staffHousekeeping._id,
      verifiedAt: utcDayOffset(checkOutOffsetDays, 13),
      verifiedBy: staffManager._id,
      checklistItems: [
        { item: 'Strip & replace bed linens', isDone: true },
        { item: 'Sanitize bathroom & restock toiletries', isDone: true },
        { item: 'Vacuum floor & wipe terrace glass', isDone: true },
      ],
      notes: `Checkout cleaning for ${bookingNumber}`,
      supervisorNotes: 'Room inspected and cleared for next guest arrival.',
      history: [
        {
          action: 'task.verified',
          status: HOUSEKEEPING_TASK_STATUS.VERIFIED,
          note: 'Verified clean after guest departure.',
          changedBy: staffManager._id,
          changedByName: staffManager.fullName,
          changedByRole: staffManager.role,
          timestamp: utcDayOffset(checkOutOffsetDays, 13),
        },
      ],
    });
  }

  // Submit verified guest feedback using feedbackService
  if (feedbackData && !(await Feedback.exists({ bookingId: booking._id }))) {
    const fb = await feedbackService.submitFeedback(
      {
        bookingId: String(booking._id),
        overallRating: feedbackData.overallRating,
        ratings: feedbackData.ratings,
        title: feedbackData.title,
        comment: feedbackData.comment,
        isPublic: feedbackData.isPublic !== undefined ? feedbackData.isPublic : true,
      },
      toGuestActor(guest)
    );
    const feedbackModerator = toActor(staffHotelAdmin || staffManager);
    if (feedbackData.managementReply) {
      await feedbackService.respondToFeedback(
        fb.id,
        { managementReply: feedbackData.managementReply },
        feedbackModerator
      );
    }
    if (feedbackData.isFeatured || feedbackData.moderationStatus) {
      await feedbackService.moderateFeedback(
        fb.id,
        {
          isFeatured: Boolean(feedbackData.isFeatured),
          moderationStatus: feedbackData.moderationStatus || 'published',
          moderationNote: feedbackData.moderationNote || null,
        },
        feedbackModerator
      );
    }
  }

  return { created: true, booking, invoice: latestInv, payment: paymentDoc };
};

// ── Helper to rename deterministic numbers after service-driven creation ─────
const stampBookingNumber = async (bookingId, bookingNumber) => {
  await Booking.updateOne({ _id: bookingId }, { $set: { bookingNumber } });
  await Invoice.updateMany({ bookingId }, { $set: { 'bookingSnapshot.bookingNumber': bookingNumber } });
};

const stampInvoiceNumber = async (invoiceId, invoiceNumber) => {
  await Invoice.updateOne({ _id: invoiceId }, { $set: { invoiceNumber } });
};

const stampPaymentRef = async (paymentId, referenceNumber) => {
  await Payment.updateOne(
    { _id: paymentId },
    { $set: { referenceNumber, transactionId: `TXN-${referenceNumber}` } }
  );
};

// ── 8. Seed All Interconnected Scenarios ─────────────────────────────────────
const seedOperationalScenarios = async ({
  superAdminActor,
  hotelsByCode,
  staffByHotelRole,
  guestsByKey,
  roomTypesByCode,
  roomsByCodeAndNum,
  servicesByCodeAndCat,
}) => {
  const stats = {
    bookingsCreated: 0,
    invoicesCreated: 0,
    paymentsCreated: 0,
    refundsCreated: 0,
    serviceRequestsCreated: 0,
    housekeepingCreated: 0,
    maintenanceCreated: 0,
    feedbackCreated: 0,
    notificationsCreated: 0,
    auditLogsCreated: 0,
  };

  const admDoc = (code) => staffByHotelRole[`${code}:hotelAdmin`][0];
  const adm = (code) => toActor(admDoc(code));
  const mgrDoc = (code) => staffByHotelRole[`${code}:staff:operations`][0];
  const mgr = (code) => toActor(mgrDoc(code));
  const recDoc = (code) => staffByHotelRole[`${code}:staff:frontDesk`][0];
  const rec = (code) => toActor(recDoc(code));
  const hkDoc = (code, idx = 0) =>
    staffByHotelRole[`${code}:staff:housekeeping`][idx] || staffByHotelRole[`${code}:staff:housekeeping`][0];
  const hkActor = (code, idx = 0) => toActor(hkDoc(code, idx));
  const room = (code, num) => roomsByCodeAndNum[`${code}:${num}`];
  const rt = (code, idx) => roomTypesByCode[code][idx];
  const svc = (code, cat) => servicesByCodeAndCat[`${code}:${cat}`];

  // ── A. Historical Checked-Out Stays (1 per hotel = 7 stays across last 25 days) ──
  const historicalSpecs = [
    {
      code: 'KHI',
      bookingNumber: 'BK-DEMO-KHI-001',
      invoiceNumber: 'INV-DEMO-KHI-001',
      paymentRef: 'PAY-DEMO-KHI-001',
      hkTaskNumber: 'HK-DEMO-KHI-001',
      srNumber: 'SR-DEMO-KHI-001',
      guestKey: 'ayesha',
      roomNum: '101',
      rtIdx: 0,
      inDays: -12,
      outDays: -9,
      adults: 2,
      children: 0,
      paymentMethod: PAYMENT_METHOD.CARD,
      svcCat: 'transport',
      feedback: {
        overallRating: 5,
        ratings: { cleanliness: 5, service: 5, comfort: 5, location: 5, valueForMoney: 4 },
        title: 'Seamless airport pickup and peaceful Clifton courtyard',
        comment: 'Booked online for a three-night work trip in Karachi. Chauffeur pickup from KHI was punctual and the courtyard room was spotless.',
        managementReply: 'Thank you Ayesha! We look forward to welcoming you back to Clifton Seafront soon.',
        isFeatured: true,
      },
    },
    {
      code: 'LHE',
      bookingNumber: 'BK-DEMO-LHE-001',
      invoiceNumber: 'INV-DEMO-LHE-001',
      paymentRef: 'PAY-DEMO-LHE-001',
      hkTaskNumber: 'HK-DEMO-LHE-001',
      srNumber: 'SR-DEMO-LHE-001',
      guestKey: 'hina',
      roomNum: '201',
      rtIdx: 1,
      inDays: -18,
      outDays: -14,
      adults: 2,
      children: 0,
      paymentMethod: PAYMENT_METHOD.ONLINE,
      svcCat: 'dining',
      feedback: {
        overallRating: 5,
        ratings: { cleanliness: 5, service: 5, comfort: 5, location: 5, valueForMoney: 5 },
        title: 'Best courtyard dining on Mall Road',
        comment: 'The Shahi Haveli dinner in the fountain courtyard was extraordinary. Staff took wonderful care of every detail.',
        managementReply: 'Warmest thanks Hina! Our culinary team will be delighted to hear your kind words.',
        isFeatured: true,
      },
    },
    {
      code: 'ISB',
      bookingNumber: 'BK-DEMO-ISB-001',
      invoiceNumber: 'INV-DEMO-ISB-001',
      paymentRef: 'PAY-DEMO-ISB-001',
      refundRef: 'REF-DEMO-ISB-001',
      hkTaskNumber: 'HK-DEMO-ISB-001',
      srNumber: 'SR-DEMO-ISB-001',
      guestKey: 'taha',
      roomNum: '401',
      rtIdx: 3,
      inDays: -8,
      outDays: -5,
      adults: 2,
      children: 0,
      discountAmount: 15000,
      discountReason: 'Corporate executive tier adjustment',
      paymentMethod: PAYMENT_METHOD.BANK_TRANSFER,
      svcCat: 'spa',
      partialRefundAmount: 10000,
      partialRefundReason: 'Post-stay goodwill adjustment for late spa room prep',
      feedback: {
        overallRating: 5,
        ratings: { cleanliness: 5, service: 5, comfort: 5, location: 5, valueForMoney: 5 },
        title: 'Quiet diplomatic privacy with Margalla views',
        comment: 'The Kohsar Penthouse was immaculate and the staff handled our goodwill spa credit transparently.',
        managementReply: 'Thank you Mr. Ispahani! Your comfort is always our priority in Islamabad.',
        isFeatured: true,
      },
    },
    {
      code: 'MRE',
      bookingNumber: 'BK-DEMO-MRE-001',
      invoiceNumber: 'INV-DEMO-MRE-001',
      paymentRef: 'PAY-DEMO-MRE-001',
      hkTaskNumber: 'HK-DEMO-MRE-001',
      srNumber: 'SR-DEMO-MRE-001',
      guestKey: 'bilal',
      roomNum: '201',
      rtIdx: 1,
      inDays: -22,
      outDays: -19,
      adults: 2,
      children: 2,
      paymentMethod: PAYMENT_METHOD.CARD,
      svcCat: 'dining',
      feedback: {
        overallRating: 4,
        ratings: { cleanliness: 5, service: 4, comfort: 5, location: 5, valueForMoney: 4 },
        title: 'Cozy Kashmir Point weekend with bonfire chai',
        comment: 'The kids loved the evening bonfire BBQ and Kashmiri chai. Warm wood fireplace kept the room snug despite mountain mist.',
        managementReply: 'We are thrilled your family enjoyed Kashmir Point, Bilal! See you next winter.',
      },
    },
    {
      code: 'HNZ',
      bookingNumber: 'BK-DEMO-HNZ-001',
      invoiceNumber: 'INV-DEMO-HNZ-001',
      paymentRef: 'PAY-DEMO-HNZ-001',
      hkTaskNumber: 'HK-DEMO-HNZ-001',
      srNumber: 'SR-DEMO-HNZ-001',
      guestKey: 'amna',
      roomNum: '301',
      rtIdx: 2,
      inDays: -15,
      outDays: -10,
      adults: 2,
      children: 0,
      paymentMethod: PAYMENT_METHOD.ONLINE,
      svcCat: 'activity',
      feedback: {
        overallRating: 5,
        ratings: { cleanliness: 5, service: 5, comfort: 5, location: 5, valueForMoney: 5 },
        title: 'Unmatched views of Rakaposhi and Attabad excursion',
        comment: 'Waking up to Rakaposhi outside our Baltit Suite terrace and touring Passu Cones with the hotel guide made this trip unforgettable.',
        managementReply: 'Julley Amna! Thank you for sharing your Karakoram journey with us.',
        isFeatured: true,
      },
    },
    {
      code: 'SKD',
      bookingNumber: 'BK-DEMO-SKD-001',
      invoiceNumber: 'INV-DEMO-SKD-001',
      paymentRef: 'PAY-DEMO-SKD-001',
      hkTaskNumber: 'HK-DEMO-SKD-001',
      srNumber: 'SR-DEMO-SKD-001',
      guestKey: 'faisal',
      roomNum: '201',
      rtIdx: 1,
      inDays: -25,
      outDays: -21,
      adults: 2,
      children: 0,
      paymentMethod: PAYMENT_METHOD.CARD,
      svcCat: 'restaurant',
      feedback: {
        overallRating: 4,
        ratings: { cleanliness: 4, service: 5, comfort: 4, location: 5, valueForMoney: 4 },
        title: 'Restful lakeside base after Deosai drive',
        comment: 'Fresh Indus trout dinner and warm heated floors after a full day out on Deosai Plains.',
        managementReply: 'Thank you Faisal! Glad our Kachura lakeside retreat gave you a warm welcome.',
      },
    },
    {
      code: 'PEW',
      bookingNumber: 'BK-DEMO-PEW-001',
      invoiceNumber: 'INV-DEMO-PEW-001',
      paymentRef: 'PAY-DEMO-PEW-001',
      hkTaskNumber: 'HK-DEMO-PEW-001',
      srNumber: 'SR-DEMO-PEW-001',
      guestKey: 'saad',
      roomNum: '201',
      rtIdx: 1,
      inDays: -6,
      outDays: -3,
      adults: 2,
      children: 0,
      paymentMethod: PAYMENT_METHOD.CASH,
      svcCat: 'dining',
      feedback: {
        overallRating: 3,
        ratings: { cleanliness: 4, service: 3, comfort: 4, location: 5, valueForMoney: 3 },
        title: 'Lovely courtyard and food, minor Wi-Fi delay on floor 2',
        comment: 'The dum pukht dinner and qahwa lounge were authentic and delicious. Wi-Fi signal in Room 201 dropped briefly on evening two.',
        managementReply: 'Thank you Saad — our IT team upgraded the Floor 2 access point right after your feedback.',
        moderationStatus: 'flagged',
        moderationNote: 'Follow-up scheduled with IT engineering to verify Floor 2 signal strength.',
      },
    },
  ];

  for (const spec of historicalSpecs) {
    const res = await createHistoricalCheckedOutStay({
      bookingNumber: spec.bookingNumber,
      invoiceNumber: spec.invoiceNumber,
      paymentRef: spec.paymentRef,
      refundRef: spec.refundRef || null,
      hkTaskNumber: spec.hkTaskNumber,
      srNumber: spec.srNumber,
      hotel: hotelsByCode[spec.code],
      guest: guestsByKey[spec.guestKey],
      room: room(spec.code, spec.roomNum),
      roomType: rt(spec.code, spec.rtIdx),
      staffHotelAdmin: admDoc(spec.code),
      staffManager: mgrDoc(spec.code),
      staffReception: recDoc(spec.code),
      staffHousekeeping: hkDoc(spec.code, 0),
      checkInOffsetDays: spec.inDays,
      checkOutOffsetDays: spec.outDays,
      adults: spec.adults,
      children: spec.children,
      discountAmount: spec.discountAmount || 0,
      discountReason: spec.discountReason || null,
      paymentMethod: spec.paymentMethod,
      service: svc(spec.code, spec.svcCat),
      partialRefundAmount: spec.partialRefundAmount || 0,
      partialRefundReason: spec.partialRefundReason || null,
      feedbackData: spec.feedback,
    });
    if (res.created) {
      stats.bookingsCreated += 1;
      stats.invoicesCreated += 1;
      stats.paymentsCreated += 1;
      if (spec.partialRefundAmount) stats.refundsCreated += 1;
      stats.serviceRequestsCreated += 1;
      stats.housekeepingCreated += 1;
      stats.feedbackCreated += 1;
    }
  }

  // ── B. Live Checked-In Stays (Walk-In + Confirmed Check-In + Room Transfer) ──
  // 1. Karachi Walk-In Checked-In (Room 201, Partial Cash Deposit, Posted + Pending Service Requests)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-KHI-002' }))) {
    const walkIn = await checkInsService.performWalkInCheckIn(
      {
        hotelId: String(hotelsByCode.KHI._id),
        guestId: String(guestsByKey.hamza._id),
        roomId: String(room('KHI', '201')._id),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 2,
        children: 1,
        idVerified: true,
        idType: 'nationalId',
        idNumber: guestsByKey.hamza.idNumber,
        keyCardNumber: 'KC-KHI-201',
        specialRequests: 'Walk-in family coastal weekend; partial cash deposit paid.',
      },
      rec('KHI'),
      hotelsByCode.KHI._id
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: walkIn.booking.id, issueImmediately: true, notes: 'Walk-in active folio' },
      rec('KHI')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-KHI-002');

    // Completed & posted restaurant service request
    const sr1 = await serviceRequestsService.createServiceRequest(
      {
        bookingId: walkIn.booking.id,
        serviceId: String(svc('KHI', 'restaurant')._id),
        quantity: 2,
        notes: 'Table on Marine Terrace at 20:00',
      },
      toGuestActor(guestsByKey.hamza)
    );
    await ServiceRequest.updateOne({ _id: sr1.id }, { $set: { requestNumber: 'SR-DEMO-KHI-002' } });
    await serviceRequestsService.updateServiceRequestStatus(
      sr1.id,
      { status: SERVICE_REQUEST_STATUS.ACCEPTED, note: 'Confirmed table seating' },
      rec('KHI')
    );
    await serviceRequestsService.completeServiceRequest(
      sr1.id,
      { completionNotes: 'Served at Marine Terrace', postToInvoice: true },
      rec('KHI')
    );

    // Pending spa request for manual testing in Reception / Guest portals
    const sr2 = await serviceRequestsService.createServiceRequest(
      {
        bookingId: walkIn.booking.id,
        serviceId: String(svc('KHI', 'spa')._id),
        quantity: 1,
        notes: 'Requested for tomorrow afternoon',
      },
      toGuestActor(guestsByKey.hamza)
    );
    await ServiceRequest.updateOne({ _id: sr2.id }, { $set: { requestNumber: 'SR-DEMO-KHI-003' } });

    // Partial cash payment (deposit)
    const pay = await paymentsService.recordPayment(
      {
        invoiceId: inv.id,
        amount: 35000,
        method: PAYMENT_METHOD.CASH,
        notes: 'Partial cash deposit at check-in desk',
      },
      rec('KHI')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-KHI-002');
    await stampBookingNumber(walkIn.booking.id, 'BK-DEMO-KHI-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.paymentsCreated += 1;
    stats.serviceRequestsCreated += 2;
  }

  // 2. Lahore Checked-In via Confirmed Reservation (Room 301, Unpaid Issued Invoice + In-Progress Room Service)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-LHE-002' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.LHE._id),
        guestId: String(guestsByKey.omar._id),
        roomId: String(room('LHE', '301')._id),
        roomTypeId: String(rt('LHE', 2)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(3).toISOString(),
        adults: 2,
        children: 1,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Executive floor quiet wing',
      },
      rec('LHE'),
      hotelsByCode.LHE._id
    );
    await checkInsService.performCheckIn(
      { bookingId: b.id, idVerified: true, keyCardNumber: 'KC-LHE-301' },
      rec('LHE')
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: b.id, issueImmediately: true },
      rec('LHE')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-LHE-002');

    const sr = await serviceRequestsService.createServiceRequest(
      {
        bookingId: b.id,
        serviceId: String(svc('LHE', 'roomService')._id),
        quantity: 1,
        notes: 'Extra green cardamom chai',
      },
      toGuestActor(guestsByKey.omar)
    );
    await ServiceRequest.updateOne({ _id: sr.id }, { $set: { requestNumber: 'SR-DEMO-LHE-002' } });
    await serviceRequestsService.updateServiceRequestStatus(
      sr.id,
      { status: SERVICE_REQUEST_STATUS.IN_PROGRESS, note: 'Kitchen preparing order' },
      rec('LHE')
    );
    await stampBookingNumber(b.id, 'BK-DEMO-LHE-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.serviceRequestsCreated += 1;
  }

  // 3. Islamabad Walk-In Checked-In (Room 201, Cash Partial + Completed Laundry Posted)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-ISB-002' }))) {
    const walkIn = await checkInsService.performWalkInCheckIn(
      {
        hotelId: String(hotelsByCode.ISB._id),
        guestId: String(guestsByKey.sana._id),
        roomId: String(room('ISB', '201')._id),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 1,
        children: 0,
        idVerified: true,
        idType: 'nationalId',
        idNumber: guestsByKey.sana.idNumber,
        keyCardNumber: 'KC-ISB-201',
      },
      rec('ISB'),
      hotelsByCode.ISB._id
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: walkIn.booking.id, issueImmediately: true },
      rec('ISB')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-ISB-002');

    const sr = await serviceRequestsService.createServiceRequest(
      {
        bookingId: walkIn.booking.id,
        serviceId: String(svc('ISB', 'laundry')._id),
        quantity: 2,
        notes: 'Same-day diplomatic suit press',
      },
      rec('ISB')
    );
    await ServiceRequest.updateOne({ _id: sr.id }, { $set: { requestNumber: 'SR-DEMO-ISB-002' } });
    await serviceRequestsService.updateServiceRequestStatus(
      sr.id,
      { status: SERVICE_REQUEST_STATUS.ACCEPTED, note: 'Picked up by valet laundry' },
      rec('ISB')
    );
    await serviceRequestsService.completeServiceRequest(
      sr.id,
      { completionNotes: 'Pressed and hung in closet', postToInvoice: true },
      rec('ISB')
    );

    const pay = await paymentsService.recordPayment(
      {
        invoiceId: inv.id,
        amount: 40000,
        method: PAYMENT_METHOD.CARD,
        notes: 'Partial card settlement at check-in',
      },
      rec('ISB')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-ISB-002');
    await stampBookingNumber(walkIn.booking.id, 'BK-DEMO-ISB-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.paymentsCreated += 1;
    stats.serviceRequestsCreated += 1;
  }

  // 4. Murree Active Checked-In (Room 301, Accepted Service Request + Direct Food Charge)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-MRE-002' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.MRE._id),
        guestId: String(guestsByKey.danish._id),
        roomId: String(room('MRE', '301')._id),
        roomTypeId: String(rt('MRE', 2)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 2,
        children: 2,
        source: BOOKING_SOURCE.PHONE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Extra firewood bundle for suite hearth',
      },
      rec('MRE'),
      hotelsByCode.MRE._id
    );
    await checkInsService.performCheckIn(
      { bookingId: b.id, idVerified: true, keyCardNumber: 'KC-MRE-301' },
      rec('MRE')
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: b.id, issueImmediately: true },
      rec('MRE')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-MRE-002');
    await invoicesService.addServiceCharge(
      inv.id,
      {
        description: 'Fireside Kashmiri Chai & Almond Biscuits',
        quantity: 2,
        unitPrice: 1200,
        category: INVOICE_LINE_CATEGORY.FOOD,
      },
      rec('MRE')
    );
    const sr = await serviceRequestsService.createServiceRequest(
      {
        bookingId: b.id,
        serviceId: String(svc('MRE', 'spa')._id),
        quantity: 1,
        notes: 'Evening steam & hot stone massage',
      },
      toGuestActor(guestsByKey.danish)
    );
    await ServiceRequest.updateOne({ _id: sr.id }, { $set: { requestNumber: 'SR-DEMO-MRE-002' } });
    await serviceRequestsService.updateServiceRequestStatus(
      sr.id,
      { status: SERVICE_REQUEST_STATUS.ACCEPTED, note: 'Slot confirmed for 18:00' },
      rec('MRE')
    );
    await stampBookingNumber(b.id, 'BK-DEMO-MRE-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.serviceRequestsCreated += 1;
  }

  // 5. Hunza Checked-In + Live Room Transfer (202 -> 201) via assignRoom()
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-HNZ-002' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.HNZ._id),
        guestId: String(guestsByKey.zainab._id),
        roomId: String(room('HNZ', '202')._id),
        roomTypeId: String(rt('HNZ', 1)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(4).toISOString(),
        adults: 2,
        children: 1,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Requested Rakaposhi peak sunrise angle',
      },
      rec('HNZ'),
      hotelsByCode.HNZ._id
    );
    await checkInsService.performCheckIn(
      { bookingId: b.id, idVerified: true, keyCardNumber: 'KC-HNZ-202' },
      rec('HNZ')
    );
    // Transfer checked-in guest to Room 201 (auto-marks Room 202 dirty + creates checkout housekeeping task!)
    await bookingsService.assignRoom(b.id, String(room('HNZ', '201')._id), rec('HNZ'));
    await HousekeepingTask.updateOne(
      { bookingId: b.id, roomId: room('HNZ', '202')._id },
      { $set: { taskNumber: 'HK-DEMO-HNZ-002' } }
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: b.id, issueImmediately: true },
      rec('HNZ')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-HNZ-002');
    await stampBookingNumber(b.id, 'BK-DEMO-HNZ-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.housekeepingCreated += 1; // auto-created checkout task on 202
  }

  // 6. Skardu Active Checked-In (Room 301, Draft Invoice ready to issue/settle)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-SKD-002' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.SKD._id),
        guestId: String(guestsByKey.taha._id),
        roomId: String(room('SKD', '301')._id),
        roomTypeId: String(rt('SKD', 2)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(3).toISOString(),
        adults: 2,
        children: 0,
        source: BOOKING_SOURCE.OTA,
        status: BOOKING_STATUS.CONFIRMED,
      },
      rec('SKD'),
      hotelsByCode.SKD._id
    );
    await checkInsService.performCheckIn(
      { bookingId: b.id, idVerified: true, keyCardNumber: 'KC-SKD-301' },
      rec('SKD')
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: b.id, issueImmediately: false, notes: 'Draft folio open for stay charges' },
      rec('SKD')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-SKD-002');
    await stampBookingNumber(b.id, 'BK-DEMO-SKD-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
  }

  // 7. Peshawar Walk-In Checked-In (Room 101, Full Payment at Arrival)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-PEW-002' }))) {
    const walkIn = await checkInsService.performWalkInCheckIn(
      {
        hotelId: String(hotelsByCode.PEW._id),
        guestId: String(guestsByKey.mariam._id),
        roomId: String(room('PEW', '101')._id),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 1,
        children: 0,
        idVerified: true,
        idType: 'nationalId',
        idNumber: guestsByKey.mariam.idNumber,
        keyCardNumber: 'KC-PEW-101',
      },
      rec('PEW'),
      hotelsByCode.PEW._id
    );
    const inv = await invoicesService.generateInvoice(
      { bookingId: walkIn.booking.id, issueImmediately: true },
      rec('PEW')
    );
    await stampInvoiceNumber(inv.id, 'INV-DEMO-PEW-002');
    const pay = await paymentsService.recordPayment(
      {
        invoiceId: inv.id,
        amount: inv.balanceDue,
        method: PAYMENT_METHOD.CARD,
        notes: 'Settled in full on walk-in arrival',
      },
      rec('PEW')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-PEW-002');
    await stampBookingNumber(walkIn.booking.id, 'BK-DEMO-PEW-002');
    stats.bookingsCreated += 1;
    stats.invoicesCreated += 1;
    stats.paymentsCreated += 1;
  }

  // ── C. Today's Confirmed Arrivals (Ready for Manual Check-In Testing!) ──────
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-ISB-003' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.ISB._id),
        guestId: String(guestsByKey.ayesha._id),
        roomId: String(room('ISB', '301')._id),
        roomTypeId: String(rt('ISB', 2)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(4).toISOString(),
        adults: 2,
        children: 1,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Arriving today afternoon — ready for front desk check-in test.',
      },
      rec('ISB'),
      hotelsByCode.ISB._id
    );
    await stampBookingNumber(b.id, 'BK-DEMO-ISB-003');
    stats.bookingsCreated += 1;
  }

  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-HNZ-004' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.HNZ._id),
        guestId: String(guestsByKey.maham._id),
        roomId: String(room('HNZ', '101')._id),
        roomTypeId: String(rt('HNZ', 0)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 2,
        children: 0,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Arriving today from Gilgit flight — ready for check-in.',
      },
      rec('HNZ'),
      hotelsByCode.HNZ._id
    );
    await stampBookingNumber(b.id, 'BK-DEMO-HNZ-004');
    stats.bookingsCreated += 1;
  }

  // ── D. Upcoming Confirmed Bookings (incl. Modification + Multi-Room + Deposits) ──
  // Karachi Modified Booking (Room 301, +5d to +9d, extended & discounted via updateBooking)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-KHI-003' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.KHI._id),
        guestId: String(guestsByKey.zainab._id),
        roomId: String(room('KHI', '301')._id),
        roomTypeId: String(rt('KHI', 2)._id),
        checkInDate: utcDayOffset(5).toISOString(),
        checkOutDate: utcDayOffset(8).toISOString(),
        adults: 2,
        children: 1,
        source: BOOKING_SOURCE.PHONE,
        status: BOOKING_STATUS.CONFIRMED,
        specialRequests: 'Initial 3-night family reservation',
      },
      adm('KHI'),
      hotelsByCode.KHI._id
    );
    await bookingsService.updateBooking(
      b.id,
      {
        checkOutDate: utcDayOffset(9).toISOString(),
        children: 2,
        discountAmount: 10000,
        discountReason: 'Privé loyalty extended-stay discount',
        specialRequests: 'Extended to 4 nights with extra child cot',
      },
      adm('KHI')
    );
    await stampBookingNumber(b.id, 'BK-DEMO-KHI-003');
    const pay = await paymentsService.recordPayment(
      {
        bookingId: b.id,
        amount: 60000,
        method: PAYMENT_METHOD.BANK_TRANSFER,
        notes: 'Advance HBL bank transfer deposit',
      },
      rec('KHI')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-KHI-003');
    stats.bookingsCreated += 1;
    stats.paymentsCreated += 1;
  }

  // Lahore Multi-Room Family Booking (Rooms 101 & 102, +7d to +10d for Bilal Chaudhry)
  for (const [idx, rNum, bNum] of [
    [1, '101', 'BK-DEMO-LHE-003'],
    [2, '102', 'BK-DEMO-LHE-004'],
  ]) {
    if (!(await Booking.exists({ bookingNumber: bNum }))) {
      const b = await bookingsService.createBooking(
        {
          hotelId: String(hotelsByCode.LHE._id),
          guestId: String(guestsByKey.bilal._id),
          roomId: String(room('LHE', rNum)._id),
          roomTypeId: String(rt('LHE', 0)._id),
          checkInDate: utcDayOffset(7).toISOString(),
          checkOutDate: utcDayOffset(10).toISOString(),
          adults: 1,
          children: 1,
          source: BOOKING_SOURCE.ONLINE,
          status: BOOKING_STATUS.CONFIRMED,
          specialRequests: `Multi-room family stay (${idx} of 2 adjoining rooms 101 & 102)`,
        },
        rec('LHE'),
        hotelsByCode.LHE._id
      );
      await stampBookingNumber(b.id, bNum);
      if (idx === 1) {
        const pay = await paymentsService.recordPayment(
          { bookingId: b.id, amount: 45000, method: PAYMENT_METHOD.CARD, notes: 'Advance deposit for family Room 101' },
          rec('LHE')
        );
        await stampPaymentRef(pay.id, 'PAY-DEMO-LHE-003');
        stats.paymentsCreated += 1;
      }
      stats.bookingsCreated += 1;
    }
  }

  // Remaining Upcoming Confirmed Bookings (Murree, Hunza, Skardu, Peshawar)
  const upcomingConfirmedSpecs = [
    { code: 'MRE', bNum: 'BK-DEMO-MRE-003', guestKey: 'mariam', roomNum: '101', rtIdx: 0, inD: 4, outD: 7, adults: 2, children: 0, source: BOOKING_SOURCE.OTA, payAmt: 25000, payMethod: PAYMENT_METHOD.VOUCHER, payRef: 'PAY-DEMO-MRE-003' },
    { code: 'HNZ', bNum: 'BK-DEMO-HNZ-003', guestKey: 'sana', roomNum: '401', rtIdx: 3, inD: 6, outD: 11, adults: 2, children: 2, source: BOOKING_SOURCE.ONLINE, payAmt: 120000, payMethod: PAYMENT_METHOD.BANK_TRANSFER, payRef: 'PAY-DEMO-HNZ-003' },
    { code: 'SKD', bNum: 'BK-DEMO-SKD-003', guestKey: 'hina', roomNum: '101', rtIdx: 0, inD: 8, outD: 15, adults: 2, children: 0, source: BOOKING_SOURCE.ONLINE, payAmt: 0, payMethod: null, payRef: null },
    { code: 'PEW', bNum: 'BK-DEMO-PEW-003', guestKey: 'omar', roomNum: '301', rtIdx: 2, inD: 3, outD: 6, adults: 2, children: 0, source: BOOKING_SOURCE.PHONE, payAmt: 50000, payMethod: PAYMENT_METHOD.CARD, payRef: 'PAY-DEMO-PEW-003' },
  ];

  for (const spec of upcomingConfirmedSpecs) {
    if (!(await Booking.exists({ bookingNumber: spec.bNum }))) {
      const b = await bookingsService.createBooking(
        {
          hotelId: String(hotelsByCode[spec.code]._id),
          guestId: String(guestsByKey[spec.guestKey]._id),
          roomId: String(room(spec.code, spec.roomNum)._id),
          roomTypeId: String(rt(spec.code, spec.rtIdx)._id),
          checkInDate: utcDayOffset(spec.inD).toISOString(),
          checkOutDate: utcDayOffset(spec.outD).toISOString(),
          adults: spec.adults,
          children: spec.children,
          source: spec.source,
          status: BOOKING_STATUS.CONFIRMED,
        },
        rec(spec.code),
        hotelsByCode[spec.code]._id
      );
      await stampBookingNumber(b.id, spec.bNum);
      if (spec.payAmt > 0 && spec.payRef) {
        const pay = await paymentsService.recordPayment(
          { bookingId: b.id, amount: spec.payAmt, method: spec.payMethod, notes: 'Advance booking deposit' },
          rec(spec.code)
        );
        await stampPaymentRef(pay.id, spec.payRef);
        stats.paymentsCreated += 1;
      }
      stats.bookingsCreated += 1;
    }
  }

  // ── E. Pending Bookings (Unassigned + Assigned Awaiting Confirmation) ──────
  const pendingSpecs = [
    { code: 'KHI', bNum: 'BK-DEMO-KHI-004', guestKey: 'faisal', roomNum: null, rtIdx: 2, inD: 12, outD: 15, adults: 2, children: 0 },
    { code: 'ISB', bNum: 'BK-DEMO-ISB-005', guestKey: 'saad', roomNum: null, rtIdx: 1, inD: 15, outD: 18, adults: 2, children: 1 },
    { code: 'MRE', bNum: 'BK-DEMO-MRE-004', guestKey: 'danish', roomNum: '102', rtIdx: 0, inD: 9, outD: 11, adults: 2, children: 0 },
    { code: 'PEW', bNum: 'BK-DEMO-PEW-004', guestKey: 'taha', roomNum: null, rtIdx: 1, inD: 14, outD: 16, adults: 2, children: 0 },
  ];

  for (const spec of pendingSpecs) {
    if (!(await Booking.exists({ bookingNumber: spec.bNum }))) {
      const b = await bookingsService.createBooking(
        {
          hotelId: String(hotelsByCode[spec.code]._id),
          guestId: String(guestsByKey[spec.guestKey]._id),
          ...(spec.roomNum ? { roomId: String(room(spec.code, spec.roomNum)._id) } : {}),
          roomTypeId: String(rt(spec.code, spec.rtIdx)._id),
          checkInDate: utcDayOffset(spec.inD).toISOString(),
          checkOutDate: utcDayOffset(spec.outD).toISOString(),
          adults: spec.adults,
          children: spec.children,
          source: BOOKING_SOURCE.ONLINE,
          status: BOOKING_STATUS.PENDING,
          specialRequests: 'Online booking awaiting receptionist room confirmation.',
        },
        toGuestActor(guestsByKey[spec.guestKey])
      );
      await stampBookingNumber(b.id, spec.bNum);
      stats.bookingsCreated += 1;
    }
  }

  // ── F. Cancelled (Free + Late Cancellation Fee + Full Refund) & No-Show ────
  // 1. Karachi Late Cancellation with Cancellation Invoice + Partial Deposit + Partial Refund
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-KHI-005' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.KHI._id),
        guestId: String(guestsByKey.hamza._id),
        roomId: String(room('KHI', '102')._id),
        roomTypeId: String(rt('KHI', 0)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 2,
        children: 0,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
      },
      adm('KHI'),
      hotelsByCode.KHI._id
    );
    await stampBookingNumber(b.id, 'BK-DEMO-KHI-005');
    // Record deposit larger than 25% room subtotal (25% of 68,000 = 17,000), e.g., 30,000, then refund 13,000 or keep refundableCredit
    const pay = await paymentsService.recordPayment(
      { bookingId: b.id, amount: 30000, method: PAYMENT_METHOD.ONLINE, notes: 'Advance online deposit' },
      rec('KHI')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-KHI-005');
    const cancelled = await bookingsService.cancelBooking(
      b.id,
      'Flight cancelled less than 24h before arrival; late cancellation policy applies.',
      adm('KHI')
    );
    const cancelInvId = cancelled.booking.cancellationSummary?.cancellationInvoiceId;
    if (cancelInvId) {
      await stampInvoiceNumber(cancelInvId, 'INV-DEMO-KHI-005');
      stats.invoicesCreated += 1;
    }
    // Partial refund of surplus refundableCredit (30,000 - 17,000 = 13,000)
    await paymentsService.processRefund(
      pay.id,
      { amount: 13000, reason: 'Refund of surplus deposit above 25% cancellation fee' },
      adm('KHI')
    );
    await Payment.updateOne({ _id: pay.id }, { $set: { 'refundHistory.0.referenceNumber': 'REF-DEMO-KHI-001' } });
    stats.bookingsCreated += 1;
    stats.paymentsCreated += 1;
    stats.refundsCreated += 1;
  }

  // 2. Islamabad Early Cancellation with Full Refund (within free window)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-ISB-004' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.ISB._id),
        guestId: String(guestsByKey.danish._id),
        roomId: String(room('ISB', '102')._id),
        roomTypeId: String(rt('ISB', 0)._id),
        checkInDate: utcDayOffset(10).toISOString(),
        checkOutDate: utcDayOffset(12).toISOString(),
        adults: 2,
        children: 0,
        source: BOOKING_SOURCE.ONLINE,
        status: BOOKING_STATUS.CONFIRMED,
      },
      rec('ISB'),
      hotelsByCode.ISB._id
    );
    await stampBookingNumber(b.id, 'BK-DEMO-ISB-004');
    const pay = await paymentsService.recordPayment(
      { bookingId: b.id, amount: 30000, method: PAYMENT_METHOD.CARD, notes: 'Advance deposit' },
      rec('ISB')
    );
    await stampPaymentRef(pay.id, 'PAY-DEMO-ISB-004');
    await paymentsService.processRefund(
      pay.id,
      { amount: 30000, reason: 'Full refund prior to free cancellation' },
      adm('ISB')
    );
    await Payment.updateOne({ _id: pay.id }, { $set: { 'refundHistory.0.referenceNumber': 'REF-DEMO-ISB-002' } });
    await bookingsService.cancelBooking(b.id, 'Travel schedule postponed; cancelled within free window.', adm('ISB'));
    stats.bookingsCreated += 1;
    stats.paymentsCreated += 1;
    stats.refundsCreated += 1;
  }

  // 3. Skardu Guest Self-Cancelled (Unpaid)
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-SKD-004' }))) {
    const guestActor = toGuestActor(guestsByKey.amna);
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.SKD._id),
        guestId: String(guestsByKey.amna._id),
        roomTypeId: String(rt('SKD', 1)._id),
        checkInDate: utcDayOffset(20).toISOString(),
        checkOutDate: utcDayOffset(22).toISOString(),
        adults: 2,
        children: 0,
      },
      guestActor
    );
    await stampBookingNumber(b.id, 'BK-DEMO-SKD-004');
    await bookingsService.cancelBooking(b.id, 'Changed travel dates to next month.', guestActor);
    stats.bookingsCreated += 1;
  }

  // 4. Lahore No-Show Reservation
  if (!(await Booking.exists({ bookingNumber: 'BK-DEMO-LHE-005' }))) {
    const b = await bookingsService.createBooking(
      {
        hotelId: String(hotelsByCode.LHE._id),
        guestId: String(guestsByKey.maham._id),
        roomId: String(room('LHE', '202')._id),
        roomTypeId: String(rt('LHE', 1)._id),
        checkInDate: utcDayOffset(0).toISOString(),
        checkOutDate: utcDayOffset(2).toISOString(),
        adults: 1,
        children: 0,
        source: BOOKING_SOURCE.OTA,
        status: BOOKING_STATUS.CONFIRMED,
      },
      rec('LHE'),
      hotelsByCode.LHE._id
    );
    await stampBookingNumber(b.id, 'BK-DEMO-LHE-005');
    await bookingsService.markNoShow(b.id, rec('LHE'));
    stats.bookingsCreated += 1;
  }

  // ── G. Housekeeping Tasks Across All Statuses (on Unoccupied Rooms) ────────
  const hkSpecs = [
    { tNum: 'HK-DEMO-KHI-002', code: 'KHI', roomNum: '302', type: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING, pri: HOUSEKEEPING_PRIORITY.HIGH, target: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS, hkIdx: 0 },
    { tNum: 'HK-DEMO-KHI-003', code: 'KHI', roomNum: '401', type: HOUSEKEEPING_TASK_TYPE.TURNDOWN, pri: HOUSEKEEPING_PRIORITY.MEDIUM, target: HOUSEKEEPING_TASK_STATUS.VERIFIED, hkIdx: 1 },
    { tNum: 'HK-DEMO-LHE-002', code: 'LHE', roomNum: '302', type: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING, pri: HOUSEKEEPING_PRIORITY.URGENT, target: HOUSEKEEPING_TASK_STATUS.PENDING, hkIdx: 0 },
    { tNum: 'HK-DEMO-LHE-003', code: 'LHE', roomNum: '401', type: HOUSEKEEPING_TASK_TYPE.INSPECTION, pri: HOUSEKEEPING_PRIORITY.MEDIUM, target: HOUSEKEEPING_TASK_STATUS.COMPLETED, hkIdx: 1 },
    { tNum: 'HK-DEMO-ISB-002', code: 'ISB', roomNum: '202', type: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING, pri: HOUSEKEEPING_PRIORITY.MEDIUM, target: HOUSEKEEPING_TASK_STATUS.COMPLETED, hkIdx: 0 },
    { tNum: 'HK-DEMO-ISB-003', code: 'ISB', roomNum: '302', type: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING, pri: HOUSEKEEPING_PRIORITY.LOW, target: HOUSEKEEPING_TASK_STATUS.SKIPPED, hkIdx: 1 },
    { tNum: 'HK-DEMO-MRE-002', code: 'MRE', roomNum: '202', type: HOUSEKEEPING_TASK_TYPE.INSPECTION, pri: HOUSEKEEPING_PRIORITY.HIGH, target: HOUSEKEEPING_TASK_STATUS.COMPLETED, hkIdx: 0 },
    { tNum: 'HK-DEMO-HNZ-003', code: 'HNZ', roomNum: '302', type: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING, pri: HOUSEKEEPING_PRIORITY.MEDIUM, target: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS, hkIdx: 0 },
    { tNum: 'HK-DEMO-SKD-002', code: 'SKD', roomNum: '202', type: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING, pri: HOUSEKEEPING_PRIORITY.LOW, target: HOUSEKEEPING_TASK_STATUS.CANCELLED, hkIdx: 0 },
    { tNum: 'HK-DEMO-PEW-002', code: 'PEW', roomNum: '302', type: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING, pri: HOUSEKEEPING_PRIORITY.HIGH, target: HOUSEKEEPING_TASK_STATUS.PENDING, hkIdx: 0 },
  ];

  for (const spec of hkSpecs) {
    if (await HousekeepingTask.exists({ taskNumber: spec.tNum })) continue;

    const targetRoom = room(spec.code, spec.roomNum);
    const created = await housekeepingService.createTask(
      {
        roomId: String(targetRoom._id),
        taskType: spec.type,
        priority: spec.pri,
        assignedTo: String(hkDoc(spec.code, spec.hkIdx)._id),
        checklistItems: [
          { item: 'Change fresh cotton sheets & pillowcases', isDone: false },
          { item: 'Sanitize bathroom marble & restock amenities', isDone: false },
          { item: 'Check room minibar & kahwa kettle tray', isDone: false },
        ],
        notes: `Demo ${spec.type} workflow for Room ${spec.roomNum}`,
      },
      mgr(spec.code),
      hotelsByCode[spec.code]._id
    );
    await HousekeepingTask.updateOne({ _id: created.id }, { $set: { taskNumber: spec.tNum } });

    const staff = hkActor(spec.code, spec.hkIdx);
    if (spec.target === HOUSEKEEPING_TASK_STATUS.IN_PROGRESS) {
      await housekeepingService.updateTaskProgress(created.id, { status: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS }, staff);
    } else if (spec.target === HOUSEKEEPING_TASK_STATUS.COMPLETED) {
      await housekeepingService.updateTaskProgress(created.id, { status: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS }, staff);
      await housekeepingService.updateTaskProgress(
        created.id,
        {
          status: HOUSEKEEPING_TASK_STATUS.COMPLETED,
          checklistItems: [
            { item: 'Change fresh cotton sheets & pillowcases', isDone: true },
            { item: 'Sanitize bathroom marble & restock amenities', isDone: true },
            { item: 'Check room minibar & kahwa kettle tray', isDone: true },
          ],
          notes: 'All items cleaned; ready for supervisor inspection.',
        },
        staff
      );
    } else if (spec.target === HOUSEKEEPING_TASK_STATUS.VERIFIED) {
      await housekeepingService.updateTaskProgress(
        created.id,
        {
          status: HOUSEKEEPING_TASK_STATUS.COMPLETED,
          checklistItems: [
            { item: 'Change fresh cotton sheets & pillowcases', isDone: true },
            { item: 'Sanitize bathroom marble & restock amenities', isDone: true },
            { item: 'Check room minibar & kahwa kettle tray', isDone: true },
          ],
        },
        staff
      );
      await housekeepingService.verifyTask(created.id, { approved: true, supervisorNotes: 'Approved clean.' }, mgr(spec.code));
    } else if (spec.target === HOUSEKEEPING_TASK_STATUS.SKIPPED) {
      await housekeepingService.updateTaskProgress(
        created.id,
        { status: HOUSEKEEPING_TASK_STATUS.SKIPPED, notes: 'Room already inspected earlier today.' },
        mgr(spec.code)
      );
    } else if (spec.target === HOUSEKEEPING_TASK_STATUS.CANCELLED) {
      await housekeepingService.updateTaskProgress(
        created.id,
        { status: HOUSEKEEPING_TASK_STATUS.CANCELLED, notes: 'Scheduled for next week instead.' },
        mgr(spec.code)
      );
    }
    stats.housekeepingCreated += 1;
  }

  // ── H. Maintenance Tickets Across All Statuses (incl. Room-Blocking) ───────
  const mntSpecs = [
    { tNum: 'MNT-DEMO-KHI-001', code: 'KHI', roomNum: '402', loc: 'Room 402 Seafront Terrace', cat: MAINTENANCE_CATEGORY.HVAC, pri: MAINTENANCE_PRIORITY.HIGH, blocksRoom: true, issue: 'Inverter split AC compressor pressure fault', target: MAINTENANCE_STATUS.IN_PROGRESS },
    { tNum: 'MNT-DEMO-KHI-002', code: 'KHI', roomNum: null, loc: 'Clifton Main Pool Deck', cat: MAINTENANCE_CATEGORY.PLUMBING, pri: MAINTENANCE_PRIORITY.MEDIUM, blocksRoom: false, issue: 'Poolside shower mixer valve leaking', target: MAINTENANCE_STATUS.OPEN },
    { tNum: 'MNT-DEMO-LHE-001', code: 'LHE', roomNum: null, loc: 'Mall Road Fountain Courtyard', cat: MAINTENANCE_CATEGORY.ELECTRICAL, pri: MAINTENANCE_PRIORITY.MEDIUM, blocksRoom: false, issue: 'Two courtyard archway lanterns flickering', target: MAINTENANCE_STATUS.ASSIGNED },
    { tNum: 'MNT-DEMO-LHE-002', code: 'LHE', roomNum: '101', loc: 'Room 101', cat: MAINTENANCE_CATEGORY.IT, pri: MAINTENANCE_PRIORITY.LOW, blocksRoom: false, issue: 'Smart TV HDMI wall plate replacement', target: MAINTENANCE_STATUS.COMPLETED, verify: true },
    { tNum: 'MNT-DEMO-ISB-001', code: 'ISB', roomNum: '402', loc: 'Room 402 Kohsar Penthouse', cat: MAINTENANCE_CATEGORY.FURNITURE, pri: MAINTENANCE_PRIORITY.HIGH, blocksRoom: true, issue: 'Sliding balcony terrace glass lock calibration', target: MAINTENANCE_STATUS.ON_HOLD },
    { tNum: 'MNT-DEMO-ISB-002', code: 'ISB', roomNum: null, loc: 'Margalla Lobby Atrium', cat: MAINTENANCE_CATEGORY.SAFETY, pri: MAINTENANCE_PRIORITY.LOW, blocksRoom: false, issue: 'Quarterly fire extinguisher pressure gauge check', target: MAINTENANCE_STATUS.COMPLETED, verify: false },
    { tNum: 'MNT-DEMO-MRE-001', code: 'MRE', roomNum: '302', loc: 'Room 302 Hearth', cat: MAINTENANCE_CATEGORY.STRUCTURAL, pri: MAINTENANCE_PRIORITY.MEDIUM, blocksRoom: false, issue: 'Fireplace chimney flue sweep & damper check', target: MAINTENANCE_STATUS.ASSIGNED },
    { tNum: 'MNT-DEMO-HNZ-001', code: 'HNZ', roomNum: null, loc: 'Karimabad Solar Water Plant', cat: MAINTENANCE_CATEGORY.APPLIANCE, pri: MAINTENANCE_PRIORITY.CRITICAL, blocksRoom: false, issue: 'Backup hot-water circulation pump sensor alert', target: MAINTENANCE_STATUS.IN_PROGRESS },
    { tNum: 'MNT-DEMO-SKD-001', code: 'SKD', roomNum: '302', loc: 'Room 302 Balti Lodge', cat: MAINTENANCE_CATEGORY.PLUMBING, pri: MAINTENANCE_PRIORITY.HIGH, blocksRoom: true, issue: 'Under-floor heating manifold valve replacement', target: MAINTENANCE_STATUS.OPEN },
    { tNum: 'MNT-DEMO-PEW-001', code: 'PEW', roomNum: null, loc: 'Chinar Garden Corridor', cat: MAINTENANCE_CATEGORY.IT, pri: MAINTENANCE_PRIORITY.LOW, blocksRoom: false, issue: 'Duplicate Wi-Fi mesh ticket (resolved)', target: MAINTENANCE_STATUS.CANCELLED },
  ];

  for (const spec of mntSpecs) {
    if (await MaintenanceRequest.exists({ ticketNumber: spec.tNum })) continue;

    const targetRoom = spec.roomNum ? room(spec.code, spec.roomNum) : null;
    const created = await maintenanceService.createRequest(
      {
        hotelId: String(hotelsByCode[spec.code]._id),
        ...(targetRoom ? { roomId: String(targetRoom._id) } : {}),
        location: spec.loc,
        category: spec.cat,
        issue: spec.issue,
        description: `Maintenance work order logged for ${spec.loc}.`,
        priority: spec.pri,
        blocksRoom: spec.blocksRoom,
      },
      hkActor(spec.code, 0),
      hotelsByCode[spec.code]._id
    );
    await MaintenanceRequest.updateOne({ _id: created.id }, { $set: { ticketNumber: spec.tNum } });

    const managerActor = mgr(spec.code);
    const staffActor = hkActor(spec.code, 0);

    if (spec.target === MAINTENANCE_STATUS.ASSIGNED) {
      await maintenanceService.assignRequest(created.id, { assignedTo: staffActor.id }, managerActor);
    } else if (spec.target === MAINTENANCE_STATUS.IN_PROGRESS) {
      await maintenanceService.assignRequest(created.id, { assignedTo: staffActor.id }, managerActor);
      await maintenanceService.updateRequestProgress(
        created.id,
        { status: MAINTENANCE_STATUS.IN_PROGRESS, note: 'Technician diagnosing on-site.' },
        managerActor
      );
    } else if (spec.target === MAINTENANCE_STATUS.ON_HOLD) {
      await maintenanceService.assignRequest(created.id, { assignedTo: staffActor.id }, managerActor);
      await maintenanceService.updateRequestProgress(
        created.id,
        { status: MAINTENANCE_STATUS.ON_HOLD, note: 'Awaiting custom brass lock hardware from Rawalpindi supplier.' },
        managerActor
      );
    } else if (spec.target === MAINTENANCE_STATUS.COMPLETED) {
      await maintenanceService.assignRequest(created.id, { assignedTo: staffActor.id }, managerActor);
      await maintenanceService.completeRequest(
        created.id,
        { resolutionNotes: 'Completed and tested cleanly.' },
        managerActor
      );
      if (spec.verify) {
        await maintenanceService.verifyRequest(
          created.id,
          { approved: true, verificationNotes: 'Supervisor verified resolution.' },
          managerActor
        );
      }
    } else if (spec.target === MAINTENANCE_STATUS.CANCELLED) {
      await maintenanceService.cancelRequest(
        created.id,
        { reason: 'Merged into Floor 2 network upgrade.' },
        managerActor
      );
    }
    stats.maintenanceCreated += 1;
  }

  // ── I. Notifications & Audit Logs for All Roles ────────────────────────────
  const existingNotifs = await Notification.countDocuments({ 'metadata.demoSeed': true });
  if (existingNotifs === 0) {
    const notifEntries = [
      {
        recipientId: new mongoose.Types.ObjectId(superAdminActor.id),
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: ROLES.SUPER_ADMIN,
        hotelId: null,
        type: NOTIFICATION_TYPE.SYSTEM,
        title: 'Pakistan Portfolio Active — 7 Properties Live',
        message: 'Karachi, Lahore, Islamabad, Murree, Hunza, Skardu, and Peshawar hotels are live with PKR pricing policies.',
        link: '/super-admin/hotels',
        metadata: { demoSeed: true },
        isRead: false,
      },
      {
        recipientId: staffByHotelRole['KHI:hotelAdmin'][0]._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: ROLES.HOTEL_ADMIN,
        hotelId: hotelsByCode.KHI._id,
        type: NOTIFICATION_TYPE.MAINTENANCE,
        title: 'Room 402 Blocked for HVAC Service',
        message: 'MNT-DEMO-KHI-001 is in progress on LuxuryStay Azure Crown Room 402 terrace AC.',
        link: '/hotel-admin/maintenance',
        metadata: { demoSeed: true },
        isRead: false,
      },
      {
        recipientId: mgrDoc('ISB')._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: ROLES.STAFF,
        hotelId: hotelsByCode.ISB._id,
        type: NOTIFICATION_TYPE.HOUSEKEEPING,
        title: 'Room 202 Inspection Awaiting Approval',
        message: 'HK-DEMO-ISB-002 was marked completed by Kausar Parveen and awaits verification.',
        link: '/staff/housekeeping',
        metadata: { demoSeed: true },
        isRead: false,
      },
      {
        recipientId: recDoc('ISB')._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: ROLES.STAFF,
        hotelId: hotelsByCode.ISB._id,
        type: NOTIFICATION_TYPE.BOOKING,
        title: 'Today’s Arrival Ready — BK-DEMO-ISB-003',
        message: 'Ayesha Zaidi (Room 301) is confirmed to check in today at LuxuryStay Margalla Royale.',
        link: '/staff/reservations',
        metadata: { demoSeed: true },
        isRead: false,
      },
      {
        recipientId: hkDoc('LHE', 0)._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.USER,
        recipientRole: ROLES.STAFF,
        hotelId: hotelsByCode.LHE._id,
        type: NOTIFICATION_TYPE.HOUSEKEEPING,
        title: 'Priority Checkout Cleaning — Room 302',
        message: 'HK-DEMO-LHE-002 (Urgent) is assigned for LuxuryStay Mughal Grand Room 302.',
        link: '/staff/housekeeping',
        metadata: { demoSeed: true },
        isRead: false,
      },
      {
        recipientId: guestsByKey.hamza._id,
        recipientType: NOTIFICATION_RECIPIENT_TYPE.GUEST,
        recipientRole: ROLES.GUEST,
        hotelId: hotelsByCode.KHI._id,
        type: NOTIFICATION_TYPE.INVOICE,
        title: 'Welcome to LuxuryStay Azure Crown — Folio Active',
        message: 'Your walk-in stay in Room 201 is active. View your PKR folio and spa request status anytime.',
        link: '/guest/bookings',
        metadata: { demoSeed: true },
        isRead: false,
      },
    ];
    await Notification.insertMany(notifEntries);
    stats.notificationsCreated = notifEntries.length;
  }

  const existingDemoAudits = await AuditLog.countDocuments({ 'changes.demoSeed': true });
  if (existingDemoAudits === 0) {
    const auditSamples = [
      {
        hotelId: hotelsByCode.KHI._id,
        actorId: admDoc('KHI')._id,
        actorRole: ROLES.HOTEL_ADMIN,
        actorEmail: admDoc('KHI').email,
        action: 'booking.lateCancellationEvaluated',
        targetCollection: 'bookings',
        changes: { demoSeed: true, bookingNumber: 'BK-DEMO-KHI-005', cancellationFee: 17000, currency: 'PKR' },
      },
      {
        hotelId: hotelsByCode.ISB._id,
        actorId: admDoc('ISB')._id,
        actorRole: ROLES.HOTEL_ADMIN,
        actorEmail: admDoc('ISB').email,
        action: 'payment.refundProcessed',
        targetCollection: 'payments',
        changes: { demoSeed: true, referenceNumber: 'REF-DEMO-ISB-002', refundedAmount: 30000, currency: 'PKR' },
      },
      {
        hotelId: hotelsByCode.HNZ._id,
        actorId: recDoc('HNZ')._id,
        actorRole: ROLES.STAFF,
        actorEmail: recDoc('HNZ').email,
        action: 'booking.roomTransferred',
        targetCollection: 'bookings',
        changes: { demoSeed: true, bookingNumber: 'BK-DEMO-HNZ-002', fromRoom: '202', toRoom: '201' },
      },
      {
        hotelId: null,
        actorId: superAdminActor.id,
        actorRole: ROLES.SUPER_ADMIN,
        actorEmail: superAdminActor.email,
        action: 'cms.globalPublished',
        targetCollection: 'cms',
        changes: { demoSeed: true, region: 'Pakistan', hotelsCount: 7 },
      },
    ];
    for (const entry of auditSamples) {
      await recordAudit(entry);
      stats.auditLogsCreated += 1;
    }
  }

  return stats;
};

// ── Main Entrypoint ──────────────────────────────────────────────────────────
const seedDemoData = async () => {
  const manageConnection = mongoose.connection.readyState === 0;
  if (manageConnection) {
    await connectDB();
  }
  try {
    logger.info('🇵🇰 Starting LuxuryStay Pakistan demo data seeder...');
    const superAdminDoc = await ensureDemoSuperAdmin();
    const superAdminActor = toActor(superAdminDoc);

    const mediaHelpers = await seedMediaLibrary(superAdminDoc);
    logger.info(
      `📸 Media library ready (${Object.keys(mediaHelpers.mediaByKey).length} curated images, ${mediaHelpers.newlyUploaded} newly uploaded).`
    );

    const { hotelsByCode, hotelsCreated } = await seedHotelsAndSettings(superAdminActor, mediaHelpers);
    logger.info(`🏨 Hotels & PKR pricing policies ready (${Object.keys(hotelsByCode).length} properties, ${hotelsCreated} newly created).`);

    const { usersByEmail, staffByHotelRole, guestsByKey, usersCreated, guestsCreated } =
      await seedStaffAndGuests(superAdminDoc, hotelsByCode);
    logger.info(`👥 Staff & Guests ready (${usersCreated} new staff, ${guestsCreated} new guests).`);

    const inventory = await seedInventoryAndServices(superAdminActor, hotelsByCode, mediaHelpers);
    logger.info(
      `🛏️  Inventory ready (${inventory.roomTypesCreated} new room types, ${inventory.roomsCreated} new rooms, ${inventory.servicesCreated} new services).`
    );

    const cmsStats = await seedCmsContent(superAdminDoc, hotelsByCode, mediaHelpers);
    logger.info(`📰 CMS content published (${cmsStats.cmsItemsUpserted} global & hotel content items synced).`);

    const opsStats = await seedOperationalScenarios({
      superAdminActor,
      hotelsByCode,
      staffByHotelRole,
      guestsByKey,
      ...inventory,
    });
    logger.info(`📊 Operational scenarios complete: ${JSON.stringify(opsStats)}`);

    // Print total summary
    const [totalHotels, totalRoomTypes, totalRooms, totalUsers, totalGuests, totalBookings, totalInvoices, totalPayments, totalHk, totalMnt, totalSr, totalFb] =
      await Promise.all([
        Hotel.countDocuments({}),
        RoomType.countDocuments({}),
        Room.countDocuments({}),
        User.countDocuments({}),
        Guest.countDocuments({}),
        Booking.countDocuments({}),
        Invoice.countDocuments({}),
        Payment.countDocuments({}),
        HousekeepingTask.countDocuments({}),
        MaintenanceRequest.countDocuments({}),
        ServiceRequest.countDocuments({}),
        Feedback.countDocuments({}),
      ]);

    logger.info(
      `✅ Seeding finished. Totals in DB -> Hotels: ${totalHotels}, RoomTypes: ${totalRoomTypes}, Rooms: ${totalRooms}, Staff: ${totalUsers}, Guests: ${totalGuests}, Bookings: ${totalBookings}, Invoices: ${totalInvoices}, Payments: ${totalPayments}, Housekeeping: ${totalHk}, Maintenance: ${totalMnt}, ServiceRequests: ${totalSr}, Feedback: ${totalFb}`
    );

    void usersByEmail;
  } finally {
    if (manageConnection) {
      await disconnectDB();
    }
  }
};

if (require.main === module) {
  seedDemoData()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      logger.error('❌ Demo seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDemoData };
