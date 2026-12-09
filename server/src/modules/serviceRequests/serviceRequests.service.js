'use strict';

const ServiceRequest = require('./serviceRequests.model');
const Service = require('../services/services.model');
const Booking = require('../bookings/bookings.model');
const CheckIn = require('../checkIns/checkIns.model');
const Invoice = require('../invoices/invoices.model');
const User = require('../users/users.model');
const {
  ensureBookingInvoice,
  recalculateInvoiceTotals,
  presentInvoice,
} = require('../invoices/invoices.service');
const {
  notifyGuest,
  notifyStaffUser,
  notifyHotelStaffRoles,
} = require('../notifications/notifications.service');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSION_GROUPS,
  PERMISSIONS,
  BOOKING_STATUS,
  INVOICE_STATUS,
  INVOICE_LINE_CATEGORY,
  SERVICE_CATEGORY,
  SERVICE_REQUEST_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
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
} = require('../../utils/transaction');

const canReadServiceRequests = (actor) =>
  Boolean(actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.SERVICE_REQUEST_READ)));
const canWriteServiceRequests = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.SERVICE_REQUEST_WRITE));
const canGrantServicePrivileges = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.INVOICE_ADMIN));

const ALLOWED_SERVICE_REQUEST_TRANSITIONS = Object.freeze({
  [SERVICE_REQUEST_STATUS.PENDING]: [
    SERVICE_REQUEST_STATUS.ACCEPTED,
    SERVICE_REQUEST_STATUS.ASSIGNED,
    SERVICE_REQUEST_STATUS.IN_PROGRESS,
    SERVICE_REQUEST_STATUS.REJECTED,
    SERVICE_REQUEST_STATUS.CANCELLED,
  ],
  [SERVICE_REQUEST_STATUS.ACCEPTED]: [
    SERVICE_REQUEST_STATUS.ASSIGNED,
    SERVICE_REQUEST_STATUS.IN_PROGRESS,
    SERVICE_REQUEST_STATUS.COMPLETED,
    SERVICE_REQUEST_STATUS.REJECTED,
    SERVICE_REQUEST_STATUS.CANCELLED,
  ],
  [SERVICE_REQUEST_STATUS.ASSIGNED]: [
    SERVICE_REQUEST_STATUS.IN_PROGRESS,
    SERVICE_REQUEST_STATUS.COMPLETED,
    SERVICE_REQUEST_STATUS.REJECTED,
    SERVICE_REQUEST_STATUS.CANCELLED,
  ],
  [SERVICE_REQUEST_STATUS.IN_PROGRESS]: [
    SERVICE_REQUEST_STATUS.COMPLETED,
    SERVICE_REQUEST_STATUS.CANCELLED,
  ],
  [SERVICE_REQUEST_STATUS.COMPLETED]: [],
  [SERVICE_REQUEST_STATUS.REJECTED]: [],
  [SERVICE_REQUEST_STATUS.CANCELLED]: [],
});

const SERVICE_REQUEST_ALLOWED_SORT_FIELDS = [
  'requestNumber',
  'requestedAt',
  'completedAt',
  'status',
  'totalPrice',
  'createdAt',
];

const POPULATE_SERVICE_REQUEST = [
  { path: 'hotelId', select: 'name slug currency' },
  { path: 'guestId', select: 'firstName lastName email phone' },
  { path: 'bookingId', select: 'bookingNumber status checkInDate checkOutDate' },
  { path: 'roomId', select: 'roomNumber floor' },
  { path: 'serviceId', select: 'name category price unit isActive' },
  { path: 'assignedTo', select: 'fullName email role' },
  { path: 'handledBy', select: 'fullName email role' },
  { path: 'completedBy', select: 'fullName email role' },
  { path: 'postedBy', select: 'fullName email role' },
];

