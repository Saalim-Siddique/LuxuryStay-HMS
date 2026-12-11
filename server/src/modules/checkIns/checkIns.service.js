'use strict';

const mongoose = require('mongoose');
const CheckIn = require('./checkIns.model');
const Booking = require('../bookings/bookings.model');
const Room = require('../rooms/rooms.model');
const RoomType = require('../roomTypes/roomTypes.model');
const Guest = require('../guests/guests.model');
const User = require('../users/users.model');
const Hotel = require('../hotels/hotels.model');
const {
  BOOKING_STATUS,
  BOOKING_SOURCE,
  ROOM_STATUS,
  HOUSEKEEPING_STATUS,
  INVOICE_STATUS,
  ROLES,
  PERMISSION_GROUPS,
  PERMISSIONS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
const {
  notifyGuest,
  notifyHotelStaffRoles,
} = require('../notifications/notifications.service');
const { createCheckoutHousekeepingTask } = require('../housekeeping/housekeeping.service');
const {
  normalizeStayDate,
  utcTodayStart,
  computeNights,
  calculateBookingPricing,
  generateBookingNumber,
  assertRoomAvailableForDates,
  presentBooking,
} = require('../bookings/bookings.service');
const {
  ensureBookingInvoice,
  recalculateInvoiceTotals,
  presentInvoice,
} = require('../invoices/invoices.service');
const { recordPaymentCore } = require('../payments/payments.service');
const AppError = require('../../utils/AppError');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');
const {
  sessionOpts,
  runWithTransaction,
  withResourceLock,
  roundCurrency,
  getHotelPolicyConfig,
} = require('../../utils/transaction');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const canStaffReadCheckIns = (actor) =>
  actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.BOOKING_READ));
const canStaffWriteCheckIns = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.BOOKING_WRITE);
const canOverrideCheckInRules = (actor) =>
  hasPermission(actor, PERMISSIONS.INVOICE_ADMIN);

const CHECKIN_ALLOWED_SORT_FIELDS = ['checkInTime', 'checkOutTime', 'createdAt', 'updatedAt'];

const POPULATE_CHECKIN = [
  { path: 'hotelId', select: 'name slug currency' },
  { path: 'bookingId', select: 'bookingNumber status checkInDate checkOutDate totalNights totalAmount balanceDue' },
  { path: 'guestId', select: 'firstName lastName email phone' },
  { path: 'roomId', select: 'roomNumber floor status housekeepingStatus' },
  { path: 'checkedInBy', select: 'fullName email role' },
  { path: 'checkedOutBy', select: 'fullName email role' },
];

const presentCheckIn = (checkIn) => {
  const obj = typeof checkIn.toJSON === 'function' ? checkIn.toJSON() : { ...checkIn };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const bookingRef =
    obj.bookingId && typeof obj.bookingId === 'object' && obj.bookingId.bookingNumber
      ? obj.bookingId
      : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && obj.guestId.email ? obj.guestId : null;
  const roomRef =
    obj.roomId && typeof obj.roomId === 'object' && obj.roomId.roomNumber ? obj.roomId : null;
  const inStaffRef =
    obj.checkedInBy && typeof obj.checkedInBy === 'object' && obj.checkedInBy.fullName
      ? obj.checkedInBy
      : null;
  const outStaffRef =
    obj.checkedOutBy && typeof obj.checkedOutBy === 'object' && obj.checkedOutBy.fullName
      ? obj.checkedOutBy
      : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    bookingId: bookingRef ? String(bookingRef._id || bookingRef.id) : String(obj.bookingId),
    ...(bookingRef
      ? {
          booking: {
            id: String(bookingRef._id),
            bookingNumber: bookingRef.bookingNumber,
            status: bookingRef.status,
            checkInDate: bookingRef.checkInDate,
            checkOutDate: bookingRef.checkOutDate,
            totalNights: bookingRef.totalNights,
            totalAmount: bookingRef.totalAmount,
            balanceDue: bookingRef.balanceDue,
          },
        }
      : {}),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    ...(guestRef
      ? {
          guest: {
            id: String(guestRef._id),
            firstName: guestRef.firstName,
            lastName: guestRef.lastName,
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
            phone: guestRef.phone ?? null,
          },
        }
      : {}),
    roomId: roomRef ? String(roomRef._id || roomRef.id) : String(obj.roomId),
    ...(roomRef
      ? {
          room: {
            id: String(roomRef._id),
            roomNumber: roomRef.roomNumber,
            floor: roomRef.floor ?? null,
            status: roomRef.status,
            housekeepingStatus: roomRef.housekeepingStatus,
          },
        }
      : {}),
    checkInTime: obj.checkInTime,
    checkOutTime: obj.checkOutTime ?? null,
    status: obj.checkOutTime ? 'checkedOut' : 'active',
    isWalkIn: Boolean(obj.isWalkIn),
    keyCardNumber: obj.keyCardNumber ?? null,
    idVerified: Boolean(obj.idVerified),
    idType: obj.idType,
    idNumber: obj.idNumber,
    idExpiry: obj.idExpiry ?? null,
    companions: obj.companions || [],
    notes: obj.notes ?? null,
    checkedInBy: inStaffRef ? String(inStaffRef._id) : String(obj.checkedInBy),
    ...(inStaffRef ? { checkedInByName: inStaffRef.fullName } : {}),
    checkedOutBy: outStaffRef
      ? String(outStaffRef._id)
      : obj.checkedOutBy
      ? String(obj.checkedOutBy)
      : null,
    ...(outStaffRef ? { checkedOutByName: outStaffRef.fullName } : {}),
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const assertActorCheckInAccess = (actor, checkIn) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const ciGuestId = String(checkIn.guestId?._id || checkIn.guestId);
    if (actorGuestId !== ciGuestId) {
      throw new AppError('Access denied. You can only access your own check-in records.', 403);
    }
    return;
  }
  if (!canStaffReadCheckIns(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access check-in records.', 403);
  }
  assertActorHotelAccess(actor, checkIn.hotelId?._id || checkIn.hotelId);
};

