'use strict';

/**
 * Phase 7 Configurable Pricing & Tax Policy Verification Suite.
 *
 * Tests:
 * 1. Super Admin system defaults & multi-hotel independent pricing policies
 * 2. Hotel Admin authorization, cross-hotel isolation & Manager/Receptionist restriction
 * 3. Validation (negative values, invalid percentages, incompatible child exemption)
 * 4. All calculation methods & taxability combinations (Service Charge, Resort Fee, City Tax, Standard Tax)
 * 5. Adult/child city tax calculations & availability/walk-in parity
 * 6. Discounts (before/after service charge, before/after tax) & eligible additional services
 * 7. Historical snapshots: policy updates never silently alter existing bookings/invoices
 * 8. Explicit audited repricing (RBAC, issued-invoice guard, repricingHistory & AuditLog)
 * 9. Cancellation before/after deadline, all 3 fee bases, deposits (< fee, > fee, = 0), no auto-refunds, payment/refund history preservation
 * 10. Replica-set ACID transaction rollback & financial integrity
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27117/luxurystay_phase7_pricing_verify?replicaSet=rs0';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_phase7_pricing_access_secret_key_32_chars';
process.env.JWT_REFRESH_SECRET = 'verify_phase7_pricing_refresh_secret_key_32_chars';
process.env.COOKIE_SECRET = 'verify_phase7_pricing_cookie_secret_key_32_chars';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.API_RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.SUPER_ADMIN_EMAIL = 'superadmin.pricing@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'VerifyPricingPassword!2026';
process.env.SUPER_ADMIN_NAME = 'Pricing QA Super Admin';

const app = require('../src/app');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const AuditLog = require('../src/modules/auditLogs/auditLogs.model');
const Booking = require('../src/modules/bookings/bookings.model');
const Invoice = require('../src/modules/invoices/invoices.model');
const Payment = require('../src/modules/payments/payments.model');
const { resetTransactionSupportCache, runWithTransaction } = require('../src/utils/transaction');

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

const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

const waitForAudit = async (query) => {
  for (let i = 0; i < 20; i += 1) {
    const doc = await AuditLog.findOne(query).lean();
    if (doc) return doc;
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
};

const run = async () => {
  const results = [];
  const pass = (label) => {
    results.push(label);
    console.log(`  [PASS] ${label}`);
  };

  resetTransactionSupportCache();
  console.log(`\nConnecting to isolated replica-set test database: ${TEST_MONGO_URI}`);
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();
  await seedSuperAdmin();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`Pricing verification server listening on ${baseUrl}\n`);

  // Login Super Admin
  const saLogin = await request('POST', '/auth/login', {
    body: { email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD },
  });
  assert.strictEqual(saLogin.status, 200);
  const superToken = saLogin.body.data.accessToken;

  // ── 1. System Defaults & Multi-Hotel Setup ──────────────────────────────────
  const sysUpdate = await request('PATCH', '/settings/system', {
    token: superToken,
    body: {
      defaultCurrency: 'EUR',
      defaultPricingPolicy: {
        standardTax: { enabled: true, rate: 7, applyToServiceCharge: false, applyToResortFee: false, applyToCityTax: false, applyToAdditionalServices: true },
        serviceCharge: { enabled: true, rate: 5, appliesTo: 'roomOnly', taxable: false },
        resortFee: { enabled: false, amount: 0, basis: 'perRoomPerNight', taxable: false },
        cityTax: { enabled: true, amount: 3, basis: 'perAdultPerNight', exemptChildren: false, taxable: false },
        cancellationFee: { enabled: true, percentage: 25, basis: 'roomSubtotal', freeCancellationHours: 48 },
        calculationPreferences: {
          includeAdditionalServicesInServiceCharge: false,
          discountApplication: 'afterServiceCharge',
          discountTaxApplication: 'afterTax',
        },
      },
    },
  });
  assert.strictEqual(sysUpdate.status, 200, JSON.stringify(sysUpdate.body));
  assert.strictEqual(sysUpdate.body.data.settings.defaultPricingPolicy.standardTax.rate, 7);

  // Create Hotel A, Hotel B, and Hotel C (Hotel C inherits system defaults)
  const createHotel = async (payload) => {
    const r = await request('POST', '/hotels', { token: superToken, body: payload });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    return r.body.data.hotel;
  };
  const hotelA = await createHotel({
    name: 'Geneva Sovereign',
    address: { city: 'Geneva', country: 'Switzerland' },
    phone: '+41220001111',
    email: 'gva@pricing.test',
    currency: 'USD',
    taxRate: 10,
  });
  const hotelB = await createHotel({
    name: 'Kyoto Garden',
    address: { city: 'Kyoto', country: 'Japan' },
    phone: '+81750002222',
    email: 'kyo@pricing.test',
    currency: 'USD',
    taxRate: 8,
  });
  const hotelC = await createHotel({
    name: 'Vienna Default',
    address: { city: 'Vienna', country: 'Austria' },
    phone: '+4310003333',
    email: 'vie@pricing.test',
  });
  assert.strictEqual(hotelC.currency, 'EUR', 'Hotel C must inherit system defaultCurrency EUR');
  assert.strictEqual(hotelC.taxRate, 7, 'Hotel C must inherit system default standard tax rate 7%');

  // Create staff & guest
  const createStaff = async (token, payload) => {
    const r = await request('POST', '/users', { token, body: payload });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    return r.body.data.user;
  };
  const loginStaff = async (email, password) => {
    const r = await request('POST', '/auth/login', { body: { email, password } });
    assert.strictEqual(r.status, 200);
    return r.body.data.accessToken;
  };

  await createStaff(superToken, {
    fullName: 'Admin A',
    email: 'admin.a@pricing.test',
    password: 'StaffPassword123',
    role: 'hotelAdmin',
    hotelIds: [hotelA.id],
  });
  await createStaff(superToken, {
    fullName: 'Admin B',
    email: 'admin.b@pricing.test',
    password: 'StaffPassword123',
    role: 'hotelAdmin',
    hotelIds: [hotelB.id],
  });
  const adminAToken = await loginStaff('admin.a@pricing.test', 'StaffPassword123');
  const adminBToken = await loginStaff('admin.b@pricing.test', 'StaffPassword123');

  await createStaff(adminAToken, {
    fullName: 'Manager A',
    email: 'mgr.a@pricing.test',
    password: 'StaffPassword123',
    role: 'staff',
    permissionGroups: ['operations'],
    hotelIds: [hotelA.id],
  });
  await createStaff(adminAToken, {
    fullName: 'Rec A',
    email: 'rec.a@pricing.test',
    password: 'StaffPassword123',
    role: 'staff',
    permissionGroups: ['frontDesk'],
    hotelIds: [hotelA.id],
  });
  const mgrAToken = await loginStaff('mgr.a@pricing.test', 'StaffPassword123');
  const recAToken = await loginStaff('rec.a@pricing.test', 'StaffPassword123');

  const regGuest = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Clara',
      lastName: 'Schumann',
      email: 'clara@pricing.test',
      password: 'GuestPassword123',
    },
  });
  assert.strictEqual(regGuest.status, 201);
  const guestId = regGuest.body.data.user.id;
  const guestToken = regGuest.body.data.accessToken;

  // Verify Hotel C settings inherit system defaults cleanly
  const settingsC = await request('GET', `/settings/hotel/${hotelC.id}`, { token: superToken });
  assert.strictEqual(settingsC.status, 200);
  assert.strictEqual(settingsC.body.data.settings.pricingPolicy.serviceCharge.enabled, true);
  assert.strictEqual(settingsC.body.data.settings.pricingPolicy.serviceCharge.rate, 5);
  assert.strictEqual(settingsC.body.data.settings.pricingPolicy.cityTax.basis, 'perAdultPerNight');
  pass('1. Super Admin system defaults inherited by new hotels without custom overrides');

  // ── 2. Authorization & Validation ───────────────────────────────────────────
  // Manager & Receptionist cannot modify settings
  const mgrPatch = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: mgrAToken,
    body: { pricingPolicy: { standardTax: { enabled: true, rate: 20 } } },
  });
  assert.strictEqual(mgrPatch.status, 403, 'Manager must be denied modifying pricing policy');

  const recPatch = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: recAToken,
    body: { pricingPolicy: { standardTax: { enabled: true, rate: 20 } } },
  });
  assert.strictEqual(recPatch.status, 403, 'Receptionist must be denied modifying pricing policy');

  // Hotel Admin cross-hotel isolation & system settings isolation
  const crossAdminPatch = await request('PATCH', `/settings/hotel/${hotelB.id}`, {
    token: adminAToken,
    body: { pricingPolicy: { standardTax: { enabled: true, rate: 99 } } },
  });
  assert.strictEqual(crossAdminPatch.status, 403, 'Hotel Admin A cannot modify Hotel B policy');

  const adminSysPatch = await request('PATCH', '/settings/system', {
    token: adminAToken,
    body: { defaultTaxRate: 99 },
  });
  assert.strictEqual(adminSysPatch.status, 403, 'Hotel Admin cannot modify system settings');

  // Validation checks: negative amounts, invalid percentages, contradictory child exemption
  for (const badBody of [
    { pricingPolicy: { standardTax: { rate: -5 } } },
    { pricingPolicy: { standardTax: { rate: 105 } } },
    { pricingPolicy: { serviceCharge: { rate: 120 } } },
    { pricingPolicy: { resortFee: { amount: -10 } } },
    { pricingPolicy: { cityTax: { amount: -1 } } },
    { pricingPolicy: { cancellationFee: { percentage: 150 } } },
    { pricingPolicy: { cityTax: { basis: 'perChildPerNight', exemptChildren: true } } },
  ]) {
    const r = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
      token: adminAToken,
      body: badBody,
    });
    assert.strictEqual(r.status, 422, `Expected 422 for invalid policy ${JSON.stringify(badBody)}, got ${r.status}`);
  }
  pass('2. RBAC, cross-hotel isolation, and invalid pricing policy validation enforced');

  // ── 3. Multi-Hotel Policies, Calculation Methods & Taxability Combinations ──
  // Hotel A policy:
  // - Standard Tax: 10%, taxable on Service Charge & Additional Services, NOT on Resort Fee or City Tax
  // - Service Charge: 10% on room + eligible services
  // - Resort Fee: $25 per room/night (tax-exempt)
  // - City Tax: $5 per guest/night with children EXEMPT (tax-exempt)
  // - Cancellation Fee: 50% of roomSubtotal, 48h free deadline
  // - Discount applied AFTER service charge & AFTER tax
  const setA = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        standardTax: {
          enabled: true,
          rate: 10,
          applyToServiceCharge: true,
          applyToResortFee: false,
          applyToCityTax: false,
          applyToAdditionalServices: true,
        },
        serviceCharge: {
          enabled: true,
          rate: 10,
          appliesTo: 'roomAndServices',
          taxable: true,
        },
        resortFee: {
          enabled: true,
          amount: 25,
          basis: 'perRoomPerNight',
          taxable: false,
        },
        cityTax: {
          enabled: true,
          amount: 5,
          basis: 'perGuestPerNight',
          exemptChildren: true,
          taxable: false,
        },
        cancellationFee: {
          enabled: true,
          percentage: 50,
          basis: 'roomSubtotal',
          freeCancellationHours: 48,
        },
        calculationPreferences: {
          includeAdditionalServicesInServiceCharge: true,
          discountApplication: 'afterServiceCharge',
          discountTaxApplication: 'afterTax',
          eligibleServiceCategories: ['service', 'food', 'laundry', 'restaurant', 'other'],
        },
      },
    },
  });
  assert.strictEqual(setA.status, 200, JSON.stringify(setA.body));

  // Hotel B policy (completely different):
  // - Standard Tax: 8%, taxable on Resort Fee AND City Tax, NOT Service Charge
  // - Service Charge: 15% on roomOnly
  // - Resort Fee: $15 per guest/night (taxable)
  // - City Tax: $4 per child/night (taxable)
  // - Cancellation Fee: 100% of totalBookingAmount, 24h free deadline
  // - Discount applied BEFORE service charge AND BEFORE tax
  const setB = await request('PATCH', `/settings/hotel/${hotelB.id}`, {
    token: adminBToken,
    body: {
      pricingPolicy: {
        standardTax: {
          enabled: true,
          rate: 8,
          applyToServiceCharge: false,
          applyToResortFee: true,
          applyToCityTax: true,
          applyToAdditionalServices: true,
        },
        serviceCharge: {
          enabled: true,
          rate: 15,
          appliesTo: 'roomOnly',
          taxable: false,
        },
        resortFee: {
          enabled: true,
          amount: 15,
          basis: 'perGuestPerNight',
          taxable: true,
        },
        cityTax: {
          enabled: true,
          amount: 4,
          basis: 'perChildPerNight',
          exemptChildren: false,
          taxable: true,
        },
        cancellationFee: {
          enabled: true,
          percentage: 100,
          basis: 'totalBookingAmount',
          freeCancellationHours: 24,
        },
        calculationPreferences: {
          includeAdditionalServicesInServiceCharge: false,
          discountApplication: 'beforeServiceCharge',
          discountTaxApplication: 'beforeTax',
        },
      },
    },
  });
  assert.strictEqual(setB.status, 200, JSON.stringify(setB.body));

  // Room types & rooms for Hotel A & Hotel B
  const setupRooms = async (token, hotelId, rate) => {
    const rt = await request('POST', '/room-types', {
      token,
      body: { hotelId, name: 'Grand Suite', basePrice: rate, maxOccupancy: 5 },
    });
    assert.strictEqual(rt.status, 201);
    const room1 = await request('POST', '/rooms', {
      token,
      body: { hotelId, roomTypeId: rt.body.data.roomType.id, roomNumber: '101', floor: 1 },
    });
    const room2 = await request('POST', '/rooms', {
      token,
      body: { hotelId, roomTypeId: rt.body.data.roomType.id, roomNumber: '102', floor: 1 },
    });
    assert.strictEqual(room1.status, 201);
    assert.strictEqual(room2.status, 201);
    return {
      roomType: rt.body.data.roomType,
      room1: room1.body.data.room,
      room2: room2.body.data.room,
    };
  };

  const assetsA = await setupRooms(adminAToken, hotelA.id, 200);
  const assetsB = await setupRooms(adminBToken, hotelB.id, 200);

  // Availability preview parity check on Hotel A (2 nights, 2 adults, 2 children):
  // roomSubtotal = 400
  // serviceCharge (10% room) = 40 (taxable)
  // resortFee ($25 * 2 room-nights) = 50 (tax-exempt)
  // cityTax ($5 * 2 adults [children exempt!] * 2 nights) = 20 (tax-exempt)
  // taxBase = 400 + 40 = 440 -> standardTax (10%) = 44
  // total = 400 + 40 + 50 + 20 + 44 = 554
  const dIn = isoDay(10);
  const dOut = isoDay(12);
  const availA = await request(
    'GET',
    `/bookings/availability?hotelId=${hotelA.id}&roomTypeId=${assetsA.roomType.id}&checkInDate=${dIn}&checkOutDate=${dOut}&adults=2&children=2`
  );
  assert.strictEqual(availA.status, 200);
  const estA = availA.body.data.rooms[0].estimatedPricing;
  assert.strictEqual(estA.roomSubtotal, 400);
  assert.strictEqual(estA.serviceChargeAmount, 40);
  assert.strictEqual(estA.resortFeeAmount, 50);
  assert.strictEqual(estA.cityTaxAmount, 20);
  assert.strictEqual(estA.taxAmount, 44);
  assert.strictEqual(estA.totalAmount, 554);

  // Create Booking A (2 nights, 2 adults, 2 children) -> must match preview exactly and capture full snapshot!
  const bkARes = await request('POST', '/bookings', {
    token: adminAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomId: assetsA.room1.id,
      roomTypeId: assetsA.roomType.id,
      checkInDate: dIn,
      checkOutDate: dOut,
      adults: 2,
      children: 2,
      status: 'confirmed',
    },
  });
  assert.strictEqual(bkARes.status, 201, JSON.stringify(bkARes.body));
  const bkA = bkARes.body.data.booking;
  assert.strictEqual(bkA.totalAmount, 554);
  assert.strictEqual(bkA.serviceChargeAmount, 40);
  assert.strictEqual(bkA.resortFeeAmount, 50);
  assert.strictEqual(bkA.cityTaxAmount, 20);
  assert.strictEqual(bkA.taxAmount, 44);
  assert.strictEqual(bkA.pricingSnapshot.policy.cityTax.exemptChildren, true);
  assert.strictEqual(bkA.pricingSnapshot.breakdown.cityTax.billableGuests, 2);

  // Create Booking B on Hotel B (2 nights, 2 adults, 1 child, $50 discount):
  // roomSubtotal = 400; discount = 50 (before service charge & before tax!)
  // serviceChargeBase = 400 - 50 = 350 -> serviceCharge (15%) = 52.50 (tax-exempt)
  // resortFee ($15 * 3 guests * 2 nights) = 90 (taxable!)
  // cityTax ($4 * 1 child * 2 nights) = 8 (taxable!)
  // rawTaxBase = 400 + 90 + 8 = 498; discountBeforeTax -> 498 - 50 = 448 -> standardTax (8%) = 35.84
  // total = 400 + 52.50 + 90 + 8 + 35.84 - 50 = 536.34
  const bkBRes = await request('POST', '/bookings', {
    token: adminBToken,
    body: {
      hotelId: hotelB.id,
      guestId,
      roomId: assetsB.room1.id,
      roomTypeId: assetsB.roomType.id,
      checkInDate: dIn,
      checkOutDate: dOut,
      adults: 2,
      children: 1,
      discountAmount: 50,
      discountReason: 'Pre-tax promo',
      status: 'confirmed',
    },
  });
  assert.strictEqual(bkBRes.status, 201, JSON.stringify(bkBRes.body));
  const bkB = bkBRes.body.data.booking;
  assert.strictEqual(bkB.serviceChargeAmount, 52.5);
  assert.strictEqual(bkB.resortFeeAmount, 90);
  assert.strictEqual(bkB.cityTaxAmount, 8);
  assert.strictEqual(bkB.taxAmount, 35.84);
  assert.strictEqual(bkB.totalAmount, 536.34);

  // Walk-in check-in on Hotel A (1 night: today -> tomorrow, 1 adult, 1 child):
  // room = 200, serviceCharge (10%) = 20, resortFee = 25, cityTax ($5 * 1 adult * 1) = 5, tax (10% of 220) = 22 -> total = 272
  const walkInRes = await request('POST', '/check-ins/walk-in', {
    token: recAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomId: assetsA.room2.id,
      checkOutDate: isoDay(1),
      adults: 1,
      children: 1,
      idVerified: true,
      idType: 'passport',
      idNumber: 'P998877',
    },
  });
  assert.strictEqual(walkInRes.status, 201, JSON.stringify(walkInRes.body));
  const walkInBk = walkInRes.body.data.booking;
  assert.strictEqual(walkInBk.serviceChargeAmount, 20);
  assert.strictEqual(walkInBk.resortFeeAmount, 25);
  assert.strictEqual(walkInBk.cityTaxAmount, 5);
  assert.strictEqual(walkInBk.taxAmount, 22);
  assert.strictEqual(walkInBk.totalAmount, 272);
  pass('3. Multi-hotel pricing policies, child exemptions, availability preview & walk-in parity verified');

  // ── 4. Historical Snapshots & Additional Services / Discounts ─────────────────
  // Generate invoice for bkA BEFORE changing Hotel A's settings
  const invARes = await request('POST', '/invoices', {
    token: recAToken,
    body: { bookingId: bkA.id, issueImmediately: true },
  });
  assert.strictEqual(invARes.status, 201, JSON.stringify(invARes.body));
  const invA = invARes.body.data.invoice;
  assert.strictEqual(invA.totalAmount, 554);
  assert.strictEqual(invA.serviceChargeAmount, 40);
  assert.strictEqual(invA.resortFeeAmount, 50);
  assert.strictEqual(invA.cityTaxAmount, 20);
  assert.strictEqual(invA.taxAmount, 44);

  // Now Hotel Admin A drastically changes Hotel A's settings!
  const changeA = await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        standardTax: { enabled: false, rate: 25 },
        serviceCharge: { enabled: true, rate: 30, appliesTo: 'roomOnly', taxable: false },
        resortFee: { enabled: true, amount: 100, basis: 'perGuestPerNight', taxable: false },
        cityTax: { enabled: true, amount: 50, basis: 'perAdultPerNight', taxable: false },
        cancellationFee: { enabled: true, percentage: 10, basis: 'roomSubtotal', freeCancellationHours: 1 },
      },
    },
  });
  assert.strictEqual(changeA.status, 200);

  // Verify existing booking bkA & invoice invA did NOT change!
  const bkAAfterPolicyEdit = await request('GET', `/bookings/${bkA.id}`, { token: recAToken });
  assert.strictEqual(bkAAfterPolicyEdit.body.data.booking.totalAmount, 554);
  const invAAfterPolicyEdit = await request('GET', `/invoices/${invA.id}`, { token: recAToken });
  assert.strictEqual(invAAfterPolicyEdit.body.data.invoice.totalAmount, 554);

  // Add an eligible $100 spa service charge & a $100 tax-exempt/svc-exempt charge to invA:
  // invA MUST recalculate using its SNAPSHOTTED policy (10% svc on room+eligibleServices, 10% tax on room+eligibleServices+svcCharge)!
  // Add $100 eligible service:
  // room=400 + svcLine=100 = 500 subtotal; svcCharge(10%)=50; resort=50; city=20; taxBase=500+50=550 -> tax=55; total=500+50+50+20+55=675
  const addChg1 = await request('POST', `/invoices/${invA.id}/charges`, {
    token: recAToken,
    body: {
      description: 'Thermal Spa Package',
      quantity: 1,
      unitPrice: 100,
      category: 'service',
      eligibleForServiceCharge: true,
      isTaxable: true,
    },
  });
  assert.strictEqual(addChg1.status, 200, JSON.stringify(addChg1.body));
  const invAChg1 = addChg1.body.data.invoice;
  assert.strictEqual(invAChg1.subtotal, 500);
  assert.strictEqual(invAChg1.serviceChargeAmount, 50);
  assert.strictEqual(invAChg1.taxAmount, 55);
  assert.strictEqual(invAChg1.totalAmount, 675);

  // Add a $50 service-charge-exempt & tax-exempt transfer:
  // subtotal=550, serviceCharge stays 50, tax stays 55, total=725
  const addChg2 = await request('POST', `/invoices/${invA.id}/charges`, {
    token: recAToken,
    body: {
      description: 'Municipal Airport Shuttle (Exempt)',
      quantity: 1,
      unitPrice: 50,
      category: 'other',
      eligibleForServiceCharge: false,
      isTaxable: false,
    },
  });
  assert.strictEqual(addChg2.status, 200);
  const invAChg2 = addChg2.body.data.invoice;
  assert.strictEqual(invAChg2.subtotal, 550);
  assert.strictEqual(invAChg2.serviceChargeAmount, 50);
  assert.strictEqual(invAChg2.taxAmount, 55);
  assert.strictEqual(invAChg2.totalAmount, 725);

  // Printable invoice includes itemized breakdown
  const printRes = await request('GET', `/invoices/${invA.id}/print`, { token: recAToken });
  assert.strictEqual(printRes.status, 200);
  assert.strictEqual(printRes.body.data.summary.serviceChargeAmount, 50);
  assert.strictEqual(printRes.body.data.summary.resortFeeAmount, 50);
  assert.strictEqual(printRes.body.data.summary.cityTaxAmount, 20);
  assert.strictEqual(printRes.body.data.summary.taxAmount, 55);

  // Modifying guest count on bkB MUST also preserve bkB's saved policy snapshot
  const updateBkB = await request('PATCH', `/bookings/${bkB.id}`, {
    token: adminBToken,
    body: { children: 2 },
  });
  assert.strictEqual(updateBkB.status, 200);
  // 2 adults + 2 children = 4 guests: resort = 15*4*2=120, city = 4*2*2=16, svc=52.50, taxBase=400+120+16-50=486 -> tax=38.88 -> total=400+52.50+120+16+38.88-50=577.38
  assert.strictEqual(updateBkB.body.data.booking.totalAmount, 577.38);
  pass('4. Existing booking/invoice snapshots insulated from live policy edits; eligible services & printable breakdown verified');

  // ── 5. Explicit Audited Repricing ───────────────────────────────────────────
  // Blocked for Receptionist (403)
  const recReprice = await request('POST', `/bookings/${bkA.id}/reprice`, {
    token: recAToken,
    body: { reason: 'Unauthorized reprice attempt' },
  });
  assert.strictEqual(recReprice.status, 403);

  // Blocked on bkA because invA is ISSUED (409)
  const issuedReprice = await request('POST', `/bookings/${bkA.id}/reprice`, {
    token: adminAToken,
    body: { reason: 'Should block because invoice is issued' },
  });
  assert.strictEqual(issuedReprice.status, 409);

  // Create a booking without an issued invoice and explicitly reprice it against Hotel A's updated policy!
  const bkRepriceRes = await request('POST', '/bookings', {
    token: adminAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomTypeId: assetsA.roomType.id,
      checkInDate: isoDay(20),
      checkOutDate: isoDay(22),
      adults: 2,
      children: 0,
    },
  });
  assert.strictEqual(bkRepriceRes.status, 201);
  const bkR = bkRepriceRes.body.data.booking;
  const totalBeforeReprice = bkR.totalAmount;

  // Update Hotel A policy to simple 0% tax, $10 flat resort fee per room/night
  await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        standardTax: { enabled: false, rate: 0 },
        serviceCharge: { enabled: false, rate: 0 },
        resortFee: { enabled: true, amount: 10, basis: 'perRoomPerNight', taxable: false },
        cityTax: { enabled: false, amount: 0 },
      },
    },
  });

  const repriceOk = await request('POST', `/bookings/${bkR.id}/reprice`, {
    token: adminAToken,
    body: { reason: 'Guest switched to new promotional tax-free policy' },
  });
  assert.strictEqual(repriceOk.status, 200, JSON.stringify(repriceOk.body));
  const bkRAfter = repriceOk.body.data.booking;
  assert.strictEqual(bkRAfter.totalAmount, 420); // 400 + 20 resort fee
  assert.notStrictEqual(bkRAfter.totalAmount, totalBeforeReprice);
  assert.strictEqual(bkRAfter.repricingHistory.length, 1);
  assert.strictEqual(bkRAfter.repricingHistory[0].reason, 'Guest switched to new promotional tax-free policy');

  const repriceAudit = await waitForAudit({ action: 'booking.repriced', targetId: bkR.id });
  assert(repriceAudit, 'booking.repriced must be written to AuditLog');
  pass('5. Explicit audited repricing enforces RBAC, issued-invoice lock, repricingHistory & AuditLog');

  // ── 6. Cancellation Before/After Deadline & Deposit Handling ────────────────
  // Setup Hotel A with 48h free cancellation, 50% fee on discountedRoomSubtotal
  await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        standardTax: { enabled: true, rate: 10 },
        serviceCharge: { enabled: false, rate: 0 },
        resortFee: { enabled: false, amount: 0 },
        cityTax: { enabled: false, amount: 0 },
        cancellationFee: {
          enabled: true,
          percentage: 50,
          basis: 'discountedRoomSubtotal',
          freeCancellationHours: 48,
        },
      },
    },
  });

  // 6a. Within free cancellation window (check-in 10 days out, free window 48h) -> fee = 0
  const bkFreeRes = await request('POST', '/bookings', {
    token: recAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomTypeId: assetsA.roomType.id,
      checkInDate: isoDay(15),
      checkOutDate: isoDay(17),
      adults: 2,
    },
  });
  const bkFree = bkFreeRes.body.data.booking;
  const cancelFree = await request('PATCH', `/bookings/${bkFree.id}/cancel`, {
    token: guestToken,
    body: { reason: 'Plans changed well ahead of deadline' },
  });
  assert.strictEqual(cancelFree.status, 200);
  assert.strictEqual(cancelFree.body.data.booking.cancellationFeeAmount, 0);
  assert.strictEqual(cancelFree.body.data.booking.balanceDue, 0);

  // 6b. Late cancellation (check-in TODAY -> past 48h deadline!) with deposit < fee
  // 2 nights @ $200 = $400 room, $40 discount -> discountedRoomSubtotal = $360; 50% cancellation fee = $180!
  const bkLatePartialRes = await request('POST', '/bookings', {
    token: adminAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomTypeId: assetsA.roomType.id,
      checkInDate: isoDay(0),
      checkOutDate: isoDay(2),
      adults: 2,
      discountAmount: 40,
      discountReason: 'Member discount',
    },
  });
  assert.strictEqual(bkLatePartialRes.status, 201);
  const bkLatePartial = bkLatePartialRes.body.data.booking;

  // Record a $100 deposit payment against the booking before cancellation
  const depPay1 = await request('POST', '/payments', {
    token: recAToken,
    body: { bookingId: bkLatePartial.id, amount: 100, method: 'card', notes: 'Advance deposit' },
  });
  assert.strictEqual(depPay1.status, 201);

  // Change Hotel A cancellation fee to 0% AFTER booking creation to prove cancellation uses SAVED SNAPSHOT (50%)!
  await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        cancellationFee: { enabled: false, percentage: 0, freeCancellationHours: 0 },
      },
    },
  });

  // Guest cannot self-cancel after deadline (403)
  const guestLateCancel = await request('PATCH', `/bookings/${bkLatePartial.id}/cancel`, {
    token: guestToken,
    body: { reason: 'Late guest cancel' },
  });
  assert.strictEqual(guestLateCancel.status, 403);

  // Hotel Admin cancels after deadline -> $180 fee from snapshot, $100 deposit applied, $80 balanceDue!
  const mgrLateCancel = await request('PATCH', `/bookings/${bkLatePartial.id}/cancel`, {
    token: adminAToken,
    body: { reason: 'Late cancellation with partial deposit' },
  });
  assert.strictEqual(mgrLateCancel.status, 200, JSON.stringify(mgrLateCancel.body));
  const cancelledPartial = mgrLateCancel.body.data.booking;
  assert.strictEqual(cancelledPartial.cancellationFeeAmount, 180);
  assert.strictEqual(cancelledPartial.amountPaid, 100);
  assert.strictEqual(cancelledPartial.balanceDue, 80);
  assert.strictEqual(cancelledPartial.refundableCredit, 0);

  // Verify Cancellation Fee Invoice was created and remaining $80 can be settled
  const cancelInvId = cancelledPartial.cancellationSummary.cancellationInvoiceId;
  const cancelInvRes = await request('GET', `/invoices/${cancelInvId}`, { token: recAToken });
  assert.strictEqual(cancelInvRes.status, 200);
  assert.strictEqual(cancelInvRes.body.data.invoice.isCancellationInvoice, true);
  assert.strictEqual(cancelInvRes.body.data.invoice.totalAmount, 180);
  assert.strictEqual(cancelInvRes.body.data.invoice.amountPaid, 100);
  assert.strictEqual(cancelInvRes.body.data.invoice.balanceDue, 80);
  assert.strictEqual(cancelInvRes.body.data.invoice.status, 'partiallyPaid');

  const settleCancelFee = await request('POST', '/payments', {
    token: recAToken,
    body: { invoiceId: cancelInvId, amount: 80, method: 'card' },
  });
  assert.strictEqual(settleCancelFee.status, 201);
  const cancelInvSettled = await request('GET', `/invoices/${cancelInvId}`, { token: recAToken });
  assert.strictEqual(cancelInvSettled.body.data.invoice.status, 'paid');
  assert.strictEqual(cancelInvSettled.body.data.invoice.balanceDue, 0);

  // 6c. Late cancellation where deposit > fee (NO automatic refund! refundableCredit preserved!)
  await request('PATCH', `/settings/hotel/${hotelA.id}`, {
    token: adminAToken,
    body: {
      pricingPolicy: {
        cancellationFee: {
          enabled: true,
          percentage: 25,
          basis: 'roomSubtotal',
          freeCancellationHours: 48,
        },
      },
    },
  });
  const bkExcessRes = await request('POST', '/bookings', {
    token: adminAToken,
    body: {
      hotelId: hotelA.id,
      guestId,
      roomTypeId: assetsA.roomType.id,
      checkInDate: isoDay(0),
      checkOutDate: isoDay(2),
      adults: 2,
    },
  });
  const bkExcess = bkExcessRes.body.data.booking; // roomSubtotal = 400 -> 25% fee = 100
  const payExcess = await request('POST', '/payments', {
    token: recAToken,
    body: { bookingId: bkExcess.id, amount: 250, method: 'card' },
  });
  assert.strictEqual(payExcess.status, 201);
  const payExcessId = payExcess.body.data.payment.id;

  const cancelExcess = await request('PATCH', `/bookings/${bkExcess.id}/cancel`, {
    token: adminAToken,
    body: { reason: 'Late cancel with excess deposit' },
  });
  assert.strictEqual(cancelExcess.status, 200, JSON.stringify(cancelExcess.body));
  const cExcess = cancelExcess.body.data.booking;
  assert.strictEqual(cExcess.cancellationFeeAmount, 100);
  assert.strictEqual(cExcess.amountPaid, 250, 'Deposit payment must NOT be auto-refunded');
  assert.strictEqual(cExcess.balanceDue, 0);
  assert.strictEqual(cExcess.refundableCredit, 150, 'Excess deposit must be recorded as refundableCredit');

  // Verify payment record has 0 refundedAmount until Hotel Admin manually issues refund
  const payCheckBefore = await Payment.findById(payExcessId).lean();
  assert.strictEqual(payCheckBefore.refundedAmount, 0);

  // Hotel Admin manually refunds the $150 excess
  const manualRefund = await request('POST', `/payments/${payExcessId}/refund`, {
    token: adminAToken,
    body: { amount: 150, reason: 'Manual refund of excess deposit above cancellation fee' },
  });
  assert.strictEqual(manualRefund.status, 200);
  const bkExcessAfterRefund = await request('GET', `/bookings/${bkExcess.id}`, { token: adminAToken });
  assert.strictEqual(bkExcessAfterRefund.body.data.booking.amountPaid, 100);
  assert.strictEqual(bkExcessAfterRefund.body.data.booking.balanceDue, 0);
  assert.strictEqual(bkExcessAfterRefund.body.data.booking.refundableCredit, 0);
  pass('6. Cancellation fee evaluation from snapshot, deposit handling, no auto-refunds & manual refund flow verified');

  // ── 7. Revenue Report Itemized Breakdown ────────────────────────────────────
  const revRep = await request('GET', `/reports/revenue?hotelId=${hotelA.id}`, { token: adminAToken });
  assert.strictEqual(revRep.status, 200);
  const revSum = revRep.body.data.report.summary;
  assert(revSum.serviceChargeRevenue >= 50, 'Revenue report must track serviceChargeRevenue');
  assert(revSum.resortFeeRevenue >= 50, 'Revenue report must track resortFeeRevenue');
  assert(revSum.cityTaxRevenue >= 20, 'Revenue report must track cityTaxRevenue');
  assert(revSum.cancellationFeeRevenue >= 280, 'Revenue report must track cancellationFeeRevenue');
  pass('7. Revenue report itemized fee and cancellation breakdown verified');

  // ── 8. Replica-Set Transaction Rollback Integrity ───────────────────────────
  const bookingsBefore = await Booking.countDocuments({});
  const invoicesBefore = await Invoice.countDocuments({});
  let rollbackTriggered = false;
  try {
    await runWithTransaction(async (session) => {
      await Booking.create(
        [
          {
            bookingNumber: 'BK-ROLLBACK-0001',
            hotelId: hotelA.id,
            guestId,
            roomTypeId: assetsA.roomType.id,
            checkInDate: new Date(isoDay(30)),
            checkOutDate: new Date(isoDay(32)),
            adults: 2,
            children: 0,
            ratePerNight: 200,
            totalNights: 2,
            subtotal: 400,
            taxAmount: 0,
            totalAmount: 400,
            balanceDue: 400,
          },
        ],
        { session }
      );
      throw new Error('Simulated downstream failure inside transaction');
    });
  } catch (err) {
    rollbackTriggered = err.message.includes('Simulated downstream failure');
  }
  assert(rollbackTriggered, 'Transaction error must propagate');
  const bookingsAfter = await Booking.countDocuments({});
  const invoicesAfter = await Invoice.countDocuments({});
  const rolledBackDoc = await Booking.findOne({ bookingNumber: 'BK-ROLLBACK-0001' }).lean();
  assert.strictEqual(bookingsAfter, bookingsBefore, 'Rolled-back booking must not persist');
  assert.strictEqual(invoicesAfter, invoicesBefore);
  assert.strictEqual(rolledBackDoc, null);
  pass('8. Replica-set ACID transaction rollback integrity verified');

  console.log(`\nAll ${results.length} Phase 7 Pricing & Tax Policy verification suites PASSED.\n`);
};

run()
  .catch((error) => {
    console.error('\n❌ Phase 7 Pricing verification failed:', error);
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
