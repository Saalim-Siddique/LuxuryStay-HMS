'use strict';

const Payment = require('./payments.model');
const Booking = require('../bookings/bookings.model');
const Invoice = require('../invoices/invoices.model');
const Guest = require('../guests/guests.model');
const Hotel = require('../hotels/hotels.model');
const { recalculateInvoiceTotals } = require('../invoices/invoices.service');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSIONS,
  BOOKING_STATUS,
  INVOICE_STATUS,
  PAYMENT_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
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
} = require('../../utils/transaction');

const PAYMENT_ALLOWED_SORT_FIELDS = [
  'amount',
  'method',
  'status',
  'paidAt',
  'referenceNumber',
  'createdAt',
];

const canReadPayments = (actor) =>
  actor && (actor.role === ROLES.GUEST || hasPermission(actor, PERMISSIONS.PAYMENT_READ));
const canWritePayments = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.PAYMENT_WRITE);
const canRefundPayments = (actor) =>
  actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.PAYMENT_REFUND);

const presentPayment = (payment) => {
  const obj = typeof payment.toJSON === 'function' ? payment.toJSON() : { ...payment };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const guestRef =
    obj.guestId && typeof obj.guestId === 'object' && obj.guestId.email ? obj.guestId : null;
  const bookingRef =
    obj.bookingId && typeof obj.bookingId === 'object' && obj.bookingId.bookingNumber
      ? obj.bookingId
      : null;
  const invoiceRef =
    obj.invoiceId && typeof obj.invoiceId === 'object' && obj.invoiceId.invoiceNumber
      ? obj.invoiceId
      : null;
  const staffRef =
    obj.processedBy && typeof obj.processedBy === 'object' && obj.processedBy.fullName
      ? obj.processedBy
      : null;

  const amount = roundCurrency(obj.amount ?? 0);
  const refundedAmount = roundCurrency(obj.refundedAmount ?? 0);
  const hotelMeta = hotelRef
    ? {
        id: String(hotelRef._id || hotelRef.id),
        name: hotelRef.name,
        slug: hotelRef.slug || null,
        address: hotelRef.address || {},
        phone: hotelRef.phone || null,
        email: hotelRef.email || null,
        currency: hotelRef.currency || obj.currency || 'PKR',
      }
    : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelMeta ? { hotel: hotelMeta, hotelSnapshot: hotelMeta } : {}),
    bookingId: bookingRef ? String(bookingRef._id || bookingRef.id) : String(obj.bookingId),
    ...(bookingRef
      ? {
          booking: {
            id: String(bookingRef._id || bookingRef.id),
            bookingNumber: bookingRef.bookingNumber,
            status: bookingRef.status,
            checkInDate: bookingRef.checkInDate || null,
            checkOutDate: bookingRef.checkOutDate || null,
            totalAmount: bookingRef.totalAmount ?? null,
            balanceDue: bookingRef.balanceDue ?? null,
          },
        }
      : {}),
    invoiceId: invoiceRef
      ? String(invoiceRef._id || invoiceRef.id)
      : obj.invoiceId
      ? String(obj.invoiceId)
      : null,
    ...(invoiceRef
      ? {
          invoice: {
            id: String(invoiceRef._id || invoiceRef.id),
            invoiceNumber: invoiceRef.invoiceNumber,
            status: invoiceRef.status,
            totalAmount: invoiceRef.totalAmount ?? null,
            balanceDue: invoiceRef.balanceDue ?? null,
          },
        }
      : {}),
    guestId: guestRef ? String(guestRef._id || guestRef.id) : String(obj.guestId),
    ...(guestRef
      ? {
          guest: {
            id: String(guestRef._id || guestRef.id),
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
            phone: guestRef.phone || null,
          },
          guestSnapshot: {
            fullName: `${guestRef.firstName || ''} ${guestRef.lastName || ''}`.trim(),
            email: guestRef.email,
            phone: guestRef.phone || null,
          },
        }
      : {}),
    amount,
    refundedAmount,
    netAmount: roundCurrency(Math.max(0, amount - refundedAmount)),
    currency: obj.currency || 'USD',
    method: obj.method,
    status: obj.status,
    transactionId: obj.transactionId || null,
    referenceNumber: obj.referenceNumber,
    idempotencyKey: obj.idempotencyKey || null,
    notes: obj.notes ?? null,
    paidAt: obj.paidAt || null,
    processedBy: staffRef
      ? String(staffRef._id || staffRef.id)
      : obj.processedBy
      ? String(obj.processedBy)
      : null,
    ...(staffRef ? { processedByName: staffRef.fullName } : {}),
    refundReason: obj.refundReason ?? null,
    refundedAt: obj.refundedAt ?? null,
    refundedBy: obj.refundedBy ? String(obj.refundedBy) : null,
    refundHistory: (obj.refundHistory || []).map((r) => ({
      id: r._id ? String(r._id) : undefined,
      amount: roundCurrency(r.amount),
      reason: r.reason,
      referenceNumber: r.referenceNumber,
      refundedAt: r.refundedAt,
      refundedBy: String(r.refundedBy),
    })),
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const POPULATE_PAYMENT = [
  { path: 'hotelId', select: 'name slug address phone email currency' },
  { path: 'guestId', select: 'firstName lastName email phone' },
  { path: 'bookingId', select: 'bookingNumber status checkInDate checkOutDate totalAmount balanceDue' },
  { path: 'invoiceId', select: 'invoiceNumber status totalAmount balanceDue' },
  { path: 'processedBy', select: 'fullName email' },
];

