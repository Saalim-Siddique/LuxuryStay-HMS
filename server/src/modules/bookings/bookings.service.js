'use strict';

const mongoose = require('mongoose');
const Booking = require('./bookings.model');
const Hotel = require('../hotels/hotels.model');
const Guest = require('../guests/guests.model');
const Room = require('../rooms/rooms.model');
const RoomType = require('../roomTypes/roomTypes.model');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSION_GROUPS,
  PERMISSIONS,
  BOOKING_STATUS,
  BOOKING_SOURCE,
  ROOM_STATUS,
  HOUSEKEEPING_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
const {
  notifyGuest,
  notifyHotelStaffRoles,
} = require('../notifications/notifications.service');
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
  nextSequence,
  roundCurrency,
  formatDateCompact,
  getHotelPolicyConfig,
} = require('../../utils/transaction');
const {
  normalizePricingPolicy,
  buildLegacySnapshotPolicy,
  calculateStayPricing,
  buildBookingPricingSnapshot,
  evaluateCancellationFee,
} = require('../pricing/pricing.service');
const {
  recalculateInvoiceTotals,
  createCancellationInvoiceCore,
} = require('../invoices/invoices.service');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const BLOCKING_BOOKING_STATUSES = Object.freeze([
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.CHECKED_IN,
]);

const ALLOWED_BOOKING_TRANSITIONS = Object.freeze({
  [BOOKING_STATUS.PENDING]: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CANCELLED],
  [BOOKING_STATUS.CONFIRMED]: [
    BOOKING_STATUS.CHECKED_IN,
    BOOKING_STATUS.CANCELLED,
    BOOKING_STATUS.NO_SHOW,
  ],
  [BOOKING_STATUS.CHECKED_IN]: [BOOKING_STATUS.CHECKED_OUT],
  [BOOKING_STATUS.CHECKED_OUT]: [],
  [BOOKING_STATUS.CANCELLED]: [],
  [BOOKING_STATUS.NO_SHOW]: [],
});

const BOOKING_ALLOWED_SORT_FIELDS = [
  'bookingNumber',
  'checkInDate',
  'checkOutDate',
  'status',
  'totalAmount',
  'createdAt',
  'updatedAt',
];

const canManageBookingDiscountsOrOverride = (actor) =>
  hasPermission(actor, PERMISSIONS.INVOICE_ADMIN);
const canStaffReadBookings = (actor) =>
  actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.BOOKING_READ));
const canStaffWriteBookings = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.BOOKING_WRITE);

const utcTodayStart = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const normalizeStayDate = (value, fieldLabel = 'date') => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`Invalid ${fieldLabel}.`, 422, [
      { field: fieldLabel, message: `Provide a valid ${fieldLabel}.` },
    ]);
  }
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
};

const computeNights = (checkInDate, checkOutDate) => {
  const diff = Math.round((checkOutDate.getTime() - checkInDate.getTime()) / MS_PER_DAY);
  if (diff < 1) {
    throw new AppError('Check-out date must be later than check-in date (minimum 1 night).', 422, [
      { field: 'checkOutDate', message: 'Check-out date must be after check-in date.' },
    ]);
  }
  return diff;
};

const resolveBookingSnapshotPolicy = (booking) =>
  booking?.pricingSnapshot?.policy
    ? normalizePricingPolicy(booking.pricingSnapshot.policy)
    : buildLegacySnapshotPolicy({ taxRate: booking?.taxRate || 0 });

const calculateBookingPricing = ({
  policy = null,
  currency = 'USD',
  ratePerNight,
  totalNights,
  adults = 1,
  children = 0,
  taxRate = 0,
  discountAmount = 0,
  amountPaid = 0,
  snapshotSource = 'booking_creation',
  capturedAt = new Date(),
}) => {
  const effectivePolicy = policy
    ? normalizePricingPolicy(policy)
    : buildLegacySnapshotPolicy({ taxRate });

  const calcResult = calculateStayPricing({
    policy: effectivePolicy,
    currency,
    ratePerNight,
    totalNights,
    adults,
    children,
    discountAmount,
    amountPaid,
  });

  const pricingSnapshot = buildBookingPricingSnapshot({
    policy: effectivePolicy,
    currency: calcResult.currency,
    calcResult,
    source: snapshotSource,
    capturedAt,
  });

  return {
    currency: calcResult.currency,
    taxRate: calcResult.taxRate,
    ratePerNight: calcResult.ratePerNight,
    totalNights: calcResult.totalNights,
    subtotal: calcResult.subtotal,
    serviceChargeAmount: calcResult.serviceChargeAmount,
    resortFeeAmount: calcResult.resortFeeAmount,
    cityTaxAmount: calcResult.cityTaxAmount,
    feesTotal: calcResult.feesTotal,
    taxAmount: calcResult.taxAmount,
    discountAmount: calcResult.discountAmount,
    totalAmount: calcResult.totalAmount,
    amountPaid: calcResult.amountPaid,
    balanceDue: calcResult.balanceDue,
    refundableCredit: calcResult.refundableCredit,
    pricingSnapshot,
  };
};

const presentBooking = (booking) => {
  const obj = typeof booking.toJSON === 'function' ? booking.toJSON() : { ...booking };

  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && (obj.guestId.email || obj.guestId.firstName)
      ? obj.guestId
      : null;
  const roomRef =
    obj.roomId && typeof obj.roomId === 'object' && obj.roomId.roomNumber ? obj.roomId : null;
  const roomTypeRef =
    obj.roomTypeId && typeof obj.roomTypeId === 'object' && obj.roomTypeId.name
      ? obj.roomTypeId
      : null;

  const amountPaid = roundCurrency(obj.amountPaid ?? obj.depositAmount ?? 0);
  const totalAmount = roundCurrency(obj.totalAmount ?? 0);
  const balanceDue = roundCurrency(
    obj.balanceDue !== undefined ? obj.balanceDue : Math.max(0, totalAmount - amountPaid)
  );
  const serviceChargeAmount = roundCurrency(obj.serviceChargeAmount ?? 0);
  const resortFeeAmount = roundCurrency(obj.resortFeeAmount ?? 0);
  const cityTaxAmount = roundCurrency(obj.cityTaxAmount ?? 0);
  const feesTotal = roundCurrency(
    obj.feesTotal ?? serviceChargeAmount + resortFeeAmount + cityTaxAmount
  );
  const refundableCredit = roundCurrency(obj.refundableCredit ?? 0);
  const cancellationFeeAmount = roundCurrency(obj.cancellationFeeAmount ?? 0);
  const snapshotPolicy = obj.pricingSnapshot?.policy || null;
  const snapshotBreakdown = obj.pricingSnapshot?.breakdown || null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    bookingNumber: obj.bookingNumber,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef
      ? {
          hotel: {
            id: String(hotelRef._id || hotelRef.id),
            name: hotelRef.name,
            slug: hotelRef.slug,
            currency: hotelRef.currency,
            taxRate: hotelRef.taxRate,
            checkInTime: hotelRef.checkInTime,
            checkOutTime: hotelRef.checkOutTime,
          },
        }
      : {}),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    ...(guestRef
      ? {
          guest: {
            id: String(guestRef._id || guestRef.id),
            firstName: guestRef.firstName,
            lastName: guestRef.lastName,
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
            phone: guestRef.phone ?? null,
          },
        }
      : {}),
    roomId: roomRef
      ? String(roomRef._id || roomRef.id)
      : obj.roomId
      ? String(obj.roomId)
      : null,
    ...(roomRef
      ? {
          room: {
            id: String(roomRef._id || roomRef.id),
            roomNumber: roomRef.roomNumber,
            floor: roomRef.floor ?? null,
            status: roomRef.status,
            housekeepingStatus: roomRef.housekeepingStatus,
          },
        }
      : {}),
    roomTypeId: roomTypeRef ? String(roomTypeRef._id || roomTypeRef.id) : String(obj.roomTypeId),
    ...(roomTypeRef
      ? {
          roomType: {
            id: String(roomTypeRef._id || roomTypeRef.id),
            name: roomTypeRef.name,
            basePrice: roomTypeRef.basePrice,
            maxOccupancy: roomTypeRef.maxOccupancy,
            bedConfiguration: roomTypeRef.bedConfiguration ?? null,
          },
        }
      : {}),
    checkInDate: obj.checkInDate,
    checkOutDate: obj.checkOutDate,
    adults: obj.adults,
    children: obj.children ?? 0,
    totalNights: obj.totalNights,
    status: obj.status,
    source: obj.source,
    currency: obj.currency || 'USD',
    taxRate: obj.taxRate ?? 0,
    pricing: {
      currency: obj.currency || 'USD',
      ratePerNight: obj.ratePerNight,
      totalNights: obj.totalNights,
      roomSubtotal: roundCurrency(snapshotBreakdown?.roomSubtotal ?? obj.subtotal ?? 0),
      subtotal: obj.subtotal,
      serviceChargeAmount,
      resortFeeAmount,
      cityTaxAmount,
      feesTotal,
      taxRate: obj.taxRate ?? 0,
      taxAmount: obj.taxAmount,
      discountAmount: obj.discountAmount ?? 0,
      totalAmount,
      breakdown: snapshotBreakdown,
      cancellationPolicy: snapshotPolicy?.cancellationFee || null,
    },
    ratePerNight: obj.ratePerNight,
    subtotal: obj.subtotal,
    serviceChargeAmount,
    resortFeeAmount,
    cityTaxAmount,
    feesTotal,
    taxAmount: obj.taxAmount,
    discountAmount: obj.discountAmount ?? 0,
    discountReason: obj.discountReason ?? null,
    totalAmount,
    depositAmount: roundCurrency(obj.depositAmount ?? amountPaid),
    amountPaid,
    balanceDue,
    refundableCredit,
    cancellationFeeAmount,
    cancellationSummary: obj.cancellationSummary || null,
    pricingSnapshot: obj.pricingSnapshot || null,
    repricingHistory: obj.repricingHistory || [],
    specialRequests: obj.specialRequests ?? null,
    cancellationReason: obj.cancellationReason ?? null,
    cancelledAt: obj.cancelledAt ?? null,
    cancelledBy: obj.cancelledBy ? String(obj.cancelledBy) : null,
    cancelledByGuest: obj.cancelledByGuest ? String(obj.cancelledByGuest) : null,
    createdBy: obj.createdBy ? String(obj.createdBy) : null,
    confirmedBy: obj.confirmedBy ? String(obj.confirmedBy) : null,
    confirmedAt: obj.confirmedAt ?? null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const POPULATE_BOOKING = [
  { path: 'hotelId', select: 'name slug currency taxRate checkInTime checkOutTime' },
  { path: 'guestId', select: 'firstName lastName email phone' },
  { path: 'roomId', select: 'roomNumber floor status housekeepingStatus' },
  { path: 'roomTypeId', select: 'name basePrice maxOccupancy bedConfiguration' },
];