const buildCheckInHotelFilter = (actor, requestedHotelId = null) => {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return requestedHotelId ? { hotelId: requestedHotelId } : {};
  }

  const actorHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    if (!actorHotels.includes(String(requestedHotelId))) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { hotelId: requestedHotelId };
  }

  if (actorHotels.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  return { hotelId: { $in: actorHotels } };
};

const resolveIdentityVerification = (payload, guestDoc) => {
  if (payload.idVerified !== true) {
    throw new AppError('Guest identity verification (idVerified: true) is required for check-in.', 422, [
      { field: 'idVerified', message: 'Guest identity must be verified before check-in.' },
    ]);
  }

  const idType = payload.idType || guestDoc?.idType;
  const idNumber = payload.idNumber || guestDoc?.idNumber;
  const idExpiry = payload.idExpiry !== undefined ? payload.idExpiry : guestDoc?.idExpiry || null;

  if (!idType || !idNumber) {
    throw new AppError('Identification type and document number are required for check-in.', 422, [
      { field: 'idNumber', message: 'Provide guest identification type and number.' },
    ]);
  }

  return {
    idVerified: true,
    idType,
    idNumber: String(idNumber).trim(),
    idExpiry: idExpiry ? new Date(idExpiry) : null,
  };
};

const performCheckIn = async (payload, actor) => {
  if (!canStaffWriteCheckIns(actor)) {
    throw new AppError('Only authorized front-desk staff can perform check-in.', 403);
  }

  const bookingId = assertObjectId(payload.bookingId, 'booking');
  const previewBooking = await Booking.findById(bookingId).lean();
  if (!previewBooking) throw new AppError('Reservation not found.', 404);

  assertActorHotelAccess(actor, previewBooking.hotelId);

  if (!previewBooking.roomId) {
    throw new AppError('Cannot check in a reservation without an assigned room. Assign a room first.', 400);
  }
  if (payload.roomId && String(payload.roomId) !== String(previewBooking.roomId)) {
    throw new AppError(
      'Provided roomId does not match the room assigned to this reservation. Reassign the room first.',
      400
    );
  }

  const lockKeys = [`booking:${bookingId}`, `room:${previewBooking.roomId}`];

  const result = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      const booking = await Booking.findById(bookingId, null, sessionOpts(session));
      if (!booking) throw new AppError('Reservation not found.', 404);

      if (booking.status !== BOOKING_STATUS.CONFIRMED) {
        if (booking.status === BOOKING_STATUS.CHECKED_IN) {
          throw new AppError('This reservation is already checked in.', 409);
        }
        throw new AppError(
          `Check-in is only permitted for confirmed reservations (current status: "${booking.status}").`,
          400
        );
      }

      const duplicateCheckIn = await CheckIn.findOne(
        { bookingId: booking._id },
        '_id',
        sessionOpts(session)
      ).lean();
      if (duplicateCheckIn) {
        throw new AppError('A check-in record already exists for this reservation.', 409);
      }

      // BR-10 date window check
      const today = utcTodayStart();
      const checkInDay = normalizeStayDate(booking.checkInDate);
      const checkOutDay = normalizeStayDate(booking.checkOutDate);

      if (today.getTime() >= checkOutDay.getTime()) {
        throw new AppError('Cannot check in on or after the scheduled check-out date.', 400);
      }

      const maxWindowDay = new Date(checkInDay.getTime() + MS_PER_DAY);
      const withinDateWindow =
        today.getTime() >= checkInDay.getTime() && today.getTime() <= maxWindowDay.getTime();

      if (!withinDateWindow) {
        const canOverride =
          Boolean(payload.overrideDateCheck) && canOverrideCheckInRules(actor);
        if (!canOverride) {
          throw new AppError(
            'Check-in date is outside the permitted arrival window (requires Admin override for early/late arrival).',
            400
          );
        }
      }

      // Execute sequentially because MongoDB replica-set sessions reject concurrent ops on one session
      const guest = await Guest.findById(booking.guestId, null, sessionOpts(session));
      const room = await Room.findById(booking.roomId, null, sessionOpts(session));

      if (!guest || guest.isActive === false) {
        throw new AppError('Guest profile is missing or inactive.', 404);
      }

      if (!room || room.isActive === false) {
        throw new AppError('Assigned room is missing or inactive.', 404);
      }

      if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.MAINTENANCE, ROOM_STATUS.OUT_OF_ORDER].includes(room.status)) {
        throw new AppError(
          `Room ${room.roomNumber} cannot be checked into while its status is "${room.status}".`,
          409
        );
      }

      const MaintenanceRequest = mongoose.models.MaintenanceRequest;
      if (MaintenanceRequest) {
        const activeBlockingMaintenance = await MaintenanceRequest.findOne(
          {
            roomId: room._id,
            blocksRoom: true,
            status: { $in: ['open', 'assigned', 'inProgress', 'onHold'] },
          },
          '_id ticketNumber',
          sessionOpts(session)
        ).lean();
        if (activeBlockingMaintenance) {
          throw new AppError(
            `Room ${room.roomNumber} has an active blocking maintenance ticket (${activeBlockingMaintenance.ticketNumber}) and cannot be checked into.`,
            409
          );
        }
      }

      if (room.housekeepingStatus !== HOUSEKEEPING_STATUS.CLEAN) {
        throw new AppError(
          `Room ${room.roomNumber} is "${room.housekeepingStatus}" and must be marked clean before check-in.`,
          409
        );
      }

      const HousekeepingTask = mongoose.models.HousekeepingTask;
      if (HousekeepingTask) {
        const openTask = await HousekeepingTask.findOne(
          {
            roomId: room._id,
            status: { $in: ['pending', 'inProgress', 'completed'] },
          },
          '_id taskNumber',
          sessionOpts(session)
        ).lean();
        if (openTask) {
          throw new AppError(
            `Room ${room.roomNumber} has an open or unverified housekeeping task (${openTask.taskNumber}) and must be verified before check-in.`,
            409
          );
        }
      }

      const activeRoomCheckIn = await CheckIn.findOne(
        { roomId: room._id, checkOutTime: null },
        '_id',
        sessionOpts(session)
      ).lean();
      if (activeRoomCheckIn) {
        throw new AppError(`Room ${room.roomNumber} already has an active check-in.`, 409);
      }

      const identity = resolveIdentityVerification(payload, guest);

      const [checkInDoc] = await CheckIn.create(
        [
          {
            hotelId: booking.hotelId,
            bookingId: booking._id,
            guestId: booking.guestId,
            roomId: room._id,
            checkInTime: new Date(),
            checkOutTime: null,
            isWalkIn: false,
            keyCardNumber: payload.keyCardNumber ?? null,
            idVerified: identity.idVerified,
            idType: identity.idType,
            idNumber: identity.idNumber,
            idExpiry: identity.idExpiry,
            companions: Array.isArray(payload.companions) ? payload.companions : [],
            notes: payload.notes ?? null,
            checkedInBy: actor.id,
          },
        ],
        sessionOpts(session)
      );

      booking.status = BOOKING_STATUS.CHECKED_IN;
      await booking.save(sessionOpts(session));

      room.status = ROOM_STATUS.OCCUPIED;
      await room.save(sessionOpts(session));

      if (!guest.idType && !guest.idNumber) {
        guest.idType = identity.idType;
        guest.idNumber = identity.idNumber;
        if (identity.idExpiry) guest.idExpiry = identity.idExpiry;
        await guest.save(sessionOpts(session));
      }

      return { checkInId: checkInDoc._id };
    })
  );

  const populated = await CheckIn.findById(result.checkInId).populate(POPULATE_CHECKIN);
  const presented = presentCheckIn(populated);

  await notifyGuest({
    guestId: presented.guestId,
    hotelId: presented.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Checked In — Room ${presented.room?.roomNumber || ''}`.trim(),
    message: `Welcome! You are checked into Room ${presented.room?.roomNumber || ''} for booking ${presented.booking?.bookingNumber || ''}.`,
    link: `/guest/bookings/${presented.bookingId}`,
    metadata: { checkInId: presented.id, bookingId: presented.bookingId, roomId: presented.roomId },
    createdBy: actor.id,
  });

  return presented;
};

const performWalkInCheckIn = async (payload, actor, verifiedHotelId = null) => {
  if (!canStaffWriteCheckIns(actor)) {
    throw new AppError('Only authorized front-desk staff can perform walk-in check-in.', 403);
  }

  const targetHotelId = verifiedHotelId || payload.hotelId;
  if (!targetHotelId) {
    throw new AppError('hotelId is required for walk-in check-in.', 422);
  }
  assertObjectId(targetHotelId, 'hotel');
  assertActorHotelAccess(actor, targetHotelId);

  const roomId = assertObjectId(payload.roomId, 'room');
  const checkInDate = utcTodayStart();
  const checkOutDate = normalizeStayDate(payload.checkOutDate, 'checkOutDate');
  const totalNights = computeNights(checkInDate, checkOutDate);

  const requestedDiscount = Number(payload.discountAmount || 0);
  if (requestedDiscount > 0 && !canOverrideCheckInRules(actor)) {
    throw new AppError('Only Hotel Admin or Super Admin may apply booking discounts.', 403);
  }

  if (payload.idVerified !== true) {
    throw new AppError('Guest identity verification (idVerified: true) is required.', 422, [
      { field: 'idVerified', message: 'Guest identity must be verified for check-in.' },
    ]);
  }

  const result = await withResourceLock(`room:${roomId}`, async () =>
    runWithTransaction(async (session) => {
      const hotel = await Hotel.findById(targetHotelId, null, sessionOpts(session)).lean();
      if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
      if (hotel.isActive === false) {
        throw new AppError('Cannot perform walk-in check-in at an inactive hotel.', 400);
      }

      let guest = null;
      if (payload.guestId) {
        const guestId = assertObjectId(payload.guestId, 'guest');
        guest = await Guest.findById(guestId, null, sessionOpts(session));
        if (!guest || guest.isActive === false) {
          throw new AppError('Selected guest does not exist or is inactive.', 404);
        }
        const existingHotelSet = new Set([
          ...((guest.hotelIds || []).map((id) => String(id))),
          ...(guest.hotelId ? [String(guest.hotelId)] : []),
          String(targetHotelId),
        ]);
        guest.hotelIds = [...existingHotelSet];
        if (!guest.hotelId) guest.hotelId = targetHotelId;

        if (guest.email) {
          const staffConflict = await User.findOne(
            { email: String(guest.email).trim().toLowerCase(), role: { $ne: ROLES.GUEST } },
            null,
            sessionOpts(session)
          );
          if (staffConflict) {
            throw new AppError('This email belongs to a staff account and cannot be converted into a guest account.', 409);
          }
        }

        let existingAccount = await User.findOne(
          {
            role: ROLES.GUEST,
            $or: [
              { guestId: guest._id },
              ...(guest.email ? [{ email: String(guest.email).trim().toLowerCase() }] : []),
            ],
          },
          null,
          sessionOpts(session)
        );
        if (!existingAccount) {
          if (!payload.password) {
            throw new AppError(
              'This guest profile has no portal account. An initial portal password is required to link it.',
              422
            );
          }
          const [createdAccount] = await User.create(
            [{
              fullName: `${guest.firstName} ${guest.lastName}`.trim(),
              email: guest.email,
              ...(guest.username ? { username: guest.username } : {}),
              passwordHash: payload.password,
              role: ROLES.GUEST,
              phone: guest.phone || null,
              hotelIds: guest.hotelIds || [],
              guestId: guest._id,
              createdBy: actor.id,
            }],
            sessionOpts(session)
          );
          existingAccount = createdAccount;
        }
        if (!existingAccount.guestId) {
          existingAccount.guestId = guest._id;
          await existingAccount.save({ ...sessionOpts(session), validateBeforeSave: false });
        }
        if (!guest.userId || String(guest.userId) !== String(existingAccount._id)) {
          guest.userId = existingAccount._id;
        }
        await guest.save({ ...sessionOpts(session), validateBeforeSave: false });
      } else if (payload.guest && typeof payload.guest === 'object') {
        const email = String(payload.guest.email || '').trim().toLowerCase();
        const staffAccount = await User.findOne({ email, role: { $ne: ROLES.GUEST } }, null, sessionOpts(session));
        if (staffAccount) {
          throw new AppError('This email belongs to a staff account and cannot be used as a guest identity.', 409);
        }

        guest = await Guest.findOne({ email }, null, sessionOpts(session));
        if (!guest) {
          const [newGuest] = await Guest.create(
            [
              {
                firstName: payload.guest.firstName,
                lastName: payload.guest.lastName,
                email,
                phone: payload.guest.phone ?? null,
                nationality: payload.guest.nationality ?? null,
                idType: payload.idType || payload.guest.idType || null,
                idNumber: payload.idNumber || payload.guest.idNumber || null,
                idExpiry: payload.idExpiry || payload.guest.idExpiry || null,
                hotelId: targetHotelId,
                hotelIds: [targetHotelId],
                createdBy: actor.id,
              },
            ],
            sessionOpts(session)
          );
          guest = newGuest;
        } else {
          const hotelIds = new Set([
            ...((guest.hotelIds || []).map((id) => String(id))),
            ...(guest.hotelId ? [String(guest.hotelId)] : []),
            String(targetHotelId),
          ]);
          guest.hotelIds = [...hotelIds];
          if (!guest.hotelId) guest.hotelId = targetHotelId;
          await guest.save({ ...sessionOpts(session), validateBeforeSave: false });
        }

        let guestAccount = await User.findOne(
          { role: ROLES.GUEST, $or: [{ guestId: guest._id }, { email }] },
          null,
          sessionOpts(session)
        );
        if (!guestAccount) {
          if (!payload.guest.password) {
            throw new AppError('An initial portal password is required for a new guest account.', 422);
          }
          const [createdAccount] = await User.create(
            [{
              fullName: `${guest.firstName} ${guest.lastName}`.trim(),
              email,
              passwordHash: payload.guest.password,
              role: ROLES.GUEST,
              phone: guest.phone || null,
              hotelIds: guest.hotelIds || [],
              guestId: guest._id,
              createdBy: actor.id,
            }],
            sessionOpts(session)
          );
          guestAccount = createdAccount;
        }
        if (!guestAccount.guestId) {
          guestAccount.guestId = guest._id;
          await guestAccount.save({ ...sessionOpts(session), validateBeforeSave: false });
        }
        if (!guest.userId) {
          guest.userId = guestAccount._id;
          await guest.save({ ...sessionOpts(session), validateBeforeSave: false });
        }
      } else {
        throw new AppError('Either guestId or guest details are required for walk-in check-in.', 422);
      }

      const room = await Room.findById(roomId, null, sessionOpts(session));
      if (!room) throw new AppError('Selected room does not exist.', 404);
      if (String(room.hotelId) !== String(targetHotelId)) {
        throw new AppError('Selected room belongs to a different hotel.', 400);
      }

      const roomType = await RoomType.findById(
        room.roomTypeId,
        null,
        sessionOpts(session)
      ).lean();
      if (!roomType || roomType.isActive === false) {
        throw new AppError('Room type is missing or inactive.', 400);
      }

      const adults = Number(payload.adults || 1);
      const children = Number(payload.children || 0);
      if (adults + children > roomType.maxOccupancy) {
        throw new AppError(
          `Total guests (${adults + children}) exceed room capacity of ${roomType.maxOccupancy}.`,
          422
        );
      }

      await assertRoomAvailableForDates({
        room,
        checkInDate,
        checkOutDate,
        requireImmediateClean: true,
        session,
      });

      const identity = resolveIdentityVerification(payload, guest);
      const policy = await getHotelPolicyConfig(targetHotelId, hotel, session);
      const pricing = calculateBookingPricing({
        policy: policy.pricingPolicy,
        currency: policy.currency,
        ratePerNight: roomType.basePrice,
        totalNights,
        adults,
        children,
        discountAmount: requestedDiscount,
        amountPaid: 0,
        snapshotSource: 'walk_in_checkin',
      });

      const bookingNumber = await generateBookingNumber(targetHotelId, policy.bookingPrefix, session);
      const now = new Date();

      const [bookingDoc] = await Booking.create(
        [
          {
            bookingNumber,
            hotelId: targetHotelId,
            guestId: guest._id,
            roomId: room._id,
            roomTypeId: roomType._id,
            checkInDate,
            checkOutDate,
            adults,
            children,
            status: BOOKING_STATUS.CHECKED_IN,
            source: BOOKING_SOURCE.WALK_IN,
            ...pricing,
            depositAmount: 0,
            specialRequests: payload.specialRequests ?? null,
            createdBy: actor.id,
            confirmedBy: actor.id,
            confirmedAt: now,
          },
        ],
        sessionOpts(session)
      );

      const [checkInDoc] = await CheckIn.create(
        [
          {
            hotelId: targetHotelId,
            bookingId: bookingDoc._id,
            guestId: guest._id,
            roomId: room._id,
            checkInTime: now,
            checkOutTime: null,
            isWalkIn: true,
            keyCardNumber: payload.keyCardNumber ?? null,
            idVerified: identity.idVerified,
            idType: identity.idType,
            idNumber: identity.idNumber,
            idExpiry: identity.idExpiry,
            companions: Array.isArray(payload.companions) ? payload.companions : [],
            notes: payload.notes ?? null,
            checkedInBy: actor.id,
          },
        ],
        sessionOpts(session)
      );

      room.status = ROOM_STATUS.OCCUPIED;
      await room.save(sessionOpts(session));

      await Guest.updateOne(
        { _id: guest._id },
        {
          $addToSet: { hotelIds: targetHotelId },
          ...(!guest.hotelId ? { $set: { hotelId: targetHotelId } } : {}),
        },
        sessionOpts(session)
      );

      if (payload.payment && Number(payload.payment.amount) > 0) {
        await recordPaymentCore({
          payload: {
            ...payload.payment,
            bookingId: String(bookingDoc._id),
          },
          actor,
          session,
        });
      }

      return { checkInId: checkInDoc._id, bookingId: bookingDoc._id };
    })
  );

  const [populatedCheckIn, populatedBooking] = await Promise.all([
    CheckIn.findById(result.checkInId).populate(POPULATE_CHECKIN),
    Booking.findById(result.bookingId).populate([
      { path: 'hotelId', select: 'name slug currency taxRate checkInTime checkOutTime' },
      { path: 'guestId', select: 'firstName lastName email phone' },
      { path: 'roomId', select: 'roomNumber floor status housekeepingStatus' },
      { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
    ]),
  ]);

  const presentedCheckIn = presentCheckIn(populatedCheckIn);
  const presentedBooking = presentBooking(populatedBooking);

  await notifyGuest({
    guestId: presentedCheckIn.guestId,
    hotelId: presentedCheckIn.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Checked In — Room ${presentedCheckIn.room?.roomNumber || ''}`.trim(),
    message: `Welcome! You are checked into Room ${presentedCheckIn.room?.roomNumber || ''} (${presentedBooking.bookingNumber}).`,
    link: `/guest/bookings/${presentedBooking.id}`,
    metadata: { checkInId: presentedCheckIn.id, bookingId: presentedBooking.id },
    createdBy: actor.id,
  });

  return {
    checkIn: presentedCheckIn,
    booking: presentedBooking,
  };
};

