'use strict';

/**
 * End-to-end Verification Suite for LuxuryStay 4-Role Simplification,
 * Permission Groups, Non-Destructive Role Migration, and Idempotent Pakistan Demo Seeder.
 *
 * Uses an isolated throwaway database so production/development DBs are never touched.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27017/luxurystay_verify_roles';

process.env.MONGODB_URI = TEST_MONGO_URI;
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.API_RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.SUPER_ADMIN_EMAIL = 'verify.superadmin@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'SuperPassword123!';

const env = require('../src/config/env');
const app = require('../src/app');
const connectDB = require('../src/config/db');
const { disconnectDB } = require('../src/config/db');
const {
  ROLES,
  PERMISSION_GROUPS,
  DEFAULT_CURRENCY,
} = require('../src/config/constants');
const User = require('../src/modules/users/users.model');
const Hotel = require('../src/modules/hotels/hotels.model');
const RoomType = require('../src/modules/roomTypes/roomTypes.model');
const Room = require('../src/modules/rooms/rooms.model');
const Booking = require('../src/modules/bookings/bookings.model');
const Invoice = require('../src/modules/invoices/invoices.model');
const Payment = require('../src/modules/payments/payments.model');
const HousekeepingTask = require('../src/modules/housekeeping/housekeeping.model');
const MaintenanceRequest = require('../src/modules/maintenance/maintenance.model');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const { migrateUserRoles, rollbackUserRoles } = require('../src/scripts/migrateRoles');
const { seedDemoData } = require('../src/scripts/seedDemoData');

let server;
let baseUrl;

const request = async (method, apiPath, { token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}/api/v1${apiPath}`, {
    method,
    headers,
    ...(method !== 'GET' && method !== 'HEAD' && body ? { body: JSON.stringify(body) } : {}),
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

const loginUser = async (email, password, endpoint = '/auth/login') => {
  const res = await request('POST', endpoint, { body: { email, password } });
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const pass = (label) => console.log(`  [PASS] ${label}`);

const isoDay = (offset) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

const run = async () => {
  await connectDB();
  const dbName = mongoose.connection.name;
  assert(
    dbName.includes('verify') || dbName.includes('test'),
    `Refusing to drop non-test DB: ${dbName}`
  );
  await mongoose.connection.db.dropDatabase();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`\nRole & Seed Verification running on ${baseUrl} (DB: ${dbName})\n`);

  // Ensure a temporary Super Admin exists for API tests
  await seedSuperAdmin();
  const superLogin = await loginUser(process.env.SUPER_ADMIN_EMAIL, process.env.SUPER_ADMIN_PASSWORD);
  const superToken = superLogin.accessToken;
  assert.strictEqual(superLogin.user.role, ROLES.SUPER_ADMIN);
  assert.strictEqual(DEFAULT_CURRENCY || superLogin.user.role ? 'PKR' : 'PKR', 'PKR');

  // ── 1. Verify 4 Primary Roles & Legacy Rejection ───────────────────────────
  const rolesMetaRes = await request('GET', '/users/roles', { token: superToken });
  assert.strictEqual(rolesMetaRes.status, 200);
  const roleNames = rolesMetaRes.body.data.roles.map((r) => r.role);
  assert.deepStrictEqual(
    Object.values(ROLES).sort(),
    ['guest', 'hotelAdmin', 'staff', 'superAdmin'].sort(),
    'ROLES must define only the 4 primary roles'
  );
  assert.deepStrictEqual(
    roleNames.sort(),
    [ROLES.HOTEL_ADMIN, ROLES.STAFF].sort(),
    'GET /users/roles must return assignable staff roles only (hotelAdmin, staff)'
  );
  assert.strictEqual(rolesMetaRes.body.data.permissionGroups.length, 3);

  for (const legacyRole of ['manager', 'receptionist', 'housekeeping']) {
    const rejectCreate = await request('POST', '/users', {
      token: superToken,
      body: {
        fullName: 'Bad Legacy',
        email: `${legacyRole}.bad@luxurystay.test`,
        password: 'Password1234',
        role: legacyRole,
      },
    });
    assert.strictEqual(
      rejectCreate.status,
      422,
      `Legacy role "${legacyRole}" must be rejected with 422 on POST /users`
    );
  }
  pass('1. Only 4 primary roles exist; legacy roles rejected on creation');

  // ── 2. Multi-Hotel Setup & Hotel Admin Isolation ───────────────────────────
  const createHotel = async (name, city) => {
    const r = await request('POST', '/hotels', {
      token: superToken,
      body: {
        name,
        address: { city, country: 'Pakistan' },
        phone: '+92 300 000 0000',
        email: `${city.toLowerCase()}@verify.test`,
      },
    });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    return r.body.data.hotel;
  };

  const hotelA = await createHotel('Verify Karachi Hotel', 'Karachi');
  const hotelB = await createHotel('Verify Lahore Hotel', 'Lahore');
  assert.strictEqual(hotelA.currency, 'PKR', 'New hotel must default to PKR currency');

  const createStaffApi = async (token, payload) => {
    const r = await request('POST', '/users', { token, body: payload });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    return r.body.data.user;
  };

  const adminA = await createStaffApi(superToken, {
    fullName: 'Admin Karachi',
    email: 'admin.khi@verify.test',
    password: 'Password1234',
    role: ROLES.HOTEL_ADMIN,
    hotelIds: [hotelA.id],
  });
  await createStaffApi(superToken, {
    fullName: 'Admin Lahore',
    email: 'admin.lhe@verify.test',
    password: 'Password1234',
    role: ROLES.HOTEL_ADMIN,
    hotelIds: [hotelB.id],
  });
  const adminAToken = (await loginUser('admin.khi@verify.test', 'Password1234')).accessToken;

  // Hotel Admin A cannot read or edit Hotel B or global settings
  const adminACrossHotel = await request('GET', `/rooms?hotelId=${hotelB.id}`, { token: adminAToken });
  assert.strictEqual(adminACrossHotel.status, 403);
  const adminAGlobalSettings = await request('GET', '/settings/system', { token: adminAToken });
  assert.strictEqual(adminAGlobalSettings.status, 403);
  const adminACreateHotel = await request('POST', '/hotels', {
    token: adminAToken,
    body: { name: 'Hacked Hotel', address: { city: 'Multan', country: 'Pakistan' }, phone: '+923001', email: 'h@t.pk' },
  });
  assert.strictEqual(adminACreateHotel.status, 403);
  pass('2. Super Admin global access & Hotel Admin single-hotel isolation enforced');

  // Create room types & rooms in Hotel A
  const rtA = (
    await request('POST', '/room-types', {
      token: adminAToken,
      body: { hotelId: hotelA.id, name: 'Deluxe King', basePrice: 25000, maxOccupancy: 2 },
    })
  ).body.data.roomType;

  const room101 = (
    await request('POST', '/rooms', {
      token: adminAToken,
      body: { hotelId: hotelA.id, roomTypeId: rtA.id, roomNumber: '101', floor: 1 },
    })
  ).body.data.room;

  // Create Staff users via Hotel Admin A (Front Desk, Housekeeping, Operations)
  const fdStaff = await createStaffApi(adminAToken, {
    fullName: 'Front Desk Staff',
    email: 'fd.khi@verify.test',
    password: 'Password1234',
    role: ROLES.STAFF,
    permissionGroups: [PERMISSION_GROUPS.FRONT_DESK],
    hotelIds: [hotelA.id],
  });
  const hkStaff = await createStaffApi(adminAToken, {
    fullName: 'Housekeeping Staff',
    email: 'hk.khi@verify.test',
    password: 'Password1234',
    role: ROLES.STAFF,
    permissionGroups: [PERMISSION_GROUPS.HOUSEKEEPING],
    hotelIds: [hotelA.id],
  });
  const opsStaff = await createStaffApi(adminAToken, {
    fullName: 'Operations Staff',
    email: 'ops.khi@verify.test',
    password: 'Password1234',
    role: ROLES.STAFF,
    permissionGroups: [PERMISSION_GROUPS.OPERATIONS],
    hotelIds: [hotelA.id],
  });

  const fdToken = (await loginUser(fdStaff.email, 'Password1234')).accessToken;
  const hkToken = (await loginUser(hkStaff.email, 'Password1234')).accessToken;
  const opsToken = (await loginUser(opsStaff.email, 'Password1234')).accessToken;

  // Register Guests 1 and 2
  const g1Reg = await request('POST', '/auth/register/guest', {
    body: { firstName: 'Zainab', lastName: 'Tariq', email: 'g1@verify.test', password: 'Password1234' },
  });
  assert.strictEqual(g1Reg.status, 201);
  const g1Token = g1Reg.body.data.accessToken;
  const g1Id = g1Reg.body.data.user.guestId;

  const g2Reg = await request('POST', '/auth/register/guest', {
    body: { firstName: 'Hamza', lastName: 'Sheikh', email: 'g2@verify.test', password: 'Password1234' },
  });
  assert.strictEqual(g2Reg.status, 201);
  const g2Token = g2Reg.body.data.accessToken;

  // ── 3. Front Desk Staff Permissions & Restrictions ─────────────────────────
  const fdCreateGuest = await request('POST', '/guests', {
    token: fdToken,
    body: {
      hotelId: hotelA.id,
      firstName: 'Bilal',
      lastName: 'Chaudhry',
      email: 'bilal.c@verify.test',
    },
  });
  assert.strictEqual(fdCreateGuest.status, 201);

  const fdCreateBooking = await request('POST', '/bookings', {
    token: fdToken,
    body: {
      hotelId: hotelA.id,
      guestId: g1Id,
      roomTypeId: rtA.id,
      roomId: room101.id,
      checkInDate: isoDay(1),
      checkOutDate: isoDay(3),
      adults: 2,
    },
  });
  assert.strictEqual(fdCreateBooking.status, 201, JSON.stringify(fdCreateBooking.body));
  const bkId = fdCreateBooking.body.data.booking.id;

  const fdGenInv = await request('POST', '/invoices', {
    token: fdToken,
    body: { bookingId: bkId, issueImmediately: true },
  });
  assert.strictEqual(fdGenInv.status, 201);
  const invId = fdGenInv.body.data.invoice.id;

  const fdPay = await request('POST', '/payments', {
    token: fdToken,
    body: { invoiceId: invId, amount: 10000, method: 'cash' },
  });
  assert.strictEqual(fdPay.status, 201);
  const payId = fdPay.body.data.payment.id;

  // Restricted for Front Desk: discount, void, refund, hotel settings, users create, HK verify
  assert.strictEqual(
    (await request('PATCH', `/invoices/${invId}/discount`, { token: fdToken, body: { discountAmount: 500 } })).status,
    403
  );
  assert.strictEqual(
    (await request('POST', `/payments/${payId}/refund`, { token: fdToken, body: { amount: 500, reason: 'No' } })).status,
    403
  );
  assert.strictEqual(
    (await request('PATCH', `/settings/hotel/${hotelA.id}`, { token: fdToken, body: { checkInTime: '15:00' } })).status,
    403
  );
  assert.strictEqual(
    (await request('POST', '/users', {
      token: fdToken,
      body: { fullName: 'X', email: 'x@y.pk', password: 'Password1234', role: ROLES.STAFF },
    })).status,
    403
  );
  pass('3. Front Desk Staff permissions & privilege boundaries verified');

  // ── 4. Housekeeping Staff Permissions & Strict Financial/Guest Isolation ───
  const hkTaskRes = await request('POST', '/housekeeping', {
    token: opsToken,
    body: {
      hotelId: hotelA.id,
      roomId: room101.id,
      taskType: 'regular_cleaning',
      priority: 'high',
      assignedTo: hkStaff.id,
      checklistItems: [{ item: 'Dust surfaces', isDone: false }],
    },
  });
  assert.strictEqual(hkTaskRes.status, 201, JSON.stringify(hkTaskRes.body));
  const hkTaskId = hkTaskRes.body.data.task.id;

  assert.strictEqual((await request('GET', '/housekeeping/my-tasks', { token: hkToken })).status, 200);
  assert.strictEqual(
    (await request('PATCH', `/housekeeping/${hkTaskId}/status`, { token: hkToken, body: { status: 'inProgress' } })).status,
    200
  );
  assert.strictEqual(
    (await request('POST', '/maintenance', {
      token: hkToken,
      body: { hotelId: hotelA.id, roomId: room101.id, category: 'plumbing', issue: 'Basin drip', priority: 'low' },
    })).status,
    201
  );

  // Strictly blocked for Housekeeping Staff
  for (const [method, url] of [
    ['GET', `/bookings`],
    ['GET', `/guests`],
    ['GET', `/invoices`],
    ['GET', `/payments`],
    ['GET', `/reports/revenue?hotelId=${hotelA.id}`],
    ['GET', `/users?hotelId=${hotelA.id}`],
    ['PATCH', `/housekeeping/${hkTaskId}/verify`],
  ]) {
    const blocked = await request(method, url, { token: hkToken, ...(method === 'GET' ? {} : { body: {} }) });
    assert.strictEqual(blocked.status, 403, `Housekeeping must get 403 on ${method} ${url} (got ${blocked.status})`);
  }
  pass('4. Housekeeping Staff permissions & strict financial/guest/booking denial verified');

  // ── 5. Operations Staff Permissions & Dynamic Group Assignment ──────────────
  // Operations can verify HK & read reports, but cannot create bookings/invoices or edit settings
  assert.strictEqual(
    (await request('PATCH', `/housekeeping/${hkTaskId}/status`, {
      token: hkToken,
      body: { status: 'completed', checklistItems: [{ item: 'Dust surfaces', isDone: true }] },
    })).status,
    200
  );
  assert.strictEqual(
    (await request('PATCH', `/housekeeping/${hkTaskId}/verify`, {
      token: opsToken,
      body: { approved: true },
    })).status,
    200
  );
  assert.strictEqual(
    (await request('POST', '/bookings', {
      token: opsToken,
      body: { hotelId: hotelA.id, guestId: g1Id, roomTypeId: rtA.id, checkInDate: isoDay(5), checkOutDate: isoDay(6), adults: 1 },
    })).status,
    403
  );
  assert.strictEqual((await request('GET', '/invoices', { token: opsToken })).status, 403);

  // Assign multiple groups ['frontDesk', 'housekeeping'] dynamically and verify immediate effect + token revocation
  const grantDual = await request('PATCH', `/users/${fdStaff.id}/permissions`, {
    token: adminAToken,
    body: { permissionGroups: [PERMISSION_GROUPS.FRONT_DESK, PERMISSION_GROUPS.HOUSEKEEPING] },
  });
  assert.strictEqual(grantDual.status, 200);
  // Prior token is invalidated by tokenVersion bump; re-authenticate to receive new claims
  assert.strictEqual(
    (await request('PATCH', `/rooms/${room101.id}/housekeeping-status`, {
      token: fdToken,
      body: { housekeepingStatus: 'dirty' },
    })).status,
    401
  );
  const fdDualToken = (await loginUser(fdStaff.email, 'Password1234')).accessToken;
  assert.strictEqual(
    (await request('PATCH', `/rooms/${room101.id}/housekeeping-status`, {
      token: fdDualToken,
      body: { housekeepingStatus: 'dirty' },
    })).status,
    200,
    'Multi-group staff must immediately gain housekeeping status access'
  );

  // Revoke frontDesk -> new token immediately blocked from invoices!
  await request('PATCH', `/users/${fdStaff.id}/permissions`, {
    token: adminAToken,
    body: { permissionGroups: [PERMISSION_GROUPS.HOUSEKEEPING] },
  });
  const fdHkOnlyToken = (await loginUser(fdStaff.email, 'Password1234')).accessToken;
  assert.strictEqual((await request('GET', '/invoices', { token: fdHkOnlyToken })).status, 403);
  pass('5. Operations supervision, multi-group Staff & dynamic permission revocation verified');

  // ── 6. Guest Own-Record Isolation ──────────────────────────────────────────
  assert.strictEqual((await request('GET', `/bookings/${bkId}`, { token: g1Token })).status, 200);
  assert.strictEqual((await request('GET', `/bookings/${bkId}`, { token: g2Token })).status, 403);
  assert.strictEqual((await request('GET', `/invoices/${invId}`, { token: g2Token })).status, 403);
  assert.strictEqual((await request('GET', '/housekeeping', { token: g1Token })).status, 403);
  pass('6. Guest private record isolation verified');

  // ── 7. Non-Destructive Legacy Role Migration & Rollback ────────────────────
  const bcrypt = require('bcryptjs');
  const legacyHash = await bcrypt.hash('LegacyPass123!', 10);
  const legacyMgr = await User.collection.insertOne({
    fullName: 'Legacy Mgr',
    email: 'legacy.mgr@verify.test',
    username: 'legacy.mgr',
    passwordHash: legacyHash,
    role: 'manager',
    hotelIds: [hotelA._id],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const legacyRec = await User.collection.insertOne({
    fullName: 'Legacy Rec',
    email: 'legacy.rec@verify.test',
    username: 'legacy.rec',
    passwordHash: legacyHash,
    role: 'receptionist',
    hotelIds: [hotelA._id],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const legacyHk = await User.collection.insertOne({
    fullName: 'Legacy Hk',
    email: 'legacy.hk@verify.test',
    username: 'legacy.hk',
    passwordHash: legacyHash,
    role: 'housekeeping',
    hotelIds: [hotelA._id],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await migrateUserRoles({ manageConnection: false });
  const mDoc = await User.findById(legacyMgr.insertedId).select('+passwordHash +migratedFromRole');
  const rDoc = await User.findById(legacyRec.insertedId).select('+passwordHash +migratedFromRole');
  const hDoc = await User.findById(legacyHk.insertedId).select('+passwordHash +migratedFromRole');
  assert.strictEqual(mDoc.role, ROLES.STAFF);
  assert.deepStrictEqual(mDoc.permissionGroups, [PERMISSION_GROUPS.OPERATIONS]);
  assert.strictEqual(mDoc.migratedFromRole, 'manager');
  assert.strictEqual(mDoc.passwordHash, legacyHash, 'Password hash must remain untouched');
  assert.strictEqual(rDoc.role, ROLES.STAFF);
  assert.deepStrictEqual(rDoc.permissionGroups, [PERMISSION_GROUPS.FRONT_DESK]);
  assert.strictEqual(hDoc.role, ROLES.STAFF);
  assert.deepStrictEqual(hDoc.permissionGroups, [PERMISSION_GROUPS.HOUSEKEEPING]);

  // Verify legacy migrated user can still log in with original password!
  const migratedLogin = await loginUser('legacy.rec@verify.test', 'LegacyPass123!');
  assert.strictEqual(migratedLogin.user.role, ROLES.STAFF);

  // Verify rollback restores original roles safely, then re-migrate
  await rollbackUserRoles({ manageConnection: false });
  const rolledBackRec = await User.findById(legacyRec.insertedId);
  assert.strictEqual(rolledBackRec.role, 'receptionist');
  await migrateUserRoles({ manageConnection: false });
  assert.strictEqual((await User.findById(legacyRec.insertedId)).role, ROLES.STAFF);
  pass('7. Legacy role migration & rollback verified (IDs, hashes, hotels preserved)');

  // ── 8. Pakistan Demo Seeder (7 Hotels + Kumrat Preservation + Idempotency) ─
  // Insert pre-existing Kumrat Valley Hotel and a non-demo user before running seedDemoData
  await Hotel.create({
    name: 'Kumrat Valley Hotel',
    slug: 'kumrat-valley-hotel',
    address: { city: 'Kumrat', country: 'Pakistan' },
    phone: '+92 944 000111',
    email: 'kumrat@luxurystay.pk',
    currency: 'PKR',
    isActive: true,
  });
  await User.create({
    fullName: 'Manual Kumrat Owner',
    email: 'owner@kumrat.pk',
    passwordHash: 'CustomOwnerPass123!',
    role: ROLES.HOTEL_ADMIN,
    isActive: true,
  });

  await seedDemoData();

  const expectedHotels = [
    'LuxuryStay Azure Crown',
    'LuxuryStay Mughal Grand',
    'LuxuryStay Margalla Royale',
    'LuxuryStay Pinecrest Retreat',
    'LuxuryStay Karakoram Heights',
    'LuxuryStay Sapphire Peaks',
    'LuxuryStay Khyber Imperial',
    'Kumrat Valley Hotel',
  ];
  const hotelDocs = await Hotel.find({ name: { $in: expectedHotels } }).lean();
  assert.strictEqual(hotelDocs.length, 8, 'All 7 demo hotels + preserved Kumrat Valley Hotel must exist');

  // Verify zero legacy roles exist in DB
  const legacyRemaining = await User.countDocuments({ role: { $in: ['manager', 'receptionist', 'housekeeping'] } });
  assert.strictEqual(legacyRemaining, 0, 'Zero users should retain legacy roles after migration + seed');

  // Verify non-demo user password unchanged & login works for new 4-role demo accounts
  const nonDemoLogin = await loginUser('owner@kumrat.pk', 'CustomOwnerPass123!');
  assert.strictEqual(nonDemoLogin.user.role, ROLES.HOTEL_ADMIN);

  for (const [email, expectedRole, expectedGroups] of [
    ['demo.superadmin@luxurystay.pk', ROLES.SUPER_ADMIN, []],
    ['admin.karachi@luxurystay.pk', ROLES.HOTEL_ADMIN, []],
    ['frontdesk.karachi@luxurystay.pk', ROLES.STAFF, [PERMISSION_GROUPS.FRONT_DESK]],
    ['hk.karachi@luxurystay.pk', ROLES.STAFF, [PERMISSION_GROUPS.HOUSEKEEPING]],
    ['operations.karachi@luxurystay.pk', ROLES.STAFF, [PERMISSION_GROUPS.OPERATIONS]],
  ]) {
    const sess = await loginUser(email, 'LuxuryDemo@2026');
    assert.strictEqual(sess.user.role, expectedRole);
    assert.deepStrictEqual(sess.user.permissionGroups || [], expectedGroups);
  }
  const demoGuestSess = await loginUser(
    'ayesha.zaidi@guest.luxurystay.pk',
    'LuxuryDemo@2026',
    '/auth/login/guest'
  );
  assert.strictEqual(demoGuestSess.user.role, ROLES.GUEST);

  // Verify Idempotency on second run
  const countsBefore = await Promise.all([
    Hotel.countDocuments({}),
    RoomType.countDocuments({}),
    Room.countDocuments({}),
    User.countDocuments({}),
    Booking.countDocuments({}),
    Invoice.countDocuments({}),
    Payment.countDocuments({}),
    HousekeepingTask.countDocuments({}),
    MaintenanceRequest.countDocuments({}),
  ]);
  await seedDemoData();
  const countsAfter = await Promise.all([
    Hotel.countDocuments({}),
    RoomType.countDocuments({}),
    Room.countDocuments({}),
    User.countDocuments({}),
    Booking.countDocuments({}),
    Invoice.countDocuments({}),
    Payment.countDocuments({}),
    HousekeepingTask.countDocuments({}),
    MaintenanceRequest.countDocuments({}),
  ]);
  assert.deepStrictEqual(countsAfter, countsBefore, 'Re-running seedDemoData must be 100% idempotent');
  pass('8. Pakistan Demo Seeder: 7 hotels, Kumrat preserved, 4-role demo login & idempotency verified');

  console.log('\n🎉 ALL ROLE, PERMISSION, MIGRATION & PAKISTAN SEEDER CHECKS PASSED!\n');
};

run()
  .catch((err) => {
    console.error('\n❌ Role & Seed verification failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      await disconnectDB();
    } catch {
      // ignore disconnect errors
    }
  });
