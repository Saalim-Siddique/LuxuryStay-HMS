'use strict';

const invoicesService = require('./invoices.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const generate = async (req, res, next) => {
  try {
    const invoice = await invoicesService.generateInvoice(req.body, req.user);
    res.locals.auditTargetId = invoice.id;
    res.locals.auditHotelId = invoice.hotelId;
    res.locals.auditChanges = { after: invoice };
    return created(res, { invoice }, 'Invoice generated successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await invoicesService.listInvoices(req.query, req.user);
    return paginated(
      res,
      { invoices: result.invoices },
      result.page,
      result.limit,
      result.totalCount,
      'Invoices retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const invoice = await invoicesService.getInvoiceById(req.params.id, req.user);
    return success(res, { invoice }, 'Invoice retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getPrintable = async (req, res, next) => {
  try {
    const printableInvoice = await invoicesService.getPrintableInvoice(req.params.id, req.user);
    return success(res, printableInvoice, 'Printable invoice data retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getByBooking = async (req, res, next) => {
  try {
    const invoice = await invoicesService.getInvoiceByBooking(req.params.bookingId, req.user);
    return success(res, { invoice }, 'Booking invoice retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getByGuest = async (req, res, next) => {
  try {
    const result = await invoicesService.getInvoicesByGuest(
      req.params.guestId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { invoices: result.invoices },
      result.page,
      result.limit,
      result.totalCount,
      'Guest invoices retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const addServiceCharge = ({ byBooking = false } = {}) => async (req, res, next) => {
  try {
    const result = await invoicesService.addServiceCharge(req.params.id, req.body, req.user, {
      byBooking,
    });
    res.locals.auditTargetId = result.invoice.id;
    res.locals.auditHotelId = result.invoice.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { invoice: result.invoice }, 'Service charge added successfully.');
  } catch (error) {
    return next(error);
  }
};

const applyDiscount = async (req, res, next) => {
  try {
    const result = await invoicesService.applyDiscount(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.invoice.id;
    res.locals.auditHotelId = result.invoice.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { invoice: result.invoice }, 'Discount applied successfully.');
  } catch (error) {
    return next(error);
  }
};

const issue = async (req, res, next) => {
  try {
    const result = await invoicesService.issueInvoice(req.params.id, req.user);
    res.locals.auditTargetId = result.invoice.id;
    res.locals.auditHotelId = result.invoice.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { invoice: result.invoice }, 'Invoice issued successfully.');
  } catch (error) {
    return next(error);
  }
};

const voidInvoice = async (req, res, next) => {
  try {
    const result = await invoicesService.voidInvoice(req.params.id, req.body.reason, req.user);
    res.locals.auditTargetId = result.invoice.id;
    res.locals.auditHotelId = result.invoice.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { invoice: result.invoice }, 'Invoice voided successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  generate,
  list,
  getOne,
  getPrintable,
  getByBooking,
  getByGuest,
  addServiceCharge,
  applyDiscount,
  issue,
  voidInvoice,
};
