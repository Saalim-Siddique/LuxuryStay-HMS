'use strict';

const mongoose = require('mongoose');
const Invoice = require('./invoices.model');
const Booking = require('../bookings/bookings.model');
const Hotel = require('../hotels/hotels.model');
const Guest = require('../guests/guests.model');
const Room = require('../rooms/rooms.model');
const RoomType = require('../roomTypes/roomTypes.model');
const Payment = require('../payments/payments.model');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSIONS,
  BOOKING_STATUS,
  INVOICE_STATUS,
  INVOICE_LINE_CATEGORY,
  ADDITIONAL_SERVICE_LINE_CATEGORIES,
  PAYMENT_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
const {
  normalizePricingPolicy,
  buildLegacySnapshotPolicy,
  calculateStayPricing,
  buildBookingPricingSnapshot,
} = require('../pricing/pricing.service');
const { notifyGuest } = require('../notifications/notifications.service');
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

const INVOICE_ALLOWED_SORT_FIELDS = [
  'invoiceNumber',
  'totalAmount',
  'balanceDue',
  'status',
  'issuedAt',
  'createdAt',
  'updatedAt',
];

const canReadInvoices = (actor) =>
  actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.INVOICE_READ));
const canWriteInvoices = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.INVOICE_WRITE);
const canAdminInvoices = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.INVOICE_ADMIN);
const AUTO_FEE_CATEGORIES = [
  INVOICE_LINE_CATEGORY.SERVICE_CHARGE,
  INVOICE_LINE_CATEGORY.RESORT_FEE,
  INVOICE_LINE_CATEGORY.CITY_TAX,
];

const derivePaymentStatus = (invoice) => {
  const total = roundCurrency(invoice.totalAmount ?? 0);
  const paid = roundCurrency(invoice.amountPaid ?? 0);
  const due = roundCurrency(invoice.balanceDue ?? Math.max(0, total - paid));
  if (due <= 0 && (total === 0 || paid >= total)) return 'paid';
  if (paid > 0) return 'partiallyPaid';
  return 'unpaid';
};

