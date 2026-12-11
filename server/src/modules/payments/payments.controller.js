'use strict';

const paymentsService = require('./payments.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const record = async (req, res, next) => {
  try {
    const idempotencyKey = req.get('idempotency-key') || req.body.idempotencyKey || null;
    const payment = await paymentsService.recordPayment(req.body, req.user, { idempotencyKey });
    res.locals.auditTargetId = payment.id;
    res.locals.auditHotelId = payment.hotelId;
    res.locals.auditChanges = { after: payment };
    return created(res, { payment }, 'Payment recorded successfully.');
  } catch (error) {
    return next(error);
  }
};

const refund = async (req, res, next) => {
  try {
    const result = await paymentsService.processRefund(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.payment.id;
    res.locals.auditHotelId = result.payment.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { payment: result.payment }, 'Refund processed successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await paymentsService.listPayments(req.query, req.user);
    return paginated(
      res,
      { payments: result.payments },
      result.page,
      result.limit,
      result.totalCount,
      'Payment history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const payment = await paymentsService.getPaymentById(req.params.id, req.user);
    return success(res, { payment }, 'Payment record retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getPrintable = async (req, res, next) => {
  try {
    const data = await paymentsService.getPrintablePayment(req.params.id, req.user);
    return success(res, data, 'Printable payment receipt retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getByBooking = async (req, res, next) => {
  try {
    const result = await paymentsService.getPaymentsByBooking(
      req.params.bookingId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { payments: result.payments },
      result.page,
      result.limit,
      result.totalCount,
      'Booking payments retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getByInvoice = async (req, res, next) => {
  try {
    const result = await paymentsService.getPaymentsByInvoice(
      req.params.invoiceId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { payments: result.payments },
      result.page,
      result.limit,
      result.totalCount,
      'Invoice payments retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getByGuest = async (req, res, next) => {
  try {
    const result = await paymentsService.getPaymentsByGuest(
      req.params.guestId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { payments: result.payments },
      result.page,
      result.limit,
      result.totalCount,
      'Guest payments retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  record,
  refund,
  list,
  getOne,
  getPrintable,
  getByBooking,
  getByInvoice,
  getByGuest,
};