const populateBookingDoc = async (bookingDoc) => {
  await bookingDoc.populate(POPULATE_BOOKING);
  return bookingDoc;
};

const buildBookingHotelFilter = (actor, requestedHotelId = null) => {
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

const assertActorBookingAccess = (actor, booking) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const bookingGuestId = String(booking.guestId?._id || booking.guestId);
    if (actorGuestId !== bookingGuestId) {
      throw new AppError('Access denied. You can only access your own bookings.', 403);
    }
    return;
  }
  if (!canStaffReadBookings(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access reservation records.', 403);
  }
  assertActorHotelAccess(actor, booking.hotelId?._id || booking.hotelId);
};

/**
 * Verifies a specific room can be booked/assigned for [checkInDate, checkOutDate],
 * checking room active/maintenance state, overlapping bookings, and active check-ins.
 */
const assertRoomAvailableForDates = async ({
  room,
  checkInDate,
  checkOutDate,
  excludeBookingId = null,
  requireImmediateClean = false,
  session = null,
}) => {
  if (!room || room.isActive === false) {
    throw new AppError('Selected room is inactive or unavailable.', 400);
  }

  if ([ROOM_STATUS.MAINTENANCE, ROOM_STATUS.OUT_OF_ORDER].includes(room.status)) {
    throw new AppError(
      `Room ${room.roomNumber} is currently in "${room.status}" status and cannot be booked.`,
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
      '_id ticketNumber status',
      sessionOpts(session)
    ).lean();
    if (activeBlockingMaintenance) {
      throw new AppError(
        `Room ${room.roomNumber} has an active blocking maintenance ticket (${activeBlockingMaintenance.ticketNumber}) and cannot be booked.`,
        409
      );
    }
  }

  if (requireImmediateClean) {
    if (room.status === ROOM_STATUS.OCCUPIED) {
      throw new AppError(`Room ${room.roomNumber} is currently occupied.`, 409);
    }
    if (room.housekeepingStatus !== HOUSEKEEPING_STATUS.CLEAN) {
      throw new AppError(
        `Room ${room.roomNumber} is currently "${room.housekeepingStatus}" and requires housekeeping before check-in.`,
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
        '_id taskNumber status',
        sessionOpts(session)
      ).lean();
      if (openTask) {
        throw new AppError(
          `Room ${room.roomNumber} has an open or unverified housekeeping task (${openTask.taskNumber}) and is not ready for occupancy.`,
          409
        );
      }
    }
  }

  const overlappingBooking = await Booking.findOne(
    {
      roomId: room._id,
      status: { $in: BLOCKING_BOOKING_STATUSES },
      checkInDate: { $lt: checkOutDate },
      checkOutDate: { $gt: checkInDate },
      ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    },
    '_id bookingNumber status checkInDate checkOutDate',
    sessionOpts(session)
  ).lean();

  if (overlappingBooking) {
    throw new AppError(
      `Room ${room.roomNumber} is not available for the selected dates (conflicts with ${overlappingBooking.bookingNumber}).`,
      409
    );
  }

  // Also check active physical occupancy (e.g., an overstaying active check-in).
  const CheckIn = mongoose.models.CheckIn;
  if (CheckIn && checkInDate.getTime() <= utcTodayStart().getTime()) {
    const activeCheckIn = await CheckIn.findOne(
      {
        roomId: room._id,
        checkOutTime: null,
        ...(excludeBookingId ? { bookingId: { $ne: excludeBookingId } } : {}),
      },
      '_id bookingId',
      sessionOpts(session)
    ).lean();

    if (activeCheckIn) {
      throw new AppError(
        `Room ${room.roomNumber} currently has an active guest check-in.`,
        409
      );
    }
  }
};

/**
 * When a pending reservation does not yet specify a roomId, verify that total
 * active rooms of that roomTypeId exceed overlapping reservations.
 */
const assertRoomTypeCapacityForDates = async ({
  hotelId,
  roomTypeId,
  checkInDate,
  checkOutDate,
  excludeBookingId = null,
  session = null,
}) => {
  // Execute sequentially because MongoDB replica-set sessions reject concurrent ops on one session
  const totalRooms = await Room.countDocuments({
    hotelId,
    roomTypeId,
    isActive: true,
    status: { $nin: [ROOM_STATUS.MAINTENANCE, ROOM_STATUS.OUT_OF_ORDER] },
  }).session(session || null);

  const overlappingCount = await Booking.countDocuments({
    hotelId,
    roomTypeId,
    status: { $in: BLOCKING_BOOKING_STATUSES },
    checkInDate: { $lt: checkOutDate },
    checkOutDate: { $gt: checkInDate },
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
  }).session(session || null);

  if (totalRooms === 0 || overlappingCount >= totalRooms) {
    throw new AppError('No rooms of the selected room type are available for these dates.', 409);
  }
};

const validateBookingDatesAndPolicy = ({
  checkInInput,
  checkOutInput,
  source,
  policy,
  isExistingModification = false,
  existingCheckInDate = null,
}) => {
  const checkInDate = normalizeStayDate(checkInInput, 'checkInDate');
  const checkOutDate = normalizeStayDate(checkOutInput, 'checkOutDate');
  const totalNights = computeNights(checkInDate, checkOutDate);
  const today = utcTodayStart();

  const isSameExistingStart =
    isExistingModification &&
    existingCheckInDate &&
    checkInDate.getTime() === normalizeStayDate(existingCheckInDate).getTime();

  if (!isSameExistingStart && checkInDate.getTime() < today.getTime()) {
    throw new AppError('Check-in date cannot be in the past.', 422, [
      { field: 'checkInDate', message: 'Check-in date must be today or a future date.' },
    ]);
  }

  const maxDaysOut = Number(policy.maxAdvanceBookingDays || 365);
  const daysOut = Math.round((checkInDate.getTime() - today.getTime()) / MS_PER_DAY);
  if (source !== BOOKING_SOURCE.WALK_IN && daysOut > maxDaysOut) {
    throw new AppError(
      `Reservations cannot be booked more than ${maxDaysOut} days in advance.`,
      422,
      [{ field: 'checkInDate', message: `Must be within ${maxDaysOut} days.` }]
    );
  }

  return { checkInDate, checkOutDate, totalNights };
};