const presentServiceRequest = (request) => {
  const obj = typeof request.toJSON === 'function' ? request.toJSON() : { ...request };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && obj.guestId.email ? obj.guestId : null;
  const bookingRef =
    obj.bookingId && typeof obj.bookingId === 'object' && obj.bookingId.bookingNumber
      ? obj.bookingId
      : null;
  const roomRef =
    obj.roomId && typeof obj.roomId === 'object' && obj.roomId.roomNumber ? obj.roomId : null;
  const serviceRef =
    obj.serviceId && typeof obj.serviceId === 'object' && obj.serviceId.name
      ? obj.serviceId
      : null;
  const assignedRef =
    obj.assignedTo && typeof obj.assignedTo === 'object' && obj.assignedTo.fullName
      ? obj.assignedTo
      : null;
  const handledRef =
    obj.handledBy && typeof obj.handledBy === 'object' && obj.handledBy.fullName
      ? obj.handledBy
      : null;
  const completedRef =
    obj.completedBy && typeof obj.completedBy === 'object' && obj.completedBy.fullName
      ? obj.completedBy
      : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    requestNumber: obj.requestNumber,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    ...(guestRef
      ? {
          guest: {
            id: String(guestRef._id),
            firstName: guestRef.firstName,
            lastName: guestRef.lastName,
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
          },
        }
      : {}),
    bookingId: bookingRef ? String(bookingRef._id || bookingRef.id) : String(obj.bookingId),
    ...(bookingRef
      ? {
          booking: {
            id: String(bookingRef._id),
            bookingNumber: bookingRef.bookingNumber,
            status: bookingRef.status,
          },
        }
      : {}),
    roomId: roomRef
      ? String(roomRef._id || roomRef.id)
      : obj.roomId
      ? String(obj.roomId)
      : null,
    ...(roomRef
      ? { room: { id: String(roomRef._id), roomNumber: roomRef.roomNumber, floor: roomRef.floor ?? null } }
      : {}),
    serviceId: serviceRef ? String(serviceRef._id || serviceRef.id) : String(obj.serviceId),
    serviceSnapshot: obj.serviceSnapshot || {},
    quantity: obj.quantity,
    unitPrice: roundCurrency(obj.unitPrice),
    totalPrice: roundCurrency(obj.totalPrice),
    currency: obj.currency || 'USD',
    isComplimentary: Boolean(obj.isComplimentary),
    discountAmount: roundCurrency(obj.discountAmount || 0),
    discountReason: obj.discountReason ?? null,
    chargeableAmount: roundCurrency(obj.chargeableAmount),
    status: obj.status,
    requestedAt: obj.requestedAt,
    scheduledFor: obj.scheduledFor ?? null,
    assignedTo: assignedRef
      ? String(assignedRef._id)
      : obj.assignedTo
      ? String(obj.assignedTo)
      : null,
    ...(assignedRef
      ? {
          assignee: {
            id: String(assignedRef._id),
            fullName: assignedRef.fullName,
            email: assignedRef.email,
            role: assignedRef.role,
          },
        }
      : {}),
    assignedAt: obj.assignedAt ?? null,
    handledBy: handledRef
      ? String(handledRef._id)
      : obj.handledBy
      ? String(obj.handledBy)
      : null,
    ...(handledRef ? { handledByName: handledRef.fullName } : {}),
    completedAt: obj.completedAt ?? null,
    completedBy: completedRef
      ? String(completedRef._id)
      : obj.completedBy
      ? String(obj.completedBy)
      : null,
    ...(completedRef ? { completedByName: completedRef.fullName } : {}),
    notes: obj.notes ?? null,
    completionNotes: obj.completionNotes ?? null,
    rejectionReason: obj.rejectionReason ?? null,
    cancellationReason: obj.cancellationReason ?? null,
    postedToInvoice: Boolean(obj.postedToInvoice),
    invoiceId: obj.invoiceId ? String(obj.invoiceId) : null,
    invoiceLineItemId: obj.invoiceLineItemId ? String(obj.invoiceLineItemId) : null,
    postedAt: obj.postedAt ?? null,
    postedBy: obj.postedBy ? String(obj.postedBy) : null,
    history: (obj.history || []).map((entry) => ({
      id: entry._id ? String(entry._id) : undefined,
      action: entry.action,
      status: entry.status,
      note: entry.note ?? null,
      changedBy: entry.changedBy ? String(entry.changedBy) : null,
      changedByName: entry.changedByName ?? null,
      changedByRole: entry.changedByRole ?? null,
      timestamp: entry.timestamp,
    })),
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const generateRequestNumber = async (hotelId, session = null) => {
  const compactDate = formatDateCompact(new Date());
  const seq = await nextSequence(`serviceRequest:${compactDate}`, session);
  return `SR-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const mapServiceCategoryToInvoiceCategory = (serviceCategory) => {
  switch (serviceCategory) {
    case SERVICE_CATEGORY.LAUNDRY:
      return INVOICE_LINE_CATEGORY.LAUNDRY;
    case SERVICE_CATEGORY.RESTAURANT:
    case SERVICE_CATEGORY.DINING:
      return INVOICE_LINE_CATEGORY.RESTAURANT;
    case SERVICE_CATEGORY.ROOM_SERVICE:
      return INVOICE_LINE_CATEGORY.FOOD;
    default:
      return INVOICE_LINE_CATEGORY.SERVICE;
  }
};

const buildServiceRequestHotelFilter = (actor, requestedHotelId = null) => {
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

const assertActorServiceRequestAccess = (actor, request) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const reqGuestId = String(request.guestId?._id || request.guestId);
    if (actorGuestId !== reqGuestId) {
      throw new AppError('Access denied. You can only access your own service requests.', 403);
    }
    return;
  }
  if (!canReadServiceRequests(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access service requests.', 403);
  }
  assertActorHotelAccess(actor, request.hotelId?._id || request.hotelId);
};

const pushHistory = (request, { action, status, note = null, actor = null }) => {
  request.history.push({
    action,
    status,
    note: note || null,
    changedBy: actor?.id || null,
    changedByName: actor?.fullName || actor?.email || 'Guest',
    changedByRole: actor?.role || 'guest',
    timestamp: new Date(),
  });
};

const createServiceRequest = async (payload, actor) => {
  const isGuest = actor.role === ROLES.GUEST;
  if (!isGuest && !canWriteServiceRequests(actor)) {
    throw new AppError('Insufficient permissions to create guest service requests.', 403);
  }
  const bookingId = assertObjectId(payload.bookingId, 'booking');
  const serviceId = assertObjectId(payload.serviceId, 'service');

  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw new AppError('Reservation not found.', 404);

  if (isGuest) {
    const actorGuestId = String(actor.guestId || actor.id);
    if (String(booking.guestId) !== actorGuestId) {
      throw new AppError('Access denied. You can only submit service requests for your own booking.', 403);
    }
    if (payload.isComplimentary === true || Number(payload.discountAmount || 0) > 0) {
      throw new AppError('Guests cannot set complimentary status or discounts.', 403);
    }
  } else {
    assertActorHotelAccess(actor, booking.hotelId);
    if (
      (payload.isComplimentary === true || Number(payload.discountAmount || 0) > 0) &&
      !canGrantServicePrivileges(actor)
    ) {
      throw new AppError(
        'Only a Hotel Admin or Super Admin can grant complimentary services or discounts.',
        403
      );
    }
  }

  if (payload.hotelId && String(payload.hotelId) !== String(booking.hotelId)) {
    throw new AppError('Selected hotel does not match the reservation hotel.', 400);
  }

  const service = await Service.findById(serviceId).lean();
  if (!service) throw new AppError('Selected hotel service does not exist.', 404);
  if (String(service.hotelId) !== String(booking.hotelId)) {
    throw new AppError('Selected service does not belong to the reservation hotel.', 400);
  }
  if (service.isActive === false || service.isAvailable === false) {
    throw new AppError('This service is currently unavailable.', 400);
  }

  if (service.requiresActiveStay !== false) {
    if (booking.status !== BOOKING_STATUS.CHECKED_IN) {
      throw new AppError(
        `This service requires an active checked-in stay (current booking status: "${booking.status}").`,
        400
      );
    }
    const activeCheckIn = await CheckIn.findOne({
      bookingId: booking._id,
      checkOutTime: null,
    })
      .select('_id roomId')
      .lean();
    if (!activeCheckIn) {
      throw new AppError('An active stay check-in is required to request this service.', 400);
    }
  } else if (![BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN].includes(booking.status)) {
    throw new AppError(
      `Cannot request services for a booking in "${booking.status}" status.`,
      400
    );
  }

  const quantity = Math.max(1, parseInt(payload.quantity, 10) || 1);
  // Backend-authoritative pricing: never trust frontend price/totals.
  const unitPrice = roundCurrency(service.price);
  const totalPrice = roundCurrency(unitPrice * quantity);
  const isComplimentary = !isGuest && Boolean(payload.isComplimentary);
  const discountAmount = isGuest
    ? 0
    : isComplimentary
    ? totalPrice
    : roundCurrency(payload.discountAmount || 0);

  if (discountAmount < 0 || discountAmount > totalPrice) {
    throw new AppError('Discount amount cannot exceed total service price.', 422);
  }

  const chargeableAmount = isComplimentary
    ? 0
    : roundCurrency(Math.max(0, totalPrice - discountAmount));

  const requestNumber = await generateRequestNumber(booking.hotelId);
  const doc = new ServiceRequest({
    requestNumber,
    hotelId: booking.hotelId,
    guestId: booking.guestId,
    bookingId: booking._id,
    roomId: booking.roomId || null,
    serviceId: service._id,
    serviceSnapshot: {
      name: service.name,
      category: service.category,
      unit: service.unit || 'per request',
      unitPrice,
      eligibleForServiceCharge: service.eligibleForServiceCharge !== false,
      isTaxable: service.isTaxable !== false,
    },
    quantity,
    unitPrice,
    totalPrice,
    currency: service.currency || booking.currency || 'USD',
    isComplimentary,
    discountAmount,
    discountReason: payload.discountReason ?? null,
    chargeableAmount,
    status: SERVICE_REQUEST_STATUS.PENDING,
    requestedAt: new Date(),
    scheduledFor: payload.scheduledFor ? new Date(payload.scheduledFor) : null,
    notes: payload.notes ?? null,
  });

  pushHistory(doc, {
    action: 'serviceRequest.submitted',
    status: SERVICE_REQUEST_STATUS.PENDING,
    note: `${service.name} x${quantity}${payload.notes ? ` — ${payload.notes}` : ''}`,
    actor,
  });

  await doc.save();
  await doc.populate(POPULATE_SERVICE_REQUEST);
  const presented = presentServiceRequest(doc);

  await notifyHotelStaffRoles({
    hotelId: presented.hotelId,
    roles: [ROLES.HOTEL_ADMIN],
    permissionGroups: [PERMISSION_GROUPS.FRONT_DESK, PERMISSION_GROUPS.OPERATIONS],
    type: NOTIFICATION_TYPE.SERVICE_REQUEST,
    title: `New Service Request — ${presented.requestNumber}`,
    message: `${presented.guest?.fullName || 'Guest'} (${presented.room?.roomNumber ? `Room ${presented.room.roomNumber}` : presented.booking?.bookingNumber}) requested ${service.name} x${quantity}.`,
    link: `/staff/services`,
    metadata: {
      serviceRequestId: presented.id,
      requestNumber: presented.requestNumber,
      bookingId: presented.bookingId,
      serviceId: presented.serviceId,
    },
    excludeUserId: isGuest ? null : actor.id,
    createdBy: isGuest ? null : actor.id,
  });

  return presented;
};

const listServiceRequests = async (query, actor) => {
  if (!canReadServiceRequests(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access service requests.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, SERVICE_REQUEST_ALLOWED_SORT_FIELDS, '-requestedAt');
  const conditions = [];

  if (actor.role === ROLES.GUEST) {
    conditions.push({ guestId: actor.guestId || actor.id });
    if (query.hotelId) conditions.push({ hotelId: assertObjectId(query.hotelId, 'hotel') });
  } else {
    conditions.push(buildServiceRequestHotelFilter(actor, query.hotelId || null));
    if (query.guestId) conditions.push({ guestId: assertObjectId(query.guestId, 'guest') });
  }

  if (query.bookingId) conditions.push({ bookingId: assertObjectId(query.bookingId, 'booking') });
  if (query.serviceId) conditions.push({ serviceId: assertObjectId(query.serviceId, 'service') });
  if (query.assignedTo) conditions.push({ assignedTo: assertObjectId(query.assignedTo, 'staff') });
  if (query.status) conditions.push({ status: query.status });

  const postedFilter = parseBooleanQuery(query.postedToInvoice);
  if (postedFilter !== undefined) conditions.push({ postedToInvoice: postedFilter });

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ requestedAt: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [
        { requestNumber: term },
        { 'serviceSnapshot.name': term },
        { notes: term },
        { completionNotes: term },
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [requests, totalCount] = await Promise.all([
    ServiceRequest.find(filter)
      .populate(POPULATE_SERVICE_REQUEST)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    ServiceRequest.countDocuments(filter),
  ]);

  return {
    serviceRequests: requests.map(presentServiceRequest),
    page,
    limit,
    totalCount,
  };
};

const getServiceRequestById = async (requestId, actor) => {
  const id = assertObjectId(requestId, 'service request');
  const doc = await ServiceRequest.findById(id).populate(POPULATE_SERVICE_REQUEST);
  if (!doc) throw new AppError('Service request not found.', 404);

  assertActorServiceRequestAccess(actor, doc);
  return presentServiceRequest(doc);
};

const assignServiceRequest = async (requestId, payload, actor) => {
  if (!canWriteServiceRequests(actor)) {
    throw new AppError('Only authorized staff can assign service requests.', 403);
  }

  const id = assertObjectId(requestId, 'service request');
  const request = await ServiceRequest.findById(id);
  if (!request) throw new AppError('Service request not found.', 404);
  assertActorHotelAccess(actor, request.hotelId);

  if (
    [
      SERVICE_REQUEST_STATUS.COMPLETED,
      SERVICE_REQUEST_STATUS.REJECTED,
      SERVICE_REQUEST_STATUS.CANCELLED,
    ].includes(request.status)
  ) {
    throw new AppError(`Cannot assign a service request in "${request.status}" status.`, 400);
  }

  const staffId = assertObjectId(payload.assignedTo, 'staff');
  const assignee = await User.findById(staffId).select('_id fullName email role hotelIds isActive').lean();
  if (!assignee || assignee.isActive === false) {
    throw new AppError('Assigned staff member does not exist or is inactive.', 404);
  }
  if (assignee.role !== ROLES.SUPER_ADMIN && !(assignee.hotelIds || []).map(String).includes(String(request.hotelId))) {
    throw new AppError('Assigned staff member does not belong to this hotel.', 400);
  }

  const before = presentServiceRequest(request);
  request.assignedTo = assignee._id;
  request.assignedBy = actor.id;
  request.assignedAt = new Date();
  request.handledBy = actor.id;
  if ([SERVICE_REQUEST_STATUS.PENDING, SERVICE_REQUEST_STATUS.ACCEPTED].includes(request.status)) {
    request.status = SERVICE_REQUEST_STATUS.ASSIGNED;
  }

  pushHistory(request, {
    action: 'serviceRequest.assigned',
    status: request.status,
    note: `Assigned to ${assignee.fullName}${payload.note ? ` — ${payload.note}` : ''}`,
    actor,
  });

  await request.save();
  await request.populate(POPULATE_SERVICE_REQUEST);
  const after = presentServiceRequest(request);

  await notifyStaffUser({
    userId: assignee._id,
    role: assignee.role,
    hotelId: after.hotelId,
    type: NOTIFICATION_TYPE.SERVICE_REQUEST,
    title: `Service Request Assigned — ${after.requestNumber}`,
    message: `${after.serviceSnapshot?.name || 'Service'} x${after.quantity} assigned to you.`,
    link: `/staff/services`,
    metadata: { serviceRequestId: after.id, requestNumber: after.requestNumber },
    createdBy: actor.id,
  });

  await notifyGuest({
    guestId: after.guestId,
    hotelId: after.hotelId,
    type: NOTIFICATION_TYPE.SERVICE_REQUEST,
    title: `Service Request Assigned — ${after.requestNumber}`,
    message: `Your request for ${after.serviceSnapshot?.name} has been assigned to our team.`,
    link: `/guest/services/${after.id}`,
    metadata: { serviceRequestId: after.id, requestNumber: after.requestNumber },
    createdBy: actor.id,
  });

  return { serviceRequest: after, before, after };
};

const postServiceRequestToInvoiceCore = async ({
  serviceRequestId,
  actor,
  notes = null,
  session = null,
}) => {
  const request = await ServiceRequest.findById(serviceRequestId, null, sessionOpts(session));
  if (!request) throw new AppError('Service request not found.', 404);
  assertActorHotelAccess(actor, request.hotelId);

  if (request.status !== SERVICE_REQUEST_STATUS.COMPLETED) {
    throw new AppError(
      'Only completed service requests can be posted to a booking invoice.',
      400
    );
  }

  if (request.postedToInvoice || request.invoiceId) {
    throw new AppError(
      `Service request ${request.requestNumber} has already been posted to an invoice.`,
      409
    );
  }

  const booking = await Booking.findById(request.bookingId, null, sessionOpts(session));
  if (!booking) throw new AppError('Linked booking not found.', 404);
  if ([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(booking.status)) {
    throw new AppError(`Cannot post charges to a "${booking.status}" booking.`, 400);
  }
  if (
    booking.status === BOOKING_STATUS.CHECKED_OUT &&
    !canGrantServicePrivileges(actor)
  ) {
    throw new AppError(
      'Cannot post new service charges after check-out without Admin authorization.',
      403
    );
  }

  const invoice = await ensureBookingInvoice({
    bookingId: booking._id,
    actor,
    session,
  });

  if (invoice.status === INVOICE_STATUS.VOID) {
    throw new AppError('Cannot post charges to a voided invoice.', 400);
  }

  const duplicateInInvoice = (invoice.lineItems || []).some(
    (item) => item.serviceRequestId && String(item.serviceRequestId) === String(request._id)
  );
  if (duplicateInInvoice) {
    throw new AppError(
      `Service request ${request.requestNumber} is already present on invoice ${invoice.invoiceNumber}.`,
      409
    );
  }

  const beforeInvoice = presentInvoice(invoice);

  const responsibleStaffId = request.completedBy || request.handledBy || actor.id;
  let responsibleStaffName = actor.fullName || actor.email;
  if (responsibleStaffId && String(responsibleStaffId) !== String(actor.id)) {
    const staffUser = await User.findById(responsibleStaffId, 'fullName email', sessionOpts(session)).lean();
    if (staffUser) responsibleStaffName = staffUser.fullName || staffUser.email;
  }

  const lineUnitPrice = request.isComplimentary ? 0 : roundCurrency(request.unitPrice);
  const lineTotal = request.isComplimentary ? 0 : roundCurrency(request.totalPrice);
  const lineNoteParts = [
    `Request ${request.requestNumber}`,
    request.isComplimentary ? 'Complimentary' : null,
    request.discountAmount > 0 && !request.isComplimentary
      ? `Discount applied: ${request.currency} ${roundCurrency(request.discountAmount).toFixed(2)}`
      : null,
    notes || request.completionNotes || null,
  ].filter(Boolean);

  invoice.lineItems.push({
    description: `${request.serviceSnapshot.name} (${request.serviceSnapshot.unit || 'service'})`,
    quantity: request.quantity,
    unitPrice: lineUnitPrice,
    total: lineTotal,
    category: mapServiceCategoryToInvoiceCategory(request.serviceSnapshot.category),
    serviceDate: request.completedAt || request.requestedAt || new Date(),
    addedBy: responsibleStaffId,
    addedByName: responsibleStaffName,
    serviceRequestId: request._id,
    eligibleForServiceCharge: request.serviceSnapshot?.eligibleForServiceCharge !== false,
    isTaxable: request.serviceSnapshot?.isTaxable !== false,
    notes: lineNoteParts.join(' | ').slice(0, 500),
  });

  if (!request.isComplimentary && Number(request.discountAmount || 0) > 0) {
    invoice.discountAmount = roundCurrency(
      Number(invoice.discountAmount || 0) + Number(request.discountAmount)
    );
    const reasonEntry = `${request.requestNumber}: ${request.discountReason || 'Authorized service discount'}`;
    invoice.discountReason = invoice.discountReason
      ? `${invoice.discountReason}; ${reasonEntry}`.slice(0, 300)
      : reasonEntry.slice(0, 300);
  }

  // Recalculate totals & balanceDue without touching existing payment history.
  recalculateInvoiceTotals(invoice, { syncIssuedStatus: true });
  await invoice.save(sessionOpts(session));

  booking.serviceChargeAmount = invoice.serviceChargeAmount;
  booking.resortFeeAmount = invoice.resortFeeAmount;
  booking.cityTaxAmount = invoice.cityTaxAmount;
  booking.feesTotal = invoice.feesTotal;
  booking.taxAmount = invoice.taxAmount;
  booking.totalAmount = invoice.totalAmount;
  booking.balanceDue = invoice.balanceDue;
  await booking.save(sessionOpts(session));

  const addedItem = invoice.lineItems[invoice.lineItems.length - 1];
  request.postedToInvoice = true;
  request.invoiceId = invoice._id;
  request.invoiceLineItemId = addedItem?._id || null;
  request.postedAt = new Date();
  request.postedBy = actor.id;

  pushHistory(request, {
    action: 'serviceRequest.postedToInvoice',
    status: request.status,
    note: `Posted to invoice ${invoice.invoiceNumber} (${request.currency} ${roundCurrency(request.chargeableAmount).toFixed(2)})`,
    actor,
  });

  await request.save(sessionOpts(session));

  return {
    request,
    invoice,
    beforeInvoice,
    afterInvoice: presentInvoice(invoice),
  };
};

const postToInvoice = async (requestId, payload = {}, actor) => {
  if (!canWriteServiceRequests(actor) || !hasPermission(actor, PERMISSIONS.INVOICE_WRITE)) {
    throw new AppError('Only authorized staff can post service charges to an invoice.', 403);
  }

  const id = assertObjectId(requestId, 'service request');
  const preview = await ServiceRequest.findById(id).select('bookingId hotelId').lean();
  if (!preview) throw new AppError('Service request not found.', 404);
  assertActorHotelAccess(actor, preview.hotelId);

  const lockKeys = [
    `serviceRequest:${id}`,
    `booking:${preview.bookingId}`,
    `invoice:booking:${preview.bookingId}`,
  ];

  const outcome = await withResourceLock(lockKeys, async () =>
    runWithTransaction((session) =>
      postServiceRequestToInvoiceCore({
        serviceRequestId: id,
        actor,
        notes: payload.notes ?? null,
        session,
      })
    )
  );

  await outcome.request.populate(POPULATE_SERVICE_REQUEST);
  const presentedRequest = presentServiceRequest(outcome.request);

  await notifyGuest({
    guestId: presentedRequest.guestId,
    hotelId: presentedRequest.hotelId,
    type: NOTIFICATION_TYPE.INVOICE,
    title: `Service Charge Added — ${outcome.afterInvoice.invoiceNumber}`,
    message: `${presentedRequest.serviceSnapshot.name} (${presentedRequest.currency} ${presentedRequest.chargeableAmount.toFixed(2)}) has been posted to invoice ${outcome.afterInvoice.invoiceNumber}.`,
    link: `/guest/invoices/${outcome.afterInvoice.id}`,
    metadata: {
      serviceRequestId: presentedRequest.id,
      invoiceId: outcome.afterInvoice.id,
      invoiceNumber: outcome.afterInvoice.invoiceNumber,
    },
    createdBy: actor.id,
  });

  return {
    serviceRequest: presentedRequest,
    invoice: outcome.afterInvoice,
    beforeInvoice: outcome.beforeInvoice,
    afterInvoice: outcome.afterInvoice,
  };
};

const updateServiceRequestStatus = async (requestId, payload, actor) => {
  if (!canWriteServiceRequests(actor)) {
    throw new AppError('Only authorized staff can update service request status.', 403);
  }

  const id = assertObjectId(requestId, 'service request');
  const preview = await ServiceRequest.findById(id).select('bookingId hotelId').lean();
  if (!preview) throw new AppError('Service request not found.', 404);
  assertActorHotelAccess(actor, preview.hotelId);

  if (
    (payload.isComplimentary !== undefined || payload.discountAmount !== undefined) &&
    !canGrantServicePrivileges(actor)
  ) {
    throw new AppError(
      'Only a Hotel Admin or Super Admin can modify complimentary status or discounts.',
      403
    );
  }

  const lockKeys = [
    `serviceRequest:${id}`,
    `booking:${preview.bookingId}`,
    `invoice:booking:${preview.bookingId}`,
  ];

  const outcome = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      const request = await ServiceRequest.findById(id, null, sessionOpts(session));
      if (!request) throw new AppError('Service request not found.', 404);

      const before = presentServiceRequest(request);
      const nextStatus = payload.status;

      if (nextStatus && nextStatus !== request.status) {
        const allowed = ALLOWED_SERVICE_REQUEST_TRANSITIONS[request.status] || [];
        if (!allowed.includes(nextStatus)) {
          throw new AppError(
            `Invalid service request status transition from "${request.status}" to "${nextStatus}".`,
            400
          );
        }

        if (nextStatus === SERVICE_REQUEST_STATUS.ASSIGNED && !request.assignedTo && !payload.assignedTo) {
          throw new AppError('assignedTo is required when moving a request to assigned status.', 422);
        }

        if (nextStatus === SERVICE_REQUEST_STATUS.COMPLETED) {
          request.completedAt = new Date();
          request.completedBy = actor.id;
        } else if (nextStatus === SERVICE_REQUEST_STATUS.REJECTED) {
          request.rejectionReason = payload.rejectionReason || payload.reason || 'Request rejected by hotel staff.';
        } else if (nextStatus === SERVICE_REQUEST_STATUS.CANCELLED) {
          request.cancellationReason = payload.cancellationReason || payload.reason || 'Cancelled by hotel staff.';
        }

        request.status = nextStatus;
      }

      if (payload.isComplimentary !== undefined) {
        if (request.postedToInvoice) {
          throw new AppError('Cannot alter pricing after the request has been posted to an invoice.', 409);
        }
        request.isComplimentary = Boolean(payload.isComplimentary);
        if (request.isComplimentary) {
          request.discountAmount = request.totalPrice;
          request.chargeableAmount = 0;
        } else {
          request.discountAmount = roundCurrency(payload.discountAmount || 0);
          request.chargeableAmount = roundCurrency(
            Math.max(0, request.totalPrice - request.discountAmount)
          );
        }
      } else if (payload.discountAmount !== undefined) {
        if (request.postedToInvoice) {
          throw new AppError('Cannot alter discount after the request has been posted to an invoice.', 409);
        }
        const disc = roundCurrency(payload.discountAmount);
        if (disc < 0 || disc > request.totalPrice) {
          throw new AppError('Discount amount cannot exceed total service price.', 422);
        }
        request.discountAmount = disc;
        request.chargeableAmount = request.isComplimentary
          ? 0
          : roundCurrency(Math.max(0, request.totalPrice - disc));
      }

      if (payload.discountReason !== undefined) request.discountReason = payload.discountReason;
      if (payload.completionNotes !== undefined) request.completionNotes = payload.completionNotes;
      request.handledBy = actor.id;

      pushHistory(request, {
        action: nextStatus ? `serviceRequest.status.${nextStatus}` : 'serviceRequest.updated',
        status: request.status,
        note:
          payload.completionNotes ||
          payload.rejectionReason ||
          payload.cancellationReason ||
          payload.note ||
          null,
        actor,
      });

      await request.save(sessionOpts(session));

      let invoice = null;
      if (
        payload.postToInvoice === true &&
        request.status === SERVICE_REQUEST_STATUS.COMPLETED &&
        !request.postedToInvoice
      ) {
        const posted = await postServiceRequestToInvoiceCore({
          serviceRequestId: request._id,
          actor,
          notes: payload.completionNotes || null,
          session,
        });
        invoice = posted.afterInvoice;
      }

      return { request, before, invoice };
    })
  );

  await outcome.request.populate(POPULATE_SERVICE_REQUEST);
  const after = presentServiceRequest(outcome.request);

  if (after.status !== outcome.before.status) {
    await notifyGuest({
      guestId: after.guestId,
      hotelId: after.hotelId,
      type: NOTIFICATION_TYPE.SERVICE_REQUEST,
      title: `Service Request ${after.status} — ${after.requestNumber}`,
      message: `Your request for ${after.serviceSnapshot?.name} is now "${after.status}".`,
      link: `/guest/services/${after.id}`,
      metadata: {
        serviceRequestId: after.id,
        requestNumber: after.requestNumber,
        status: after.status,
      },
      createdBy: actor.id,
    });
  }

  return {
    serviceRequest: after,
    before: outcome.before,
    after,
    ...(outcome.invoice ? { invoice: outcome.invoice } : {}),
  };
};

const completeServiceRequest = async (requestId, payload = {}, actor) => {
  return updateServiceRequestStatus(
    requestId,
    {
      ...payload,
      status: SERVICE_REQUEST_STATUS.COMPLETED,
    },
    actor
  );
};

const cancelServiceRequest = async (requestId, payload = {}, actor) => {
  if (actor.role !== ROLES.GUEST && !canWriteServiceRequests(actor)) {
    throw new AppError('Insufficient permissions to cancel guest service requests.', 403);
  }

  const id = assertObjectId(requestId, 'service request');
  const request = await ServiceRequest.findById(id);
  if (!request) throw new AppError('Service request not found.', 404);

  assertActorServiceRequestAccess(actor, request);

  if (actor.role === ROLES.GUEST) {
    if (![SERVICE_REQUEST_STATUS.PENDING, SERVICE_REQUEST_STATUS.ACCEPTED].includes(request.status)) {
      throw new AppError(
        `Guests can only cancel requests in "pending" or "accepted" status (current status: "${request.status}").`,
        400
      );
    }
  } else if (
    ![
      SERVICE_REQUEST_STATUS.PENDING,
      SERVICE_REQUEST_STATUS.ACCEPTED,
      SERVICE_REQUEST_STATUS.ASSIGNED,
      SERVICE_REQUEST_STATUS.IN_PROGRESS,
    ].includes(request.status)
  ) {
    throw new AppError(
      `Cannot cancel a service request in "${request.status}" status.`,
      400
    );
  }

  if (request.postedToInvoice) {
    throw new AppError('Cannot cancel a service request that has already been billed to an invoice.', 409);
  }

  const before = presentServiceRequest(request);
  const reason = payload.reason || payload.cancellationReason || 'Cancelled by request.';

  request.status = SERVICE_REQUEST_STATUS.CANCELLED;
  request.cancellationReason = reason;
  if (actor.role !== ROLES.GUEST) {
    request.handledBy = actor.id;
  }

  pushHistory(request, {
    action: 'serviceRequest.cancelled',
    status: SERVICE_REQUEST_STATUS.CANCELLED,
    note: reason,
    actor,
  });

  await request.save();
  await request.populate(POPULATE_SERVICE_REQUEST);
  const after = presentServiceRequest(request);

  if (actor.role === ROLES.GUEST) {
    await notifyHotelStaffRoles({
      hotelId: after.hotelId,
      roles: [ROLES.HOTEL_ADMIN],
      permissionGroups: [PERMISSION_GROUPS.FRONT_DESK, PERMISSION_GROUPS.OPERATIONS],
      type: NOTIFICATION_TYPE.SERVICE_REQUEST,
      title: `Service Request Cancelled — ${after.requestNumber}`,
      message: `Guest cancelled service request ${after.requestNumber} (${after.serviceSnapshot?.name}).`,
      link: `/staff/services`,
      metadata: { serviceRequestId: after.id, requestNumber: after.requestNumber },
    });
  } else {
    await notifyGuest({
      guestId: after.guestId,
      hotelId: after.hotelId,
      type: NOTIFICATION_TYPE.SERVICE_REQUEST,
      title: `Service Request Cancelled — ${after.requestNumber}`,
      message: `Your service request ${after.requestNumber} (${after.serviceSnapshot?.name}) has been cancelled.`,
      link: `/guest/services/${after.id}`,
      metadata: { serviceRequestId: after.id, requestNumber: after.requestNumber },
      createdBy: actor.id,
    });
  }

  return { serviceRequest: after, before, after };
};

module.exports = {
  ALLOWED_SERVICE_REQUEST_TRANSITIONS,
  presentServiceRequest,
  createServiceRequest,
  listServiceRequests,
  getServiceRequestById,
  assignServiceRequest,
  updateServiceRequestStatus,
  completeServiceRequest,
  cancelServiceRequest,
  postToInvoice,
};