const processCheckOut = async (targetId, payload = {}, actor, { byBooking = false } = {}) => {
  if (!canStaffWriteCheckIns(actor)) {
    throw new AppError('Only authorized front-desk staff can process check-out.', 403);
  }

  const cleanId = assertObjectId(targetId, byBooking ? 'booking' : 'check-in');
  const previewCheckIn = byBooking
    ? await CheckIn.findOne({ bookingId: cleanId }).lean()
    : await CheckIn.findById(cleanId).lean();

  if (!previewCheckIn) {
    throw new AppError('Active check-in record not found.', 404);
  }
  assertActorHotelAccess(actor, previewCheckIn.hotelId);

  if (previewCheckIn.checkOutTime) {
    throw new AppError('This guest has already been checked out.', 409);
  }

  const lockKeys = [
    `booking:${previewCheckIn.bookingId}`,
    `room:${previewCheckIn.roomId}`,
    `invoice:booking:${previewCheckIn.bookingId}`,
  ];

  const outcome = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      const checkIn = await CheckIn.findById(previewCheckIn._id, null, sessionOpts(session));
      if (!checkIn) throw new AppError('Check-in record not found.', 404);
      if (checkIn.checkOutTime) {
        throw new AppError('This guest has already been checked out.', 409);
      }

      const booking = await Booking.findById(checkIn.bookingId, null, sessionOpts(session));
      if (!booking) throw new AppError('Linked reservation not found.', 404);
      if (booking.status !== BOOKING_STATUS.CHECKED_IN) {
        throw new AppError(
          `Cannot check out a reservation in "${booking.status}" status.`,
          400
        );
      }

      let invoice = await ensureBookingInvoice({
        bookingId: booking._id,
        actor,
        session,
      });

      let settlementPayment = null;
      if (payload.payment && Number(payload.payment.amount) > 0) {
        settlementPayment = await recordPaymentCore({
          payload: {
            ...payload.payment,
            bookingId: String(booking._id),
            invoiceId: String(invoice._id),
          },
          actor,
          session,
        });
        invoice = await mongoose.models.Invoice.findById(invoice._id, null, sessionOpts(session));
      } else {
        recalculateInvoiceTotals(invoice, { syncIssuedStatus: false });
      }

      const outstandingBalance = roundCurrency(invoice.balanceDue);
      if (outstandingBalance > 0) {
        const allowUnpaid =
          Boolean(payload.allowUnpaidCheckout) && canOverrideCheckInRules(actor);
        if (!allowUnpaid) {
          throw new AppError(
            `Outstanding balance of ${invoice.currency} ${outstandingBalance.toFixed(2)} must be settled before check-out (or requires Admin approval).`,
            400
          );
        }
      }

      // Finalize invoice (BR-12)
      invoice.issuedAt = invoice.issuedAt || new Date();
      if (invoice.balanceDue <= 0) invoice.status = INVOICE_STATUS.PAID;
      else if (invoice.amountPaid > 0) invoice.status = INVOICE_STATUS.PARTIALLY_PAID;
      else invoice.status = INVOICE_STATUS.ISSUED;
      await invoice.save(sessionOpts(session));

      // Update check-in departure timestamp & staff
      const now = new Date();
      checkIn.checkOutTime = now;
      checkIn.checkedOutBy = actor.id;
      if (payload.notes) {
        checkIn.notes = checkIn.notes ? `${checkIn.notes}\n[Check-out] ${payload.notes}` : payload.notes;
      }
      await checkIn.save(sessionOpts(session));

      // Update booking status & financial totals
      booking.status = BOOKING_STATUS.CHECKED_OUT;
      booking.serviceChargeAmount = invoice.serviceChargeAmount;
      booking.resortFeeAmount = invoice.resortFeeAmount;
      booking.cityTaxAmount = invoice.cityTaxAmount;
      booking.feesTotal = invoice.feesTotal;
      booking.taxAmount = invoice.taxAmount;
      booking.totalAmount = invoice.totalAmount;
      booking.amountPaid = invoice.amountPaid;
      booking.depositAmount = invoice.amountPaid;
      booking.balanceDue = invoice.balanceDue;
      await booking.save(sessionOpts(session));

      // Update room occupancy and mark dirty so room is not immediately rentable (BR-08, BR-12)
      const room = await Room.findById(checkIn.roomId, null, sessionOpts(session));
      let housekeepingTask = null;
      if (room) {
        const MaintenanceRequest = mongoose.models.MaintenanceRequest;
        const hasBlockingMaint = MaintenanceRequest
          ? await MaintenanceRequest.exists({
              roomId: room._id,
              blocksRoom: true,
              status: { $in: ['open', 'assigned', 'inProgress', 'onHold'] },
            }).session(session || null)
          : false;

        room.status = hasBlockingMaint ? ROOM_STATUS.MAINTENANCE : ROOM_STATUS.AVAILABLE;
        room.housekeepingStatus = HOUSEKEEPING_STATUS.DIRTY;
        await room.save(sessionOpts(session));

        housekeepingTask = await createCheckoutHousekeepingTask({
          hotelId: booking.hotelId,
          roomId: room._id,
          bookingId: booking._id,
          checkInId: checkIn._id,
          actor,
          notes: `Checkout cleaning required after departure (${booking.bookingNumber}).`,
          session,
        });
      }

      return {
        checkInId: checkIn._id,
        bookingId: booking._id,
        invoiceId: invoice._id,
        roomId: room?._id || checkIn.roomId,
        housekeepingTaskId: housekeepingTask?._id || null,
        housekeepingTaskNumber: housekeepingTask?.taskNumber || null,
        settlementPayment,
      };
    })
  );

  const [populatedCheckIn, populatedBooking, invoiceDoc, roomDoc] = await Promise.all([
    CheckIn.findById(outcome.checkInId).populate(POPULATE_CHECKIN),
    Booking.findById(outcome.bookingId).populate([
      { path: 'hotelId', select: 'name slug currency taxRate checkInTime checkOutTime' },
      { path: 'guestId', select: 'firstName lastName email phone' },
      { path: 'roomId', select: 'roomNumber floor status housekeepingStatus' },
      { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
    ]),
    mongoose.models.Invoice.findById(outcome.invoiceId),
    Room.findById(outcome.roomId).lean(),
  ]);

  const presentedCheckIn = presentCheckIn(populatedCheckIn);
  const presentedBooking = presentBooking(populatedBooking);

  await notifyGuest({
    guestId: presentedCheckIn.guestId,
    hotelId: presentedCheckIn.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Check-Out Complete — ${presentedBooking.bookingNumber}`,
    message: `Thank you for staying with us! Your check-out from Room ${roomDoc?.roomNumber || ''} is complete.`,
    link: `/guest/invoices/${outcome.invoiceId}`,
    metadata: { checkInId: presentedCheckIn.id, bookingId: presentedBooking.id, invoiceId: String(outcome.invoiceId) },
    createdBy: actor.id,
  });

  if (outcome.housekeepingTaskId) {
    await notifyHotelStaffRoles({
      hotelId: presentedCheckIn.hotelId,
      roles: [ROLES.HOTEL_ADMIN],
      permissionGroups: [PERMISSION_GROUPS.OPERATIONS, PERMISSION_GROUPS.HOUSEKEEPING],
      type: NOTIFICATION_TYPE.HOUSEKEEPING,
      title: `Checkout Cleaning Created — Room ${roomDoc?.roomNumber || ''}`.trim(),
      message: `${outcome.housekeepingTaskNumber} was automatically created on guest check-out and awaits assignment.`,
      link: `/staff/housekeeping`,
      metadata: {
        taskId: String(outcome.housekeepingTaskId),
        taskNumber: outcome.housekeepingTaskNumber,
        roomId: String(outcome.roomId),
      },
      excludeUserId: actor.id,
      createdBy: actor.id,
    });
  }

  return {
    checkIn: presentedCheckIn,
    booking: presentedBooking,
    invoice: presentInvoice(invoiceDoc),
    room: roomDoc
      ? {
          id: String(roomDoc._id),
          roomNumber: roomDoc.roomNumber,
          status: roomDoc.status,
          housekeepingStatus: roomDoc.housekeepingStatus,
        }
      : null,
    ...(outcome.housekeepingTaskId
      ? {
          housekeepingTask: {
            id: String(outcome.housekeepingTaskId),
            taskNumber: outcome.housekeepingTaskNumber,
          },
        }
      : {}),
    ...(outcome.settlementPayment ? { payment: outcome.settlementPayment } : {}),
  };
};

const listCheckIns = async (query, actor) => {
  if (!canStaffReadCheckIns(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access check-in/check-out records.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, CHECKIN_ALLOWED_SORT_FIELDS, '-checkInTime');

  const conditions = [];
  if (actor.role === ROLES.GUEST) {
    conditions.push({ guestId: actor.guestId || actor.id });
    if (query.hotelId) conditions.push({ hotelId: query.hotelId });
  } else {
    conditions.push(buildCheckInHotelFilter(actor, query.hotelId || null));
    if (query.guestId) conditions.push({ guestId: query.guestId });
  }

  if (query.bookingId) conditions.push({ bookingId: query.bookingId });
  if (query.roomId) conditions.push({ roomId: query.roomId });

  if (query.status === 'active' || query.activeOnly === 'true' || query.activeOnly === true) {
    conditions.push({ checkOutTime: null });
  } else if (query.status === 'checkedOut') {
    conditions.push({ checkOutTime: { $ne: null } });
  }

  if (query.from || query.to) {
    const field = query.status === 'checkedOut' ? 'checkOutTime' : 'checkInTime';
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ [field]: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    const [matchingGuests, matchingRooms, matchingBookings] = await Promise.all([
      Guest.find({ $or: [{ firstName: term }, { lastName: term }, { email: term }] })
        .select('_id')
        .lean(),
      Room.find({ roomNumber: term }).select('_id').lean(),
      Booking.find({ bookingNumber: term }).select('_id').lean(),
    ]);

    conditions.push({
      $or: [
        { keyCardNumber: term },
        { idNumber: term },
        ...(matchingGuests.length > 0 ? [{ guestId: { $in: matchingGuests.map((g) => g._id) } }] : []),
        ...(matchingRooms.length > 0 ? [{ roomId: { $in: matchingRooms.map((r) => r._id) } }] : []),
        ...(matchingBookings.length > 0 ? [{ bookingId: { $in: matchingBookings.map((b) => b._id) } }] : []),
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [checkIns, totalCount] = await Promise.all([
    CheckIn.find(filter)
      .populate(POPULATE_CHECKIN)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    CheckIn.countDocuments(filter),
  ]);

  return {
    checkIns: checkIns.map(presentCheckIn),
    page,
    limit,
    totalCount,
  };
};

const getCheckInById = async (checkInId, actor) => {
  const id = assertObjectId(checkInId, 'check-in');
  const checkIn = await CheckIn.findById(id).populate(POPULATE_CHECKIN);
  if (!checkIn) throw new AppError('Check-in record not found.', 404);

  assertActorCheckInAccess(actor, checkIn);
  return presentCheckIn(checkIn);
};

module.exports = {
  presentCheckIn,
  performCheckIn,
  performWalkInCheckIn,
  processCheckOut,
  listCheckIns,
  getCheckInById,
};
