'use strict';

/**
 * End-to-end verification suite for the LuxuryStay CMS.
 * Runs against an isolated throwaway MongoDB database with media uploads disabled.
 * Never touches server/.env or any production database.
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const CmsSiteConfig = require('../src/modules/cms/cmsSiteConfig.model');
const CmsContentItem = require('../src/modules/cms/cmsContentItem.model');
const MediaAsset = require('../src/modules/cms/cmsMedia.model');
const {
  buildDefaultGlobalContentItems,
  buildDefaultGlobalSiteConfig,
} = require('../src/modules/cms/cms.defaults');
const { CMS_SCOPE } = require('../src/config/constants');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27017/luxurystay_cms_verify';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_cms_access_secret_key_at_least_32_chars_long';
process.env.JWT_REFRESH_SECRET = 'verify_cms_refresh_secret_key_at_least_32_chars_long';
process.env.COOKIE_SECRET = 'verify_cms_cookie_secret_key_32_chars';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.LOGIN_RATE_LIMIT_MAX = '1000';
process.env.MEDIA_STORAGE_PROVIDER = 'disabled';
process.env.SUPER_ADMIN_EMAIL = 'superadmin.cms@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'VerifySuperPassword!2026';
process.env.SUPER_ADMIN_NAME = 'Verify Super Admin';

const app = require('../src/app');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const { seedDefaultCms } = require('../src/modules/cms/cms.seed');

// Minimal valid 1x1 PNG buffer
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

let server;
let baseUrl;

const request = async (method, reqPath, { token = null, body = null } = {}) => {
  const res = await fetch(`${baseUrl}/api/v1${reqPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
};

const uploadForm = async (reqPath, { token, fields = {}, fileField = 'images', fileName = 'test.png', fileBuffer = VALID_PNG_BUFFER, mimeType = 'image/png' }) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== null && v !== undefined) form.append(k, String(v));
  }
  const blob = new Blob([fileBuffer], { type: mimeType });
  form.append(fileField, blob, fileName);

  const res = await fetch(`${baseUrl}/api/v1${reqPath}`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: form,
  });
  const json = await res.json();
  return { status: res.status, body: json };
};

const loginStaff = async (email, password) => {
  const res = await request('POST', '/auth/login', { body: { email, password } });
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
};

const runSuite = async () => {
  console.log(`\nConnecting to isolated CMS test DB: ${TEST_MONGO_URI}`);
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const originalExists = CmsSiteConfig.exists;
  const seedError = new Error('Injected CMS seed failure');
  CmsSiteConfig.exists = async () => {
    throw seedError;
  };
  try {
    await assert.rejects(
      seedDefaultCms(),
      (error) => error === seedError,
      'CMS bootstrap failures must propagate to the caller'
    );
  } finally {
    CmsSiteConfig.exists = originalExists;
  }

  await seedSuperAdmin();
  await Promise.all(Array.from({ length: 5 }, () => seedDefaultCms()));
  assert.strictEqual(
    await CmsSiteConfig.countDocuments({ scope: CMS_SCOPE.GLOBAL }),
    1,
    'Concurrent CMS seeding must create one global site config'
  );
  assert.strictEqual(
    await CmsContentItem.countDocuments({ scope: CMS_SCOPE.GLOBAL }),
    0,
    'CMS bootstrap must not create database-driven global homepage content items'
  );

  const defaultItems = buildDefaultGlobalContentItems();
  await CmsContentItem.deleteMany({ scope: CMS_SCOPE.GLOBAL });
  await CmsContentItem.create({
    ...defaultItems[0],
    _id: new mongoose.Types.ObjectId(),
    title: 'Custom-only global content',
    slug: 'custom-only-global-content',
    publishedAt: new Date(),
  });
  await seedDefaultCms();
  assert.strictEqual(
    await CmsContentItem.countDocuments({ scope: CMS_SCOPE.GLOBAL }),
    1,
    'Custom-only global content must not trigger default seeding'
  );

  await CmsContentItem.deleteMany({ scope: CMS_SCOPE.GLOBAL });
  const legacyItem = await CmsContentItem.create({
    ...defaultItems[0],
    _id: new mongoose.Types.ObjectId(),
    title: 'Preserved legacy CMS default',
    publishedAt: new Date(),
  });
  await seedDefaultCms();
  assert.strictEqual(
    await CmsContentItem.countDocuments({ scope: CMS_SCOPE.GLOBAL }),
    1,
    'CMS bootstrap must preserve legacy global content without generating additional items'
  );
  assert.strictEqual(
    (await CmsContentItem.findById(legacyItem._id)).title,
    'Preserved legacy CMS default',
    'Reseeding must preserve existing legacy content edits'
  );

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`CMS test server listening on ${baseUrl}\n`);

  const superToken = await loginStaff(
    process.env.SUPER_ADMIN_EMAIL,
    process.env.SUPER_ADMIN_PASSWORD
  );

  // 1. Seed & Idempotency + Public Site Read
  const publicSite1 = await request('GET', '/cms/public/site');
  assert.strictEqual(publicSite1.status, 200);
  assert.ok(publicSite1.body.data.siteConfig.brand.name === 'LuxuryStay');
  assert.deepStrictEqual(publicSite1.body.data.contentByType.experience, []);
  assert.deepStrictEqual(publicSite1.body.data.contentByType.offer, []);
  assert.deepStrictEqual(publicSite1.body.data.contentByType.testimonial, []);
  console.log('  [PASS] 1. Homepage config is public without database-generated content items');

  // 2. Global Draft -> Preview -> Publish -> Unpublish isolation
  const originalTitle = publicSite1.body.data.siteConfig.brand.name;
  const homepageDefaults = buildDefaultGlobalSiteConfig().sections;
  const draftSaveRes = await request('PUT', '/cms/config/global/draft', {
    token: superToken,
    body: {
      draftData: {
        brand: { name: 'LuxuryStay Draft Test' },
        sections: [
          {
            id: 'hero',
            type: 'replaced',
            order: 99,
            isVisible: false,
            title: 'CMS Hero Heading',
            image: 'https://example.test/unapproved.jpg',
          },
          { id: 'unexpected-section', type: 'hero', title: 'Not a homepage section' },
        ],
      },
    },
  });
  assert.strictEqual(draftSaveRes.status, 200);
  assert.strictEqual(draftSaveRes.body.data.config.hasUnpublishedChanges, true);
  const savedSections = draftSaveRes.body.data.config.draftData.sections;
  assert.deepStrictEqual(savedSections.map((section) => section.id), homepageDefaults.map((section) => section.id));
  assert.strictEqual(savedSections[0].title, 'CMS Hero Heading');
  assert.strictEqual(savedSections[0].type, 'hero');
  assert.strictEqual(savedSections[0].order, 0);
  assert.strictEqual(savedSections[0].isVisible, true);
  assert.strictEqual(savedSections[0].image, '');

  // Public & unauthenticated preview MUST still see published title
  const pubDuringDraft = await request('GET', '/cms/public/site');
  assert.strictEqual(pubDuringDraft.body.data.siteConfig.brand.name, originalTitle);
  const unauthPreview = await request('GET', '/cms/public/site?preview=draft');
  assert.strictEqual(unauthPreview.body.data.previewMode, false);
  assert.strictEqual(unauthPreview.body.data.siteConfig.brand.name, originalTitle);

  // Super Admin preview DOES see draft
  const adminPreview = await request('GET', '/cms/public/site?preview=draft', { token: superToken });
  assert.strictEqual(adminPreview.body.data.previewMode, true);
  assert.strictEqual(adminPreview.body.data.siteConfig.brand.name, 'LuxuryStay Draft Test');
  assert.strictEqual(adminPreview.body.data.siteConfig.sections[0].title, 'CMS Hero Heading');

  // Publish makes it live
  const pubRes = await request('POST', '/cms/config/global/publish', { token: superToken });
  assert.strictEqual(pubRes.status, 200);
  const pubAfter = await request('GET', '/cms/public/site');
  assert.strictEqual(pubAfter.body.data.siteConfig.brand.name, 'LuxuryStay Draft Test');
  assert.strictEqual(pubAfter.body.data.siteConfig.sections[0].title, 'CMS Hero Heading');

  // Re-seeding must NOT overwrite admin changes
  await seedDefaultCms();
  const pubAfterReseed = await request('GET', '/cms/public/site');
  assert.strictEqual(pubAfterReseed.body.data.siteConfig.brand.name, 'LuxuryStay Draft Test');
  console.log('  [PASS] 2. Draft, preview, publish, and seed-idempotency verified');

  // 3. Create Hotel A & Hotel B, Hotel Admin A, Manager A, Guest
  const hARes = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'Hotel Alpha',
      address: { city: 'Geneva', country: 'Switzerland' },
      phone: '+41 22 000 0001',
      email: 'alpha@luxurystay.test',
    },
  });
  assert.strictEqual(hARes.status, 201);
  const hotelA = hARes.body.data.hotel;

  const hBRes = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'Hotel Beta',
      address: { city: 'Kyoto', country: 'Japan' },
      phone: '+81 75 000 0002',
      email: 'beta@luxurystay.test',
    },
  });
  assert.strictEqual(hBRes.status, 201);
  const hotelB = hBRes.body.data.hotel;

  const haUserRes = await request('POST', '/users', {
    token: superToken,
    body: {
      fullName: 'Hotel Admin A',
      email: 'admin.alpha@luxurystay.test',
      password: 'Password1234!',
      role: 'hotelAdmin',
      hotelIds: [hotelA.id],
    },
  });
  assert.strictEqual(haUserRes.status, 201);
  const hotelAdminAToken = await loginStaff('admin.alpha@luxurystay.test', 'Password1234!');

  const mgrUserRes = await request('POST', '/users', {
    token: superToken,
    body: {
      fullName: 'Staff A',
      email: 'mgr.alpha@luxurystay.test',
      password: 'Password1234!',
      role: 'staff',
      permissionGroups: ['operations'],
      hotelIds: [hotelA.id],
    },
  });
  assert.strictEqual(mgrUserRes.status, 201);
  const managerAToken = await loginStaff('mgr.alpha@luxurystay.test', 'Password1234!');

  // 4. Multi-Hotel & Role Isolation Checks
  const haGlobalRead = await request('GET', '/cms/config/global', { token: hotelAdminAToken });
  assert.strictEqual(haGlobalRead.status, 403);
  const haGlobalWrite = await request('PUT', '/cms/config/global/draft', {
    token: hotelAdminAToken,
    body: { draftData: { brand: { name: 'Hacked' } } },
  });
  assert.strictEqual(haGlobalWrite.status, 403);
  const haGlobalItem = await request('POST', '/cms/items', {
    token: hotelAdminAToken,
    body: { scope: 'global', type: 'offer', title: 'Unauthorized Global Offer' },
  });
  assert.strictEqual(haGlobalItem.status, 403);
  const haOtherHotelCfg = await request('GET', `/cms/config/hotel/${hotelB.id}`, {
    token: hotelAdminAToken,
  });
  assert.strictEqual(haOtherHotelCfg.status, 403);
  const haOtherHotelItem = await request('POST', '/cms/items', {
    token: hotelAdminAToken,
    body: { scope: 'hotel', hotelId: hotelB.id, type: 'facility', title: 'Hacked Spa' },
  });
  assert.strictEqual(haOtherHotelItem.status, 403);
  const mgrHotelWrite = await request('PUT', `/cms/config/hotel/${hotelA.id}/draft`, {
    token: managerAToken,
    body: { draftData: { sidebar: { title: 'Mgr Edit' } } },
  });
  assert.strictEqual(mgrHotelWrite.status, 403);
  console.log('  [PASS] 3. Multi-hotel and role permission isolation enforced (403)');

  // 5. Media Upload, Validation, Replace, Isolation & Delete
  const badUpload = await uploadForm('/cms/media/upload', {
    token: hotelAdminAToken,
    fields: { scope: 'hotel', hotelId: hotelA.id },
    fileName: 'fake.png',
    fileBuffer: Buffer.from('this is definitely not an image file'),
  });
  assert.strictEqual(badUpload.status, 422);

  const uploadRes = await uploadForm('/cms/media/upload', {
    token: hotelAdminAToken,
    fields: { scope: 'hotel', hotelId: hotelA.id, tags: 'hotel,hero', alt: 'Alpha Lobby' },
  });
  assert.strictEqual(uploadRes.status, 503);
  assert.match(uploadRes.body.message, /Cloudinary image storage is not configured/);

  const asset = await MediaAsset.create({
    scope: CMS_SCOPE.HOTEL,
    hotelId: hotelA.id,
    provider: 'cloudinary',
    url: 'https://res.cloudinary.com/luxurystay-verify/image/upload/cms-verify/lobby.png',
    publicId: 'cms-verify/lobby',
    originalName: 'lobby.png',
  });

  const replaceRes = await uploadForm(`/cms/media/${asset.id}/replace`, {
    token: hotelAdminAToken,
    fileField: 'image',
    fields: { alt: 'Alpha Lobby Replaced' },
  });
  assert.strictEqual(replaceRes.status, 503);

  // Hotel Admin A cannot upload to global or Hotel B
  const unauthGlobalUpload = await uploadForm('/cms/media/upload', {
    token: hotelAdminAToken,
    fields: { scope: 'global' },
  });
  assert.strictEqual(unauthGlobalUpload.status, 403);
  console.log('  [PASS] 4. Invalid images are rejected, Cloudinary is required, and media scope isolation is enforced');

  // 6. Hotel Config, Content Items CRUD/Publish/Reorder, Hotel/RoomType Gallery Sync & Public View
  const hotelDraftRes = await request('PUT', `/cms/config/hotel/${hotelA.id}/draft`, {
    token: hotelAdminAToken,
    body: { draftData: { sidebar: { title: 'Reserve Alpha Today' } } },
  });
  assert.strictEqual(hotelDraftRes.status, 200);
  await request('POST', `/cms/config/hotel/${hotelA.id}/publish`, { token: hotelAdminAToken });

  const item1Res = await request('POST', '/cms/items', {
    token: hotelAdminAToken,
    body: {
      scope: 'hotel',
      hotelId: hotelA.id,
      type: 'facility',
      title: 'Alpha Rooftop Dining',
      status: 'draft',
    },
  });
  assert.strictEqual(item1Res.status, 201);
  const item1 = item1Res.body.data.item;

  const item2Res = await request('POST', '/cms/items', {
    token: hotelAdminAToken,
    body: {
      scope: 'hotel',
      hotelId: hotelA.id,
      type: 'facility',
      title: 'Alpha Garden Spa',
      status: 'published',
    },
  });
  assert.strictEqual(item2Res.status, 201);
  const item2 = item2Res.body.data.item;

  // Draft item1 must NOT appear publicly yet; published item2 MUST appear
  const hotelPub1 = await request('GET', `/cms/public/hotels/${hotelA.slug}`);
  assert.strictEqual(hotelPub1.status, 200);
  assert.strictEqual(hotelPub1.body.data.hotelConfig.sidebar.title, 'Reserve Alpha Today');
  assert.strictEqual(hotelPub1.body.data.contentByType.facility.length, 1);
  assert.strictEqual(hotelPub1.body.data.contentByType.facility[0].title, 'Alpha Garden Spa');

  // Publish item1 & reorder
  await request('PATCH', `/cms/items/${item1.id}/publish`, { token: hotelAdminAToken });
  await request('PATCH', '/cms/items/reorder', {
    token: hotelAdminAToken,
    body: { scope: 'hotel', hotelId: hotelA.id, type: 'facility', orderedIds: [item1.id, item2.id] },
  });

  const hotelPub2 = await request('GET', `/cms/public/hotels/${hotelA.slug}`);
  assert.strictEqual(hotelPub2.body.data.contentByType.facility.length, 2);
  assert.strictEqual(hotelPub2.body.data.contentByType.facility[0].title, 'Alpha Rooftop Dining');

  // Hotel B stays completely isolated
  const hotelBPub = await request('GET', `/cms/public/hotels/${hotelB.slug}`);
  assert.strictEqual(hotelBPub.body.data.contentByType.facility.length, 0);

  // Hotel gallery reorder + primary selection syncs coverImage/images
  const hotelUpdate = await request('PATCH', `/hotels/${hotelA.id}`, {
    token: hotelAdminAToken,
    body: {
      tagline: 'Peaceful lakeside stay',
      media: [
        { mediaId: asset.id, url: asset.url, publicId: asset.publicId, alt: 'First', isPrimary: true, order: 0 },
        { url: 'https://example.com/primary.jpg', alt: 'Second Primary', isPrimary: true, order: 1 },
      ],
    },
  });
  assert.strictEqual(hotelUpdate.status, 200);
  assert.strictEqual(hotelUpdate.body.data.hotel.coverImage, asset.url);
  assert.deepStrictEqual(hotelUpdate.body.data.hotel.images, [asset.url]);

  // RoomType CMS fields & gallery sync
  const rtRes = await request('POST', '/room-types', {
    token: hotelAdminAToken,
    body: {
      hotelId: hotelA.id,
      name: 'Lakeview Corner Suite',
      category: 'Signature Suite',
      tagline: 'Wide windows overlooking the water',
      view: 'Lake View',
      floorRange: 'Floor 4',
      maxOccupancy: 3,
      basePrice: 450,
      media: [{ mediaId: asset.id, url: asset.url, publicId: asset.publicId, alt: 'Suite Photo', isPrimary: true, order: 0 }],
    },
  });
  assert.strictEqual(rtRes.status, 201);
  assert.strictEqual(rtRes.body.data.roomType.slug, 'lakeview-corner-suite');
  assert.strictEqual(rtRes.body.data.roomType.coverImage, asset.url);

  // Referenced assets cannot be physically deleted.
  const delMedia = await request('DELETE', `/cms/media/${asset.id}`, { token: hotelAdminAToken });
  assert.strictEqual(delMedia.status, 409);

  const defaultItem = await CmsContentItem.findOne({
    scope: CMS_SCOPE.GLOBAL,
    hotelId: null,
    type: buildDefaultGlobalContentItems()[0].type,
    slug: buildDefaultGlobalContentItems()[0].slug,
  });
  assert.ok(defaultItem);
  const duplicateTitle = 'Preserved legacy CMS duplicate';
  const duplicateData = defaultItem.toObject();
  delete duplicateData.__v;
  await CmsContentItem.create({
    ...duplicateData,
    _id: new mongoose.Types.ObjectId(),
    title: duplicateTitle,
  });
  await seedDefaultCms();
  assert.strictEqual(
    await CmsContentItem.countDocuments({
      scope: CMS_SCOPE.GLOBAL,
      hotelId: null,
      type: defaultItem.type,
      slug: defaultItem.slug,
    }),
    2,
    'Reseeding must not delete existing duplicate CMS records'
  );
  assert.ok(
    await CmsContentItem.exists({
      scope: CMS_SCOPE.GLOBAL,
      hotelId: null,
      type: defaultItem.type,
      slug: defaultItem.slug,
      title: duplicateTitle,
    }),
    'Reseeding must preserve existing duplicate content'
  );

  console.log('  [PASS] 5. Hotel/Room CMS updates, gallery primary sync, and public isolation verified\n');
  console.log('All CMS verification checks passed.');
};

runSuite()
  .catch((err) => {
    console.error('\nCMS verification failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect().catch(() => {});
    }
  });