const generateBookingNumber = async (hotelId, prefix = 'BK', session = null) => {
  const compactDate = formatDateCompact(new Date());
  const cleanPrefix = String(prefix || 'BK')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '') || 'BK';
  const seq = await nextSequence(`booking:${cleanPrefix}:${compactDate}`, session);
  return `${cleanPrefix}-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const createBooking = async (payload, actor, verifiedHotelId = null) => {
  const isGuestActor = actor.role === ROLES.GUEST;
  if (!isGuestActor && !canStaffWriteBookings(actor)) {
    throw new AppError('Access denied. Insufficient permissions to create reservations.', 403);
  }

  const targetHotelId = isGuestActor ? payload.hotelId : verifiedHotelId || payload.hotelId;
  if (!targetHotelId) {
    throw new AppError('Hotel identifier (hotelId) is required.', 422, [
      { field: 'hotelId', message: 'Select a valid hotel.' },
    ]);
  }
  assertObjectId(targetHotelId, 'hotel');

  if (!isGuestActor) {
    assertActorHotelAccess(actor, targetHotelId);
  }

  const guestId = isGuestActor ? String(actor.guestId || actor.id) : payload.guestId;
  if (!guestId) {
    throw new AppError('Guest identifier (guestId) is required.', 422, [
      { field: 'guestId', message: 'Select a valid guest.' },
    ]);
  }
  assertObjectId(guestId, 'guest');

  const requestedDiscount = Number(payload.discountAmount || 0);
  if (requestedDiscount > 0 && !canManageBookingDiscountsOrOverride(actor)) {
    throw new AppError('Only Hotel Admin or Super Admin may apply booking discounts.', 403);
  }

  const source = isGuestActor
    ? BOOKING_SOURCE.ONLINE
    : payload.source || BOOKING_SOURCE.ONLINE;

  const initialStatus = isGuestActor
    ? BOOKING_STATUS.PENDING
    : payload.status === BOOKING_STATUS.CONFIRMED
    ? BOOKING_STATUS.CONFIRMED
    : BOOKING_STATUS.PENDING;

  if (initialStatus === BOOKING_STATUS.CONFIRMED && !payload.roomId) {
    throw new AppError('A room must be assigned to create a confirmed booking.', 422, [
      { field: 'roomId', message: 'Assign a room before confirming.' },
    ]);
  }

  const [hotel, guest] = await Promise.all([
    Hotel.findById(targetHotelId).lean(),
    Guest.findById(guestId),
  ]);

  if (!hotel) throw new AppError('Selected hotel does not exist.', 404);
  if (hotel.isActive === false) {
    throw new AppError('Cannot create a reservation for an inactive hotel.', 400);
  }
  if (!guest || guest.isActive === false) {
    throw new AppError('Selected guest does not exist or is inactive.', 404);
  }

  let room = null;
  let roomTypeId = payload.roomTypeId ? assertObjectId(payload.roomTypeId, 'roomType') : null;

  if (payload.roomId) {
    const roomId = assertObjectId(payload.roomId, 'room');
    room = await Room.findById(roomId).lean();
    if (!room) throw new AppError('Selected room does not exist.', 404);
    if (String(room.hotelId) !== String(targetHotelId)) {
      throw new AppError('Selected room belongs to a different hotel.', 400);
    }
    if (roomTypeId && String(room.roomTypeId) !== String(roomTypeId)) {
      throw new AppError('Selected room does not match the specified room type.', 400);
    }
    roomTypeId = String(room.roomTypeId);
  }

  if (!roomTypeId) {
    throw new AppError('Room type (roomTypeId) or roomId is required.', 422);
  }

  const roomType = await RoomType.findById(roomTypeId).lean();
  if (!roomType) throw new AppError('Selected room type does not exist.', 404);
  if (String(roomType.hotelId) !== String(targetHotelId)) {
    throw new AppError('Selected room type belongs to a different hotel.', 400);
  }
  if (roomType.isActive === false) {
    throw new AppError('Selected room type is inactive.', 400);
  }

  const adults = Number(payload.adults);
  const children = Number(payload.children || 0);
  if (adults + children > roomType.maxOccupancy) {
    throw new AppError(
      `Total guests (${adults + children}) exceed the room type maximum occupancy of ${roomType.maxOccupancy}.`,
      422,
      [{ field: 'adults', message: `Maximum occupancy is ${roomType.maxOccupancy}.` }]
    );
  }

  const policy = await getHotelPolicyConfig(targetHotelId, hotel);
  const { checkInDate, checkOutDate, totalNights } = validateBookingDatesAndPolicy({
    checkInInput: payload.checkInDate,
    checkOutInput: payload.checkOutDate,
    source,
    policy,
  });

  const lockKey = room ? `room:${room._id}` : `roomType:${roomType._id}`;

  const createdBooking = await withResourceLock(lockKey, async () =>
    runWithTransaction(async (session) => {
      if (room) {
        const freshRoom = await Room.findById(room._id, null, sessionOpts(session)).lean();
        await assertRoomAvailableForDates({
          room: freshRoom,
          checkInDate,
          checkOutDate,
          session,
        });
      } else {
        await assertRoomTypeCapacityForDates({
          hotelId: targetHotelId,
          roomTypeId: roomType._id,
          checkInDate,
          checkOutDate,
          session,
        });
      }

      const freshPolicy = await getHotelPolicyConfig(targetHotelId, hotel, session);
      const pricing = calculateBookingPricing({
        policy: freshPolicy.pricingPolicy,
        currency: freshPolicy.currency,
        ratePerNight: roomType.basePrice,
        totalNights,
        adults,
        children,
        discountAmount: requestedDiscount,
        amountPaid: 0,
        snapshotSource: 'booking_creation',
      });

      const bookingNumber = await generateBookingNumber(targetHotelId, freshPolicy.bookingPrefix, session);

      const [doc] = await Booking.create(
        [
          {
            bookingNumber,
            hotelId: targetHotelId,
            guestId: guest._id,
            roomId: room ? room._id : null,
            roomTypeId: roomType._id,
            checkInDate,
            checkOutDate,
            adults,
            children,
            status: initialStatus,
            source,
            ...pricing,
            depositAmount: 0,
            discountReason: payload.discountReason ?? null,
            specialRequests: payload.specialRequests ?? null,
            createdBy: isGuestActor ? null : actor.id,
            confirmedBy: initialStatus === BOOKING_STATUS.CONFIRMED ? actor.id : null,
            confirmedAt: initialStatus === BOOKING_STATUS.CONFIRMED ? new Date() : null,
          },
        ],
        sessionOpts(session)
      );

      // Ensure guest profile tracks association with this hotel for hotel-scoped staff lookup.
      await Guest.updateOne(
        { _id: guest._id },
        {
          $addToSet: { hotelIds: targetHotelId },
          ...(!guest.hotelId ? { $set: { hotelId: targetHotelId } } : {}),
        },
        sessionOpts(session)
      );

      return doc;
    })
  );

  await populateBookingDoc(createdBooking);
  const presented = presentBooking(createdBooking);

  await notifyGuest({
    guestId: presented.guestId,
    hotelId: presented.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title:
      presented.status === BOOKING_STATUS.CONFIRMED
        ? `Reservation Confirmed — ${presented.bookingNumber}`
        : `Reservation Received — ${presented.bookingNumber}`,
    message: `Your reservation at ${presented.hotel?.name || 'the hotel'} is ${presented.status}.`,
    link: `/guest/bookings/${presented.id}`,
    metadata: { bookingId: presented.id, bookingNumber: presented.bookingNumber },
  });

  await notifyHotelStaffRoles({
    hotelId: presented.hotelId,
    roles: [ROLES.HOTEL_ADMIN],
    permissionGroups: [PERMISSION_GROUPS.FRONT_DESK],
    type: NOTIFICATION_TYPE.BOOKING,
    title: `New Reservation — ${presented.bookingNumber}`,
    message: `New ${presented.status} reservation for ${presented.guest?.fullName || 'a guest'} (${presented.totalNights} night(s)).`,
    link: `/staff/reservations`,
    metadata: { bookingId: presented.id, bookingNumber: presented.bookingNumber },
    excludeUserId: isGuestActor ? null : actor.id,
  });

  return presented;
};

const listBookings = async (query, actor) => {
  if (!canStaffReadBookings(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access reservation records.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, BOOKING_ALLOWED_SORT_FIELDS, '-createdAt');

  const conditions = [];

  if (actor.role === ROLES.GUEST) {
    conditions.push({ guestId: actor.guestId || actor.id });
    if (query.hotelId) conditions.push({ hotelId: query.hotelId });
  } else {
    conditions.push(buildBookingHotelFilter(actor, query.hotelId || null));
    if (query.guestId) conditions.push({ guestId: query.guestId });
  }

  if (query.roomId) conditions.push({ roomId: query.roomId });
  if (query.roomTypeId) conditions.push({ roomTypeId: query.roomTypeId });
  if (query.status) conditions.push({ status: query.status });
  if (query.source) conditions.push({ source: query.source });

  if (query.checkInFrom || query.checkInTo) {
    const range = {};
    if (query.checkInFrom) range.$gte = normalizeStayDate(query.checkInFrom, 'checkInFrom');
    if (query.checkInTo) range.$lte = normalizeStayDate(query.checkInTo, 'checkInTo');
    conditions.push({ checkInDate: range });
  }

  if (query.checkOutFrom || query.checkOutTo) {
    const range = {};
    if (query.checkOutFrom) range.$gte = normalizeStayDate(query.checkOutFrom, 'checkOutFrom');
    if (query.checkOutTo) range.$lte = normalizeStayDate(query.checkOutTo, 'checkOutTo');
    conditions.push({ checkOutDate: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    const [matchingGuests, matchingRooms] = await Promise.all([
      Guest.find({ $or: [{ firstName: term }, { lastName: term }, { email: term }] })
        .select('_id')
        .lean(),
      Room.find({ roomNumber: term }).select('_id').lean(),
    ]);

    conditions.push({
      $or: [
        { bookingNumber: term },
        { specialRequests: term },
        ...(matchingGuests.length > 0 ? [{ guestId: { $in: matchingGuests.map((g) => g._id) } }] : []),
        ...(matchingRooms.length > 0 ? [{ roomId: { $in: matchingRooms.map((r) => r._id) } }] : []),
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [bookings, totalCount] = await Promise.all([
    Booking.find(filter)
      .populate(POPULATE_BOOKING)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Booking.countDocuments(filter),
  ]);

  return {
    bookings: bookings.map(presentBooking),
    page,
    limit,
    totalCount,
  };
};

const getBookingById = async (bookingId, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const booking = await Booking.findById(id).populate(POPULATE_BOOKING);
  if (!booking) throw new AppError('Reservation not found.', 404);

  assertActorBookingAccess(actor, booking);

  const presented = presentBooking(booking);

  const [CheckIn, Invoice] = [mongoose.models.CheckIn, mongoose.models.Invoice];
  const [checkInDoc, invoiceDoc] = await Promise.all([
    CheckIn ? CheckIn.findOne({ bookingId: booking._id }).lean() : null,
    Invoice ? Invoice.findOne({ bookingId: booking._id, status: { $ne: 'void' } }).lean() : null,
  ]);

  return {
    ...presented,
    checkIn: checkInDoc
      ? {
          id: String(checkInDoc._id),
          checkInTime: checkInDoc.checkInTime,
          checkOutTime: checkInDoc.checkOutTime ?? null,
          keyCardNumber: checkInDoc.keyCardNumber ?? null,
          idVerified: Boolean(checkInDoc.idVerified),
        }
      : null,
    invoice: invoiceDoc
      ? {
          id: String(invoiceDoc._id),
          invoiceNumber: invoiceDoc.invoiceNumber,
          status: invoiceDoc.status,
          totalAmount: invoiceDoc.totalAmount,
          amountPaid: invoiceDoc.amountPaid,
          balanceDue: invoiceDoc.balanceDue,
        }
      : null,
  };
};

/**
 * Shared availability query used by GET /bookings/availability and GET /rooms/available.
 */
const checkRoomAvailability = async (query = {}) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, ['roomNumber', 'floor', 'createdAt'], 'roomNumber');

  const hotelFilter = { isActive: true };
  if (query.hotelId) {
    assertObjectId(query.hotelId, 'hotelId');
    hotelFilter._id = query.hotelId;
  }
  const activeHotels = await Hotel.find(hotelFilter).select('_id currency taxRate').lean();
  const activeHotelIds = activeHotels.map((h) => h._id);
  if (activeHotelIds.length === 0) {
    return { rooms: [], page, limit, totalCount: 0 };
  }

  let checkInDate = null;
  let checkOutDate = null;
  if (query.checkInDate || query.checkOutDate) {
    if (!query.checkInDate || !query.checkOutDate) {
      throw new AppError('Both checkInDate and checkOutDate are required when filtering by dates.', 422);
    }
    checkInDate = normalizeStayDate(query.checkInDate, 'checkInDate');
    checkOutDate = normalizeStayDate(query.checkOutDate, 'checkOutDate');
    computeNights(checkInDate, checkOutDate);
  }

  const totalGuests = Number(query.adults || 0) + Number(query.children || 0);
  let eligibleRoomTypeIds = null;
  if (totalGuests > 0) {
    const matchingTypes = await RoomType.find({
      hotelId: { $in: activeHotelIds },
      isActive: true,
      maxOccupancy: { $gte: totalGuests },
      ...(query.roomTypeId ? { _id: query.roomTypeId } : {}),
    })
      .select('_id')
      .lean();
    eligibleRoomTypeIds = matchingTypes.map((rt) => rt._id);
    if (eligibleRoomTypeIds.length === 0) {
      return { rooms: [], page, limit, totalCount: 0 };
    }
  }

  const roomFilter = {
    hotelId: { $in: activeHotelIds },
    isActive: true,
  };

  if (query.roomTypeId) roomFilter.roomTypeId = query.roomTypeId;
  if (eligibleRoomTypeIds) {
    roomFilter.roomTypeId = query.roomTypeId
      ? eligibleRoomTypeIds.find((id) => String(id) === String(query.roomTypeId)) || null
      : { $in: eligibleRoomTypeIds };
    if (!roomFilter.roomTypeId) {
      return { rooms: [], page, limit, totalCount: 0 };
    }
  }
  if (query.floor !== undefined && query.floor !== '') roomFilter.floor = Number(query.floor);

  if (checkInDate && checkOutDate) {
    roomFilter.status = { $nin: [ROOM_STATUS.MAINTENANCE, ROOM_STATUS.OUT_OF_ORDER] };

    const excludeBookingId = query.excludeBookingId
      ? assertObjectId(query.excludeBookingId, 'booking')
      : null;

    const unavailableRoomIds = new Set();
    const overlappingBookings = await Booking.find({
      hotelId: { $in: activeHotelIds },
      roomId: { $ne: null },
      status: { $in: BLOCKING_BOOKING_STATUSES },
      checkInDate: { $lt: checkOutDate },
      checkOutDate: { $gt: checkInDate },
      ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    })
      .select('roomId')
      .lean();
    overlappingBookings.forEach((b) => unavailableRoomIds.add(String(b.roomId)));

    // Exclude rooms with active blocking maintenance tickets.
    const MaintenanceRequest = mongoose.models.MaintenanceRequest;
    if (MaintenanceRequest) {
      const blockedMaint = await MaintenanceRequest.find({
        hotelId: { $in: activeHotelIds },
        roomId: { $ne: null },
        blocksRoom: true,
        status: { $in: ['open', 'assigned', 'inProgress', 'onHold'] },
      })
        .select('roomId')
        .lean();
      blockedMaint.forEach((m) => unavailableRoomIds.add(String(m.roomId)));
    }

    // Exclude rooms with active occupancy if the search starts today or earlier.
    const CheckIn = mongoose.models.CheckIn;
    if (CheckIn && checkInDate.getTime() <= utcTodayStart().getTime()) {
      const activeCheckIns = await CheckIn.find({
        hotelId: { $in: activeHotelIds },
        checkOutTime: null,
      })
        .select('roomId')
        .lean();
      activeCheckIns.forEach((ci) => unavailableRoomIds.add(String(ci.roomId)));
    }

    if (checkInDate.getTime() <= utcTodayStart().getTime()) {
      roomFilter.status = ROOM_STATUS.AVAILABLE;
      roomFilter.housekeepingStatus = HOUSEKEEPING_STATUS.CLEAN;
      const HousekeepingTask = mongoose.models.HousekeepingTask;
      if (HousekeepingTask) {
        const unverifiedRooms = await HousekeepingTask.find({
          hotelId: { $in: activeHotelIds },
          status: { $in: ['pending', 'inProgress', 'completed'] },
        })
          .select('roomId')
          .lean();
        unverifiedRooms.forEach((t) => unavailableRoomIds.add(String(t.roomId)));
      }
    }

    // Account for unassigned overlapping blocking bookings (e.g., pending online bookings with roomId: null)
    // so room-type capacity reflects true bookable availability.
    const unassignedBookings = await Booking.find({
      hotelId: { $in: activeHotelIds },
      roomId: null,
      status: { $in: BLOCKING_BOOKING_STATUSES },
      checkInDate: { $lt: checkOutDate },
      checkOutDate: { $gt: checkInDate },
      ...(query.roomTypeId ? { roomTypeId: query.roomTypeId } : {}),
      ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    })
      .select('roomTypeId')
      .lean();

    if (unassignedBookings.length > 0) {
      const unassignedByType = new Map();
      unassignedBookings.forEach((b) => {
        const rtId = String(b.roomTypeId);
        unassignedByType.set(rtId, (unassignedByType.get(rtId) || 0) + 1);
      });

      const candidateFilter = {
        ...roomFilter,
        ...(unavailableRoomIds.size > 0 ? { _id: { $nin: [...unavailableRoomIds] } } : {}),
      };
      const candidateRooms = await Room.find(candidateFilter)
        .select('_id roomTypeId')
        .sort(sort)
        .lean();

      for (const room of candidateRooms) {
        const rtId = String(room.roomTypeId);
        const remainingToReserve = unassignedByType.get(rtId) || 0;
        if (remainingToReserve > 0) {
          unavailableRoomIds.add(String(room._id));
          unassignedByType.set(rtId, remainingToReserve - 1);
        }
      }
    }

    if (unavailableRoomIds.size > 0) {
      roomFilter._id = { $nin: [...unavailableRoomIds] };
    }
  } else {
    roomFilter.status = ROOM_STATUS.AVAILABLE;
    roomFilter.housekeepingStatus = HOUSEKEEPING_STATUS.CLEAN;
  }

  const [rooms, totalCount] = await Promise.all([
    Room.find(roomFilter)
      .populate('hotelId', 'name slug currency taxRate')
      .populate('roomTypeId', 'name basePrice maxOccupancy bedConfiguration')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Room.countDocuments(roomFilter),
  ]);

  const nights = checkInDate && checkOutDate ? computeNights(checkInDate, checkOutDate) : null;
  const previewAdults = Math.max(1, Number(query.adults || 1));
  const previewChildren = Math.max(0, Number(query.children || 0));

  const policyByHotel = new Map();
  if (nights) {
    const uniqueHotelIds = [
      ...new Set(
        rooms
          .map((r) => (r.hotelId && typeof r.hotelId === 'object' ? String(r.hotelId._id || r.hotelId.id) : String(r.hotelId)))
          .filter(Boolean)
      ),
    ];
    for (const hId of uniqueHotelIds) {
      const hotelDoc = rooms.find(
        (r) => r.hotelId && typeof r.hotelId === 'object' && String(r.hotelId._id || r.hotelId.id) === hId
      )?.hotelId;
      policyByHotel.set(hId, await getHotelPolicyConfig(hId, hotelDoc || null));
    }
  }

  const presented = rooms.map((room) => {
    const obj = typeof room.toJSON === 'function' ? room.toJSON() : { ...room };
    const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' ? obj.hotelId : null;
    const rtRef = obj.roomTypeId && typeof obj.roomTypeId === 'object' ? obj.roomTypeId : null;
    const hId = hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId);

    let estimatedPricing = null;
    if (nights && rtRef && hotelRef) {
      const hotelPolicy = policyByHotel.get(hId);
      const calc = calculateStayPricing({
        policy: hotelPolicy?.pricingPolicy || buildLegacySnapshotPolicy({ taxRate: hotelRef.taxRate ?? 0 }),
        currency: hotelPolicy?.currency || hotelRef.currency || 'USD',
        ratePerNight: rtRef.basePrice,
        totalNights: nights,
        adults: previewAdults,
        children: previewChildren,
      });
      estimatedPricing = {
        currency: calc.currency,
        ratePerNight: calc.ratePerNight,
        totalNights: calc.totalNights,
        adults: calc.adults,
        children: calc.children,
        roomSubtotal: calc.roomSubtotal,
        subtotal: calc.subtotal,
        serviceChargeAmount: calc.serviceChargeAmount,
        resortFeeAmount: calc.resortFeeAmount,
        cityTaxAmount: calc.cityTaxAmount,
        feesTotal: calc.feesTotal,
        taxRate: calc.taxRate,
        taxAmount: calc.taxAmount,
        discountAmount: calc.discountAmount,
        totalAmount: calc.totalAmount,
        breakdown: calc.breakdown,
        cancellationPolicy: calc.cancellationPolicy,
      };
    }

    return {
      id: String(obj._id || obj.id),
      _id: obj._id || obj.id,
      hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
      ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug, currency: hotelRef.currency } } : {}),
      roomTypeId: rtRef ? String(rtRef._id || rtRef.id) : String(obj.roomTypeId),
      ...(rtRef
        ? {
            roomType: {
              id: String(rtRef._id),
              name: rtRef.name,
              basePrice: rtRef.basePrice,
              maxOccupancy: rtRef.maxOccupancy,
              bedConfiguration: rtRef.bedConfiguration ?? null,
            },
          }
        : {}),
      roomNumber: obj.roomNumber,
      floor: obj.floor ?? null,
      status: obj.status,
      housekeepingStatus: obj.housekeepingStatus,
      notes: obj.notes ?? null,
      isActive: obj.isActive !== false,
      ...(estimatedPricing ? { estimatedPricing: { ...estimatedPricing, currency: hotelRef?.currency || 'USD' } } : {}),
    };
  });

  return { rooms: presented, page, limit, totalCount };
};

const syncInvoiceWithBooking = async (
  booking,
  session = null,
  { previousDiscountAmount = null, replacePolicySnapshot = false } = {}
) => {
  const Invoice = mongoose.models.Invoice;
  if (!Invoice) return;

  const invoice = await Invoice.findOne(
    { bookingId: booking._id, status: { $ne: 'void' } },
    null,
    sessionOpts(session)
  );
  if (!invoice || invoice.isCancellationInvoice) return;

  const roomType = await RoomType.findById(booking.roomTypeId, 'name', sessionOpts(session)).lean();
  const room = booking.roomId
    ? await Room.findById(booking.roomId, 'roomNumber', sessionOpts(session)).lean()
    : null;

  const roomLineDesc = `${roomType?.name || 'Room Stay'} (${booking.totalNights} night${
    booking.totalNights === 1 ? '' : 's'
  } @ ${booking.currency} ${Number(booking.ratePerNight).toFixed(2)})`;

  const roomLineIndex = invoice.lineItems.findIndex((item) => item.category === 'room');
  if (roomLineIndex >= 0) {
    invoice.lineItems[roomLineIndex].description = roomLineDesc;
    invoice.lineItems[roomLineIndex].quantity = booking.totalNights;
    invoice.lineItems[roomLineIndex].unitPrice = booking.ratePerNight;
    invoice.lineItems[roomLineIndex].total = booking.subtotal;
  } else {
    invoice.lineItems.unshift({
      description: roomLineDesc,
      quantity: booking.totalNights,
      unitPrice: booking.ratePerNight,
      total: booking.subtotal,
      category: 'room',
      eligibleForServiceCharge: true,
      isTaxable: true,
    });
  }

  if (invoice.bookingSnapshot) {
    invoice.bookingSnapshot.roomId = booking.roomId || null;
    invoice.bookingSnapshot.roomNumber = room?.roomNumber || invoice.bookingSnapshot.roomNumber;
    invoice.bookingSnapshot.roomTypeName = roomType?.name || invoice.bookingSnapshot.roomTypeName;
    invoice.bookingSnapshot.checkInDate = booking.checkInDate;
    invoice.bookingSnapshot.checkOutDate = booking.checkOutDate;
    invoice.bookingSnapshot.totalNights = booking.totalNights;
    invoice.bookingSnapshot.adults = booking.adults;
    invoice.bookingSnapshot.children = booking.children;
    invoice.bookingSnapshot.ratePerNight = booking.ratePerNight;
  }

  if (replacePolicySnapshot && booking.pricingSnapshot) {
    invoice.pricingSnapshot = booking.pricingSnapshot;
    invoice.currency = booking.currency;
    invoice.taxRate = booking.taxRate;
  }

  if (previousDiscountAmount !== null) {
    const delta = roundCurrency(Number(booking.discountAmount || 0) - Number(previousDiscountAmount || 0));
    invoice.discountAmount = roundCurrency(Math.max(0, Number(invoice.discountAmount || 0) + delta));
  } else {
    invoice.discountAmount = booking.discountAmount;
  }

  recalculateInvoiceTotals(invoice, { syncIssuedStatus: true });
  await invoice.save(sessionOpts(session));

  booking.serviceChargeAmount = invoice.serviceChargeAmount;
  booking.resortFeeAmount = invoice.resortFeeAmount;
  booking.cityTaxAmount = invoice.cityTaxAmount;
  booking.feesTotal = invoice.feesTotal;
  booking.taxAmount = invoice.taxAmount;
  booking.totalAmount = invoice.totalAmount;
  booking.balanceDue = invoice.balanceDue;
  booking.refundableCredit = invoice.refundableCredit ?? 0;
};

const updateBooking = async (bookingId, payload, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);

  assertActorBookingAccess(actor, existing);

  if (
    [BOOKING_STATUS.CHECKED_OUT, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(
      existing.status
    )
  ) {
    throw new AppError(
      `Reservations in "${existing.status}" status cannot be modified.`,
      400
    );
  }

  const isGuestActor = actor.role === ROLES.GUEST;
  if (isGuestActor) {
    if (payload.roomId !== undefined || payload.roomTypeId !== undefined) {
      throw new AppError('Guests cannot directly reassign rooms or room types.', 403);
    }
    if (payload.discountAmount !== undefined) {
      throw new AppError('Guests cannot modify discounts.', 403);
    }
    if (payload.source !== undefined) {
      throw new AppError('Guests cannot modify booking source.', 403);
    }
    if (existing.status === BOOKING_STATUS.CHECKED_IN && (payload.checkInDate || payload.checkOutDate)) {
      throw new AppError('Cannot modify stay dates after check-in. Please contact the front desk.', 400);
    }
  }

  if (payload.discountAmount !== undefined && !canManageBookingDiscountsOrOverride(actor)) {
    throw new AppError('Only Hotel Admin or Super Admin may modify booking discounts.', 403);
  }

  if (
    existing.status === BOOKING_STATUS.CHECKED_IN &&
    (payload.checkInDate !== undefined || payload.roomTypeId !== undefined)
  ) {
    throw new AppError(
      'Cannot change check-in date or room type directly after check-in; use room assignment for room moves.',
      400
    );
  }

  const before = presentBooking(existing);

  const lockKeys = [];
  if (existing.roomId) lockKeys.push(`room:${existing.roomId}`);
  if (payload.roomId) lockKeys.push(`room:${payload.roomId}`);
  lockKeys.push(`booking:${existing._id}`);

  const updated = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      const booking = await Booking.findById(existing._id, null, sessionOpts(session));
      if (!booking) throw new AppError('Reservation not found.', 404);

      const hotel = await Hotel.findById(booking.hotelId, null, sessionOpts(session)).lean();
      const policy = await getHotelPolicyConfig(booking.hotelId, hotel, session);

      let targetRoomId = booking.roomId ? String(booking.roomId) : null;
      let targetRoomTypeId = String(booking.roomTypeId);
      let roomDoc = null;

      if (payload.roomId !== undefined) {
        if (payload.roomId === null) {
          if (booking.status !== BOOKING_STATUS.PENDING) {
            throw new AppError('Confirmed or checked-in bookings must keep an assigned room.', 400);
          }
          targetRoomId = null;
        } else {
          const nextRoomId = assertObjectId(payload.roomId, 'room');
          roomDoc = await Room.findById(nextRoomId, null, sessionOpts(session)).lean();
          if (!roomDoc) throw new AppError('Selected room does not exist.', 404);
          if (String(roomDoc.hotelId) !== String(booking.hotelId)) {
            throw new AppError('Selected room belongs to a different hotel.', 400);
          }
          targetRoomId = String(roomDoc._id);
          targetRoomTypeId = String(roomDoc.roomTypeId);
        }
      } else if (payload.roomTypeId !== undefined) {
        targetRoomTypeId = assertObjectId(payload.roomTypeId, 'roomType');
        if (targetRoomId) {
          roomDoc = await Room.findById(targetRoomId, null, sessionOpts(session)).lean();
          if (roomDoc && String(roomDoc.roomTypeId) !== targetRoomTypeId) {
            throw new AppError(
              'Current assigned room belongs to a different room type. Reassign the room as well.',
              400
            );
          }
        }
      } else if (targetRoomId) {
        roomDoc = await Room.findById(targetRoomId, null, sessionOpts(session)).lean();
      }

      const roomType = await RoomType.findById(targetRoomTypeId, null, sessionOpts(session)).lean();
      if (!roomType || roomType.isActive === false) {
        throw new AppError('Selected room type does not exist or is inactive.', 400);
      }
      if (String(roomType.hotelId) !== String(booking.hotelId)) {
        throw new AppError('Selected room type belongs to a different hotel.', 400);
      }

      const nextAdults = payload.adults !== undefined ? Number(payload.adults) : booking.adults;
      const nextChildren = payload.children !== undefined ? Number(payload.children) : booking.children;
      if (nextAdults + nextChildren > roomType.maxOccupancy) {
        throw new AppError(
          `Total guests (${nextAdults + nextChildren}) exceed maximum room occupancy of ${roomType.maxOccupancy}.`,
          422
        );
      }

      const datesChanged =
        payload.checkInDate !== undefined || payload.checkOutDate !== undefined;
      const roomChanged = targetRoomId !== (booking.roomId ? String(booking.roomId) : null);
      const roomTypeChanged = targetRoomTypeId !== String(booking.roomTypeId);

      const { checkInDate, checkOutDate, totalNights } = validateBookingDatesAndPolicy({
        checkInInput: payload.checkInDate ?? booking.checkInDate,
        checkOutInput: payload.checkOutDate ?? booking.checkOutDate,
        source: payload.source ?? booking.source,
        policy,
        isExistingModification: true,
        existingCheckInDate: booking.checkInDate,
      });

      if (datesChanged || roomChanged || roomTypeChanged) {
        if (roomDoc) {
          await assertRoomAvailableForDates({
            room: roomDoc,
            checkInDate,
            checkOutDate,
            excludeBookingId: booking._id,
            requireImmediateClean: booking.status === BOOKING_STATUS.CHECKED_IN && roomChanged,
            session,
          });
        } else {
          await assertRoomTypeCapacityForDates({
            hotelId: booking.hotelId,
            roomTypeId: roomType._id,
            checkInDate,
            checkOutDate,
            excludeBookingId: booking._id,
            session,
          });
        }
      }

      const nextDiscount =
        payload.discountAmount !== undefined
          ? Number(payload.discountAmount)
          : Number(booking.discountAmount || 0);

      const guestsChanged =
        nextAdults !== booking.adults || nextChildren !== (booking.children ?? 0);

      const shouldRecalculate =
        datesChanged ||
        roomChanged ||
        roomTypeChanged ||
        guestsChanged ||
        payload.discountAmount !== undefined;

      booking.roomId = targetRoomId;
      booking.roomTypeId = roomType._id;
      booking.checkInDate = checkInDate;
      booking.checkOutDate = checkOutDate;
      booking.adults = nextAdults;
      booking.children = nextChildren;
      if (payload.specialRequests !== undefined) booking.specialRequests = payload.specialRequests;
      if (payload.source !== undefined && !isGuestActor) booking.source = payload.source;
      if (payload.discountReason !== undefined) booking.discountReason = payload.discountReason;

      if (shouldRecalculate) {
        const previousDiscountAmount = Number(booking.discountAmount || 0);
        // Preserve historical booking snapshot policy so hotel settings edits never silently reprice existing bookings
        const snapshotPolicy = resolveBookingSnapshotPolicy(booking);
        const effectiveRate = roomTypeChanged ? roomType.basePrice : booking.ratePerNight;
        const pricing = calculateBookingPricing({
          policy: snapshotPolicy,
          currency: booking.currency || policy.currency,
          ratePerNight: effectiveRate,
          totalNights,
          adults: nextAdults,
          children: nextChildren,
          discountAmount: nextDiscount,
          amountPaid: booking.amountPaid ?? 0,
          snapshotSource: 'booking_modification',
          capturedAt: booking.pricingSnapshot?.capturedAt || new Date(),
        });
        Object.assign(booking, pricing);
        booking.markModified('pricingSnapshot');
        await syncInvoiceWithBooking(booking, session, { previousDiscountAmount });
      }

      await booking.save(sessionOpts(session));
      return booking;
    })
  );

  await populateBookingDoc(updated);
  const after = presentBooking(updated);
  return { booking: after, before, after };
};

const confirmBooking = async (bookingId, payload = {}, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);

  if (!canStaffWriteBookings(actor)) {
    throw new AppError('Only authorized staff can confirm reservations.', 403);
  }
  assertActorHotelAccess(actor, existing.hotelId);

  if (!ALLOWED_BOOKING_TRANSITIONS[existing.status]?.includes(BOOKING_STATUS.CONFIRMED)) {
    throw new AppError(
      `Cannot confirm a booking in "${existing.status}" status.`,
      400
    );
  }

  const targetRoomId = payload.roomId || existing.roomId;
  if (!targetRoomId) {
    throw new AppError('A room must be assigned before confirming the reservation.', 422, [
      { field: 'roomId', message: 'Assign a room to confirm.' },
    ]);
  }
  assertObjectId(targetRoomId, 'room');

  const before = presentBooking(existing);

  const confirmed = await withResourceLock(`room:${targetRoomId}`, async () =>
    runWithTransaction(async (session) => {
      const booking = await Booking.findById(existing._id, null, sessionOpts(session));
      if (!booking) throw new AppError('Reservation not found.', 404);
      if (booking.status !== BOOKING_STATUS.PENDING) {
        throw new AppError(`Cannot confirm a booking in "${booking.status}" status.`, 400);
      }

      const room = await Room.findById(targetRoomId, null, sessionOpts(session)).lean();
      if (!room) throw new AppError('Selected room does not exist.', 404);
      if (String(room.hotelId) !== String(booking.hotelId)) {
        throw new AppError('Selected room belongs to a different hotel.', 400);
      }

      await assertRoomAvailableForDates({
        room,
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
        excludeBookingId: booking._id,
        session,
      });

      if (String(room.roomTypeId) !== String(booking.roomTypeId)) {
        const roomType = await RoomType.findById(room.roomTypeId, null, sessionOpts(session)).lean();
        if (!roomType || roomType.isActive === false) {
          throw new AppError('Assigned room type is inactive.', 400);
        }
        if (booking.adults + booking.children > roomType.maxOccupancy) {
          throw new AppError(
            `Guests exceed assigned room capacity (${roomType.maxOccupancy}).`,
            422
          );
        }
        booking.roomTypeId = roomType._id;
        const pricing = calculateBookingPricing({
          policy: resolveBookingSnapshotPolicy(booking),
          currency: booking.currency,
          ratePerNight: roomType.basePrice,
          totalNights: booking.totalNights,
          adults: booking.adults,
          children: booking.children ?? 0,
          discountAmount: booking.discountAmount,
          amountPaid: booking.amountPaid,
          snapshotSource: booking.pricingSnapshot?.source || 'booking_creation',
          capturedAt: booking.pricingSnapshot?.capturedAt || new Date(),
        });
        Object.assign(booking, pricing);
        booking.markModified('pricingSnapshot');
      }

      booking.roomId = room._id;
      booking.status = BOOKING_STATUS.CONFIRMED;
      booking.confirmedBy = actor.id;
      booking.confirmedAt = new Date();

      await booking.save(sessionOpts(session));
      return booking;
    })
  );

  await populateBookingDoc(confirmed);
  const after = presentBooking(confirmed);

  await notifyGuest({
    guestId: after.guestId,
    hotelId: after.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Reservation Confirmed — ${after.bookingNumber}`,
    message: `Your reservation for ${after.room?.roomNumber ? `Room ${after.room.roomNumber}` : 'your stay'} has been confirmed.`,
    link: `/guest/bookings/${after.id}`,
    metadata: { bookingId: after.id, bookingNumber: after.bookingNumber },
    createdBy: actor.id,
  });

  return { booking: after, before, after };
};

