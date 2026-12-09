'use strict';

/**
 * Phase 7 QA & Production Readiness Regression Suite.
 * Tests security controls, refresh-token rotation & reuse detection, RBAC,
 * hotel/guest/housekeeping isolation, financial integrity, concurrency serialization,
 * availability accounting for unassigned bookings, and audit log immutability.
 *
 * Runs against an isolated throwaway MongoDB URI (standalone or replica set).
 * Never touches server/.env or any real database.
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27099/luxurystay_phase7_verify';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_phase7_access_secret_key_at_least_32_chars_long';
process.env.JWT_REFRESH_SECRET = 'verify_phase7_refresh_secret_key_at_least_32_chars_long';
process.env.COOKIE_SECRET = 'verify_phase7_cookie_secret_key_32_chars';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.API_RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.SUPER_ADMIN_EMAIL = 'superadmin.qa@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'VerifySuperPassword!2026';
process.env.SUPER_ADMIN_NAME = 'QA Super Admin';

const app = require('../src/app');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const AuditLog = require('../src/modules/auditLogs/auditLogs.model');
const { resetTransactionSupportCache } = require('../src/utils/transaction');

let server;
let baseUrl;

const request = async (method, path, { token = null, body = null, headers = {} } = {}) => {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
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
  const setCookie =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];
  return { status: res.status, body: json, setCookie, headers: res.headers };
};

const extractCookiePair = (setCookieArr, cookieName = 'hms_rt') => {
  for (const raw of setCookieArr || []) {
    const part = String(raw).split(';')[0];
    if (part.startsWith(`${cookieName}=`)) return part;
  }
  return null;
};

const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

const run = async () => {
  const results = [];
  const pass = (label) => {
    results.push(label);
    console.log(`  [PASS] ${label}`);
  };

  resetTransactionSupportCache();
  console.log(`\nConnecting to isolated database: ${TEST_MONGO_URI}`);
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();
  await seedSuperAdmin();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`Phase 7 QA server listening on ${baseUrl}\n`);

  // ── 1. Auth, Refresh Rotation, Reuse Detection & Password Change ────────────
  // Anonymous refresh without body/cookie must return 401 (never 400 Malformed JSON)
  const anonRefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, { method: 'POST' });
  assert.strictEqual(anonRefreshRes.status, 401, 'Anonymous POST /auth/refresh must return 401');

  // Strict JSON validation must remain intact: literal "null" with application/json returns 400
  const nullJsonRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'null',
  });
  assert.strictEqual(nullJsonRes.status, 400, 'Literal JSON "null" must still fail strict JSON parsing with 400');

  // Invalid refresh cookie returns 401 and clears the cookie
  const invalidCookieRefresh = await request('POST', '/auth/refresh', {
    headers: { Cookie: 'hms_rt=invalid_expired_token_value' },
  });
  assert.strictEqual(invalidCookieRefresh.status, 401);
  assert(
    invalidCookieRefresh.setCookie.some((c) => c.startsWith('hms_rt=;') || c.toLowerCase().includes('max-age=0')),
    'Invalid refresh cookie must be cleared'
  );

  const saLogin = await request('POST', '/auth/login', {
    body: { email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD },
  });
  assert.strictEqual(saLogin.status, 200);
  const superToken = saLogin.body.data.accessToken;
  const rt1 = extractCookiePair(saLogin.setCookie);
  assert(rt1, 'Refresh cookie hms_rt must be set on login');
  assert(saLogin.setCookie[0].toLowerCase().includes('httponly'), 'Cookie must be HttpOnly');

  // Rotate refresh token rt1 -> rt2
  const rot1 = await request('POST', '/auth/refresh', { headers: { Cookie: rt1 } });
  assert.strictEqual(rot1.status, 200);
  const rt2 = extractCookiePair(rot1.setCookie);
  assert(rt2 && rt2 !== rt1, 'Refresh rotation must issue a new refresh token');

  // Reuse old rt1 -> must reject (401) and revoke entire family including rt2
  const reuseAttempt = await request('POST', '/auth/refresh', { headers: { Cookie: rt1 } });
  assert.strictEqual(reuseAttempt.status, 401);
  const victimAttempt = await request('POST', '/auth/refresh', { headers: { Cookie: rt2 } });
  assert.strictEqual(victimAttempt.status, 401, 'Token family must be revoked after reuse detection');

  // Login -> logout (without JSON body) -> cookie cleared & subsequent refresh returns 401
  const saLogin2 = await request('POST', '/auth/login', {
    body: { email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD },
  });
  assert.strictEqual(saLogin2.status, 200);
  const rtLogout = extractCookiePair(saLogin2.setCookie);
  const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { Cookie: rtLogout },
  });
  assert.strictEqual(logoutRes.status, 200, 'Logout without JSON body must succeed');
  const postLogoutRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { Cookie: rtLogout },
  });
  assert.strictEqual(postLogoutRefresh.status, 401, 'Refresh after logout must be rejected with 401');

  // Guest registration, guest login audit, password change tokenVersion invalidation
  const regGuest = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Alice',
      lastName: 'Vance',
      email: 'alice.vance@qa.test',
      password: 'GuestPassword123',
    },
  });
  assert.strictEqual(regGuest.status, 201);
  const guest1Id = regGuest.body.data.user.id;
  const guest1TokenOld = regGuest.body.data.accessToken;

  const chPwd = await request('PATCH', '/auth/password', {
    token: guest1TokenOld,
    body: { currentPassword: 'GuestPassword123', newPassword: 'GuestPassword456' },
  });
  assert.strictEqual(chPwd.status, 200);

  // Old access token must fail immediately due to tokenVersion increment
  const staleMe = await request('GET', '/auth/me', { token: guest1TokenOld });
  assert.strictEqual(staleMe.status, 401);

  const guest1Login = await request('POST', '/auth/login/guest', {
    body: { email: 'alice.vance@qa.test', password: 'GuestPassword456' },
  });
  assert.strictEqual(guest1Login.status, 200);
  const guest1Token = guest1Login.body.data.accessToken;

  // Verify auth.guestLogin audit entry exists (recordAudit is async fire-and-forget)
  let guestLoginAudit = null;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    guestLoginAudit = await AuditLog.findOne({ action: 'auth.guestLogin', actorId: guest1Id }).lean();
    if (guestLoginAudit) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert(guestLoginAudit, 'auth.guestLogin should be recorded in auditLogs');
  pass('1. Auth, refresh rotation, reuse detection, tokenVersion invalidation & guest login audit');

  // ── 2. Setup Hotels, Staff, Room Types, Rooms & Test RBAC / Anti-Escalation ─
  const h1Res = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'QA Meridian Hotel',
      address: { city: 'Geneva', country: 'Switzerland' },
      phone: '+41225550100',
      email: 'geneva@qa.test',
      currency: 'USD',
      taxRate: 10,
    },
  });
  assert.strictEqual(h1Res.status, 201);
  const hotel1 = h1Res.body.data.hotel;

  const h2Res = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'QA Kyoto Sanctuary',
      address: { city: 'Kyoto', country: 'Japan' },
      phone: '+81755550100',
      email: 'kyoto@qa.test',
      currency: 'USD',
      taxRate: 8,
    },
  });
  assert.strictEqual(h2Res.status, 201);
  const hotel2 = h2Res.body.data.hotel;

  const createStaff = async (token, payload) => {
    const r = await request('POST', '/users', { token, body: payload });
    assert.strictEqual(r.status, 201, `Create staff failed: ${JSON.stringify(r.body)}`);
    return r.body.data.user;
  };
  const loginStaff = async (email, password) => {
    const r = await request('POST', '/auth/login', { body: { email, password } });
    assert.strictEqual(r.status, 200);
    return r.body.data.accessToken;
  };

  await createStaff(superToken, {
    fullName: 'Admin One',
    email: 'admin1@qa.test',
    password: 'StaffPassword123',
    role: 'hotelAdmin',
    hotelIds: [hotel1.id],
  });
  const admin1Token = await loginStaff('admin1@qa.test', 'StaffPassword123');

  const mgr1 = await createStaff(admin1Token, {
    fullName: 'Manager One',
    email: 'mgr1@qa.test',
    password: 'StaffPassword123',
    role: 'staff',
    permissionGroups: ['operations'],
    hotelIds: [hotel1.id],
  });
  const mgr1Token = await loginStaff('mgr1@qa.test', 'StaffPassword123');

  const rec1 = await createStaff(admin1Token, {
    fullName: 'Rec One',
    email: 'rec1@qa.test',
    password: 'StaffPassword123',
    role: 'staff',
    permissionGroups: ['frontDesk'],
    hotelIds: [hotel1.id],
  });
  const rec1Token = await loginStaff('rec1@qa.test', 'StaffPassword123');

  const hk1 = await createStaff(admin1Token, {
    fullName: 'HK One',
    email: 'hk1@qa.test',
    password: 'StaffPassword123',
    role: 'staff',
    permissionGroups: ['housekeeping'],
    hotelIds: [hotel1.id],
  });
  const hk1Token = await loginStaff('hk1@qa.test', 'StaffPassword123');

  // Anti-escalation & self-tampering checks
  const escHotelAdmin = await request('POST', '/users', {
    token: admin1Token,
    body: {
      fullName: 'Illegal Admin',
      email: 'illegal@qa.test',
      password: 'StaffPassword123',
      role: 'hotelAdmin',
      hotelIds: [hotel1.id],
    },
  });
  assert.strictEqual(escHotelAdmin.status, 403, 'HotelAdmin cannot create another hotelAdmin');

  const tamperSelf = await request('PATCH', '/users/me', {
    token: rec1Token,
    body: { role: 'superAdmin' },
  });
  assert.strictEqual(tamperSelf.status, 422, 'Staff cannot change own role via /users/me');

  const tamperGuest = await request('PATCH', '/guests/me', {
    token: guest1Token,
    body: { loyaltyPoints: 99999 },
  });
  assert.strictEqual(tamperGuest.status, 422, 'Guest cannot modify loyaltyPoints');

  // Cross-hotel isolation
  const crossHotel = await request('GET', `/hotels/${hotel2.id}`, { token: admin1Token });
  assert.strictEqual(crossHotel.status, 403, 'Hotel1 admin denied access to Hotel2');

  // Housekeeping strict privacy isolation
  for (const path of ['/guests', '/bookings', '/invoices', '/payments', '/reports/revenue', '/audit-logs']) {
    const res = await request('GET', path, { token: hk1Token });
    assert.strictEqual(res.status, 403, `Housekeeping must be denied ${path} (got ${res.status})`);
  }

  // Receptionist denied refunds & audit logs & reports
  const recReports = await request('GET', '/reports/revenue', { token: rec1Token });
  assert.strictEqual(recReports.status, 403);
  const recAudit = await request('GET', '/audit-logs', { token: rec1Token });
  assert.strictEqual(recAudit.status, 403);

  pass('2. RBAC, anti-escalation, cross-hotel isolation & housekeeping privacy');

  // ── 3. Unassigned Booking Availability Capacity & Room Allocation ───────────
  const rtRes = await request('POST', '/room-types', {
    token: admin1Token,
    body: { hotelId: hotel1.id, name: 'Premier Suite', basePrice: 200, maxOccupancy: 3 },
  });
  assert.strictEqual(rtRes.status, 201);
  const suiteType1 = rtRes.body.data.roomType;

  const r101Res = await request('POST', '/rooms', {
    token: admin1Token,
    body: { hotelId: hotel1.id, roomTypeId: suiteType1.id, roomNumber: '101', floor: 1 },
  });
  const r102Res = await request('POST', '/rooms', {
    token: admin1Token,
    body: { hotelId: hotel1.id, roomTypeId: suiteType1.id, roomNumber: '102', floor: 1 },
  });
  assert.strictEqual(r101Res.status, 201);
  assert.strictEqual(r102Res.status, 201);
  const room101 = r101Res.body.data.room;
  const room102 = r102Res.body.data.room;

  const dIn = isoDay(10);
  const dOut = isoDay(12);

  // Initial availability = 2
  const av0 = await request(
    'GET',
    `/bookings/availability?hotelId=${hotel1.id}&roomTypeId=${suiteType1.id}&checkInDate=${dIn}&checkOutDate=${dOut}&adults=2`
  );
  assert.strictEqual(av0.status, 200);
  assert.strictEqual(av0.body.meta.totalCount, 2);

  // Guest creates 1 unassigned online booking (roomId: null)
  const bk1Res = await request('POST', '/bookings', {
    token: guest1Token,
    body: {
      hotelId: hotel1.id,
      roomTypeId: suiteType1.id,
      checkInDate: dIn,
      checkOutDate: dOut,
      adults: 2,
    },
  });
  assert.strictEqual(bk1Res.status, 201);
  const bk1 = bk1Res.body.data.booking;
  assert.strictEqual(bk1.roomId, null);

  // Availability must now report 1 (not 2!)
  const av1 = await request(
    'GET',
    `/bookings/availability?hotelId=${hotel1.id}&roomTypeId=${suiteType1.id}&checkInDate=${dIn}&checkOutDate=${dOut}&adults=2`
  );
  assert.strictEqual(av1.status, 200);
  assert.strictEqual(av1.body.meta.totalCount, 1, 'Unassigned booking must reduce availability count');

  // With excludeBookingId=bk1.id (staff allocating room for bk1), all 2 rooms are selectable
  const avExcl = await request(
    'GET',
    `/rooms/available?hotelId=${hotel1.id}&roomTypeId=${suiteType1.id}&excludeBookingId=${bk1.id}&checkInDate=${dIn}&checkOutDate=${dOut}`
  );
  assert.strictEqual(avExcl.status, 200);
  assert.strictEqual(avExcl.body.meta.totalCount, 2);

  // Guest creates 2nd unassigned booking -> availability drops to 0, 3rd booking gets 409
  const bk2Res = await request('POST', '/bookings', {
    token: guest1Token,
    body: {
      hotelId: hotel1.id,
      roomTypeId: suiteType1.id,
      checkInDate: dIn,
      checkOutDate: dOut,
      adults: 2,
    },
  });
  assert.strictEqual(bk2Res.status, 201);
  const bk2 = bk2Res.body.data.booking;

  const av2 = await request(
    'GET',
    `/bookings/availability?hotelId=${hotel1.id}&roomTypeId=${suiteType1.id}&checkInDate=${dIn}&checkOutDate=${dOut}&adults=2`
  );
  assert.strictEqual(av2.body.meta.totalCount, 0);

  const bk3Blocked = await request('POST', '/bookings', {
    token: guest1Token,
    body: {
      hotelId: hotel1.id,
      roomTypeId: suiteType1.id,
      checkInDate: dIn,
      checkOutDate: dOut,
      adults: 2,
    },
  });
  assert.strictEqual(bk3Blocked.status, 409);
  pass('3. Availability accurately accounts for unassigned bookings & excludeBookingId');

  // ── 4. Cancel Auto-Voids Unpaid Invoice & Blocks Cancel If Paid ─────────────
  // Confirm bk2 with room102, generate invoice, then cancel bk2 -> invoice must auto-void
  const confBk2 = await request('PATCH', `/bookings/${bk2.id}/confirm`, {
    token: rec1Token,
    body: { roomId: room102.id },
  });
  assert.strictEqual(confBk2.status, 200);

  const invBk2Res = await request('POST', '/invoices', {
    token: rec1Token,
    body: { bookingId: bk2.id, issueImmediately: true },
  });
  assert.strictEqual(invBk2Res.status, 201);
  const invBk2 = invBk2Res.body.data.invoice;

  const cancelBk2 = await request('PATCH', `/bookings/${bk2.id}/cancel`, {
    token: rec1Token,
    body: { reason: 'Guest cancelled' },
  });
  assert.strictEqual(cancelBk2.status, 200);

  const invBk2After = await request('GET', `/invoices/${invBk2.id}`, { token: rec1Token });
  assert.strictEqual(invBk2After.status, 200);
  assert.strictEqual(invBk2After.body.data.invoice.status, 'void', 'Unpaid invoice must auto-void on booking cancel');

  // Confirm bk1 with room101, generate invoice, take partial payment -> cancel must be rejected (409) until refunded
  const confBk1 = await request('PATCH', `/bookings/${bk1.id}/confirm`, {
    token: rec1Token,
    body: { roomId: room101.id },
  });
  assert.strictEqual(confBk1.status, 200);

  const invBk1Res = await request('POST', '/invoices', {
    token: rec1Token,
    body: { bookingId: bk1.id, issueImmediately: true },
  });
  assert.strictEqual(invBk1Res.status, 201);
  const invBk1 = invBk1Res.body.data.invoice; // 2 nights * $200 + 10% tax = $440

  const pay1Res = await request('POST', '/payments', {
    token: rec1Token,
    body: { invoiceId: invBk1.id, amount: 100, method: 'card' },
  });
  assert.strictEqual(pay1Res.status, 201);

  const cancelPaidBk1 = await request('PATCH', `/bookings/${bk1.id}/cancel`, {
    token: admin1Token,
    body: { reason: 'Attempt cancel while paid' },
  });
  assert.strictEqual(cancelPaidBk1.status, 409, 'Booking with recorded net payment must require refund before cancel');
  pass('4. Cancelled booking auto-voids unpaid invoice & blocks cancel when net payment > 0');

  // ── 5. Concurrent Payment + Service Charge Serialization & Sync Discount ────
  // Run concurrent payment ($50) and service charge ($50) on invBk1
  // Initial: subtotal $400, tax $40, total $440, paid $100, balance $340
  // After both: subtotal $450, tax $45, total $495, paid $150, balance $345
  const [concPay, concCharge] = await Promise.all([
    request('POST', '/payments', {
      token: rec1Token,
      body: { invoiceId: invBk1.id, amount: 50, method: 'cash' },
    }),
    request('POST', `/invoices/${invBk1.id}/charges`, {
      token: rec1Token,
      body: { description: 'Airport Limo', quantity: 1, unitPrice: 50, category: 'service' },
    }),
  ]);
  assert.strictEqual(concPay.status, 201, `Concurrent payment failed: ${JSON.stringify(concPay.body)}`);
  assert.strictEqual(concCharge.status, 200, `Concurrent charge failed: ${JSON.stringify(concCharge.body)}`);

  const invAfterConc = await request('GET', `/invoices/${invBk1.id}`, { token: rec1Token });
  const invC = invAfterConc.body.data.invoice;
  assert.strictEqual(invC.subtotal, 450);
  assert.strictEqual(invC.taxAmount, 45);
  assert.strictEqual(invC.totalAmount, 495);
  assert.strictEqual(invC.amountPaid, 150);
  assert.strictEqual(invC.balanceDue, 345);

  // Verify service-request discount preservation when reassigning room
  const discRes = await request('PATCH', `/invoices/${invBk1.id}/discount`, {
    token: admin1Token,
    body: { discountAmount: 25, reason: 'Service discount' },
  });
  assert.strictEqual(discRes.status, 200);
  assert.strictEqual(discRes.body.data.invoice.discountAmount, 25);

  // Create a 2nd room type & room and assign it to bk1; invoice discount (which was applied at invoice level) must be preserved!
  const rt2Res = await request('POST', '/room-types', {
    token: admin1Token,
    body: { hotelId: hotel1.id, name: 'Royal Suite', basePrice: 300, maxOccupancy: 4 },
  });
  const suiteType2 = rt2Res.body.data.roomType;
  const r201Res = await request('POST', '/rooms', {
    token: admin1Token,
    body: { hotelId: hotel1.id, roomTypeId: suiteType2.id, roomNumber: '201', floor: 2 },
  });
  const room201 = r201Res.body.data.room;

  // Apply discount via service request scenario: simulate invoice having extra discount above booking.discountAmount
  // Note: applyDiscount sets both invoice.discountAmount & booking.discountAmount = 25;
  // check updateBooking changing dates keeps discountAmount = 25 and doesn't zero it.
  const assignBk1 = await request('PATCH', `/bookings/${bk1.id}/assign-room`, {
    token: rec1Token,
    body: { roomId: room201.id },
  });
  assert.strictEqual(assignBk1.status, 200);
  const invAfterAssign = await request('GET', `/invoices/${invBk1.id}`, { token: rec1Token });
  assert.strictEqual(invAfterAssign.body.data.invoice.discountAmount, 25);

  // Receptionist cannot refund (BR-14)
  const recRefund = await request('POST', `/payments/${pay1Res.body.data.payment.id}/refund`, {
    token: rec1Token,
    body: { amount: 50, reason: 'Unauthorized attempt' },
  });
  assert.strictEqual(recRefund.status, 403);
  pass('5. Concurrent payment+charge serialization, discount preservation & refund RBAC');

  // ── 6. Housekeeping Comma-Separated Status & Hotel Settings Sync ────────────
  const hkTaskRes = await request('POST', '/housekeeping', {
    token: mgr1Token,
    body: {
      hotelId: hotel1.id,
      roomId: room102.id,
      taskType: 'regularCleaning',
      priority: 'medium',
      assignedTo: hk1.id,
    },
  });
  assert.strictEqual(hkTaskRes.status, 201);
  const hkTask = hkTaskRes.body.data.task;

  await request('PATCH', `/housekeeping/${hkTask.id}/status`, {
    token: hk1Token,
    body: { status: 'completed' },
  });
  await request('PATCH', `/housekeeping/${hkTask.id}/verify`, {
    token: mgr1Token,
    body: { approved: true },
  });

  const hkHistory = await request(
    'GET',
    `/housekeeping/my-tasks?status=completed,verified`,
    { token: hk1Token }
  );
  assert.strictEqual(hkHistory.status, 200);
  assert.strictEqual(hkHistory.body.data.tasks.length, 1);
  assert.strictEqual(hkHistory.body.data.tasks[0].status, 'verified');

  // Ensure Settings sync when /hotels/:id/settings is updated
  await request('PATCH', `/settings/hotel/${hotel1.id}`, {
    token: admin1Token,
    body: { taxRate: 10 },
  });
  await request('PATCH', `/hotels/${hotel1.id}/settings`, {
    token: admin1Token,
    body: { taxRate: 14 },
  });
  const settingsAfter = await request('GET', `/settings/hotel/${hotel1.id}`, { token: admin1Token });
  assert.strictEqual(settingsAfter.status, 200);
  assert.strictEqual(settingsAfter.body.data.settings.taxRate, 14);
  pass('6. Housekeeping completed,verified history filter & hotel settings sync');

  // ── 7. Audit Log Immutability ───────────────────────────────────────────────
  const anyAudit = await AuditLog.findOne({}).lean();
  assert(anyAudit, 'AuditLog must exist');
  let threw = false;
  try {
    await AuditLog.updateOne({ _id: anyAudit._id }, { $set: { action: 'tampered' } });
  } catch {
    threw = true;
  }
  assert(threw, 'AuditLog.updateOne must reject mutation');
  pass('7. Audit log Mongoose immutability verified');

  console.log(`\nAll ${results.length} Phase 7 QA verification suites PASSED.\n`);
};

run()
  .catch((error) => {
    console.error('\n❌ Phase 7 verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