const presentInvoice = (invoice) => {
  const obj = typeof invoice.toJSON === 'function' ? invoice.toJSON() : { ...invoice };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && obj.guestId.email ? obj.guestId : null;
  const bookingRef =
    obj.bookingId && typeof obj.bookingId === 'object' && obj.bookingId.bookingNumber
      ? obj.bookingId
      : null;

  const subtotal = roundCurrency(obj.subtotal ?? 0);
  const serviceChargeAmount = roundCurrency(obj.serviceChargeAmount ?? 0);
  const resortFeeAmount = roundCurrency(obj.resortFeeAmount ?? 0);
  const cityTaxAmount = roundCurrency(obj.cityTaxAmount ?? 0);
  const feesTotal = roundCurrency(
    obj.feesTotal ?? serviceChargeAmount + resortFeeAmount + cityTaxAmount
  );
  const taxAmount = roundCurrency(obj.taxAmount ?? 0);
  const discountAmount = roundCurrency(obj.discountAmount ?? 0);
  const totalAmount = roundCurrency(obj.totalAmount ?? 0);
  const amountPaid = roundCurrency(obj.amountPaid ?? 0);
  const balanceDue = roundCurrency(obj.balanceDue ?? Math.max(0, totalAmount - amountPaid));
  const refundableCredit = roundCurrency(
    obj.refundableCredit ?? Math.max(0, amountPaid - totalAmount)
  );

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    invoiceNumber: obj.invoiceNumber,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    bookingId: bookingRef ? String(bookingRef._id || bookingRef.id) : String(obj.bookingId),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    hotelSnapshot: obj.hotelSnapshot || {},
    guestSnapshot: obj.guestSnapshot || {},
    bookingSnapshot: obj.bookingSnapshot || {},
    pricingSnapshot: obj.pricingSnapshot || null,
    isCancellationInvoice: Boolean(obj.isCancellationInvoice),
    currency: obj.currency || obj.hotelSnapshot?.currency || 'USD',
    taxRate: obj.taxRate ?? obj.hotelSnapshot?.taxRate ?? 0,
    lineItems: (obj.lineItems || []).map((item) => ({
      id: item._id ? String(item._id) : undefined,
      _id: item._id,
      description: item.description,
      quantity: item.quantity,
      unitPrice: roundCurrency(item.unitPrice),
      total: roundCurrency(item.total),
      category: item.category,
      serviceDate: item.serviceDate || null,
      addedBy: item.addedBy ? String(item.addedBy) : null,
      addedByName: item.addedByName || null,
      serviceRequestId: item.serviceRequestId ? String(item.serviceRequestId) : null,
      eligibleForServiceCharge: item.eligibleForServiceCharge !== false,
      isTaxable: item.isTaxable !== false,
      notes: item.notes || null,
    })),
    subtotal,
    serviceChargeAmount,
    resortFeeAmount,
    cityTaxAmount,
    feesTotal,
    taxAmount,
    discountAmount,
    discountReason: obj.discountReason ?? null,
    totalAmount,
    amountPaid,
    balanceDue,
    refundableCredit,
    paymentStatus: derivePaymentStatus({ totalAmount, amountPaid, balanceDue }),
    status: obj.status,
    issuedAt: obj.issuedAt ?? null,
    dueDate: obj.dueDate ?? null,
    voidReason: obj.voidReason ?? null,
    voidedAt: obj.voidedAt ?? null,
    voidedBy: obj.voidedBy ? String(obj.voidedBy) : null,
    notes: obj.notes ?? null,
    generatedBy: obj.generatedBy ? String(obj.generatedBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const assertActorInvoiceAccess = (actor, invoice) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const invGuestId = String(invoice.guestId?._id || invoice.guestId);
    if (actorGuestId !== invGuestId) {
      throw new AppError('Access denied. You can only access your own invoices.', 403);
    }
    return;
  }
  if (!canReadInvoices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  assertActorHotelAccess(actor, invoice.hotelId?._id || invoice.hotelId);
};

const buildInvoiceHotelFilter = (actor, requestedHotelId = null) => {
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

const buildPolicyFeeLineItems = (calcResult, { serviceDate = null } = {}) => {
  const items = [];
  const { breakdown, currency } = calcResult;

  if (breakdown.serviceCharge.amount > 0) {
    items.push({
      description: `Service Charge (${breakdown.serviceCharge.effectiveRate}% on ${
        breakdown.serviceCharge.appliesTo === 'roomAndServices'
          ? 'room & eligible services'
          : 'room charges'
      })`,
      quantity: 1,
      unitPrice: breakdown.serviceCharge.amount,
      total: breakdown.serviceCharge.amount,
      category: INVOICE_LINE_CATEGORY.SERVICE_CHARGE,
      serviceDate: serviceDate || new Date(),
      eligibleForServiceCharge: false,
      isTaxable: Boolean(breakdown.serviceCharge.taxable),
      notes: `Currency ${currency}${breakdown.serviceCharge.taxable ? ' · Taxable' : ' · Tax-exempt'}`,
    });
  }

  if (breakdown.resortFee.amount > 0) {
    const basisLabel =
      breakdown.resortFee.basis === 'perGuestPerNight' ? 'guest-nights' : 'room-nights';
    items.push({
      description: `Resort Fee (${breakdown.resortFee.units} ${basisLabel} @ ${currency} ${Number(
        breakdown.resortFee.rate
      ).toFixed(2)})`,
      quantity: breakdown.resortFee.units || 1,
      unitPrice: breakdown.resortFee.rate,
      total: breakdown.resortFee.amount,
      category: INVOICE_LINE_CATEGORY.RESORT_FEE,
      serviceDate: serviceDate || new Date(),
      eligibleForServiceCharge: false,
      isTaxable: Boolean(breakdown.resortFee.taxable),
      notes: breakdown.resortFee.taxable ? 'Taxable' : 'Tax-exempt',
    });
  }

  if (breakdown.cityTax.amount > 0) {
    const basisMap = {
      perAdultPerNight: 'adult-nights',
      perChildPerNight: 'child-nights',
      perGuestPerNight: breakdown.cityTax.exemptChildren ? 'adult-nights (children exempt)' : 'guest-nights',
    };
    const basisLabel = basisMap[breakdown.cityTax.basis] || 'nights';
    items.push({
      description: `City Tax (${breakdown.cityTax.units} ${basisLabel} @ ${currency} ${Number(
        breakdown.cityTax.rate
      ).toFixed(2)})`,
      quantity: breakdown.cityTax.units || 1,
      unitPrice: breakdown.cityTax.rate,
      total: breakdown.cityTax.amount,
      category: INVOICE_LINE_CATEGORY.CITY_TAX,
      serviceDate: serviceDate || new Date(),
      eligibleForServiceCharge: false,
      isTaxable: Boolean(breakdown.cityTax.taxable),
      notes: breakdown.cityTax.taxable ? 'Taxable' : 'Tax-exempt',
    });
  }

  return items;
};

const recalculateInvoiceTotals = (invoice, { syncIssuedStatus = true } = {}) => {
  if (invoice.isCancellationInvoice) {
    const chargeItems = (invoice.lineItems || []).filter(
      (item) => ![INVOICE_LINE_CATEGORY.TAX, INVOICE_LINE_CATEGORY.DISCOUNT].includes(item.category)
    );
    const subtotal = roundCurrency(
      chargeItems.reduce((sum, item) => sum + Number(item.total || 0), 0)
    );
    const discountAmount = roundCurrency(invoice.discountAmount || 0);
    if (discountAmount < 0 || discountAmount > subtotal) {
      throw new AppError('Discount amount cannot exceed cancellation fee total.', 422);
    }
    const totalAmount = roundCurrency(Math.max(0, subtotal - discountAmount));
    const amountPaid = roundCurrency(invoice.amountPaid || 0);
    const balanceDue = roundCurrency(Math.max(0, totalAmount - amountPaid));
    const refundableCredit = roundCurrency(Math.max(0, amountPaid - totalAmount));

    invoice.subtotal = subtotal;
    invoice.serviceChargeAmount = 0;
    invoice.resortFeeAmount = 0;
    invoice.cityTaxAmount = 0;
    invoice.feesTotal = 0;
    invoice.taxRate = 0;
    invoice.taxAmount = 0;
    invoice.discountAmount = discountAmount;
    invoice.totalAmount = totalAmount;
    invoice.amountPaid = amountPaid;
    invoice.balanceDue = balanceDue;
    invoice.refundableCredit = refundableCredit;

    if (
      syncIssuedStatus &&
      invoice.status !== INVOICE_STATUS.VOID &&
      invoice.status !== INVOICE_STATUS.DRAFT
    ) {
      if (balanceDue <= 0) invoice.status = INVOICE_STATUS.PAID;
      else if (amountPaid > 0) invoice.status = INVOICE_STATUS.PARTIALLY_PAID;
      else invoice.status = INVOICE_STATUS.ISSUED;
    }

    return invoice;
  }

  const baseItems = (invoice.lineItems || []).filter(
    (item) =>
      ![
        INVOICE_LINE_CATEGORY.TAX,
        INVOICE_LINE_CATEGORY.DISCOUNT,
        ...AUTO_FEE_CATEGORIES,
      ].includes(item.category)
  );

  const roomItems = baseItems.filter((item) => item.category === INVOICE_LINE_CATEGORY.ROOM);
  const additionalServiceItems = baseItems.filter(
    (item) =>
      item.category !== INVOICE_LINE_CATEGORY.ROOM &&
      ADDITIONAL_SERVICE_LINE_CATEGORIES.includes(item.category)
  );
  const otherCustomItems = baseItems.filter(
    (item) =>
      item.category !== INVOICE_LINE_CATEGORY.ROOM &&
      !ADDITIONAL_SERVICE_LINE_CATEGORIES.includes(item.category)
  );

  const roomSubtotal = roundCurrency(
    roomItems.reduce((sum, item) => sum + Number(item.total || 0), 0)
  );
  const policy = invoice.pricingSnapshot?.policy
    ? normalizePricingPolicy(invoice.pricingSnapshot.policy)
    : buildLegacySnapshotPolicy({ taxRate: invoice.taxRate ?? invoice.hotelSnapshot?.taxRate ?? 0 });

  const bSnap = invoice.bookingSnapshot || {};
  const totalNights = Math.max(1, Number(bSnap.totalNights || roomItems[0]?.quantity || 1));
  const ratePerNight = roundCurrency(bSnap.ratePerNight ?? roomItems[0]?.unitPrice ?? 0);
  const adults = Math.max(1, Number(bSnap.adults || 1));
  const children = Math.max(0, Number(bSnap.children || 0));

  const calcResult = calculateStayPricing({
    policy,
    currency: invoice.currency || invoice.hotelSnapshot?.currency || 'USD',
    ratePerNight,
    totalNights,
    adults,
    children,
    roomsCount: 1,
    roomSubtotalOverride: roomSubtotal,
    additionalServices: [...additionalServiceItems, ...otherCustomItems],
    discountAmount: invoice.discountAmount || 0,
    amountPaid: invoice.amountPaid || 0,
  });

  const feeLineItems = buildPolicyFeeLineItems(calcResult, {
    serviceDate: bSnap.checkInDate || new Date(),
  });
  invoice.lineItems = [...baseItems, ...feeLineItems];

  invoice.subtotal = calcResult.subtotal;
  invoice.serviceChargeAmount = calcResult.serviceChargeAmount;
  invoice.resortFeeAmount = calcResult.resortFeeAmount;
  invoice.cityTaxAmount = calcResult.cityTaxAmount;
  invoice.feesTotal = calcResult.feesTotal;
  invoice.taxRate = calcResult.taxRate;
  invoice.taxAmount = calcResult.taxAmount;
  invoice.discountAmount = calcResult.discountAmount;
  invoice.totalAmount = calcResult.totalAmount;
  invoice.amountPaid = calcResult.amountPaid;
  invoice.balanceDue = calcResult.balanceDue;
  invoice.refundableCredit = calcResult.refundableCredit;
  invoice.pricingSnapshot = buildBookingPricingSnapshot({
    policy,
    currency: calcResult.currency,
    calcResult,
    source: invoice.pricingSnapshot?.source || 'invoice_calculation',
    capturedAt: invoice.pricingSnapshot?.capturedAt || new Date(),
  });
  invoice.markModified('pricingSnapshot');

  if (
    syncIssuedStatus &&
    invoice.status !== INVOICE_STATUS.VOID &&
    invoice.status !== INVOICE_STATUS.DRAFT
  ) {
    if (invoice.balanceDue <= 0) invoice.status = INVOICE_STATUS.PAID;
    else if (invoice.amountPaid > 0) invoice.status = INVOICE_STATUS.PARTIALLY_PAID;
    else invoice.status = INVOICE_STATUS.ISSUED;
  }

  return invoice;
};

const generateInvoiceNumber = async (hotelId, prefix = 'INV', session = null) => {
  const compactDate = formatDateCompact(new Date());
  const cleanPrefix =
    String(prefix || 'INV')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '') || 'INV';
  const seq = await nextSequence(`invoice:${cleanPrefix}:${compactDate}`, session);
  return `${cleanPrefix}-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const buildSnapshots = ({ hotel, guest, booking, room, roomType }) => ({
  hotelSnapshot: {
    name: hotel?.name || '',
    slug: hotel?.slug || '',
    address: hotel?.address ? { ...hotel.address } : {},
    phone: hotel?.phone || '',
    email: hotel?.email || '',
    currency: booking.currency || hotel?.currency || 'USD',
    taxRate: booking.taxRate ?? hotel?.taxRate ?? 0,
  },
  guestSnapshot: {
    firstName: guest?.firstName || '',
    lastName: guest?.lastName || '',
    fullName: `${guest?.firstName || ''} ${guest?.lastName || ''}`.trim(),
    email: guest?.email || '',
    phone: guest?.phone ?? null,
    address: guest?.address ? { ...guest.address } : {},
    idType: guest?.idType ?? null,
    idNumber: guest?.idNumber ?? null,
  },
  bookingSnapshot: {
    bookingNumber: booking.bookingNumber,
    roomId: booking.roomId || null,
    roomNumber: room?.roomNumber || null,
    roomTypeName: roomType?.name || '',
    checkInDate: booking.checkInDate,
    checkOutDate: booking.checkOutDate,
    totalNights: booking.totalNights,
    adults: booking.adults,
    children: booking.children ?? 0,
    ratePerNight: booking.ratePerNight,
    source: booking.source,
  },
});

const createInvoiceCore = async ({
  bookingId,
  actor,
  notes = null,
  dueDate = null,
  issueImmediately = false,
  allowExisting = false,
  session = null,
}) => {
  const existing = await Invoice.findOne(
    { bookingId, status: { $ne: INVOICE_STATUS.VOID } },
    null,
    sessionOpts(session)
  );
  if (existing) {
    if (allowExisting) return existing;
    throw new AppError('An active invoice already exists for this booking.', 409);
  }

  const booking = await Booking.findById(bookingId, null, sessionOpts(session));
  if (!booking) throw new AppError('Reservation not found.', 404);

  assertActorHotelAccess(actor, booking.hotelId);

  if ([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(booking.status)) {
    throw new AppError(
      `Cannot generate an invoice for a reservation in "${booking.status}" status.`,
      400
    );
  }

  // Execute sequentially because MongoDB replica-set sessions reject concurrent ops on one session
  const hotel = await Hotel.findById(booking.hotelId, null, sessionOpts(session)).lean();
  const guest = await Guest.findById(booking.guestId, null, sessionOpts(session)).lean();
  const room = booking.roomId ? await Room.findById(booking.roomId, null, sessionOpts(session)).lean() : null;
  const roomType = await RoomType.findById(booking.roomTypeId, null, sessionOpts(session)).lean();
  const completedPayments = await Payment.find(
    {
      bookingId: booking._id,
      status: { $in: [PAYMENT_STATUS.COMPLETED, PAYMENT_STATUS.PARTIALLY_REFUNDED] },
    },
    null,
    sessionOpts(session)
  ).lean();

  const policy = await getHotelPolicyConfig(booking.hotelId, hotel, session);
  const invoiceNumber = await generateInvoiceNumber(booking.hotelId, policy.invoicePrefix, session);
  const snapshots = buildSnapshots({ hotel, guest, booking, room, roomType });

  const netPaid = roundCurrency(
    completedPayments.reduce(
      (sum, p) => sum + Math.max(0, Number(p.amount || 0) - Number(p.refundedAmount || 0)),
      0
    )
  );

  const initialPricingSnapshot = booking.pricingSnapshot
    ? {
        ...booking.pricingSnapshot,
        policy: normalizePricingPolicy(booking.pricingSnapshot.policy),
      }
    : buildBookingPricingSnapshot({
        policy: buildLegacySnapshotPolicy({ taxRate: booking.taxRate ?? policy.taxRate }),
        currency: booking.currency || policy.currency,
        calcResult: calculateStayPricing({
          policy: buildLegacySnapshotPolicy({ taxRate: booking.taxRate ?? policy.taxRate }),
          currency: booking.currency || policy.currency,
          ratePerNight: booking.ratePerNight,
          totalNights: booking.totalNights,
          adults: booking.adults,
          children: booking.children ?? 0,
          discountAmount: booking.discountAmount || 0,
          amountPaid: netPaid,
        }),
        source: 'invoice_legacy_fallback',
      });

  const roomLineDescription = `${roomType?.name || 'Room Stay'} (${booking.totalNights} night${
    booking.totalNights === 1 ? '' : 's'
  } @ ${booking.currency || policy.currency} ${Number(booking.ratePerNight).toFixed(2)})`;

  const invoiceDoc = new Invoice({
    invoiceNumber,
    hotelId: booking.hotelId,
    bookingId: booking._id,
    guestId: booking.guestId,
    ...snapshots,
    pricingSnapshot: initialPricingSnapshot,
    currency: booking.currency || policy.currency,
    taxRate: booking.taxRate ?? policy.taxRate,
    lineItems: [
      {
        description: roomLineDescription,
        quantity: booking.totalNights,
        unitPrice: booking.ratePerNight,
        total: booking.subtotal,
        category: INVOICE_LINE_CATEGORY.ROOM,
        serviceDate: booking.checkInDate,
        addedBy: actor.id,
        addedByName: actor.fullName || actor.email,
        eligibleForServiceCharge: true,
        isTaxable: true,
      },
    ],
    subtotal: booking.subtotal,
    serviceChargeAmount: booking.serviceChargeAmount || 0,
    resortFeeAmount: booking.resortFeeAmount || 0,
    cityTaxAmount: booking.cityTaxAmount || 0,
    feesTotal: booking.feesTotal || 0,
    taxAmount: booking.taxAmount,
    discountAmount: booking.discountAmount || 0,
    discountReason: booking.discountReason ?? null,
    totalAmount: booking.totalAmount,
    amountPaid: netPaid,
    balanceDue: roundCurrency(Math.max(0, booking.totalAmount - netPaid)),
    refundableCredit: roundCurrency(Math.max(0, netPaid - booking.totalAmount)),
    status: issueImmediately ? INVOICE_STATUS.ISSUED : INVOICE_STATUS.DRAFT,
    issuedAt: issueImmediately ? new Date() : null,
    dueDate: dueDate ? new Date(dueDate) : booking.checkOutDate,
    notes: notes ?? null,
    generatedBy: actor.id,
  });

  recalculateInvoiceTotals(invoiceDoc, { syncIssuedStatus: issueImmediately });
  await invoiceDoc.save(sessionOpts(session));

  // Link any pre-existing booking payments (e.g., deposits) to this invoice.
  await Payment.updateMany(
    { bookingId: booking._id, invoiceId: null },
    { $set: { invoiceId: invoiceDoc._id } },
    sessionOpts(session)
  );

  booking.amountPaid = invoiceDoc.amountPaid;
  booking.balanceDue = invoiceDoc.balanceDue;
  await booking.save(sessionOpts(session));

  return invoiceDoc;
};

const createCancellationInvoiceCore = async ({
  booking,
  cancellationEval,
  netPaid = 0,
  reason = null,
  actor,
  session = null,
}) => {
  const [hotel, guest, room, roomType] = await Promise.all([
    Hotel.findById(booking.hotelId, null, sessionOpts(session)).lean(),
    Guest.findById(booking.guestId, null, sessionOpts(session)).lean(),
    booking.roomId ? Room.findById(booking.roomId, null, sessionOpts(session)).lean() : null,
    RoomType.findById(booking.roomTypeId, null, sessionOpts(session)).lean(),
  ]);

  const policy = await getHotelPolicyConfig(booking.hotelId, hotel, session);
  const invoiceNumber = await generateInvoiceNumber(booking.hotelId, policy.invoicePrefix, session);
  const snapshots = buildSnapshots({ hotel, guest, booking, room, roomType });

  const feeAmount = roundCurrency(cancellationEval.feeAmount);
  const paid = roundCurrency(netPaid);
  const balanceDue = roundCurrency(Math.max(0, feeAmount - paid));
  const refundableCredit = roundCurrency(Math.max(0, paid - feeAmount));

  const status =
    balanceDue <= 0
      ? INVOICE_STATUS.PAID
      : paid > 0
      ? INVOICE_STATUS.PARTIALLY_PAID
      : INVOICE_STATUS.ISSUED;

  const basisLabelMap = {
    roomSubtotal: 'room subtotal',
    discountedRoomSubtotal: 'discounted room subtotal',
    totalBookingAmount: 'total booking amount',
  };
  const basisLabel = basisLabelMap[cancellationEval.basis] || cancellationEval.basis;

  const invoiceDoc = new Invoice({
    invoiceNumber,
    hotelId: booking.hotelId,
    bookingId: booking._id,
    guestId: booking.guestId,
    ...snapshots,
    pricingSnapshot: booking.pricingSnapshot || null,
    isCancellationInvoice: true,
    currency: booking.currency || policy.currency,
    taxRate: 0,
    lineItems: [
      {
        description: `Late Cancellation Fee (${cancellationEval.percentage}% of ${basisLabel})`,
        quantity: 1,
        unitPrice: feeAmount,
        total: feeAmount,
        category: INVOICE_LINE_CATEGORY.CANCELLATION_FEE,
        serviceDate: new Date(),
        addedBy: actor.role === ROLES.GUEST ? null : actor.id,
        addedByName: actor.fullName || actor.email || 'System',
        eligibleForServiceCharge: false,
        isTaxable: false,
        notes: reason ? `Cancellation reason: ${reason}` : null,
      },
    ],
    subtotal: feeAmount,
    serviceChargeAmount: 0,
    resortFeeAmount: 0,
    cityTaxAmount: 0,
    feesTotal: feeAmount,
    taxAmount: 0,
    discountAmount: 0,
    totalAmount: feeAmount,
    amountPaid: paid,
    balanceDue,
    refundableCredit,
    status,
    issuedAt: new Date(),
    dueDate: new Date(),
    notes: `Issued for late cancellation after ${cancellationEval.freeCancellationHours}h deadline.`,
    generatedBy: actor.role === ROLES.GUEST ? null : actor.id,
  });

  await invoiceDoc.save(sessionOpts(session));

  // Re-link all non-failed payments on this booking to the active cancellation invoice so history stays unified
  await Payment.updateMany(
    { bookingId: booking._id, status: { $ne: PAYMENT_STATUS.FAILED } },
    { $set: { invoiceId: invoiceDoc._id } },
    sessionOpts(session)
  );

  return invoiceDoc;
};

const generateInvoice = async (payload, actor) => {
  const bookingId = assertObjectId(payload.bookingId, 'booking');
  if (!canWriteInvoices(actor)) {
    throw new AppError('Only authorized staff can generate invoices.', 403);
  }

  const invoice = await withResourceLock([`booking:${bookingId}`, `invoice:booking:${bookingId}`], async () =>
    runWithTransaction((session) =>
      createInvoiceCore({
        bookingId,
        actor,
        notes: payload.notes ?? null,
        dueDate: payload.dueDate ?? null,
        issueImmediately: Boolean(payload.issueImmediately),
        allowExisting: false,
        session,
      })
    )
  );

  return presentInvoice(invoice);
};

const ensureBookingInvoice = async ({ bookingId, actor, session = null }) =>
  createInvoiceCore({
    bookingId,
    actor,
    issueImmediately: false,
    allowExisting: true,
    session,
  });

const listInvoices = async (query, actor) => {
  if (!canReadInvoices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, INVOICE_ALLOWED_SORT_FIELDS, '-createdAt');

  const conditions = [];
  if (actor.role === ROLES.GUEST) {
    conditions.push({ guestId: actor.guestId || actor.id });
    if (query.hotelId) conditions.push({ hotelId: query.hotelId });
  } else {
    conditions.push(buildInvoiceHotelFilter(actor, query.hotelId || null));
    if (query.guestId) conditions.push({ guestId: query.guestId });
  }

  if (query.bookingId) conditions.push({ bookingId: query.bookingId });
  if (query.status) conditions.push({ status: query.status });

  if (query.paymentStatus === 'paid') {
    conditions.push({ balanceDue: { $lte: 0 }, status: { $ne: INVOICE_STATUS.VOID } });
  } else if (query.paymentStatus === 'partiallyPaid') {
    conditions.push({ amountPaid: { $gt: 0 }, balanceDue: { $gt: 0 }, status: { $ne: INVOICE_STATUS.VOID } });
  } else if (query.paymentStatus === 'unpaid') {
    conditions.push({ amountPaid: { $lte: 0 }, balanceDue: { $gt: 0 }, status: { $ne: INVOICE_STATUS.VOID } });
  }

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ createdAt: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [
        { invoiceNumber: term },
        { 'guestSnapshot.fullName': term },
        { 'guestSnapshot.email': term },
        { 'bookingSnapshot.bookingNumber': term },
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [invoices, totalCount] = await Promise.all([
    Invoice.find(filter).sort(sort).skip(skip).limit(limit),
    Invoice.countDocuments(filter),
  ]);

  return {
    invoices: invoices.map(presentInvoice),
    page,
    limit,
    totalCount,
  };
};

const getInvoiceById = async (invoiceId, actor) => {
  const id = assertObjectId(invoiceId, 'invoice');
  const invoice = await Invoice.findById(id);
  if (!invoice) throw new AppError('Invoice not found.', 404);

  assertActorInvoiceAccess(actor, invoice);
  return presentInvoice(invoice);
};

const getInvoiceByBooking = async (bookingId, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  if (!canReadInvoices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }

  const invoice = await Invoice.findOne({ bookingId: id, status: { $ne: INVOICE_STATUS.VOID } });
  if (!invoice) throw new AppError('No active invoice found for this booking.', 404);

  assertActorInvoiceAccess(actor, invoice);
  return presentInvoice(invoice);
};

const getInvoicesByGuest = async (guestId, query, actor) => {
  const targetGuestId = assertObjectId(guestId, 'guest');
  if (!canReadInvoices(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  if (actor.role === ROLES.GUEST && String(actor.guestId || actor.id) !== targetGuestId) {
    throw new AppError('Access denied. You can only view your own invoices.', 403);
  }

  const guest = await Guest.findById(targetGuestId).select('_id').lean();
  if (!guest) throw new AppError('Guest profile not found.', 404);

  return listInvoices({ ...query, guestId: targetGuestId }, actor);
};

const addServiceCharge = async (targetId, payload, actor, { byBooking = false } = {}) => {
  if (!canWriteInvoices(actor)) {
    throw new AppError('Only authorized staff can add service charges.', 403);
  }

  const cleanId = assertObjectId(targetId, byBooking ? 'booking' : 'invoice');
  let bookingLockId = byBooking ? cleanId : null;
  if (!bookingLockId) {
    const invPreview = await Invoice.findById(cleanId).select('bookingId').lean();
    if (!invPreview) throw new AppError('Invoice not found.', 404);
    bookingLockId = String(invPreview.bookingId);
  }
  const lockKeys = [
    `booking:${bookingLockId}`,
    `invoice:booking:${bookingLockId}`,
    ...(!byBooking ? [`invoice:${cleanId}`] : []),
  ];

  const result = await withResourceLock(lockKeys, async () =>
    runWithTransaction(async (session) => {
      let invoice;
      if (byBooking) {
        invoice = await ensureBookingInvoice({ bookingId: cleanId, actor, session });
      } else {
        invoice = await Invoice.findById(cleanId, null, sessionOpts(session));
      }

      if (!invoice) throw new AppError('Invoice not found.', 404);
      assertActorHotelAccess(actor, invoice.hotelId);

      if (invoice.status === INVOICE_STATUS.VOID) {
        throw new AppError('Cannot add service charges to a voided invoice.', 400);
      }

      const booking = await Booking.findById(invoice.bookingId, null, sessionOpts(session));
      if (!booking) throw new AppError('Linked reservation not found.', 404);

      if ([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(booking.status)) {
        throw new AppError(
          `Cannot add service charges to a reservation in "${booking.status}" status.`,
          400
        );
      }
      if (
        booking.status === BOOKING_STATUS.CHECKED_OUT &&
        !canAdminInvoices(actor)
      ) {
        throw new AppError(
          'Cannot add charges after check-out without Admin authorization.',
          403
        );
      }

      const before = presentInvoice(invoice);

      const quantity = Number(payload.quantity);
      const unitPrice = roundCurrency(payload.unitPrice);
      const lineTotal = roundCurrency(quantity * unitPrice);

      const category = payload.category || INVOICE_LINE_CATEGORY.SERVICE;
      if ([INVOICE_LINE_CATEGORY.TAX, INVOICE_LINE_CATEGORY.DISCOUNT, INVOICE_LINE_CATEGORY.ROOM].includes(category)) {
        throw new AppError('Use the appropriate category for service charges.', 422);
      }

      if (payload.serviceRequestId) {
        const alreadyLinked = (invoice.lineItems || []).some(
          (item) => item.serviceRequestId && String(item.serviceRequestId) === String(payload.serviceRequestId)
        );
        if (alreadyLinked) {
          throw new AppError('This service request has already been posted to the invoice.', 409);
        }
      }

      invoice.lineItems.push({
        description: payload.description,
        quantity,
        unitPrice,
        total: lineTotal,
        category,
        serviceDate: payload.date ? new Date(payload.date) : new Date(),
        addedBy: actor.id,
        addedByName: actor.fullName || actor.email,
        serviceRequestId: payload.serviceRequestId ?? null,
        eligibleForServiceCharge:
          payload.eligibleForServiceCharge !== undefined
            ? Boolean(payload.eligibleForServiceCharge)
            : true,
        isTaxable: payload.isTaxable !== undefined ? Boolean(payload.isTaxable) : true,
        notes: payload.notes ?? null,
      });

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

      const after = presentInvoice(invoice);
      return { invoice: after, before, after };
    })
  );

  return result;
};

const applyDiscount = async (invoiceId, { discountAmount, reason = null }, actor) => {
  if (!canAdminInvoices(actor)) {
    throw new AppError('Only a Hotel Admin or Super Admin can apply invoice discounts.', 403);
  }

  const id = assertObjectId(invoiceId, 'invoice');
  const invPreview = await Invoice.findById(id).select('bookingId').lean();
  if (!invPreview) throw new AppError('Invoice not found.', 404);

  return withResourceLock([`booking:${invPreview.bookingId}`, `invoice:${id}`], async () =>
    runWithTransaction(async (session) => {
      const invoice = await Invoice.findById(id, null, sessionOpts(session));
      if (!invoice) throw new AppError('Invoice not found.', 404);
      assertActorHotelAccess(actor, invoice.hotelId);

      if (invoice.status === INVOICE_STATUS.VOID) {
        throw new AppError('Cannot apply a discount to a voided invoice.', 400);
      }

      const before = presentInvoice(invoice);

      invoice.discountAmount = roundCurrency(discountAmount);
      invoice.discountReason = reason ?? invoice.discountReason;
      recalculateInvoiceTotals(invoice, { syncIssuedStatus: true });
      await invoice.save(sessionOpts(session));

      await Booking.updateOne(
        { _id: invoice.bookingId },
        {
          $set: {
            discountAmount: invoice.discountAmount,
            discountReason: invoice.discountReason,
            serviceChargeAmount: invoice.serviceChargeAmount,
            resortFeeAmount: invoice.resortFeeAmount,
            cityTaxAmount: invoice.cityTaxAmount,
            feesTotal: invoice.feesTotal,
            taxAmount: invoice.taxAmount,
            totalAmount: invoice.totalAmount,
            balanceDue: invoice.balanceDue,
          },
        },
        sessionOpts(session)
      );

      const after = presentInvoice(invoice);
      return { invoice: after, before, after };
    })
  );
};

const issueInvoice = async (invoiceId, actor) => {
  if (!canWriteInvoices(actor)) {
    throw new AppError('Only authorized staff can issue invoices.', 403);
  }

  const id = assertObjectId(invoiceId, 'invoice');
  const invPreview = await Invoice.findById(id).select('bookingId').lean();
  if (!invPreview) throw new AppError('Invoice not found.', 404);

  const outcome = await withResourceLock([`booking:${invPreview.bookingId}`, `invoice:${id}`], async () =>
    runWithTransaction(async (session) => {
      const invoice = await Invoice.findById(id, null, sessionOpts(session));
      if (!invoice) throw new AppError('Invoice not found.', 404);
      assertActorHotelAccess(actor, invoice.hotelId);

      if (invoice.status === INVOICE_STATUS.VOID) {
        throw new AppError('Cannot issue a voided invoice.', 400);
      }
      if (invoice.status !== INVOICE_STATUS.DRAFT) {
        throw new AppError(`Invoice is already in "${invoice.status}" status.`, 400);
      }

      const before = presentInvoice(invoice);
      invoice.status = INVOICE_STATUS.ISSUED;
      invoice.issuedAt = new Date();
      recalculateInvoiceTotals(invoice, { syncIssuedStatus: true });
      await invoice.save(sessionOpts(session));

      const after = presentInvoice(invoice);
      return { invoice: after, before, after };
    })
  );

  const after = outcome.invoice;

  await notifyGuest({
    guestId: after.guestId,
    hotelId: after.hotelId,
    type: NOTIFICATION_TYPE.INVOICE,
    title: `Invoice Issued — ${after.invoiceNumber}`,
    message: `Invoice ${after.invoiceNumber} for ${after.currency} ${after.totalAmount.toFixed(2)} (balance due: ${after.currency} ${after.balanceDue.toFixed(2)}) has been issued.`,
    link: `/guest/invoices/${after.id}`,
    metadata: { invoiceId: after.id, invoiceNumber: after.invoiceNumber, bookingId: after.bookingId },
    createdBy: actor.id,
  });

  return outcome;
};

const voidInvoice = async (invoiceId, reason, actor) => {
  if (!canAdminInvoices(actor)) {
    throw new AppError('Only a Hotel Admin or Super Admin can void invoices.', 403);
  }

  const id = assertObjectId(invoiceId, 'invoice');
  const invPreview = await Invoice.findById(id).select('bookingId').lean();
  if (!invPreview) throw new AppError('Invoice not found.', 404);

  const outcome = await withResourceLock([`booking:${invPreview.bookingId}`, `invoice:${id}`], async () =>
    runWithTransaction(async (session) => {
      const invoice = await Invoice.findById(id, null, sessionOpts(session));
      if (!invoice) throw new AppError('Invoice not found.', 404);
      assertActorHotelAccess(actor, invoice.hotelId);

      if (invoice.status === INVOICE_STATUS.VOID) {
        throw new AppError('Invoice is already voided.', 400);
      }

      if (roundCurrency(invoice.amountPaid) > 0) {
        throw new AppError(
          'Cannot void an invoice with recorded net payments. Process refunds first.',
          409
        );
      }

      const before = presentInvoice(invoice);
      invoice.status = INVOICE_STATUS.VOID;
      invoice.voidReason = reason || 'Voided by authorized staff.';
      invoice.voidedAt = new Date();
      invoice.voidedBy = actor.id;
      await invoice.save(sessionOpts(session));

      const after = presentInvoice(invoice);
      return { invoice: after, before, after };
    })
  );

  await notifyGuest({
    guestId: outcome.invoice.guestId,
    hotelId: outcome.invoice.hotelId,
    type: NOTIFICATION_TYPE.INVOICE,
    title: `Invoice Voided — ${outcome.invoice.invoiceNumber}`,
    message: `Invoice ${outcome.invoice.invoiceNumber} has been voided.`,
    link: `/guest/invoices`,
    metadata: { invoiceId: outcome.invoice.id, invoiceNumber: outcome.invoice.invoiceNumber },
    createdBy: actor.id,
  });

  return outcome;
};

const getPrintableInvoice = async (invoiceId, actor) => {
  const id = assertObjectId(invoiceId, 'invoice');
  const invoice = await Invoice.findById(id);
  if (!invoice) throw new AppError('Invoice not found.', 404);

  assertActorInvoiceAccess(actor, invoice);

  const payments = await Payment.find({
    bookingId: invoice.bookingId,
    $or: [{ invoiceId: invoice._id }, { invoiceId: null }],
  })
    .sort({ paidAt: 1, createdAt: 1 })
    .lean();

  const presented = presentInvoice(invoice);

  return {
    printable: true,
    generatedAt: new Date().toISOString(),
    invoice: presented,
    hotel: presented.hotelSnapshot,
    guest: presented.guestSnapshot,
    booking: presented.bookingSnapshot,
    lineItems: presented.lineItems,
    payments: payments.map((p) => ({
      id: String(p._id),
      referenceNumber: p.referenceNumber,
      amount: roundCurrency(p.amount),
      refundedAmount: roundCurrency(p.refundedAmount || 0),
      currency: p.currency,
      method: p.method,
      status: p.status,
      paidAt: p.paidAt,
    })),
    summary: {
      currency: presented.currency,
      subtotal: presented.subtotal,
      serviceChargeAmount: presented.serviceChargeAmount,
      resortFeeAmount: presented.resortFeeAmount,
      cityTaxAmount: presented.cityTaxAmount,
      feesTotal: presented.feesTotal,
      taxRate: presented.taxRate,
      taxAmount: presented.taxAmount,
      discountAmount: presented.discountAmount,
      totalAmount: presented.totalAmount,
      amountPaid: presented.amountPaid,
      balanceDue: presented.balanceDue,
      refundableCredit: presented.refundableCredit,
      paymentStatus: presented.paymentStatus,
      status: presented.status,
      isCancellationInvoice: presented.isCancellationInvoice,
    },
  };
};

module.exports = {
  presentInvoice,
  recalculateInvoiceTotals,
  assertActorInvoiceAccess,
  generateInvoice,
  ensureBookingInvoice,
  createCancellationInvoiceCore,
  listInvoices,
  getInvoiceById,
  getInvoiceByBooking,
  getInvoicesByGuest,
  addServiceCharge,
  applyDiscount,
  issueInvoice,
  voidInvoice,
  getPrintableInvoice,
};