const assignRoom = async (bookingId, roomId, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const nextRoomId = assertObjectId(roomId, 'room');

  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);

  if (!canStaffWriteBookings(actor)) {
    throw new AppError('Only authorized staff can assign or change rooms.', 403);
  }
  assertActorHotelAccess(actor, existing.hotelId);

  if (
    ![
      BOOKING_STATUS.PENDING,
      BOOKING_STATUS.CONFIRMED,
      BOOKING_STATUS.CHECKED_IN,
    ].includes(existing.status)
  ) {
    throw new AppError(
      `Cannot assign or change rooms for a reservation in "${existing.status}" status.`,
      400
    );
  }

  const before = presentBooking(existing);
  const lockKeys = [
    existing.roomId ? `room:${existing.roomId}` : null,
    `room:${nextRoomId}`,
    `booking:${existing._id}`,
  ];

  const updated = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      const booking = await Booking.findById(existing._id, null, sessionOpts(session));
      if (!booking) throw new AppError('Reservation not found.', 404);

      const newRoom = await Room.findById(nextRoomId, null, sessionOpts(session));
      if (!newRoom) throw new AppError('Target room not found.', 404);
      if (String(newRoom.hotelId) !== String(booking.hotelId)) {
        throw new AppError('Target room belongs to a different hotel.', 400);
      }

      if (booking.roomId && String(booking.roomId) === String(newRoom._id)) {
        return booking;
      }

      const roomType = await RoomType.findById(
        newRoom.roomTypeId,
        null,
        sessionOpts(session)
      ).lean();
      if (!roomType || roomType.isActive === false) {
        throw new AppError('Target room type is inactive or missing.', 400);
      }
      if (booking.adults + booking.children > roomType.maxOccupancy) {
        throw new AppError(
          `Guests (${booking.adults + booking.children}) exceed target room capacity (${roomType.maxOccupancy}).`,
          422
        );
      }

      await assertRoomAvailableForDates({
        room: newRoom,
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
        excludeBookingId: booking._id,
        requireImmediateClean: booking.status === BOOKING_STATUS.CHECKED_IN,
        session,
      });

      const previousRoomId = booking.roomId;

      if (booking.status === BOOKING_STATUS.CHECKED_IN) {
        if (previousRoomId) {
          await Room.updateOne(
            { _id: previousRoomId },
            {
              $set: {
                status: ROOM_STATUS.AVAILABLE,
                housekeepingStatus: HOUSEKEEPING_STATUS.DIRTY,
              },
            },
            sessionOpts(session)
          );
          const { createCheckoutHousekeepingTask } = require('../housekeeping/housekeeping.service');
          await createCheckoutHousekeepingTask({
            hotelId: booking.hotelId,
            roomId: previousRoomId,
            bookingId: booking._id,
            actor,
            notes: `Room transfer checkout cleaning for booking ${booking.bookingNumber}.`,
            session,
          });
        }
        newRoom.status = ROOM_STATUS.OCCUPIED;
        await newRoom.save(sessionOpts(session));

        const CheckIn = mongoose.models.CheckIn;
        if (CheckIn) {
          await CheckIn.updateOne(
            { bookingId: booking._id, checkOutTime: null },
            { $set: { roomId: newRoom._id } },
            sessionOpts(session)
          );
        }
      }

      booking.roomId = newRoom._id;
      if (String(roomType._id) !== String(booking.roomTypeId)) {
        booking.roomTypeId = roomType._id;
        const pricing = calculateBookingPricing({
          policy: resolveBookingSnapshotPolicy(booking),
          currency: booking.currency,
          ratePerNight: roomType.basePrice,
          totalNights: booking.totalNights,
          adults: booking.adults,
          children: booking.children ?? 0,
          discountAmount: booking.discountAmount,
          amountPaid: booking.amountPaid,
          snapshotSource: 'booking_modification',
          capturedAt: booking.pricingSnapshot?.capturedAt || new Date(),
        });
        Object.assign(booking, pricing);
        booking.markModified('pricingSnapshot');
        await syncInvoiceWithBooking(booking, session, {
          previousDiscountAmount: booking.discountAmount,
        });
      }

      await booking.save(sessionOpts(session));
      return booking;
    })
  );

  await populateBookingDoc(updated);
  const after = presentBooking(updated);
  return { booking: after, before, after };
};

