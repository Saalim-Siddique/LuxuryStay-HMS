'use strict';

const assert = require('assert');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI ||
  'mongodb://127.0.0.1:27099/luxurystay_guest_link_verify';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'verify_guest_link_access_secret_key_32_chars';
process.env.JWT_REFRESH_SECRET = 'verify_guest_link_refresh_secret_key_32_chars';
process.env.COOKIE_SECRET = 'verify_guest_link_cookie_secret_key';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.LOGIN_RATE_LIMIT_MAX = '1000';

const User = require('../src/modules/users/users.model');
const Guest = require('../src/modules/guests/guests.model');
const Hotel = require('../src/modules/hotels/hotels.model');
const RoomType = require('../src/modules/roomTypes/roomTypes.model');
const Booking = require('../src/modules/bookings/bookings.model');
const authService = require('../src/modules/auth/auth.service');
const { ROLES, BOOKING_STATUS, BOOKING_SOURCE } = require('../src/config/constants');

const run = async () => {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const hotel = await Hotel.create({
    name: 'Link Verification Hotel',
    slug: 'link-verification-hotel',
    email: 'hotel@example.com',
    phone: '+92-51-1111111',
    address: { city: 'Test City', country: 'Test Country' },
  });
  const roomType = await RoomType.create({
    hotelId: hotel._id,
    name: 'Verification Suite',
    maxOccupancy: 2,
    basePrice: 150,
  });
  const profile = await Guest.create({
    firstName: 'Existing',
    lastName: 'Reservation',
    email: 'existing.guest@example.com',
    phone: '+92-300-1111111',
    hotelId: hotel._id,
    hotelIds: [hotel._id],
  });
  await Booking.create({
    bookingNumber: 'LINK-000001',
    hotelId: hotel._id,
    guestId: profile._id,
    roomTypeId: roomType._id,
    checkInDate: new Date('2030-01-10T12:00:00.000Z'),
    checkOutDate: new Date('2030-01-12T12:00:00.000Z'),
    adults: 1,
    children: 0,
    status: BOOKING_STATUS.CONFIRMED,
    source: BOOKING_SOURCE.ONLINE,
    ratePerNight: 150,
    totalNights: 2,
    subtotal: 300,
    taxAmount: 0,
    totalAmount: 300,
    balanceDue: 300,
  });

  const registered = await authService.registerGuest({
    payload: {
      firstName: 'Registration',
      lastName: 'Name',
      email: '  EXISTING.GUEST@EXAMPLE.COM  ',
      phone: '',
      password: 'GuestPassword123',
    },
  });

  assert.strictEqual(await Guest.countDocuments({ email: 'existing.guest@example.com' }), 1);
  const [linkedUser, linkedProfile, booking] = await Promise.all([
    User.findOne({ email: 'existing.guest@example.com' }),
    Guest.findById(profile._id),
    Booking.findOne({ bookingNumber: 'LINK-000001' }),
  ]);
  assert(linkedUser);
  assert.strictEqual(linkedUser.role, ROLES.GUEST);
  assert.strictEqual(String(linkedUser.guestId), String(profile._id));
  assert.strictEqual(String(linkedProfile.userId), String(linkedUser._id));
  assert.strictEqual(linkedProfile.phone, '+92-300-1111111');
  assert.strictEqual(String(booking.guestId), String(profile._id));
  assert.strictEqual(String(registered.user.guestId), String(profile._id));

  const login = await authService.loginGuest({
    identifier: 'EXISTING.GUEST@EXAMPLE.COM',
    password: 'GuestPassword123',
  });
  assert.strictEqual(String(login.user.guestId), String(profile._id));

  await assert.rejects(
    authService.registerGuest({
      payload: {
        firstName: 'Duplicate',
        lastName: 'Guest',
        email: 'existing.guest@example.com',
        password: 'AnotherPassword123',
      },
    }),
    (error) => error.statusCode === 409 && /log in|password recovery/i.test(error.message)
  );

  await User.create({
    fullName: 'Staff Account',
    email: 'staff.only@example.com',
    passwordHash: 'StaffPassword123',
    role: ROLES.HOTEL_ADMIN,
  });
  await assert.rejects(
    authService.registerGuest({
      payload: {
        firstName: 'Should',
        lastName: 'NotConvert',
        email: 'staff.only@example.com',
        password: 'GuestPassword123',
      },
    }),
    (error) => error.statusCode === 409 && /staff account/i.test(JSON.stringify(error.errors || []))
  );

  console.log('Guest account linking verification PASSED.');
};

run()
  .then(async () => mongoose.disconnect())
  .catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
