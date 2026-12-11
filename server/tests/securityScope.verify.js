'use strict';

const assert = require('assert');
const mongoose = require('mongoose');

const TEST_MONGO_URI =
  process.env.VERIFY_MONGO_URI ||
  'mongodb://127.0.0.1:27099/luxurystay_security_scope_verify';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = 'security_scope_access_secret_key_32_chars';
process.env.JWT_REFRESH_SECRET = 'security_scope_refresh_secret_key_32_chars';
process.env.COOKIE_SECRET = 'security_scope_cookie_secret_key';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.LOGIN_RATE_LIMIT_MAX = '1000';

const Hotel = require('../src/modules/hotels/hotels.model');
const Guest = require('../src/modules/guests/guests.model');
const User = require('../src/modules/users/users.model');
const RoomType = require('../src/modules/roomTypes/roomTypes.model');
const Booking = require('../src/modules/bookings/bookings.model');
const Invoice = require('../src/modules/invoices/invoices.model');
const Payment = require('../src/modules/payments/payments.model');
const guestsService = require('../src/modules/guests/guests.service');
const bookingService = require('../src/modules/bookings/bookings.service');
const invoiceService = require('../src/modules/invoices/invoices.service');
const paymentService = require('../src/modules/payments/payments.service');
const {
  ROLES,
  BOOKING_STATUS,
  BOOKING_SOURCE,
  INVOICE_STATUS,
  PAYMENT_METHOD,
} = require('../src/config/constants');

const actor = (role, hotelIds = []) => ({
  id: new mongoose.Types.ObjectId(),
  role,
  hotelIds,
  guestId: null,
});