/**
 * Explicit, audited repricing of an existing booking against current hotel policy.
 * Restricted to Manager / Hotel Admin / Super Admin and blocked once an invoice is issued.
 */
const repriceBooking = async (bookingId, payload = {}, actor) => {
  if (!canManageBookingDiscountsOrOverride(actor)) {
    throw new AppError(
      'Only a Hotel Admin or Super Admin can explicitly reprice a reservation.',
      403
    );
  }

  const id = assertObjectId(bookingId, 'booking');
  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);
  assertActorHotelAccess(actor, existing.hotelId);

  if (
    [BOOKING_STATUS.CHECKED_OUT, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(
      existing.status
    )
  ) {
    throw new AppError(
      `Reservations in "${existing.status}" status cannot be repriced.`,
      400
    );
  }

  const reason = String(payload.reason || '').trim();
  if (reason.length < 5) {
    throw new AppError('An explicit audit reason (at least 5 characters) is required for repricing.', 422, [
      { field: 'reason', message: 'Provide a reason of at least 5 characters.' },
    ]);
  }

  const before = presentBooking(existing);

  const updated = await withResourceLock(
    [`booking:${existing._id}`, `invoice:booking:${existing._id}`],
    async () =>
      runWithTransaction(async (session) => {
        const booking = await Booking.findById(existing._id, null, sessionOpts(session));
        if (!booking) throw new AppError('Reservation not found.', 404);

        const Invoice = mongoose.models.Invoice;
        const activeInvoice = Invoice
          ? await Invoice.findOne(
              { bookingId: booking._id, status: { $ne: 'void' } },
              null,
              sessionOpts(session)
            )
          : null;

        if (activeInvoice && activeInvoice.status !== 'draft') {
          throw new AppError(
            `Cannot reprice reservation while an "${activeInvoice.status}" invoice (${activeInvoice.invoiceNumber}) exists. Void the invoice first or apply adjustments directly.`,
            409
          );
        }

        const [hotel, roomType] = await Promise.all([
          Hotel.findById(booking.hotelId, null, sessionOpts(session)).lean(),
          RoomType.findById(booking.roomTypeId, null, sessionOpts(session)).lean(),
        ]);

        const currentPolicy = await getHotelPolicyConfig(booking.hotelId, hotel, session);
        const rateToUse =
          payload.useCurrentRoomRate === true && roomType
            ? roomType.basePrice
            : booking.ratePerNight;

        const previousTotal = roundCurrency(booking.totalAmount);
        const previousSnapshot = booking.pricingSnapshot || null;

        const pricing = calculateBookingPricing({
          policy: currentPolicy.pricingPolicy,
          currency: currentPolicy.currency,
          ratePerNight: rateToUse,
          totalNights: booking.totalNights,
          adults: booking.adults,
          children: booking.children ?? 0,
          discountAmount: booking.discountAmount ?? 0,
          amountPaid: booking.amountPaid ?? 0,
          snapshotSource: 'explicit_repricing',
          capturedAt: new Date(),
        });

        Object.assign(booking, pricing);
        booking.markModified('pricingSnapshot');
        booking.repricingHistory = [
          ...(booking.repricingHistory || []),
          {
            repricedAt: new Date(),
            repricedBy: actor.id,
            repricedByName: actor.fullName || actor.email || null,
            reason,
            useCurrentRoomRate: Boolean(payload.useCurrentRoomRate),
            previousTotal,
            newTotal: booking.totalAmount,
            previousSnapshot,
            newSnapshot: pricing.pricingSnapshot,
          },
        ];
        booking.markModified('repricingHistory');

        if (activeInvoice) {
          await syncInvoiceWithBooking(booking, session, {
            previousDiscountAmount: booking.discountAmount,
            replacePolicySnapshot: true,
          });
        }

        await booking.save(sessionOpts(session));
        return booking;
      })
  );

  await populateBookingDoc(updated);
  const after = presentBooking(updated);
  return { booking: after, before, after };
};

