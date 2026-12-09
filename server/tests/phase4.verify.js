'use strict';

/**
 * End-to-end verification suite for Backend Phase 4 (Hotel Operations).
 * Runs against an isolated throwaway MongoDB database via HTTP requests to the Express app.
 * Never touches server/.env or any production database.
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI || 'mongodb://127.0.0.1:27099/luxurystay_phase4_verify';

// Configure isolated test environment BEFORE loading env/app modules.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_phase4_access_secret_key_at_least_32_chars_long';
process.env.JWT_REFRESH_SECRET = 'verify_phase4_refresh_secret_key_at_least_32_chars_long';
process.env.COOKIE_SECRET = 'verify_phase4_cookie_secret_key_32_chars';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.API_RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.SUPER_ADMIN_EMAIL = 'superadmin.verify@luxurystay.test';
process.env.SUPER_ADMIN_PASSWORD = 'VerifySuperPassword!2026';
process.env.SUPER_ADMIN_NAME = 'Verify Super Admin';

const app = require('../src/app');
const { seedSuperAdmin } = require('../src/modules/auth/auth.seed');
const Hotel = require('../src/modules/hotels/hotels.model');
const User = require('../src/modules/users/users.model');
const Guest = require('../src/modules/guests/guests.model');
const RoomType = require('../src/modules/roomTypes/roomTypes.model');
const Room = require('../src/modules/rooms/rooms.model');
const Payment = require('../src/modules/payments/payments.model');
const Invoice = require('../src/modules/invoices/invoices.model');
const AuditLog = require('../src/modules/auditLogs/auditLogs.model');
const Notification = require('../src/modules/notifications/notifications.model');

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
  const res = await request('POST', '/auth/login', {
    body: { email, password, accountType: 'guest' },
  });
  assert.strictEqual(res.status, 200, `Guest login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  // ── Fixtures ────────────────────────────────────────────────────────────────
  const superToken = await loginStaff(
    process.env.SUPER_ADMIN_EMAIL,
    process.env.SUPER_ADMIN_PASSWORD
  );

  // Create Hotel A and Hotel B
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

  const staffPassword = 'StaffPassword!2026';
  const createStaff = async (fullName, email, role, hotelIds, permissionGroups = []) => {
    const r = await request('POST', '/users', {
      token: superToken,
      body: { fullName, email, password: staffPassword, role, hotelIds, permissionGroups },
    });
    assert.strictEqual(r.status, 201, `Create user ${email} failed: ${JSON.stringify(r.body)}`);
    return r.body.data.user;
  };

  const adminA = await createStaff('Admin Geneva', 'admin.a@luxurystay.test', 'hotelAdmin', [hotelA.id]);
  const adminB = await createStaff('Admin Kyoto', 'admin.b@luxurystay.test', 'hotelAdmin', [hotelB.id]);
  const managerA = await createStaff('Manager Geneva', 'mgr.a@luxurystay.test', 'staff', [hotelA.id], ['operations']);
  const recepA = await createStaff('Recep Geneva', 'rec.a@luxurystay.test', 'staff', [hotelA.id], ['frontDesk']);
  const hkA1 = await createStaff('Housekeeper One', 'hk1.a@luxurystay.test', 'staff', [hotelA.id], ['housekeeping']);
  const hkA2 = await createStaff('Housekeeper Two', 'hk2.a@luxurystay.test', 'staff', [hotelA.id], ['housekeeping']);
  const managerB = await createStaff('Manager Kyoto', 'mgr.b@luxurystay.test', 'staff', [hotelB.id], ['operations']);
  const hkB1 = await createStaff('Housekeeper Kyoto', 'hk1.b@luxurystay.test', 'staff', [hotelB.id], ['housekeeping']);

  const adminAToken = await loginStaff(adminA.email, staffPassword);
  const adminBToken = await loginStaff(adminB.email, staffPassword);
  const mgrAToken = await loginStaff(managerA.email, staffPassword);
  const recAToken = await loginStaff(recepA.email, staffPassword);
  const hkA1Token = await loginStaff(hkA1.email, staffPassword);
  const hkA2Token = await loginStaff(hkA2.email, staffPassword);
  const mgrBToken = await loginStaff(managerB.email, staffPassword);

  // Room types & rooms
  const rtARes = await request('POST', '/room-types', {
    token: adminAToken,
    body: { hotelId: hotelA.id, name: 'Deluxe Suite', maxOccupancy: 3, basePrice: 200 },
  });
  assert.strictEqual(rtARes.status, 201);
  const rtA = rtARes.body.data.roomType;

  const createRoom = async (roomNumber, floor, token, hotelId, roomTypeId) => {
    const r = await request('POST', '/rooms', {
      token,
      body: { hotelId, roomTypeId, roomNumber, floor },
    });
    assert.strictEqual(r.status, 201, `Create room ${roomNumber} failed: ${JSON.stringify(r.body)}`);
    return r.body.data.room;
  };

  const room101 = await createRoom('101', 1, adminAToken, hotelA.id, rtA.id);
  const room102 = await createRoom('102', 1, adminAToken, hotelA.id, rtA.id);
  const room103 = await createRoom('103', 1, adminAToken, hotelA.id, rtA.id);

  const rtBRes = await request('POST', '/room-types', {
    token: adminBToken,
    body: { hotelId: hotelB.id, name: 'Ryokan Suite', maxOccupancy: 2, basePrice: 300 },
  });
  assert.strictEqual(rtBRes.status, 201);
  const roomB1 = await createRoom('B01', 1, adminBToken, hotelB.id, rtBRes.body.data.roomType.id);

  // Register Guests A and B
  const guestPassword = 'GuestPassword!2026';
  const regGuestA = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Eleanor',
      lastName: 'Vance',
      email: 'guest.a@luxurystay.test',
      password: guestPassword,
      phone: '+41 79 000 0001',
    },
  });
  assert.strictEqual(regGuestA.status, 201);
  const guestA = regGuestA.body.data.user;
  const guestAToken = regGuestA.body.data.accessToken;

  const regGuestB = await request('POST', '/auth/register/guest', {
    body: {
      firstName: 'Julian',
      lastName: 'Cross',
      email: 'guest.b@luxurystay.test',
      password: guestPassword,
      phone: '+41 79 000 0002',
    },
  });
  assert.strictEqual(regGuestB.status, 201);
  const guestB = regGuestB.body.data.user;
  const guestBToken = regGuestB.body.data.accessToken;

  const today = new Date();
  const isoDay = (offset) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset));
    return d.toISOString().slice(0, 10);
  };

  // ── Suite 1: Housekeeping Assignment, Isolation & Supervisor Verification ───
  {
    const createHk = await request('POST', '/housekeeping', {
      token: mgrAToken,
      body: {
        hotelId: hotelA.id,
        roomId: room101.id,
        taskType: 'deep_cleaning',
        priority: 'high',
        checklistItems: [
          { item: 'Sanitize bathroom', isDone: false },
          { item: 'Replace linens', isDone: false },
        ],
        notes: 'VIP pre-arrival deep clean',
      },
    });
    assert.strictEqual(createHk.status, 201);
    const task = createHk.body.data.task;
    assert.strictEqual(task.taskType, 'deepCleaning');

    // Cross-hotel housekeeper assignment rejected
    const badAssign = await request('PATCH', `/housekeeping/${task.id}/assign`, {
      token: mgrAToken,
      body: { assignedTo: hkB1.id },
    });
    assert.strictEqual(badAssign.status, 400);

    // Assign to hkA1
    const assignRes = await request('PATCH', `/housekeeping/${task.id}/assign`, {
      token: mgrAToken,
      body: { assignedTo: hkA1.id },
    });
    assert.strictEqual(assignRes.status, 200);
    assert.strictEqual(assignRes.body.data.task.assignedTo, hkA1.id);

    // hkA2 cannot view or update hkA1's task
    const hk2Read = await request('GET', `/housekeeping/${task.id}`, { token: hkA2Token });
    assert.strictEqual(hk2Read.status, 403);
    const hk2Update = await request('PATCH', `/housekeeping/${task.id}/status`, {
      token: hkA2Token,
      body: { status: 'inProgress' },
    });
    assert.strictEqual(hk2Update.status, 403);

    // hkA1 starts task
    const startRes = await request('PATCH', `/housekeeping/${task.id}/status`, {
      token: hkA1Token,
      body: { status: 'inProgress', notes: 'Started deep cleaning' },
    });
    assert.strictEqual(startRes.status, 200);
    assert(startRes.body.data.task.startedAt, 'startedAt should be recorded');

    // Checklist incomplete blocks completion
    const incompleteRes = await request('PATCH', `/housekeeping/${task.id}/status`, {
      token: hkA1Token,
      body: { status: 'completed' },
    });
    assert.strictEqual(incompleteRes.status, 422);

    // Complete checklist and mark completed
    const doneItems = startRes.body.data.task.checklistItems.map((i) => ({ ...i, isDone: true }));
    const completeRes = await request('PATCH', `/housekeeping/${task.id}/status`, {
      token: hkA1Token,
      body: {
        status: 'completed',
        checklistItems: doneItems,
        notes: 'Finished deep cleaning',
      },
    });
    assert.strictEqual(completeRes.status, 200);
    assert.strictEqual(completeRes.body.data.task.status, 'completed');
    assert(completeRes.body.data.task.completedAt, 'completedAt should be recorded');

    // Room should now be inspecting (NOT clean yet)
    const roomCheck1 = await request('GET', `/rooms/${room101.id}`, { token: mgrAToken });
    assert.strictEqual(roomCheck1.body.data.room.housekeepingStatus, 'inspecting');

    // Housekeeper cannot self-verify or directly mark room clean
    const hkVerify = await request('PATCH', `/housekeeping/${task.id}/verify`, {
      token: hkA1Token,
      body: { supervisorNotes: 'Self check' },
    });
    assert.strictEqual(hkVerify.status, 403);

    const hkForceClean = await request('PATCH', `/rooms/${room101.id}/housekeeping-status`, {
      token: hkA1Token,
      body: { housekeepingStatus: 'clean' },
    });
    assert.strictEqual(hkForceClean.status, 403);

    // Supervisor rejects inspection -> task reverts to inProgress & room becomes dirty
    const rejectRes = await request('PATCH', `/housekeeping/${task.id}/verify`, {
      token: mgrAToken,
      body: { approved: false, supervisorNotes: 'Mirror needs re-polishing' },
    });
    assert.strictEqual(rejectRes.status, 200);
    assert.strictEqual(rejectRes.body.data.task.status, 'inProgress');
    const roomAfterReject = await request('GET', `/rooms/${room101.id}`, { token: mgrAToken });
    assert.strictEqual(roomAfterReject.body.data.room.housekeepingStatus, 'dirty');

    // Housekeeper re-completes, then Supervisor approves
    await request('PATCH', `/housekeeping/${task.id}/status`, {
      token: hkA1Token,
      body: { status: 'completed', checklistItems: doneItems, notes: 'Mirror re-polished' },
    });
    const verifyRes = await request('PATCH', `/housekeeping/${task.id}/verify`, {
      token: mgrAToken,
      body: { approved: true, supervisorNotes: 'Spotless inspection passed' },
    });
    assert.strictEqual(verifyRes.status, 200);
    assert.strictEqual(verifyRes.body.data.task.status, 'verified');
    assert.strictEqual(verifyRes.body.data.task.verifiedBy, managerA.id);

    const roomAfterVerify = await request('GET', `/rooms/${room101.id}`, { token: mgrAToken });
    assert.strictEqual(roomAfterVerify.body.data.room.housekeepingStatus, 'clean');
    assert.strictEqual(roomAfterVerify.body.data.room.status, 'available');

    // Room cleaning history & staff assignments
    const roomHist = await request('GET', `/housekeeping/rooms/${room101.id}/history`, {
      token: mgrAToken,
    });
    assert.strictEqual(roomHist.status, 200);
    assert.strictEqual(roomHist.body.data.tasks.length, 1);

    const staffAssign = await request('GET', `/housekeeping/staff/${hkA1.id}/assignments`, {
      token: mgrAToken,
    });
    assert.strictEqual(staffAssign.status, 200);
    assert.strictEqual(staffAssign.body.data.tasks.length, 1);

    pass('1. Housekeeping assignment, checklist, isolation, rejection & supervisor verification');
  }

  // ── Suite 2: Checkout -> Auto Housekeeping Task & Room Readiness Guard ────
  let activeBookingA;
  {
    // Walk-in check-in into room101
    const walkIn1 = await request('POST', '/check-ins/walk-in', {
      token: recAToken,
      body: {
        hotelId: hotelA.id,
        guestId: guestA.id,
        roomId: room101.id,
        checkOutDate: isoDay(2),
        adults: 1,
        idVerified: true,
        idType: 'passport',
        idNumber: 'P-10001',
      },
    });
    assert.strictEqual(walkIn1.status, 201, JSON.stringify(walkIn1.body));
    const checkIn1 = walkIn1.body.data.checkIn;
    const booking1 = walkIn1.body.data.booking;

    // Pay full balance and check out
    const pay1 = await request('POST', '/payments', {
      token: recAToken,
      body: {
        bookingId: booking1.id,
        amount: booking1.totalAmount,
        method: 'card',
      },
    });
    assert.strictEqual(pay1.status, 201);

    const out1 = await request('POST', `/check-ins/${checkIn1.id}/check-out`, {
      token: recAToken,
      body: { notes: 'Smooth checkout' },
    });
    assert.strictEqual(out1.status, 200, JSON.stringify(out1.body));
    assert.strictEqual(out1.body.data.room.status, 'available');
    assert.strictEqual(out1.body.data.room.housekeepingStatus, 'dirty');
    assert(out1.body.data.housekeepingTask?.id, 'Checkout must auto-generate housekeeping task');

    const checkoutTaskId = out1.body.data.housekeepingTask.id;

    // Attempt immediate walk-in check-in on dirty room101 -> blocked!
    const blockedWalkIn = await request('POST', '/check-ins/walk-in', {
      token: recAToken,
      body: {
        hotelId: hotelA.id,
        guestId: guestB.id,
        roomId: room101.id,
        checkOutDate: isoDay(2),
        adults: 1,
        idVerified: true,
        idType: 'passport',
        idNumber: 'P-20002',
      },
    });
    assert.strictEqual(blockedWalkIn.status, 409);

    // Assign -> complete -> verify checkout cleaning task
    await request('PATCH', `/housekeeping/${checkoutTaskId}/assign`, {
      token: mgrAToken,
      body: { assignedTo: hkA1.id },
    });
    await request('PATCH', `/housekeeping/${checkoutTaskId}/status`, {
      token: hkA1Token,
      body: { status: 'completed', notes: 'Turnaround clean complete' },
    });

    // Even when completed (inspecting), room101 is still blocked until supervisor verifies!
    const blockedInspecting = await request('POST', '/check-ins/walk-in', {
      token: recAToken,
      body: {
        hotelId: hotelA.id,
        guestId: guestB.id,
        roomId: room101.id,
        checkOutDate: isoDay(2),
        adults: 1,
        idVerified: true,
        idType: 'passport',
        idNumber: 'P-20002',
      },
    });
    assert.strictEqual(blockedInspecting.status, 409);

    const verifyCheckoutTask = await request('PATCH', `/housekeeping/${checkoutTaskId}/verify`, {
      token: mgrAToken,
      body: { approved: true, supervisorNotes: 'Ready for next guest' },
    });
    assert.strictEqual(verifyCheckoutTask.status, 200);

    // Now Guest A can check in again to room101!
    const walkIn2 = await request('POST', '/check-ins/walk-in', {
      token: recAToken,
      body: {
        hotelId: hotelA.id,
        guestId: guestA.id,
        roomId: room101.id,
        checkOutDate: isoDay(3),
        adults: 2,
        idVerified: true,
        idType: 'passport',
        idNumber: 'P-10001',
      },
    });
    assert.strictEqual(walkIn2.status, 201, JSON.stringify(walkIn2.body));
    activeBookingA = walkIn2.body.data.booking;

    pass('2. Checkout auto-generates housekeeping task & blocks new occupancy until verified clean');
  }

  // ── Suite 3: Maintenance Room Blocking & Dirty Room Preservation ──────────
  {
    // Mark room102 dirty via a regular housekeeping task first
    const hk102 = await request('POST', '/housekeeping', {
      token: mgrAToken,
      body: {
        hotelId: hotelA.id,
        roomId: room102.id,
        taskType: 'regular_cleaning',
        priority: 'medium',
      },
    });
    assert.strictEqual(hk102.status, 201);
    const room102Dirty = await request('GET', `/rooms/${room102.id}`, { token: mgrAToken });
    assert.strictEqual(room102Dirty.body.data.room.housekeepingStatus, 'dirty');

    // Housekeeper reports blocking maintenance issue in room102
    const maintRes = await request('POST', '/maintenance', {
      token: hkA1Token,
      body: {
        hotelId: hotelA.id,
        roomId: room102.id,
        category: 'plumbing',
        priority: 'high',
        blocksRoom: true,
        issue: 'Shower mixer valve leaking',
      },
    });
    assert.strictEqual(maintRes.status, 201, JSON.stringify(maintRes.body));
    const ticket = maintRes.body.data.ticket;
    assert.strictEqual(ticket.status, 'open');
    assert.strictEqual(ticket.blocksRoom, true);

    // Room status should now be 'maintenance'
    const roomMaint = await request('GET', `/rooms/${room102.id}`, { token: mgrAToken });
    assert.strictEqual(roomMaint.body.data.room.status, 'maintenance');

    // Booking on room102 must be rejected (409)
    const badBooking = await request('POST', '/bookings', {
      token: guestBToken,
      body: {
        hotelId: hotelA.id,
        roomId: room102.id,
        checkInDate: isoDay(1),
        checkOutDate: isoDay(3),
        adults: 1,
      },
    });
    assert.strictEqual(badBooking.status, 409);

    // Housekeeping cannot cancel or assign maintenance
    const hkCancel = await request('PATCH', `/maintenance/${ticket.id}/cancel`, {
      token: hkA1Token,
      body: { reason: 'Nevermind' },
    });
    assert.strictEqual(hkCancel.status, 403);

    // Manager assigns, moves to inProgress, onHold, adds note, completes, verifies
    const assignM = await request('PATCH', `/maintenance/${ticket.id}/assign`, {
      token: mgrAToken,
      body: { assignedTo: hkA1.id, note: 'Coordinating technician' },
    });
    assert.strictEqual(assignM.status, 200);
    assert.strictEqual(assignM.body.data.ticket.status, 'assigned');

    await request('PATCH', `/maintenance/${ticket.id}/status`, {
      token: hkA1Token,
      body: { status: 'inProgress', note: 'Shut off water valve' },
    });
    await request('PATCH', `/maintenance/${ticket.id}/status`, {
      token: hkA1Token,
      body: { status: 'onHold', note: 'Waiting for replacement cartridge' },
    });
    await request('POST', `/maintenance/${ticket.id}/notes`, {
      token: hkA1Token,
      body: { note: 'Cartridge arrived from supplier' },
    });
    const compM = await request('PATCH', `/maintenance/${ticket.id}/complete`, {
      token: hkA1Token,
      body: { resolutionNotes: 'Replaced valve cartridge; leak resolved' },
    });
    assert.strictEqual(compM.status, 200);
    assert.strictEqual(compM.body.data.ticket.status, 'completed');

    const verM = await request('PATCH', `/maintenance/${ticket.id}/verify`, {
      token: mgrAToken,
      body: { approved: true, verificationNotes: 'Pressure tested' },
    });
    assert.strictEqual(verM.status, 200);
    assert.strictEqual(verM.body.data.ticket.isVerified, true);
    assert(verM.body.data.ticket.workHistory.length >= 6, 'Complete workHistory preserved');

    // Crucial rule: completing maintenance restores room.status=available,
    // but MUST NOT mark the dirty room as clean!
    const roomAfterMaint = await request('GET', `/rooms/${room102.id}`, { token: mgrAToken });
    assert.strictEqual(roomAfterMaint.body.data.room.status, 'available');
    assert.strictEqual(roomAfterMaint.body.data.room.housekeepingStatus, 'dirty');

    // Facility-level maintenance ticket & cancellation
    const facRes = await request('POST', '/maintenance', {
      token: hkA1Token,
      body: {
        hotelId: hotelA.id,
        location: 'Main Lobby Chandelier',
        category: 'electrical',
        priority: 'low',
        issue: 'Two bulbs dimmed',
      },
    });
    assert.strictEqual(facRes.status, 201);
    const facCancel = await request('PATCH', `/maintenance/${facRes.body.data.ticket.id}/cancel`, {
      token: mgrAToken,
      body: { reason: 'Duplicate report' },
    });
    assert.strictEqual(facCancel.status, 200);
    assert.strictEqual(facCancel.body.data.ticket.status, 'cancelled');

    const roomMaintHist = await request('GET', `/maintenance/rooms/${room102.id}/history`, {
      token: mgrAToken,
    });
    assert.strictEqual(roomMaintHist.status, 200);
    assert.strictEqual(roomMaintHist.body.data.tickets.length, 1);

    pass('3. Maintenance room blocking, lifecycle, history & dirty-room preservation');
  }

  // ── Suite 4: Hotel Services Catalogue CRUD & Isolation ────────────────────
  let spaServiceA, laundryServiceA, inactiveServiceA, serviceB;
  {
    const s1 = await request('POST', '/services', {
      token: mgrAToken,
      body: {
        hotelId: hotelA.id,
        name: 'Alpine Thermal Spa Ritual',
        description: '90-minute hydrotherapy and massage',
        category: 'spa',
        price: 150,
        unit: 'per session',
      },
    });
    assert.strictEqual(s1.status, 201);
    spaServiceA = s1.body.data.service;

    // Duplicate name rejected
    const dupS = await request('POST', '/services', {
      token: mgrAToken,
      body: {
        hotelId: hotelA.id,
        name: 'alpine thermal spa ritual',
        category: 'spa',
        price: 160,
      },
    });
    assert.strictEqual(dupS.status, 409);

    const s2 = await request('POST', '/services', {
      token: adminAToken,
      body: {
        hotelId: hotelA.id,
        name: 'Express Valet Laundry',
        category: 'laundry',
        price: 40,
        unit: 'per bag',
      },
    });
    assert.strictEqual(s2.status, 201);
    laundryServiceA = s2.body.data.service;

    const s3 = await request('POST', '/services', {
      token: adminAToken,
      body: {
        hotelId: hotelA.id,
        name: 'Seasonal Boat Charter',
        category: 'transport',
        price: 300,
      },
    });
    assert.strictEqual(s3.status, 201);
    inactiveServiceA = s3.body.data.service;

    // Deactivate s3
    const deactS3 = await request('PATCH', `/services/${inactiveServiceA.id}/deactivate`, {
      token: mgrAToken,
    });
    assert.strictEqual(deactS3.status, 200);
    assert.strictEqual(deactS3.body.data.service.isActive, false);

    // Hotel B service
    const sB = await request('POST', '/services', {
      token: mgrBToken,
      body: {
        hotelId: hotelB.id,
        name: 'Kaiseki Private Dining',
        category: 'restaurant',
        price: 220,
      },
    });
    assert.strictEqual(sB.status, 201);
    serviceB = sB.body.data.service;

    // Cross-hotel isolation: Manager B cannot edit Hotel A service
    const crossEdit = await request('PATCH', `/services/${spaServiceA.id}`, {
      token: mgrBToken,
      body: { price: 999 },
    });
    assert.strictEqual(crossEdit.status, 403);

    // Guest browsing only returns active services
    const guestListA = await request('GET', `/services?hotelId=${hotelA.id}`, {
      token: guestAToken,
    });
    assert.strictEqual(guestListA.status, 200);
    assert.strictEqual(guestListA.body.data.services.length, 2);

    // Housekeeping denied services
    const hkServices = await request('GET', '/services', { token: hkA1Token });
    assert.strictEqual(hkServices.status, 403);

    pass('4. Hotel Services CRUD, deactivation, and hotel/role isolation');
  }

  // ── Suite 5 & 6: Guest Service Requests & Billing Integration ─────────────
  {
    // Guest A attempts to tamper with price & set complimentary -> rejected / ignored
    const tamperComp = await request('POST', '/service-requests', {
      token: guestAToken,
      body: {
        bookingId: activeBookingA.id,
        serviceId: spaServiceA.id,
        quantity: 2,
        isComplimentary: true,
      },
    });
    assert.strictEqual(tamperComp.status, 403);

    // Guest A submits valid request (passes bogus unitPrice=1 -> backend MUST compute 150*2=300)
    const req1Res = await request('POST', '/service-requests', {
      token: guestAToken,
      body: {
        bookingId: activeBookingA.id,
        serviceId: spaServiceA.id,
        quantity: 2,
        unitPrice: 1,
        totalPrice: 2,
        notes: 'Evening slot please',
      },
    });
    assert.strictEqual(req1Res.status, 201, JSON.stringify(req1Res.body));
    const sr1 = req1Res.body.data.serviceRequest;
    assert.strictEqual(sr1.unitPrice, 150);
    assert.strictEqual(sr1.totalPrice, 300);
    assert.strictEqual(sr1.chargeableAmount, 300);

    // Guest B cannot view or cancel Guest A's request
    const gBRead = await request('GET', `/service-requests/${sr1.id}`, { token: guestBToken });
    assert.strictEqual(gBRead.status, 403);
    const gBCancel = await request('PATCH', `/service-requests/${sr1.id}/cancel`, {
      token: guestBToken,
      body: { reason: 'Hijack' },
    });
    assert.strictEqual(gBCancel.status, 403);

    // Guest A cannot request inactive service or cross-hotel service
    const reqInactive = await request('POST', '/service-requests', {
      token: guestAToken,
      body: { bookingId: activeBookingA.id, serviceId: inactiveServiceA.id, quantity: 1 },
    });
    assert.strictEqual(reqInactive.status, 400);

    const reqCrossHotel = await request('POST', '/service-requests', {
      token: guestAToken,
      body: { bookingId: activeBookingA.id, serviceId: serviceB.id, quantity: 1 },
    });
    assert.strictEqual(reqCrossHotel.status, 400);

    // Guest B without active stay cannot submit a service request
    const futureBookingB = await request('POST', '/bookings', {
      token: guestBToken,
      body: {
        hotelId: hotelA.id,
        roomId: room103.id,
        checkInDate: isoDay(3),
        checkOutDate: isoDay(5),
        adults: 1,
      },
    });
    assert.strictEqual(futureBookingB.status, 201);
    const noStayReq = await request('POST', '/service-requests', {
      token: guestBToken,
      body: {
        bookingId: futureBookingB.body.data.booking.id,
        serviceId: spaServiceA.id,
        quantity: 1,
      },
    });
    assert.strictEqual(noStayReq.status, 400);

    // Record a partial deposit payment BEFORE posting service request (to verify payment history preserved!)
    const depositPayment = await request('POST', '/payments', {
      token: recAToken,
      body: {
        bookingId: activeBookingA.id,
        amount: 100,
        method: 'cash',
      },
    });
    assert.strictEqual(depositPayment.status, 201);
    const paymentsBeforeCount = await Payment.countDocuments({ bookingId: activeBookingA.id });

    // Staff accepts, assigns, moves to inProgress, and completes sr1
    await request('PATCH', `/service-requests/${sr1.id}/status`, {
      token: recAToken,
      body: { status: 'accepted' },
    });
    await request('PATCH', `/service-requests/${sr1.id}/assign`, {
      token: recAToken,
      body: { assignedTo: recAToken ? recepA.id : recepA.id },
    });
    await request('PATCH', `/service-requests/${sr1.id}/status`, {
      token: recAToken,
      body: { status: 'inProgress' },
    });
    const compSr1 = await request('PATCH', `/service-requests/${sr1.id}/complete`, {
      token: recAToken,
      body: { completionNotes: 'Completed both thermal sessions' },
    });
    assert.strictEqual(compSr1.status, 200);
    assert.strictEqual(compSr1.body.data.serviceRequest.status, 'completed');

    // Post sr1 to booking invoice
    const postRes = await request('POST', `/service-requests/${sr1.id}/post-to-invoice`, {
      token: recAToken,
      body: {},
    });
    assert.strictEqual(postRes.status, 200, JSON.stringify(postRes.body));
    const updatedInvoice = postRes.body.data.invoice;
    // Room: 3 nights * 200 = 600 + Service: 300 = 900 subtotal; +10% tax (90) = 990 total; -100 paid = 890 balanceDue
    assert.strictEqual(updatedInvoice.subtotal, 900);
    assert.strictEqual(updatedInvoice.taxAmount, 90);
    assert.strictEqual(updatedInvoice.totalAmount, 990);
    assert.strictEqual(updatedInvoice.amountPaid, 100);
    assert.strictEqual(updatedInvoice.balanceDue, 890);

    const serviceLine = updatedInvoice.lineItems.find((li) => li.serviceRequestId === sr1.id);
    assert(serviceLine, 'Invoice line item must link serviceRequestId');
    assert.strictEqual(serviceLine.quantity, 2);
    assert.strictEqual(serviceLine.unitPrice, 150);
    assert.strictEqual(serviceLine.addedBy, recepA.id);

    // Payment history must remain unchanged
    const paymentsAfterCount = await Payment.countDocuments({ bookingId: activeBookingA.id });
    assert.strictEqual(paymentsAfterCount, paymentsBeforeCount);

    // Duplicate post prevented (409)
    const dupPost = await request('POST', `/service-requests/${sr1.id}/post-to-invoice`, {
      token: recAToken,
      body: {},
    });
    assert.strictEqual(dupPost.status, 409);

    // Receptionist cannot grant complimentary/discount; Manager can!
    const sr2Res = await request('POST', '/service-requests', {
      token: guestAToken,
      body: { bookingId: activeBookingA.id, serviceId: laundryServiceA.id, quantity: 1 },
    });
    const sr2 = sr2Res.body.data.serviceRequest;
    await request('PATCH', `/service-requests/${sr2.id}/status`, {
      token: recAToken,
      body: { status: 'accepted' },
    });
    const recCompFail = await request('PATCH', `/service-requests/${sr2.id}/complete`, {
      token: recAToken,
      body: { isComplimentary: true },
    });
    assert.strictEqual(recCompFail.status, 403);

    const mgrCompOk = await request('PATCH', `/service-requests/${sr2.id}/complete`, {
      token: adminAToken,
      body: { isComplimentary: true, completionNotes: 'VIP courtesy press', postToInvoice: true },
    });
    assert.strictEqual(mgrCompOk.status, 200);
    assert.strictEqual(mgrCompOk.body.data.serviceRequest.chargeableAmount, 0);
    assert.strictEqual(mgrCompOk.body.data.invoice.totalAmount, 990);

    // Guest A cancels a pending request
    const sr3Res = await request('POST', '/service-requests', {
      token: guestAToken,
      body: { bookingId: activeBookingA.id, serviceId: laundryServiceA.id, quantity: 1 },
    });
    const sr3 = sr3Res.body.data.serviceRequest;
    const sr3Cancel = await request('PATCH', `/service-requests/${sr3.id}/cancel`, {
      token: guestAToken,
      body: { reason: 'No longer needed' },
    });
    assert.strictEqual(sr3Cancel.status, 200);
    assert.strictEqual(sr3Cancel.body.data.serviceRequest.status, 'cancelled');

    // Housekeeping denied financial & serviceRequest access
    const hkInv = await request('GET', '/invoices', { token: hkA1Token });
    assert.strictEqual(hkInv.status, 403);
    const hkPay = await request('GET', '/payments', { token: hkA1Token });
    assert.strictEqual(hkPay.status, 403);
    const hkSr = await request('GET', '/service-requests', { token: hkA1Token });
    assert.strictEqual(hkSr.status, 403);

    pass('5 & 6. Guest service requests, ownership, billing integration & duplicate-charge prevention');
  }

  // ── Suite 7: Notifications Ownership, Filtering & Read Status ─────────────
  {
    // Cancel Guest B's future booking to trigger cancellation notification
    const listB = await request('GET', '/bookings', { token: guestBToken });
    const bkBId = listB.body.data.bookings[0].id;
    await request('PUT', `/bookings/${bkBId}/cancel`, {
      token: guestBToken,
      body: { reason: 'Changed travel dates' },
    });

    // Guest A notifications list + unread count + filter
    const gANotifs = await request('GET', '/notifications?isRead=false', { token: guestAToken });
    assert.strictEqual(gANotifs.status, 200);
    assert(gANotifs.body.data.notifications.length >= 4, 'Guest A should have booking/checkin/service/invoice notifications');
    assert(gANotifs.body.data.unreadCount >= 4);

    const firstNotifId = gANotifs.body.data.notifications[0].id;

    // Guest B cannot read or mark Guest A's notification
    const crossRead = await request('GET', `/notifications/${firstNotifId}`, { token: guestBToken });
    assert.strictEqual(crossRead.status, 403);
    const crossMark = await request('PATCH', `/notifications/${firstNotifId}/read`, {
      token: guestBToken,
    });
    assert.strictEqual(crossMark.status, 403);

    // Guest A marks one notification read
    const markOne = await request('PATCH', `/notifications/${firstNotifId}/read`, {
      token: guestAToken,
    });
    assert.strictEqual(markOne.status, 200);
    assert.strictEqual(markOne.body.data.notification.isRead, true);

    // Guest A marks all read
    const markAll = await request('PATCH', '/notifications/read-all', { token: guestAToken });
    assert.strictEqual(markAll.status, 200);
    assert(markAll.body.data.modifiedCount >= 1);

    const unreadCheck = await request('GET', '/notifications/unread-count', { token: guestAToken });
    assert.strictEqual(unreadCheck.body.data.unreadCount, 0);

    // Staff & Admin notifications: Hotel Admin A got booking/cancellation, Operations A got HK completion & maintenance tickets
    const adminNotifs = await request('GET', '/notifications', { token: adminAToken });
    assert.strictEqual(adminNotifs.status, 200);
    const adminTypes = new Set(adminNotifs.body.data.notifications.map((n) => n.type));
    assert(adminTypes.has('booking'), 'Hotel Admin should receive booking/cancellation notification');

    const mgrNotifs = await request('GET', '/notifications', { token: mgrAToken });
    assert.strictEqual(mgrNotifs.status, 200);
    const mgrTypes = new Set(mgrNotifs.body.data.notifications.map((n) => n.type));
    assert(mgrTypes.has('housekeeping'), 'Operations staff should receive housekeeping notification');
    assert(mgrTypes.has('maintenance'), 'Operations staff should receive maintenance notification');

    // Housekeeper A1 received housekeeping assignment notification
    const hkNotifs = await request('GET', '/notifications', { token: hkA1Token });
    assert.strictEqual(hkNotifs.status, 200);
    assert(
      hkNotifs.body.data.notifications.some((n) => n.type === 'housekeeping'),
      'Housekeeper should receive housekeeping assignment notification'
    );

    pass('7. Notifications ownership, event generation, filtering & read status');
  }

  // ── Suite 8: Audit Logging & Secret Redaction ─────────────────────────────
  {
    await sleep(150); // auditLogger writes asynchronously on res.on('finish')

    const expectedActions = [
      'housekeeping.taskCreated',
      'housekeeping.taskAssigned',
      'housekeeping.taskUpdated',
      'housekeeping.taskVerified',
      'maintenance.created',
      'maintenance.assigned',
      'maintenance.statusChanged',
      'maintenance.noteAdded',
      'maintenance.completed',
      'maintenance.verified',
      'maintenance.cancelled',
      'service.created',
      'service.deactivated',
      'serviceRequest.created',
      'serviceRequest.assigned',
      'serviceRequest.completed',
      'serviceRequest.postedToInvoice',
      'notification.markedRead',
      'notification.allMarkedRead',
    ];

    const logs = await AuditLog.find({ action: { $in: expectedActions } }).lean();
    const seen = new Set(logs.map((l) => l.action));
    for (const action of expectedActions) {
      assert(seen.has(action), `Missing expected audit log action: ${action}`);
    }

    const allLogs = await AuditLog.find({}).lean();
    const serialized = JSON.stringify(allLogs);
    assert(!serialized.includes(staffPassword), 'Staff password leaked into audit logs');
    assert(!serialized.includes(guestPassword), 'Guest password leaked into audit logs');
    assert(!serialized.includes('"passwordHash"'), 'passwordHash leaked into audit logs');

    pass('8. Audit logging coverage & secret redaction');
  }

  console.log(`\nAll ${results.length} Phase 4 verification suites PASSED.`);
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