const run = async () => {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const hotelA = await Hotel.create({
    name: 'Security Hotel A',
    slug: 'security-hotel-a',
    email: 'hotel-a@example.com',
    phone: '+92-51-1111111',
    address: { city: 'Alpha', country: 'Pakistan' },
  });
  const hotelB = await Hotel.create({
    name: 'Security Hotel B',
    slug: 'security-hotel-b',
    email: 'hotel-b@example.com',
    phone: '+92-51-2222222',
    address: { city: 'Beta', country: 'Pakistan' },
  });
  const roomTypeA = await RoomType.create({
    hotelId: hotelA._id,
    name: 'Security Suite A',
    maxOccupancy: 2,
    basePrice: 100,
  });

  const guestA = await Guest.create({
    firstName: 'Hotel',
    lastName: 'One',
    email: 'hotel.one@example.com',
    hotelId: hotelA._id,
    hotelIds: [hotelA._id],
  });
  const guestB = await Guest.create({
    firstName: 'Hotel',
    lastName: 'Two',
    email: 'hotel.two@example.com',
    hotelId: hotelB._id,
    hotelIds: [hotelB._id],
  });

  const superAdmin = actor(ROLES.SUPER_ADMIN);
  const hotelStaff = actor(ROLES.RECEPTIONIST, [hotelA._id]);

  const superResult = await guestsService.listGuests({ global: 'true', limit: 100 }, superAdmin);
  assert.strictEqual(superResult.guests.length, 2);

  const hotelResult = await guestsService.listGuests({ global: 'true', limit: 100 }, hotelStaff);
  assert.strictEqual(hotelResult.guests.length, 1);
  assert.strictEqual(String(hotelResult.guests[0].id), String(guestA._id));

  await assert.rejects(
    guestsService.getGuestDetailForStaff(guestB._id, hotelStaff),
    (error) => error.statusCode === 403
  );

  const staffUser = await User.create({
    fullName: 'Existing Staff',
    email: 'claimed.staff@example.com',
    username: 'claimedstaff',
    passwordHash: 'StaffPassword123',
    role: ROLES.HOTEL_ADMIN,
    hotelIds: [hotelA._id],
  });
  await assert.rejects(
    guestsService.updateGuestByStaff(guestA._id, {
      email: 'claimed.staff@example.com',
    }, hotelStaff),
    (error) => error.statusCode === 409 && /staff account/i.test(error.message)
  );
  await assert.rejects(
    guestsService.updateGuestByStaff(guestA._id, {
      username: 'claimedstaff',
    }, hotelStaff),
    (error) => error.statusCode === 409 && /staff account/i.test(error.message)
  );

  await assert.rejects(
    guestsService.createGuestByStaff({
      firstName: 'Must',
      lastName: 'NotConvert',
      email: 'claimed.staff@example.com',
      password: 'GuestPassword123',
    }, superAdmin),
    (error) => error.statusCode === 409
  );

  const existingProfile = await Guest.create({
    firstName: 'Existing',
    lastName: 'Link',
    email: 'link.without.account@example.com',
    hotelId: hotelA._id,
    hotelIds: [hotelA._id],
  });
  const linked = await guestsService.createGuestByStaff({
    firstName: 'Existing',
    lastName: 'Link',
    email: existingProfile.email,
    password: 'GuestPassword123',
  }, superAdmin, hotelA._id);
  assert.strictEqual(String(linked.id), String(existingProfile._id));
  assert.strictEqual(await Guest.countDocuments({ email: existingProfile.email }), 1);
  const guestRoleAccount = await User.findOne({ email: existingProfile.email, role: ROLES.GUEST });
  assert(guestRoleAccount);
  assert.strictEqual(String(guestRoleAccount.guestId), String(existingProfile._id));

  const bookingA = await Booking.create({
    bookingNumber: 'SEC-BOOK-A',
    hotelId: hotelA._id,
    guestId: guestA._id,
    roomTypeId: roomTypeA._id,
    checkInDate: new Date('2030-02-10T12:00:00.000Z'),
    checkOutDate: new Date('2030-02-12T12:00:00.000Z'),
    adults: 1,
    children: 0,
    status: BOOKING_STATUS.CONFIRMED,
    source: BOOKING_SOURCE.ONLINE,
    ratePerNight: 100,
    totalNights: 2,
    subtotal: 200,
    taxAmount: 0,
    totalAmount: 200,
    balanceDue: 200,
  });
  const bookingB = await Booking.create({
    bookingNumber: 'SEC-BOOK-B',
    hotelId: hotelB._id,
    guestId: guestB._id,
    roomTypeId: roomTypeA._id,
    checkInDate: new Date('2030-03-10T12:00:00.000Z'),
    checkOutDate: new Date('2030-03-12T12:00:00.000Z'),
    adults: 1,
    children: 0,
    status: BOOKING_STATUS.CONFIRMED,
    source: BOOKING_SOURCE.ONLINE,
    ratePerNight: 100,
    totalNights: 2,
    subtotal: 200,
    taxAmount: 0,
    totalAmount: 200,
    balanceDue: 200,
  });

  const guestActorA = { id: guestA._id, guestId: guestA._id, role: ROLES.GUEST, hotelIds: [] };
  const guestActorB = { id: guestB._id, guestId: guestB._id, role: ROLES.GUEST, hotelIds: [] };
  const ownBooking = await bookingService.getBookingById(bookingA._id, guestActorA);
  assert.strictEqual(String(ownBooking.guestId), String(guestA._id));
  await assert.rejects(
    bookingService.getBookingById(bookingB._id, guestActorA),
    (error) => error.statusCode === 403
  );
  assert((await guestsService.getGuestBookingHistory({
    guestId: guestActorA.guestId,
    query: { limit: 100 },
  })).items.length >= 1);

  const invoiceA = await Invoice.create({
    invoiceNumber: 'SEC-INV-A',
    hotelId: hotelA._id,
    bookingId: bookingA._id,
    guestId: guestA._id,
    subtotal: 200,
    taxAmount: 0,
    totalAmount: 200,
    balanceDue: 200,
  });
  const invoiceB = await Invoice.create({
    invoiceNumber: 'SEC-INV-B',
    hotelId: hotelB._id,
    bookingId: bookingB._id,
    guestId: guestB._id,
    subtotal: 200,
    taxAmount: 0,
    totalAmount: 200,
    balanceDue: 200,
  });
  await invoiceService.getInvoiceById(invoiceA._id, guestActorA);
  await assert.rejects(
    invoiceService.getInvoiceById(invoiceB._id, guestActorA),
    (error) => error.statusCode === 403
  );

  const staffUserForPayment = staffUser;
  const paymentA = await Payment.create({
    hotelId: hotelA._id,
    bookingId: bookingA._id,
    invoiceId: invoiceA._id,
    guestId: guestA._id,
    amount: 50,
    currency: 'PKR',
    method: 'cash',
    referenceNumber: 'SEC-PAY-A',
    processedBy: staffUserForPayment._id,
  });
  const paymentB = await Payment.create({
    hotelId: hotelB._id,
    bookingId: bookingB._id,
    invoiceId: invoiceB._id,
    guestId: guestB._id,
    amount: 50,
    currency: 'PKR',
    method: 'cash',
    referenceNumber: 'SEC-PAY-B',
    processedBy: staffUserForPayment._id,
  });
  await paymentService.getPaymentById(paymentA._id, guestActorA);
  await assert.rejects(
    paymentService.getPaymentById(paymentB._id, guestActorA),
    (error) => error.statusCode === 403
  );
  const ownPayments = await guestsService.getGuestPaymentHistory({
    guestId: guestActorA.guestId,
    query: { limit: 100 },
  });
  assert.strictEqual(ownPayments.items.length, 1);

  assert(staffUser);
  console.log('Security scope and data-integrity verification PASSED.');
};

run()
  .then(async () => mongoose.disconnect())
  .catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