const cancelBooking = async (bookingId, reason, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);

  assertActorBookingAccess(actor, existing);

  if (!ALLOWED_BOOKING_TRANSITIONS[existing.status]?.includes(BOOKING_STATUS.CANCELLED)) {
    throw new AppError(
      `Cannot cancel a booking in "${existing.status}" status.`,
      400
    );
  }

  // Evaluate cancellation window & fee strictly from saved booking policy snapshot
  const initialEval = evaluateCancellationFee({ booking: existing });
  const withinWindow = initialEval.withinFreeWindow;

  if (!withinWindow && !canManageBookingDiscountsOrOverride(actor)) {
    if (actor.role === ROLES.GUEST) {
      throw new AppError(
        `Self-cancellation closed ${initialEval.freeCancellationHours} hours prior to check-in. Please contact the hotel.`,
        403
      );
    }
    throw new AppError(
      `Cancellation window (${initialEval.freeCancellationHours}h prior to check-in) has closed; Hotel Admin or higher approval is required.`,
      403
    );
  }

  const before = presentBooking(existing);

  const cancelled = await withResourceLock(
    [`booking:${existing._id}`, `invoice:booking:${existing._id}`],
    async () =>
      runWithTransaction(async (session) => {
        const booking = await Booking.findById(existing._id, null, sessionOpts(session));
        if (!booking) throw new AppError('Reservation not found.', 404);
        if (!ALLOWED_BOOKING_TRANSITIONS[booking.status]?.includes(BOOKING_STATUS.CANCELLED)) {
          throw new AppError(`Cannot cancel a booking in "${booking.status}" status.`, 400);
        }

        const evalResult = evaluateCancellationFee({ booking });

        const Invoice = mongoose.models.Invoice;
        const Payment = mongoose.models.Payment;
        const activeInvoice = Invoice
          ? await Invoice.findOne(
              { bookingId: booking._id, status: { $ne: 'void' } },
              null,
              sessionOpts(session)
            )
          : null;

        const completedPayments = Payment
          ? await Payment.find(
              {
                bookingId: booking._id,
                status: { $in: ['completed', 'partiallyRefunded'] },
              },
              null,
              sessionOpts(session)
            ).lean()
          : [];

        const netPaidFromPayments = roundCurrency(
          completedPayments.reduce(
            (sum, p) => sum + Math.max(0, Number(p.amount || 0) - Number(p.refundedAmount || 0)),
            0
          )
        );
        const netPaid = roundCurrency(
          Math.max(
            netPaidFromPayments,
            Number(booking.amountPaid || 0),
            Number(activeInvoice?.amountPaid || 0)
          )
        );

        if (evalResult.feeAmount === 0) {
          if (netPaid > 0) {
            throw new AppError(
              'Refund recorded payments before cancelling this reservation.',
              409
            );
          }

          if (activeInvoice) {
            activeInvoice.status = 'void';
            activeInvoice.voidReason = reason || 'Linked reservation cancelled.';
            activeInvoice.voidedAt = new Date();
            activeInvoice.voidedBy = actor.role === ROLES.GUEST ? null : actor.id;
            await activeInvoice.save(sessionOpts(session));
          }

          booking.cancellationFeeAmount = 0;
          booking.balanceDue = 0;
          booking.refundableCredit = 0;
          booking.cancellationSummary = {
            ...evalResult,
            netPaid: 0,
            appliedDeposit: 0,
            remainingDue: 0,
            refundableCredit: 0,
            cancellationInvoiceId: null,
            cancellationInvoiceNumber: null,
          };
        } else {
          // Late cancellation with policy fee: preserve all payments/refunds; no automatic refund or charge.
          const appliedDeposit = roundCurrency(Math.min(netPaid, evalResult.feeAmount));
          const remainingDue = roundCurrency(Math.max(0, evalResult.feeAmount - netPaid));
          const refundableCredit = roundCurrency(Math.max(0, netPaid - evalResult.feeAmount));

          if (activeInvoice) {
            activeInvoice.status = 'void';
            activeInvoice.voidReason =
              'Superseded by cancellation fee invoice due to late cancellation.';
            activeInvoice.voidedAt = new Date();
            activeInvoice.voidedBy = actor.role === ROLES.GUEST ? null : actor.id;
            await activeInvoice.save(sessionOpts(session));
          }

          const cancellationInvoice = await createCancellationInvoiceCore({
            booking,
            cancellationEval: evalResult,
            netPaid,
            reason,
            actor,
            session,
          });

          booking.cancellationFeeAmount = evalResult.feeAmount;
          booking.amountPaid = netPaid;
          booking.depositAmount = netPaid;
          booking.balanceDue = remainingDue;
          booking.refundableCredit = refundableCredit;
          booking.cancellationSummary = {
            ...evalResult,
            netPaid,
            appliedDeposit,
            remainingDue,
            refundableCredit,
            cancellationInvoiceId: cancellationInvoice._id,
            cancellationInvoiceNumber: cancellationInvoice.invoiceNumber,
          };
        }

        booking.status = BOOKING_STATUS.CANCELLED;
        booking.cancellationReason = reason || 'Cancelled by request.';
        booking.cancelledAt = new Date();
        if (actor.role === ROLES.GUEST) {
          booking.cancelledByGuest = actor.guestId || actor.id;
        } else {
          booking.cancelledBy = actor.id;
        }
        booking.markModified('cancellationSummary');

        await booking.save(sessionOpts(session));
        return booking;
      })
  );

  await populateBookingDoc(cancelled);
  const after = presentBooking(cancelled);

  await notifyGuest({
    guestId: after.guestId,
    hotelId: after.hotelId,
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Reservation Cancelled — ${after.bookingNumber}`,
    message:
      after.cancellationFeeAmount > 0
        ? `Reservation ${after.bookingNumber} has been cancelled. A cancellation fee of ${after.currency} ${after.cancellationFeeAmount.toFixed(2)} applies (balance due: ${after.currency} ${after.balanceDue.toFixed(2)}).`
        : `Reservation ${after.bookingNumber} has been cancelled.`,
    link: `/guest/bookings/${after.id}`,
    metadata: { bookingId: after.id, bookingNumber: after.bookingNumber },
  });

  await notifyHotelStaffRoles({
    hotelId: after.hotelId,
    roles: [ROLES.HOTEL_ADMIN],
    permissionGroups: [PERMISSION_GROUPS.FRONT_DESK],
    type: NOTIFICATION_TYPE.BOOKING,
    title: `Booking Cancelled — ${after.bookingNumber}`,
    message: `Reservation ${after.bookingNumber} was cancelled (${after.cancellationReason || 'No reason provided'}).`,
    link: `/staff/reservations`,
    metadata: { bookingId: after.id, bookingNumber: after.bookingNumber },
    excludeUserId: actor.role === ROLES.GUEST ? null : actor.id,
  });

  return { booking: after, before, after };
};

const markNoShow = async (bookingId, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  const existing = await Booking.findById(id);
  if (!existing) throw new AppError('Reservation not found.', 404);

  if (!canStaffWriteBookings(actor)) {
    throw new AppError('Only authorized staff can mark a booking as no-show.', 403);
  }
  assertActorHotelAccess(actor, existing.hotelId);

  if (!ALLOWED_BOOKING_TRANSITIONS[existing.status]?.includes(BOOKING_STATUS.NO_SHOW)) {
    throw new AppError(
      `Cannot mark a booking in "${existing.status}" status as no-show.`,
      400
    );
  }

  if (new Date(existing.checkInDate).getTime() > utcTodayStart().getTime()) {
    throw new AppError('Cannot mark a future reservation as no-show before its check-in date.', 400);
  }

  const before = presentBooking(existing);

  const updated = await withResourceLock(
    [`booking:${existing._id}`, `invoice:booking:${existing._id}`],
    async () =>
      runWithTransaction(async (session) => {
        const booking = await Booking.findById(existing._id, null, sessionOpts(session));
        if (!booking) throw new AppError('Reservation not found.', 404);

        const Invoice = mongoose.models.Invoice;
        const activeInvoice = Invoice
          ? await Invoice.findOne(
              { bookingId: booking._id, status: { $ne: 'void' } },
              null,
              sessionOpts(session)
            )
          : null;

        if (activeInvoice && roundCurrency(activeInvoice.amountPaid || 0) === 0) {
          activeInvoice.status = 'void';
          activeInvoice.voidReason = 'Linked reservation marked as no-show.';
          activeInvoice.voidedAt = new Date();
          activeInvoice.voidedBy = actor.id;
          await activeInvoice.save(sessionOpts(session));
        }

        booking.status = BOOKING_STATUS.NO_SHOW;
        await booking.save(sessionOpts(session));
        return booking;
      })
  );

  await populateBookingDoc(updated);

  const after = presentBooking(updated);
  return { booking: after, before, after };
};

const getBookingsByGuest = async (guestId, query, actor) => {
  const targetGuestId = assertObjectId(guestId, 'guest');
  if (!canStaffReadBookings(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access booking history.', 403);
  }
  if (actor.role === ROLES.GUEST && String(actor.guestId || actor.id) !== targetGuestId) {
    throw new AppError('Access denied. You can only view your own booking history.', 403);
  }

  const guest = await Guest.findById(targetGuestId).select('_id').lean();
  if (!guest) throw new AppError('Guest profile not found.', 404);

  return listBookings({ ...query, guestId: targetGuestId }, actor);
};

module.exports = {
  BLOCKING_BOOKING_STATUSES,
  ALLOWED_BOOKING_TRANSITIONS,
  normalizeStayDate,
  utcTodayStart,
  computeNights,
  calculateBookingPricing,
  generateBookingNumber,
  presentBooking,
  POPULATE_BOOKING,
  assertActorBookingAccess,
  assertRoomAvailableForDates,
  syncInvoiceWithBooking,
  createBooking,
  listBookings,
  getBookingById,
  checkRoomAvailability,
  updateBooking,
  confirmBooking,
  assignRoom,
  repriceBooking,
  cancelBooking,
  markNoShow,
  getBookingsByGuest,
};
