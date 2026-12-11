'use strict';

/**
 * End-to-end verification suite for Backend Phase 5 (Administration & Reporting).
 * Runs against an isolated throwaway MongoDB database via HTTP requests to the Express app.
 * Never touches server/.env or any production database.
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27099/luxurystay_phase5_verify';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_phase5_access_secret_key_at_least_32_chars_long';
process.env.JWT_REFRESH_SECRET = 'verify_phase5_refresh_secret_key_at_least_32_chars_long';
process.env.COOKIE_SECRET = 'verify_phase5_cookie_secret_key_32_chars';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.LOGIN_RATE_LIMIT_MAX = '1000';
process.env.SUPER_ADMIN_EMAIL = 'superadmin.verify@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'VerifySuperPassword!2026';
process.env.SUPER_ADMIN_NAME = 'Verify Super Admin';

const app = require('../src/app');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const Booking = require('../src/modules/bookings/bookings.model');
const Invoice = require('../src/modules/invoices/invoices.model');
const Payment = require('../src/modules/payments/payments.model');
const AuditLog = require('../src/modules/auditLogs/auditLogs.model');
const Settings = require('../src/modules/settings/settings.model');
const { getHotelPolicyConfig } = require('../src/utils/transaction');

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
  return { status: res.status, body: json };
};

const loginStaff = async (email, password) => {
  const res = await request('POST', '/auth/login', { body: { email, password } });
  assert.strictEqual(res.status, 200, `Staff login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
};

const loginGuest = async (email, password) => {
  const res = await request('POST', '/auth/login/guest', {
    body: { email, password },
  });
  assert.strictEqual(res.status, 200, `Guest login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

const runSuite = async () => {
  const results = [];
  const pass = (name) => {
    results.push({ name, passed: true });
    console.log(`  [PASS] ${name}`);
  };

  console.log(`\nConnecting to isolated database: ${TEST_MONGO_URI}`);
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();
  await seedSuperAdmin();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Test HTTP server listening on ${baseUrl}\n`);

  const superToken = await loginStaff(
    process.env.SUPER_ADMIN_EMAIL,
    process.env.SUPER_ADMIN_PASSWORD
  );

  // ── 1. Empty Database Safety ───────────────────────────────────────────────
  {
    const dashEmpty = await request('GET', '/dashboard/super-admin', { token: superToken });
    assert.strictEqual(dashEmpty.status, 200);
    assert.strictEqual(dashEmpty.body.data.dashboard.hotels.total, 0);
    assert.strictEqual(dashEmpty.body.data.dashboard.financials.billedRevenue, 0);
    assert.strictEqual(dashEmpty.body.data.dashboard.financials.outstandingBalance, 0);

    const occEmpty = await request('GET', '/reports/occupancy', { token: superToken });
    assert.strictEqual(occEmpty.status, 200);
    assert.strictEqual(occEmpty.body.data.report.summary.occupancyRate, 0);

    const revEmpty = await request('GET', '/reports/revenue', { token: superToken });
    assert.strictEqual(revEmpty.status, 200);
    assert.strictEqual(revEmpty.body.data.report.summary.billedRevenue, 0);

    pass('1. Empty database safety on dashboards and reports');
  }

  // ── Fixtures: Two Hotels, Staff, Rooms, Guests, Stays, Billing, Ops ────────
  const hotelARes = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'Grand Meridian Geneva',
      address: { city: 'Geneva', country: 'Switzerland' },
      phone: '+41 22 555 0100',
      email: 'geneva@luxurystay.test',
      currency: 'USD',
      taxRate: 10,
    },
  });
  assert.strictEqual(hotelARes.status, 201);
  const hotelA = hotelARes.body.data.hotel;

  const hotelBRes = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'Kaze Kyoto Sanctuary',
      address: { city: 'Kyoto', country: 'Japan' },
      phone: '+81 75 555 0200',
      email: 'kyoto@luxurystay.test',
      currency: 'USD',
      taxRate: 10,
    },
  });
  assert.strictEqual(hotelBRes.status, 201);
  const hotelB = hotelBRes.body.data.hotel;

  // Deactivate Hotel B briefly or create a 3rd inactive hotel to test active/inactive counts
  const hotelCRes = await request('POST', '/hotels', {
    token: superToken,
    body: {
      name: 'Villa Ravello Seasonal',
      address: { city: 'Ravello', country: 'Italy' },
      phone: '+39 089 555 0300',
      email: 'ravello@luxurystay.test',
      currency: 'EUR',
      taxRate: 10,
      isActive: false,
    },
  });
  assert.strictEqual(hotelCRes.status, 201);

  const staffPassword = 'StaffPassword!2026';
  const createStaff = async (
    fullName,
    email,
    role,
    hotelIds,
    permissionGroups = [],
    customPermissions = []
  ) => {
    const r = await request('POST', '/users', {
      token: superToken,
      body: {
        fullName,
        email,
        password: staffPassword,
        role,
        hotelIds,
        permissionGroups,
        customPermissions,
      },
    });
    assert.strictEqual(r.status, 201, `Create user ${email} failed: ${JSON.stringify(r.body)}`);
    return r.body.data.user;
  };

  const adminA = await createStaff('Admin Geneva', 'admin.a@luxurystay.test', 'hotelAdmin', [hotelA.id]);
  const mgrA = await createStaff(
    'Manager Geneva',
    'mgr.a@luxurystay.test',
    'staff',
    [hotelA.id],
    ['frontDesk', 'operations'],
    ['invoices:admin', 'payments:refund', 'reports:read', 'feedback:write']
  );
  const recA = await createStaff('Recep Geneva', 'rec.a@luxurystay.test', 'staff', [hotelA.id], ['frontDesk']);
  const hkA1 = await createStaff('HK Geneva 1', 'hk1.a@luxurystay.test', 'staff', [hotelA.id], ['housekeeping']);
  const adminB = await createStaff('Admin Kyoto', 'admin.b@luxurystay.test', 'hotelAdmin', [hotelB.id]);
  const mgrB = await createStaff(
    'Manager Kyoto',
    'mgr.b@luxurystay.test',
    'staff',
    [hotelB.id],
    ['frontDesk', 'operations'],
    ['invoices:admin', 'payments:refund', 'reports:read', 'feedback:write']
  );

  const adminAToken = await loginStaff(adminA.email, staffPassword);
  const mgrAToken = await loginStaff(mgrA.email, staffPassword);
  const recAToken = await loginStaff(recA.email, staffPassword);
  const hkA1Token = await loginStaff(hkA1.email, staffPassword);
  const adminBToken = await loginStaff(adminB.email, staffPassword);
  const mgrBToken = await loginStaff(mgrB.email, staffPassword);

  // Room types & rooms
  const rtARes = await request('POST', '/room-types', {
    token: adminAToken,
    body: { hotelId: hotelA.id, name: 'Geneva Suite', maxOccupancy: 3, basePrice: 200 },
  });
  assert.strictEqual(rtARes.status, 201);
  const rtA = rtARes.body.data.roomType;

  const rtBRes = await request('POST', '/room-types', {
    token: adminBToken,
    body: { hotelId: hotelB.id, name: 'Kyoto Pavilion', maxOccupancy: 2, basePrice: 300 },
  });
  assert.strictEqual(rtBRes.status, 201);
  const rtB = rtBRes.body.data.roomType;

  const createRoom = async (token, hotelId, roomTypeId, roomNumber, floor = 1) => {
    const r = await request('POST', '/rooms', {
      token,
      body: { hotelId, roomTypeId, roomNumber, floor },
    });
    assert.strictEqual(r.status, 201, `Create room failed: ${JSON.stringify(r.body)}`);
    return r.body.data.room;
  };

  const roomA1 = await createRoom(adminAToken, hotelA.id, rtA.id, '101', 1);
  const roomA2 = await createRoom(adminAToken, hotelA.id, rtA.id, '102', 1);
  const roomA3 = await createRoom(adminAToken, hotelA.id, rtA.id, '103', 1);
  const roomB1 = await createRoom(adminBToken, hotelB.id, rtB.id, '201', 2);

  // Register Guests
  const guestPassword = 'GuestPassword!2026';
  const g1Reg = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Eleanor',
      lastName: 'Vance',
      email: 'eleanor.p5@luxurystay.test',
      password: guestPassword,
      phone: '+41 79 111 2233',
    },
  });
  assert.strictEqual(g1Reg.status, 201);
  const guest1 = g1Reg.body.data.user;
  const guest1Token = g1Reg.body.data.accessToken;

  const g2Reg = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Alexander',
      lastName: 'Sterling',
      email: 'alex.p5@luxurystay.test',
      password: guestPassword,
      phone: '+81 90 222 3344',
    },
  });
  assert.strictEqual(g2Reg.status, 201);
  const guest2 = g2Reg.body.data.user;
  const guest2Token = g2Reg.body.data.accessToken;

  // Hotel A Service
  const svcARes = await request('POST', '/services', {
    token: adminAToken,
    body: {
      hotelId: hotelA.id,
      name: 'Private Spa Session',
      category: 'spa',
      price: 100,
      unit: 'per session',
      isActive: true,
    },
  });
  assert.strictEqual(svcARes.status, 201);
  const svcA = svcARes.body.data.service;

  // ── 2. Hotel Settings & System Settings Validation, Persistence, Sync ──────
  {
    // Unauthorized roles cannot access hotel or system settings
    const recSettings = await request('GET', `/settings/hotel/${hotelA.id}`, { token: recAToken });
    assert.strictEqual(recSettings.status, 403);
    const mgrSettings = await request('GET', `/settings/hotel/${hotelA.id}`, { token: mgrAToken });
    assert.strictEqual(mgrSettings.status, 403);
    const guestSettings = await request('GET', `/settings/hotel/${hotelA.id}`, { token: guest1Token });
    assert.strictEqual(guestSettings.status, 403);
    const adminSystem = await request('GET', '/settings/system', { token: adminAToken });
    assert.strictEqual(adminSystem.status, 403);

    // Hotel Admin A cannot touch Hotel B settings
    const crossSettings = await request('PATCH', `/settings/hotel/${hotelB.id}`, {
      token: adminAToken,
      body: { checkInTime: '16:00' },
    });
    assert.strictEqual(crossSettings.status, 403);

    // Invalid time & taxRate rejected
    const badSettings = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
      token: adminAToken,
      body: { checkInTime: '25:99', taxRate: 150 },
    });
    assert.strictEqual(badSettings.status, 422);

    // Partial update 1: set check-in/out times, cancellation policy, serviceChargeRate
    const patch1 = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
      token: adminAToken,
      body: {
        checkInTime: '15:00',
        checkOutTime: '12:00',
        serviceChargeRate: 5,
        bookingPolicy: {
          cancellationWindowHours: 48,
          cancellationFeePercent: 25,
        },
        invoicePrefix: 'INV-GVA',
        bookingPrefix: 'BK-GVA',
      },
    });
    assert.strictEqual(patch1.status, 200);
    assert.strictEqual(patch1.body.data.settings.checkInTime, '15:00');
    assert.strictEqual(patch1.body.data.settings.bookingPolicy.cancellationWindowHours, 48);
    assert.strictEqual(patch1.body.data.settings.serviceChargeRate, 5);
    assert.strictEqual(patch1.body.data.settings.taxRate, 10);

    // Partial update 2: update only taxRate & email, verify earlier settings preserved
    const patch2 = await request('PATCH', '/settings', {
      token: adminAToken,
      body: {
        taxRate: 12,
        email: 'concierge.geneva@luxurystay.test',
      },
    });
    assert.strictEqual(patch2.status, 200);
    const s = patch2.body.data.settings;
    assert.strictEqual(s.taxRate, 12);
    assert.strictEqual(s.profile.email, 'concierge.geneva@luxurystay.test');
    assert.strictEqual(s.checkInTime, '15:00');
    assert.strictEqual(s.checkOutTime, '12:00');
    assert.strictEqual(s.bookingPolicy.cancellationWindowHours, 48);
    assert.strictEqual(s.bookingPolicy.cancellationFeePercent, 25);
    assert.strictEqual(s.invoicePrefix, 'INV-GVA');

    // Verify getHotelPolicyConfig sees the updated settings cleanly (no conflict with booking/billing)
    const policy = await getHotelPolicyConfig(hotelA.id);
    assert.strictEqual(policy.taxRate, 12);
    assert.strictEqual(policy.cancellationWindowHours, 48);
    assert.strictEqual(policy.cancellationFeePercent, 25);
    assert.strictEqual(policy.invoicePrefix, 'INV-GVA');

    // Reset Hotel A taxRate back to 10 for easy arithmetic in financial tests
    const patchReset = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
      token: adminAToken,
      body: { taxRate: 10 },
    });
    assert.strictEqual(patchReset.status, 200);

    // System settings by Super Admin
    const sysUpdate = await request('PATCH', '/settings/system', {
      token: superToken,
      body: {
        brandName: 'LuxuryStay Collection',
        defaultCancellationWindowHours: 48,
      },
    });
    assert.strictEqual(sysUpdate.status, 200);
    assert.strictEqual(sysUpdate.body.data.settings.brandName, 'LuxuryStay Collection');

    const sysGet = await request('GET', '/settings/system', { token: superToken });
    assert.strictEqual(sysGet.status, 200);

    pass('2. Hotel settings validation, partial preservation, policy sync & system settings');
  }

  // ── Create Bookings, Check-Ins/Outs, Invoices, Payments, Refunds, Ops ──────
  const createConfirmedBooking = async (token, body) => {
    const r = await request('POST', '/bookings', { token, body });
    assert.strictEqual(r.status, 201, `Create booking failed: ${JSON.stringify(r.body)}`);
    const bk = r.body.data.booking;
    const c = await request('PUT', `/bookings/${bk.id}/confirm`, { token, body: {} });
    assert.strictEqual(c.status, 200, `Confirm booking failed: ${JSON.stringify(c.body)}`);
    return c.body.data.booking;
  };

  // Stay 1 (Hotel A, Guest 1): Checked-out stay (2 nights @ $200 = $400 + 10% tax $40 = $440), fully paid $440
  const b1 = await createConfirmedBooking(recAToken, {
    hotelId: hotelA.id,
    guestId: guest1.id,
    roomTypeId: rtA.id,
    roomId: roomA1.id,
    checkInDate: isoDay(0),
    checkOutDate: isoDay(2),
    adults: 2,
    source: 'online',
  }); // subtotal 400, tax 40, total 440

  const ci1Res = await request('POST', '/check-ins', {
    token: recAToken,
    body: {
      bookingId: b1.id,
      idVerified: true,
      idType: 'passport',
      idNumber: 'CH-998877',
    },
  });
  assert.strictEqual(ci1Res.status, 201, JSON.stringify(ci1Res.body));

  const inv1Res = await request('POST', '/invoices', {
    token: recAToken,
    body: { bookingId: b1.id, issueImmediately: true },
  });
  assert.strictEqual(inv1Res.status, 201);
  const inv1 = inv1Res.body.data.invoice;
  assert.strictEqual(inv1.totalAmount, 440);

  const pay1Res = await request('POST', '/payments', {
    token: recAToken,
    body: { bookingId: b1.id, invoiceId: inv1.id, amount: 440, method: 'card' },
  });
  assert.strictEqual(pay1Res.status, 201);

  const co1Res = await request('POST', `/bookings/${b1.id}/check-out`, {
    token: recAToken,
    body: {},
  });
  assert.strictEqual(co1Res.status, 200);

  // Stay 2 (Hotel A, Guest 1): Currently checked-in (3 nights @ $200 = $600 + 10% tax $60 = $660)
  // Plus $100 service charge (tax $10) -> total $770. Payment $500, Refund $100 -> Net Paid $400, Balance Due $370.
  const b2 = await createConfirmedBooking(recAToken, {
    hotelId: hotelA.id,
    guestId: guest1.id,
    roomTypeId: rtA.id,
    roomId: roomA2.id,
    checkInDate: isoDay(0),
    checkOutDate: isoDay(3),
    adults: 1,
    source: 'walk-in',
  });

  const ci2Res = await request('POST', '/check-ins', {
    token: recAToken,
    body: {
      bookingId: b2.id,
      idVerified: true,
      idType: 'passport',
      idNumber: 'CH-998877',
    },
  });
  assert.strictEqual(ci2Res.status, 201);

  const inv2Res = await request('POST', '/invoices', {
    token: recAToken,
    body: { bookingId: b2.id, issueImmediately: true },
  });
  assert.strictEqual(inv2Res.status, 201);
  const inv2 = inv2Res.body.data.invoice;

  const addChargeRes = await request('POST', `/invoices/${inv2.id}/charges`, {
    token: recAToken,
    body: {
      description: svcA.name,
      quantity: 1,
      unitPrice: 100,
      category: 'service',
    },
  });
  assert.strictEqual(addChargeRes.status, 200);
  assert.strictEqual(addChargeRes.body.data.invoice.totalAmount, 770);

  const pay2Res = await request('POST', '/payments', {
    token: recAToken,
    body: { bookingId: b2.id, invoiceId: inv2.id, amount: 500, method: 'bankTransfer' },
  });
  assert.strictEqual(pay2Res.status, 201);
  const pay2 = pay2Res.body.data.payment;

  const refund2Res = await request('POST', `/payments/${pay2.id}/refund`, {
    token: mgrAToken,
    body: { amount: 100, reason: 'Spa credit adjustment' },
  });
  assert.strictEqual(refund2Res.status, 200);

  // Guest 1 also submits a service request on Stay 2
  const sr1Res = await request('POST', '/service-requests', {
    token: guest1Token,
    body: {
      bookingId: b2.id,
      serviceId: svcA.id,
      quantity: 1,
      notes: 'Afternoon slot',
    },
  });
  assert.strictEqual(sr1Res.status, 201);

  // Stay 3 (Hotel A, Guest 2): Cancelled booking + Voided invoice (must NOT count in revenue/outstanding)
  const b3 = await createConfirmedBooking(recAToken, {
    hotelId: hotelA.id,
    guestId: guest2.id,
    roomTypeId: rtA.id,
    roomId: roomA3.id,
    checkInDate: isoDay(5),
    checkOutDate: isoDay(7),
    adults: 2,
  });

  const inv3Res = await request('POST', '/invoices', {
    token: recAToken,
    body: { bookingId: b3.id, issueImmediately: true },
  });
  assert.strictEqual(inv3Res.status, 201);
  const inv3 = inv3Res.body.data.invoice;

  const voidInv3Res = await request('PATCH', `/invoices/${inv3.id}/void`, {
    token: mgrAToken,
    body: { reason: 'Guest cancelled stay' },
  });
  assert.strictEqual(voidInv3Res.status, 200);

  const cancelB3Res = await request('PATCH', `/bookings/${b3.id}/cancel`, {
    token: mgrAToken,
    body: { reason: 'Plans changed' },
  });
  assert.strictEqual(cancelB3Res.status, 200);

  // Also record a failed payment directly in DB for Hotel A to verify failed payments are NOT counted in received totals
  await Payment.create({
    hotelId: hotelA.id,
    bookingId: b2.id,
    invoiceId: inv2.id,
    guestId: guest1.id,
    amount: 250,
    currency: 'USD',
    method: 'card',
    status: 'failed',
    referenceNumber: `FAIL-${Date.now()}`,
    paidAt: new Date(),
    processedBy: recA.id,
  });

  // Stay 4 (Hotel A, Guest 1): Upcoming confirmed booking arriving tomorrow (unbilled balance $220)
  const b4 = await createConfirmedBooking(recAToken, {
    hotelId: hotelA.id,
    guestId: guest1.id,
    roomTypeId: rtA.id,
    roomId: roomA3.id,
    checkInDate: isoDay(1),
    checkOutDate: isoDay(2),
    adults: 1,
  }); // subtotal 200, tax 20, total 220, balanceDue 220

  // Stay B1 (Hotel B, Guest 2): 1 night @ $300 + 10% tax = $330, paid $330
  const bB1 = await createConfirmedBooking(mgrBToken, {
    hotelId: hotelB.id,
    guestId: guest2.id,
    roomTypeId: rtB.id,
    roomId: roomB1.id,
    checkInDate: isoDay(0),
    checkOutDate: isoDay(1),
    adults: 1,
  });
  const invB1Res = await request('POST', '/invoices', {
    token: mgrBToken,
    body: { bookingId: bB1.id, issueImmediately: true },
  });
  assert.strictEqual(invB1Res.status, 201);
  const payB1Res = await request('POST', '/payments', {
    token: mgrBToken,
    body: {
      bookingId: bB1.id,
      invoiceId: invB1Res.body.data.invoice.id,
      amount: 330,
      method: 'cash',
      referenceNumber: `PAY-KYOTO-${Date.now()}`,
    },
  });
  assert.strictEqual(payB1Res.status, 201);

  // Assign a housekeeping task to hkA1 (checkout cleaning was auto-created on b1 checkout; let's create & start one too)
  const hkTaskRes = await request('POST', '/housekeeping', {
    token: mgrAToken,
    body: {
      hotelId: hotelA.id,
      roomId: roomA3.id,
      taskType: 'regularCleaning',
      priority: 'high',
      assignedTo: hkA1.id,
    },
  });
  assert.strictEqual(hkTaskRes.status, 201);
  const hkTask = hkTaskRes.body.data.task;

  const hkStartRes = await request('PATCH', `/housekeeping/${hkTask.id}/status`, {
    token: hkA1Token,
    body: { status: 'inProgress' },
  });
  assert.strictEqual(hkStartRes.status, 200);

  // Maintenance ticket in Hotel A
  const maintRes = await request('POST', '/maintenance', {
    token: hkA1Token,
    body: {
      hotelId: hotelA.id,
      roomId: roomA3.id,
      location: 'Room 103 Balcony',
      category: 'electrical',
      issue: 'Balcony sconce flickering',
      priority: 'medium',
      blocksRoom: false,
    },
  });
  assert.strictEqual(maintRes.status, 201);

  // ── 3. Dashboard Analytics & Cross-Role/Hotel Isolation ────────────────────
  {
    // Super Admin Dashboard
    const superDashRes = await request('GET', '/dashboard/super-admin', { token: superToken });
    assert.strictEqual(superDashRes.status, 200);
    const sd = superDashRes.body.data.dashboard;
    assert.strictEqual(sd.hotels.total, 3);
    assert.strictEqual(sd.hotels.active, 2);
    assert.strictEqual(sd.hotels.inactive, 1);
    assert.strictEqual(sd.guests.total, 2);
    // Hotel A billed: 440 + 770 = 1210 (inv3 voided!). Hotel B billed: 330. Total = 1540.
    assert.strictEqual(sd.financials.billedRevenue, 1540);
    // Gross payments: 440 + 500 + 330 = 1270 (failed 250 excluded!). Refunds = 100. Net = 1170.
    assert.strictEqual(sd.financials.grossPaymentsReceived, 1270);
    assert.strictEqual(sd.financials.refundsInPeriod, 100);
    assert.strictEqual(sd.financials.netPaymentsReceived, 1170);
    // Outstanding: inv2 balanceDue 370 + b4 unbilled 220 = 590.
    assert.strictEqual(sd.financials.invoicedBalanceDue, 370);
    assert.strictEqual(sd.financials.unbilledBookingBalanceDue, 220);
    assert.strictEqual(sd.financials.outstandingBalance, 590);

    // Hotel Admin A Dashboard
    const haDashRes = await request('GET', `/dashboard/hotel-admin?hotelId=${hotelA.id}`, {
      token: adminAToken,
    });
    assert.strictEqual(haDashRes.status, 200);
    const ha = haDashRes.body.data.dashboard;
    assert.strictEqual(ha.rooms.totalActive, 3);
    assert.strictEqual(ha.rooms.occupied, 1); // roomA2 is checkedIn
    assert.strictEqual(ha.financials.billedRevenue, 1210);
    assert.strictEqual(ha.financials.roomRevenue, 1000); // 400 + 600
    assert.strictEqual(ha.financials.serviceRevenue, 100); // spa charge on inv2
    assert.strictEqual(ha.financials.taxAmount, 110); // 40 + 70
    assert.strictEqual(ha.financials.grossPaymentsReceived, 940); // 440 + 500
    assert.strictEqual(ha.financials.refundsInPeriod, 100);
    assert.strictEqual(ha.financials.netPaymentsReceived, 840);
    assert.strictEqual(ha.financials.invoicedBalanceDue, 370);
    assert.strictEqual(ha.financials.outstandingBalance, 590);
    assert.strictEqual(ha.cancellations.countInPeriod, 1);

    // Cross-hotel isolation: Hotel Admin A blocked from Hotel B dashboard
    const haCross = await request('GET', `/dashboard/hotel-admin?hotelId=${hotelB.id}`, {
      token: adminAToken,
    });
    assert.strictEqual(haCross.status, 403);

    // Manager A Dashboard
    const mgrDashRes = await request('GET', '/dashboard/manager', { token: mgrAToken });
    assert.strictEqual(mgrDashRes.status, 200);
    const md = mgrDashRes.body.data.dashboard;
    assert.strictEqual(md.operations.checkedInNow, 1);
    assert.strictEqual(md.maintenance.openBacklog, 1);

    // Receptionist A Dashboard
    const recDashRes = await request('GET', '/dashboard/receptionist', { token: recAToken });
    assert.strictEqual(recDashRes.status, 200);
    const rd = recDashRes.body.data.dashboard;
    assert.strictEqual(rd.currentOccupancy.occupiedRooms, 1);
    assert.strictEqual(rd.openServiceRequests, 1);
    // Receptionist denied Hotel Admin & Super Admin dashboards
    assert.strictEqual(
      (await request('GET', '/dashboard/hotel-admin', { token: recAToken })).status,
      403
    );
    assert.strictEqual(
      (await request('GET', '/dashboard/super-admin', { token: recAToken })).status,
      403
    );

    // Housekeeping Dashboard (privacy: no financial/guest PII, scoped to hkA1)
    const hkDashRes = await request('GET', '/dashboard/housekeeping', { token: hkA1Token });
    assert.strictEqual(hkDashRes.status, 200);
    const hkd = hkDashRes.body.data.dashboard;
    assert.strictEqual(hkd.inProgressTasks, 1);
    assert.strictEqual(hkd.financials, undefined);
    assert.strictEqual(hkd.guests, undefined);
    assert.strictEqual(
      (await request('GET', '/dashboard/receptionist', { token: hkA1Token })).status,
      403
    );

    // Guest 1 Dashboard (isolated to Guest 1)
    const g1DashRes = await request('GET', '/dashboard/guest', { token: guest1Token });
    assert.strictEqual(g1DashRes.status, 200);
    const gd = g1DashRes.body.data.dashboard;
    assert.strictEqual(gd.currentStay.bookingNumber, b2.bookingNumber);
    assert.strictEqual(gd.upcomingReservations.count, 1);
    assert.strictEqual(gd.upcomingReservations.items[0].bookingNumber, b4.bookingNumber);
    assert.strictEqual(gd.pastStaysCount, 1);
    assert.strictEqual(gd.paymentBalance.totalBilled, 1210);
    assert.strictEqual(gd.paymentBalance.grossPaid, 940);
    assert.strictEqual(gd.paymentBalance.totalRefunded, 100);
    assert.strictEqual(gd.paymentBalance.netPaid, 840);
    assert.strictEqual(gd.paymentBalance.balanceDue, 590); // 370 inv2 + 220 unbilled b4
    assert.strictEqual(gd.recentServiceRequests.length, 1);
    assert.strictEqual(
      (await request('GET', '/dashboard/manager', { token: guest1Token })).status,
      403
    );

    pass('3. Role-specific dashboards match DB records & enforce cross-hotel/role isolation');
  }

  // ── 4. Reporting APIs & Date-Range Filtering ───────────────────────────────
  {
    // Unauthorized roles denied access to reports
    for (const badToken of [recAToken, hkA1Token, guest1Token]) {
      const r = await request('GET', '/reports/revenue', { token: badToken });
      assert.strictEqual(r.status, 403);
    }

    // Cross-hotel isolation on reports
    const crossRep = await request('GET', `/reports/revenue?hotelId=${hotelB.id}`, {
      token: mgrAToken,
    });
    assert.strictEqual(crossRep.status, 403);

    // Historical booking & invoice created 45 days ago to verify date-range filtering
    const oldDate = new Date();
    oldDate.setUTCDate(oldDate.getUTCDate() - 45);
    await Invoice.create({
      invoiceNumber: `INV-OLD-${Date.now()}`,
      hotelId: hotelA.id,
      bookingId: new mongoose.Types.ObjectId(),
      guestId: guest2.id,
      currency: 'USD',
      taxRate: 10,
      lineItems: [
        { description: 'Historic stay', quantity: 1, unitPrice: 500, total: 500, category: 'room' },
      ],
      subtotal: 500,
      taxAmount: 50,
      discountAmount: 0,
      totalAmount: 550,
      amountPaid: 550,
      balanceDue: 0,
      status: 'paid',
      issuedAt: oldDate,
      createdAt: oldDate,
      updatedAt: oldDate,
    });

    // Recent 7-day range excludes the 45-day-old invoice
    const recentFrom = isoDay(-7);
    const recentTo = isoDay(0);
    const revRecent = await request(
      'GET',
      `/reports/revenue?from=${recentFrom}&to=${recentTo}&groupBy=day`,
      { token: mgrAToken }
    );
    assert.strictEqual(revRecent.status, 200);
    assert.strictEqual(revRecent.body.data.report.summary.billedRevenue, 1210);
    assert.strictEqual(revRecent.body.data.report.summary.voidedInvoicesCount, 1);
    assert.strictEqual(revRecent.body.data.report.summary.refundsInPeriod, 100);
    assert.strictEqual(revRecent.body.data.report.summary.netPaymentsReceived, 840);
    assert(revRecent.body.data.report.series.length >= 1);

    // Wide 60-day range includes the 45-day-old invoice (1210 + 550 = 1760)
    const revWide = await request(
      'GET',
      `/reports/revenue?from=${isoDay(-60)}&to=${isoDay(0)}`,
      { token: mgrAToken }
    );
    assert.strictEqual(revWide.status, 200);
    assert.strictEqual(revWide.body.data.report.summary.billedRevenue, 1760);

    // Check remaining 7 report endpoints for Hotel A (Manager A) and Super Admin
    const occRes = await request(
      'GET',
      `/reports/occupancy?from=${isoDay(0)}&to=${isoDay(2)}`,
      { token: mgrAToken }
    );
    assert.strictEqual(occRes.status, 200);
    assert.strictEqual(occRes.body.data.report.summary.activeRoomsCount, 3);
    // b1 (2 nights), b2 (3 nights), b4 (1 night inside [0, 2]) => 6 booked nights out of 9 available
    assert.strictEqual(occRes.body.data.report.summary.bookedRoomNights, 6);

    const bkRep = await request('GET', '/reports/bookings?page=1&limit=2', { token: mgrAToken });
    assert.strictEqual(bkRep.status, 200);
    assert.strictEqual(bkRep.body.data.summary.totalBookings, 4);
    assert.strictEqual(bkRep.body.data.summary.cancellationCount, 1);
    assert.strictEqual(bkRep.body.data.bookings.length, 2);
    assert.strictEqual(bkRep.body.meta.totalCount, 4);

    const payRep = await request('GET', '/reports/payments', { token: mgrAToken });
    assert.strictEqual(payRep.status, 200);
    assert.strictEqual(payRep.body.data.summary.grossPaymentsReceived, 940);
    assert.strictEqual(payRep.body.data.summary.refundsInPeriod, 100);
    assert.strictEqual(payRep.body.data.summary.netPaymentsReceived, 840);
    assert.strictEqual(payRep.body.data.summary.failedPaymentsCount, 1);

    const roomsRep = await request('GET', '/reports/rooms', { token: mgrAToken });
    assert.strictEqual(roomsRep.status, 200);
    assert.strictEqual(roomsRep.body.data.rooms.length, 3);

    const guestsRep = await request('GET', '/reports/guests', { token: mgrAToken });
    assert.strictEqual(guestsRep.status, 200);
    assert(guestsRep.body.data.guests.length >= 1);

    const hkRep = await request('GET', '/reports/housekeeping', { token: mgrAToken });
    assert.strictEqual(hkRep.status, 200);
    assert(hkRep.body.data.summary.totalTasks >= 2);

    const maintRep = await request('GET', '/reports/maintenance', { token: mgrAToken });
    assert.strictEqual(maintRep.status, 200);
    assert.strictEqual(maintRep.body.data.summary.totalTickets, 1);

    // Super Admin platform-wide vs hotel-filtered report
    const superRevAll = await request('GET', `/reports/revenue?from=${recentFrom}&to=${recentTo}`, {
      token: superToken,
    });
    assert.strictEqual(superRevAll.status, 200);
    assert.strictEqual(superRevAll.body.data.report.summary.billedRevenue, 1540);

    const superRevB = await request(
      'GET',
      `/reports/revenue?hotelId=${hotelB.id}&from=${recentFrom}&to=${recentTo}`,
      { token: superToken }
    );
    assert.strictEqual(superRevB.status, 200);
    assert.strictEqual(superRevB.body.data.report.summary.billedRevenue, 330);

    pass('4. All 8 reporting endpoints, date-range filtering, pagination & financial accuracy');
  }

  // ── 5. Guest Feedback Ownership, Validation & Moderation ───────────────────
  {
    // Guest 1 cannot review an active (not yet checked-out) or another guest's booking
    const badStayFb = await request('POST', '/feedback', {
      token: guest1Token,
      body: {
        bookingId: b2.id,
        overallRating: 5,
        title: 'Still checked in',
        comment: 'Trying to review before checkout.',
      },
    });
    assert.strictEqual(badStayFb.status, 400);

    const wrongOwnerFb = await request('POST', '/feedback', {
      token: guest2Token,
      body: {
        bookingId: b1.id,
        overallRating: 1,
        title: 'Not my stay',
        comment: 'Trying to review someone else stay.',
      },
    });
    assert.strictEqual(wrongOwnerFb.status, 403);

    // Staff cannot submit guest feedback
    const staffFb = await request('POST', '/feedback', {
      token: mgrAToken,
      body: {
        bookingId: b1.id,
        overallRating: 5,
        title: 'Fake staff review',
        comment: 'Staff should not create guest reviews.',
      },
    });
    assert.strictEqual(staffFb.status, 403);

    // Guest 1 submits valid feedback for checked-out stay b1
    const fbCreateRes = await request('POST', '/feedback', {
      token: guest1Token,
      body: {
        bookingId: b1.id,
        overallRating: 5,
        ratings: { cleanliness: 5, service: 5, comfort: 5, location: 5, valueForMoney: 4 },
        title: 'Exceptional lakeside sanctuary',
        comment: 'Immaculate suite and effortless arrival.',
      },
    });
    assert.strictEqual(fbCreateRes.status, 201, JSON.stringify(fbCreateRes.body));
    const fb1 = fbCreateRes.body.data.feedback;
    assert.strictEqual(fb1.isVerified, true);
    assert.strictEqual(fb1.hotelId, hotelA.id);

    // Duplicate feedback for same booking prevented
    const dupFb = await request('POST', '/feedback', {
      token: guest1Token,
      body: {
        bookingId: b1.id,
        overallRating: 4,
        title: 'Second review',
        comment: 'Duplicate submission test.',
      },
    });
    assert.strictEqual(dupFb.status, 409);

    // Guest 2 cannot view Guest 1's feedback
    assert.strictEqual(
      (await request('GET', `/feedback/${fb1.id}`, { token: guest2Token })).status,
      403
    );
    // Guest 2 listing /feedback sees 0 entries
    const g2List = await request('GET', '/feedback', { token: guest2Token });
    assert.strictEqual(g2List.status, 200);
    assert.strictEqual(g2List.body.data.feedback.length, 0);

    // Housekeeping denied feedback
    assert.strictEqual(
      (await request('GET', '/feedback', { token: hkA1Token })).status,
      403
    );

    // Cross-hotel manager B cannot view or respond to Hotel A feedback
    assert.strictEqual(
      (await request('GET', `/feedback/${fb1.id}`, { token: mgrBToken })).status,
      403
    );
    assert.strictEqual(
      (
        await request('PATCH', `/feedback/${fb1.id}/respond`, {
          token: mgrBToken,
          body: { managementReply: 'Cross hotel hijack' },
        })
      ).status,
      403
    );

    // Receptionist A can read feedback, but CANNOT reply or moderate
    assert.strictEqual(
      (await request('GET', `/feedback/${fb1.id}`, { token: recAToken })).status,
      200
    );
    assert.strictEqual(
      (
        await request('PATCH', `/feedback/${fb1.id}/respond`, {
          token: recAToken,
          body: { managementReply: 'Receptionist reply' },
        })
      ).status,
      403
    );
    assert.strictEqual(
      (
        await request('PATCH', `/feedback/${fb1.id}/moderate`, {
          token: recAToken,
          body: { isPublic: false },
        })
      ).status,
      403
    );

    // Unauthorized edit/delete routes do not exist (404)
    assert.strictEqual(
      (await request('DELETE', `/feedback/${fb1.id}`, { token: guest1Token })).status,
      404
    );
    assert.strictEqual(
      (
        await request('PATCH', `/feedback/${fb1.id}`, {
          token: adminAToken,
          body: { overallRating: 1 },
        })
      ).status,
      404
    );

    // Hotel Admin A responds and moderates
    const replyRes = await request('PATCH', `/feedback/${fb1.id}/respond`, {
      token: adminAToken,
      body: { managementReply: 'Thank you Eleanor, we look forward to welcoming you back.' },
    });
    assert.strictEqual(replyRes.status, 200);
    assert.strictEqual(
      replyRes.body.data.feedback.managementReply,
      'Thank you Eleanor, we look forward to welcoming you back.'
    );

    // Public listing shows published review without guest email PII
    const pubBefore = await request('GET', `/feedback/public/${hotelA.id}`);
    assert.strictEqual(pubBefore.status, 200);
    assert.strictEqual(pubBefore.body.data.feedback.length, 1);
    assert.strictEqual(pubBefore.body.data.feedback[0].guestDisplayName, 'Eleanor V.');
    assert.strictEqual(pubBefore.body.data.feedback[0].guest, undefined);

    const pubGlobalBefore = await request('GET', '/feedback/public?limit=10');
    assert.strictEqual(pubGlobalBefore.status, 200);
    assert.strictEqual(pubGlobalBefore.body.data.feedback.length, 1);
    assert.strictEqual(pubGlobalBefore.body.data.feedback[0].hotel.name, hotelA.name);
    assert.strictEqual(pubGlobalBefore.body.data.feedback[0].guestDisplayName, 'Eleanor V.');
    assert.strictEqual(pubGlobalBefore.body.data.feedback[0].guest, undefined);

    // Hotel Admin hides review via moderation -> hidden from public endpoint
    const modRes = await request('PATCH', `/feedback/${fb1.id}/moderate`, {
      token: adminAToken,
      body: { moderationStatus: 'hidden', isPublic: false, moderationNote: 'Hidden for test' },
    });
    assert.strictEqual(modRes.status, 200);
    assert.strictEqual(modRes.body.data.feedback.isPublic, false);

    const pubAfter = await request('GET', `/feedback/public/${hotelA.id}`);
    assert.strictEqual(pubAfter.status, 200);
    assert.strictEqual(pubAfter.body.data.feedback.length, 0);

    const pubGlobalAfter = await request('GET', '/feedback/public?limit=10');
    assert.strictEqual(pubGlobalAfter.status, 200);
    assert.strictEqual(pubGlobalAfter.body.data.feedback.length, 0);

    // Feedback summary
    const fbSum = await request('GET', '/feedback/summary', { token: mgrAToken });
    assert.strictEqual(fbSum.status, 200);
    assert.strictEqual(fbSum.body.data.summary.totalReviews, 1);
    assert.strictEqual(fbSum.body.data.summary.averageOverallRating, 5);
    assert.strictEqual(fbSum.body.data.summary.responseRate, 100);

    pass('5. Guest feedback validation, ownership, public sanitization & moderation');
  }

  // ── 6. Audit Log Read APIs, Scoping, Immutability & Redaction ──────────────
  {
    await sleep(200); // wait for async res.on('finish') audit writes

    // Unauthorized roles denied
    for (const badToken of [recAToken, hkA1Token, guest1Token]) {
      assert.strictEqual((await request('GET', '/audit-logs', { token: badToken })).status, 403);
    }

    // Super Admin can read platform-wide logs & system logs (hotelId: null)
    const superLogs = await request('GET', '/audit-logs?limit=50', { token: superToken });
    assert.strictEqual(superLogs.status, 200);
    assert(superLogs.body.data.auditLogs.length >= 10);
    const systemLog = superLogs.body.data.auditLogs.find((l) => l.hotelId === null);
    assert(systemLog, 'Expected at least one platform-level audit log with hotelId=null');

    // Filter by action, module, hotelId, actorId, date range
    const filteredLogs = await request(
      'GET',
      `/audit-logs?hotelId=${hotelA.id}&module=settings&action=settings.hotelUpdated&from=${isoDay(-1)}&to=${isoDay(1)}`,
      { token: adminAToken }
    );
    assert.strictEqual(filteredLogs.status, 200);
    assert(filteredLogs.body.data.auditLogs.length >= 2);
    for (const log of filteredLogs.body.data.auditLogs) {
      assert.strictEqual(log.hotelId, hotelA.id);
      assert.strictEqual(log.module, 'settings');
    }

    // Detail endpoint
    const targetLogId = filteredLogs.body.data.auditLogs[0].id;
    const detailRes = await request('GET', `/audit-logs/${targetLogId}`, { token: adminAToken });
    assert.strictEqual(detailRes.status, 200);
    assert.strictEqual(detailRes.body.data.auditLog.id, targetLogId);

    // Hotel Admin / Manager A CANNOT access Hotel B logs or platform system logs (hotelId: null)
    assert.strictEqual(
      (await request('GET', `/audit-logs?hotelId=${hotelB.id}`, { token: adminAToken })).status,
      403
    );
    assert.strictEqual(
      (await request('GET', `/audit-logs/${systemLog.id}`, { token: adminAToken })).status,
      403
    );
    const hotelALogs = await request('GET', '/audit-logs?limit=100', { token: adminAToken });
    assert.strictEqual(hotelALogs.status, 200);
    assert(
      hotelALogs.body.data.auditLogs.every((l) => l.hotelId === hotelA.id),
      'Manager A must only see Hotel A audit logs'
    );

    // Immutability at HTTP layer: no POST/PUT/PATCH/DELETE endpoints
    assert.strictEqual(
      (await request('POST', '/audit-logs', { token: superToken, body: { action: 'fake' } })).status,
      404
    );
    assert.strictEqual(
      (await request('PATCH', `/audit-logs/${targetLogId}`, { token: superToken, body: { action: 'hacked' } })).status,
      404
    );
    assert.strictEqual(
      (await request('DELETE', `/audit-logs/${targetLogId}`, { token: superToken })).status,
      404
    );

    // Immutability at Mongoose layer
    let updateRejected = false;
    try {
      await AuditLog.updateOne({ _id: targetLogId }, { $set: { action: 'tampered' } });
    } catch (err) {
      updateRejected = /immutable/i.test(err.message);
    }
    assert(updateRejected, 'AuditLog.updateOne must reject mutation');

    let deleteRejected = false;
    try {
      await AuditLog.deleteOne({ _id: targetLogId });
    } catch (err) {
      deleteRejected = /immutable/i.test(err.message);
    }
    assert(deleteRejected, 'AuditLog.deleteOne must reject deletion');

    // Verify no secrets leaked in audit logs
    const serialized = JSON.stringify(superLogs.body.data.auditLogs);
    assert(!serialized.includes(staffPassword), 'Staff password leaked in audit logs');
    assert(!serialized.includes(guestPassword), 'Guest password leaked in audit logs');
    assert(!serialized.includes('"passwordHash"'), 'passwordHash leaked in audit logs');

    pass('6. Audit log filtering, hotel/platform scoping, immutability & secret redaction');
  }

  // ── 7. System Administration Summary & Health ──────────────────────────────
  {
    // Only Super Admin allowed
    for (const nonSuper of [adminAToken, mgrAToken, recAToken, hkA1Token, guest1Token]) {
      assert.strictEqual((await request('GET', '/admin/summary', { token: nonSuper })).status, 403);
      assert.strictEqual((await request('GET', '/admin/health', { token: nonSuper })).status, 403);
    }

    const sumRes = await request('GET', '/admin/summary', { token: superToken });
    assert.strictEqual(sumRes.status, 200);
    assert.strictEqual(sumRes.body.data.summary.hotels.total, 3);
    assert.strictEqual(sumRes.body.data.summary.hotels.active, 2);
    assert.strictEqual(sumRes.body.data.summary.systemSettings.brandName, 'LuxuryStay Collection');

    const healthRes = await request('GET', '/admin/health', { token: superToken });
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthRes.body.data.health.status, 'healthy');
    assert.strictEqual(healthRes.body.data.health.database.state, 'connected');
    assert(!JSON.stringify(healthRes.body).includes('mongodb://'), 'DB URI must never be exposed');

    pass('7. System administration summary, health diagnostics & Super Admin enforcement');
  }

  console.log(`\nAll ${results.length} Phase 5 verification suites PASSED.`);
};

runSuite()
  .catch((err) => {
    console.error('\n[FAIL] Verification failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect().catch(() => {});
    }
  });