const assertActorPaymentAccess = (actor, payment) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (actor.role === ROLES.GUEST) {
    const actorGuestId = String(actor.guestId || actor.id);
    const paymentGuestId = String(payment.guestId?._id || payment.guestId);
    if (actorGuestId !== paymentGuestId) {
      throw new AppError('Access denied. You can only access your own payment history.', 403);
    }
    return;
  }
  if (!canReadPayments(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  assertActorHotelAccess(actor, payment.hotelId?._id || payment.hotelId);
};

const buildPaymentHotelFilter = (actor, requestedHotelId = null) => {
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

const generatePaymentReference = async (hotelId, prefix = 'PAY', session = null) => {
  const compactDate = formatDateCompact(new Date());
  const seq = await nextSequence(`${prefix.toLowerCase()}:${compactDate}`, session);
  return `${prefix}-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const recordPaymentCore = async ({ payload, actor, idempotencyKey = null, session = null }) => {
  const amount = roundCurrency(payload.amount);
  if (amount <= 0) {
    throw new AppError('Payment amount must be greater than zero.', 422, [
      { field: 'amount', message: 'Amount must be greater than 0.' },
    ]);
  }

  let invoice = null;
  let bookingId = payload.bookingId ? assertObjectId(payload.bookingId, 'booking') : null;

  if (payload.invoiceId) {
    const invoiceId = assertObjectId(payload.invoiceId, 'invoice');
    invoice = await Invoice.findById(invoiceId, null, sessionOpts(session));
    if (!invoice) throw new AppError('Invoice not found.', 404);
    if (invoice.status === INVOICE_STATUS.VOID) {
      throw new AppError('Cannot record a payment against a voided invoice.', 400);
    }
    if (bookingId && String(invoice.bookingId) !== bookingId) {
      throw new AppError('The specified invoice belongs to a different booking.', 400);
    }
    bookingId = String(invoice.bookingId);
  }

  if (!bookingId) {
    throw new AppError('bookingId or invoiceId is required to record a payment.', 422);
  }

  const booking = await Booking.findById(bookingId, null, sessionOpts(session));
  if (!booking) throw new AppError('Reservation not found.', 404);

  assertActorHotelAccess(actor, booking.hotelId);

  if (payload.guestId && String(payload.guestId) !== String(booking.guestId)) {
    throw new AppError('Payment guest does not match the reservation guest.', 400);
  }

  if (!invoice) {
    invoice = await Invoice.findOne(
      { bookingId: booking._id, status: { $ne: INVOICE_STATUS.VOID } },
      null,
      sessionOpts(session)
    );
  }

  const isPayableCancellationInvoice = Boolean(
    booking.status === BOOKING_STATUS.CANCELLED &&
      invoice &&
      invoice.isCancellationInvoice &&
      roundCurrency(invoice.balanceDue) > 0
  );

  if (
    [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(booking.status) &&
    !isPayableCancellationInvoice
  ) {
    throw new AppError(
      `Cannot record payment for a reservation in "${booking.status}" status.`,
      400
    );
  }

  const effectiveIdempotencyKey = idempotencyKey || payload.idempotencyKey || null;
  if (effectiveIdempotencyKey) {
    const existingByKey = await Payment.findOne(
      { bookingId: booking._id, idempotencyKey: String(effectiveIdempotencyKey).trim() },
      '_id referenceNumber',
      sessionOpts(session)
    ).lean();
    if (existingByKey) {
      throw new AppError(
        `Duplicate payment prevented (reference ${existingByKey.referenceNumber}).`,
        409
      );
    }
  }

  if (payload.transactionId) {
    const existingTxn = await Payment.findOne(
      { transactionId: String(payload.transactionId).trim() },
      '_id referenceNumber',
      sessionOpts(session)
    ).lean();
    if (existingTxn) {
      throw new AppError('A payment with this transactionId has already been recorded.', 409);
    }
  }

  if (payload.referenceNumber) {
    const refNormalized = String(payload.referenceNumber).trim().toUpperCase();
    const existingRef = await Payment.findOne(
      { referenceNumber: refNormalized },
      '_id',
      sessionOpts(session)
    ).lean();
    if (existingRef) {
      throw new AppError('A payment with this referenceNumber already exists.', 409);
    }
  }

  const authoritativeBalanceDue = invoice
    ? roundCurrency(invoice.balanceDue)
    : roundCurrency(booking.balanceDue);

  if (authoritativeBalanceDue <= 0) {
    throw new AppError('There is no outstanding balance remaining to pay.', 400);
  }

  if (amount > authoritativeBalanceDue + 0.001) {
    throw new AppError(
      `Payment amount (${amount.toFixed(2)}) exceeds the outstanding balance (${authoritativeBalanceDue.toFixed(2)}).`,
      400,
      [{ field: 'amount', message: 'Payment cannot exceed the outstanding balance.' }]
    );
  }

  const hotel = await Hotel.findById(booking.hotelId, 'currency', sessionOpts(session)).lean();
  const currency = booking.currency || hotel?.currency || 'USD';
  const referenceNumber = payload.referenceNumber
    ? String(payload.referenceNumber).trim().toUpperCase()
    : await generatePaymentReference(booking.hotelId, 'PAY', session);

  // Atomically update invoice/booking balances with conditional balance check.
  if (invoice) {
    const updatedInvoice = await Invoice.findOneAndUpdate(
      {
        _id: invoice._id,
        status: { $ne: INVOICE_STATUS.VOID },
        balanceDue: { $gte: roundCurrency(amount - 0.01) },
      },
      {
        $set: {
          amountPaid: roundCurrency(invoice.amountPaid + amount),
          balanceDue: roundCurrency(Math.max(0, invoice.totalAmount - (invoice.amountPaid + amount))),
        },
      },
      { returnDocument: 'after', ...sessionOpts(session) }
    );

    if (!updatedInvoice) {
      throw new AppError(
        'Invoice balance changed concurrently and can no longer accommodate this payment.',
        409
      );
    }

    recalculateInvoiceTotals(updatedInvoice, { syncIssuedStatus: true });
    await updatedInvoice.save(sessionOpts(session));

    booking.amountPaid = updatedInvoice.amountPaid;
    booking.depositAmount = updatedInvoice.amountPaid;
    booking.balanceDue = updatedInvoice.balanceDue;
    booking.refundableCredit = updatedInvoice.refundableCredit ?? 0;
    await booking.save(sessionOpts(session));
  } else {
    const updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        status: { $nin: [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW] },
        balanceDue: { $gte: roundCurrency(amount - 0.01) },
      },
      {
        $set: {
          amountPaid: roundCurrency((booking.amountPaid || 0) + amount),
          depositAmount: roundCurrency((booking.amountPaid || 0) + amount),
          balanceDue: roundCurrency(
            Math.max(0, booking.totalAmount - ((booking.amountPaid || 0) + amount))
          ),
        },
      },
      { returnDocument: 'after', ...sessionOpts(session) }
    );

    if (!updatedBooking) {
      throw new AppError(
        'Booking balance changed concurrently and can no longer accommodate this payment.',
        409
      );
    }
  }

  let createdPayment;
  try {
    const [doc] = await Payment.create(
      [
        {
          hotelId: booking.hotelId,
          bookingId: booking._id,
          invoiceId: invoice ? invoice._id : null,
          guestId: booking.guestId,
          amount,
          currency,
          method: payload.method,
          status: PAYMENT_STATUS.COMPLETED,
          ...(payload.transactionId ? { transactionId: String(payload.transactionId).trim() } : {}),
          referenceNumber,
          ...(effectiveIdempotencyKey
            ? { idempotencyKey: String(effectiveIdempotencyKey).trim() }
            : {}),
          notes: payload.notes ?? null,
          paidAt: new Date(),
          processedBy: actor.id,
        },
      ],
      sessionOpts(session)
    );
    createdPayment = doc;
  } catch (error) {
    // Compensating revert if standalone mode (no transaction) and Payment.create failed (e.g. E11000).
    if (!session) {
      if (invoice) {
        await Invoice.findByIdAndUpdate(invoice._id, {
          $set: {
            amountPaid: invoice.amountPaid,
            balanceDue: invoice.balanceDue,
            status: invoice.status,
          },
        }).catch(() => {});
      }
      await Booking.findByIdAndUpdate(booking._id, {
        $set: {
          amountPaid: booking.amountPaid,
          depositAmount: booking.depositAmount,
          balanceDue: booking.balanceDue,
        },
      }).catch(() => {});
    }
    throw error;
  }

  await createdPayment.populate(POPULATE_PAYMENT);
  return presentPayment(createdPayment);
};

const recordPayment = async (payload, actor, { idempotencyKey = null } = {}) => {
  if (!canWritePayments(actor)) {
    throw new AppError('Only authorized staff can record payments.', 403);
  }

  let bookingId = payload.bookingId ? assertObjectId(payload.bookingId, 'booking') : null;
  if (!bookingId && payload.invoiceId) {
    const invoiceId = assertObjectId(payload.invoiceId, 'invoice');
    const inv = await Invoice.findById(invoiceId).select('bookingId').lean();
    if (!inv) throw new AppError('Invoice not found.', 404);
    bookingId = String(inv.bookingId);
  }
  if (!bookingId) {
    throw new AppError('bookingId or invoiceId is required to record a payment.', 422);
  }

  const payment = await withResourceLock(`booking:${bookingId}`, async () =>
    runWithTransaction((session) =>
      recordPaymentCore({ payload, actor, idempotencyKey, session })
    )
  );

  await notifyGuest({
    guestId: payment.guestId,
    hotelId: payment.hotelId,
    type: NOTIFICATION_TYPE.PAYMENT,
    title: `Payment Received — ${payment.referenceNumber}`,
    message: `Payment of ${payment.currency} ${payment.amount.toFixed(2)} via ${payment.method} has been recorded.`,
    link: payment.invoiceId ? `/guest/invoices/${payment.invoiceId}` : `/guest/payments`,
    metadata: {
      paymentId: payment.id,
      referenceNumber: payment.referenceNumber,
      bookingId: payment.bookingId,
      invoiceId: payment.invoiceId,
    },
    createdBy: actor.id,
  });

  return payment;
};

const processRefund = async (paymentId, payload, actor) => {
  if (!canRefundPayments(actor)) {
    throw new AppError('Only a Hotel Admin or Super Admin can process refunds.', 403);
  }

  const id = assertObjectId(paymentId, 'payment');
  const existing = await Payment.findById(id);
  if (!existing) throw new AppError('Payment record not found.', 404);

  assertActorHotelAccess(actor, existing.hotelId);

  const outcome = await withResourceLock(`booking:${existing.bookingId}`, async () =>
    runWithTransaction(async (session) => {
      const payment = await Payment.findById(id, null, sessionOpts(session));
      if (!payment) throw new AppError('Payment record not found.', 404);

      if (![PAYMENT_STATUS.COMPLETED, PAYMENT_STATUS.PARTIALLY_REFUNDED].includes(payment.status)) {
        throw new AppError(
          `Cannot refund a payment in "${payment.status}" status.`,
          400
        );
      }

      const alreadyRefunded = roundCurrency(payment.refundedAmount || 0);
      const refundableRemaining = roundCurrency(payment.amount - alreadyRefunded);
      if (refundableRemaining <= 0) {
        throw new AppError('This payment has already been fully refunded.', 409);
      }

      const refundAmount =
        payload.amount !== undefined ? roundCurrency(payload.amount) : refundableRemaining;
      if (refundAmount <= 0) {
        throw new AppError('Refund amount must be greater than zero.', 422);
      }
      if (refundAmount > refundableRemaining + 0.001) {
        throw new AppError(
          `Refund amount (${refundAmount.toFixed(2)}) exceeds remaining refundable amount (${refundableRemaining.toFixed(2)}).`,
          400
        );
      }

      const before = presentPayment(payment);
      const refundRef = await generatePaymentReference(payment.hotelId, 'REF', session);
      const newRefundedTotal = roundCurrency(alreadyRefunded + refundAmount);

      payment.refundedAmount = newRefundedTotal;
      payment.refundReason = payload.reason;
      payment.refundedAt = new Date();
      payment.refundedBy = actor.id;
      payment.status =
        newRefundedTotal >= payment.amount - 0.001
          ? PAYMENT_STATUS.REFUNDED
          : PAYMENT_STATUS.PARTIALLY_REFUNDED;

      payment.refundHistory.push({
        amount: refundAmount,
        reason: payload.reason,
        referenceNumber: refundRef,
        refundedAt: payment.refundedAt,
        refundedBy: actor.id,
      });

      await payment.save(sessionOpts(session));

      const invoice = payment.invoiceId
        ? await Invoice.findById(payment.invoiceId, null, sessionOpts(session))
        : await Invoice.findOne(
            { bookingId: payment.bookingId, status: { $ne: INVOICE_STATUS.VOID } },
            null,
            sessionOpts(session)
          );

      const booking = await Booking.findById(payment.bookingId, null, sessionOpts(session));

      if (invoice && invoice.status !== INVOICE_STATUS.VOID) {
        invoice.amountPaid = roundCurrency(Math.max(0, (invoice.amountPaid || 0) - refundAmount));
        recalculateInvoiceTotals(invoice, { syncIssuedStatus: true });
        await invoice.save(sessionOpts(session));

        if (booking) {
          booking.amountPaid = invoice.amountPaid;
          booking.depositAmount = invoice.amountPaid;
          booking.balanceDue =
            booking.status === BOOKING_STATUS.CANCELLED && !invoice.isCancellationInvoice
              ? 0
              : invoice.balanceDue;
          booking.refundableCredit = invoice.refundableCredit ?? 0;
          await booking.save(sessionOpts(session));
        }
      } else if (booking) {
        booking.amountPaid = roundCurrency(Math.max(0, (booking.amountPaid || 0) - refundAmount));
        booking.depositAmount = booking.amountPaid;
        booking.balanceDue =
          booking.status === BOOKING_STATUS.CANCELLED && !(booking.cancellationFeeAmount > 0)
            ? 0
            : roundCurrency(
                Math.max(
                  0,
                  (booking.status === BOOKING_STATUS.CANCELLED
                    ? booking.cancellationFeeAmount
                    : booking.totalAmount) - booking.amountPaid
                )
              );
        booking.refundableCredit =
          booking.status === BOOKING_STATUS.CANCELLED && booking.cancellationFeeAmount > 0
            ? roundCurrency(Math.max(0, booking.amountPaid - booking.cancellationFeeAmount))
            : roundCurrency(Math.max(0, booking.amountPaid - booking.totalAmount));
        await booking.save(sessionOpts(session));
      }

      await payment.populate(POPULATE_PAYMENT);
      const after = presentPayment(payment);
      return { payment: after, before, after };
    })
  );

  await notifyGuest({
    guestId: outcome.payment.guestId,
    hotelId: outcome.payment.hotelId,
    type: NOTIFICATION_TYPE.PAYMENT,
    title: `Refund Processed — ${outcome.payment.referenceNumber}`,
    message: `A refund for payment ${outcome.payment.referenceNumber} (refunded total: ${outcome.payment.currency} ${outcome.payment.refundedAmount.toFixed(2)}) has been processed.`,
    link: outcome.payment.invoiceId
      ? `/guest/invoices/${outcome.payment.invoiceId}`
      : `/guest/payments`,
    metadata: {
      paymentId: outcome.payment.id,
      referenceNumber: outcome.payment.referenceNumber,
      bookingId: outcome.payment.bookingId,
    },
    createdBy: actor.id,
  });

  return outcome;
};

const listPayments = async (query, actor) => {
  if (!canReadPayments(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, PAYMENT_ALLOWED_SORT_FIELDS, '-paidAt');

  const conditions = [];
  if (actor.role === ROLES.GUEST) {
    conditions.push({ guestId: actor.guestId || actor.id });
    if (query.hotelId) conditions.push({ hotelId: query.hotelId });
  } else {
    conditions.push(buildPaymentHotelFilter(actor, query.hotelId || null));
    if (query.guestId) conditions.push({ guestId: query.guestId });
  }

  if (query.bookingId) conditions.push({ bookingId: query.bookingId });
  if (query.invoiceId) conditions.push({ invoiceId: query.invoiceId });
  if (query.method) conditions.push({ method: query.method });
  if (query.status) conditions.push({ status: query.status });

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ paidAt: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [{ referenceNumber: term }, { transactionId: term }, { notes: term }],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [payments, totalCount] = await Promise.all([
    Payment.find(filter)
      .populate(POPULATE_PAYMENT)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  return {
    payments: payments.map(presentPayment),
    page,
    limit,
    totalCount,
  };
};

const getPaymentById = async (paymentId, actor) => {
  const id = assertObjectId(paymentId, 'payment');
  const payment = await Payment.findById(id).populate(POPULATE_PAYMENT);
  if (!payment) throw new AppError('Payment record not found.', 404);

  assertActorPaymentAccess(actor, payment);
  return presentPayment(payment);
};

const getPrintablePayment = async (paymentId, actor) => {
  const presented = await getPaymentById(paymentId, actor);
  return {
    printable: true,
    generatedAt: new Date().toISOString(),
    payment: presented,
    hotel: presented.hotelSnapshot || presented.hotel || null,
    guest: presented.guestSnapshot || presented.guest || null,
    booking: presented.booking || null,
    invoice: presented.invoice || null,
  };
};

const getPaymentsByBooking = async (bookingId, query, actor) => {
  const id = assertObjectId(bookingId, 'booking');
  if (!canReadPayments(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  const booking = await Booking.findById(id).select('hotelId guestId').lean();
  if (!booking) throw new AppError('Reservation not found.', 404);

  if (actor.role === ROLES.GUEST) {
    if (String(booking.guestId) !== String(actor.guestId || actor.id)) {
      throw new AppError('Access denied. You can only view your own payment history.', 403);
    }
  } else {
    assertActorHotelAccess(actor, booking.hotelId);
  }

  return listPayments({ ...query, bookingId: id }, actor);
};

const getPaymentsByInvoice = async (invoiceId, query, actor) => {
  const id = assertObjectId(invoiceId, 'invoice');
  if (!canReadPayments(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  const invoice = await Invoice.findById(id).select('hotelId guestId bookingId').lean();
  if (!invoice) throw new AppError('Invoice not found.', 404);

  if (actor.role === ROLES.GUEST) {
    if (String(invoice.guestId) !== String(actor.guestId || actor.id)) {
      throw new AppError('Access denied. You can only view your own payment history.', 403);
    }
  } else {
    assertActorHotelAccess(actor, invoice.hotelId);
  }

  return listPayments({ ...query, invoiceId: id }, actor);
};

const getPaymentsByGuest = async (guestId, query, actor) => {
  const targetGuestId = assertObjectId(guestId, 'guest');
  if (!canReadPayments(actor)) {
    throw new AppError('Access denied. Insufficient permissions to access financial records.', 403);
  }
  if (actor.role === ROLES.GUEST && String(actor.guestId || actor.id) !== targetGuestId) {
    throw new AppError('Access denied. You can only view your own payment history.', 403);
  }

  const guest = await Guest.findById(targetGuestId).select('_id').lean();
  if (!guest) throw new AppError('Guest profile not found.', 404);

  return listPayments({ ...query, guestId: targetGuestId }, actor);
};

module.exports = {
  presentPayment,
  recordPaymentCore,
  recordPayment,
  processRefund,
  listPayments,
  getPaymentById,
  getPrintablePayment,
  getPaymentsByBooking,
  getPaymentsByInvoice,
  getPaymentsByGuest,
};
