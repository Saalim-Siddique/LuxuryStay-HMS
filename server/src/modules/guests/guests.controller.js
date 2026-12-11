'use strict';

const guestsService = require('./guests.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const getMe = async (req, res, next) => {
  try {
    const guest = await guestsService.getGuestById(req.guestId);
    return success(res, { user: guestsService.presentGuestDetail(guest, { includePII: true }) }, 'Profile retrieved.');
  } catch (error) {
    return next(error);
  }
};

const updateMe = async (req, res, next) => {
  try {
    const profile = await guestsService.updateGuestProfile(req.guestId, req.body);
    res.locals.auditTargetId = profile.id;
    res.locals.auditChanges = { after: profile };
    return success(res, { user: profile }, 'Profile updated.');
  } catch (error) {
    return next(error);
  }
};

const getMyBookings = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestBookingHistory({ guestId: req.guestId, query: req.query });
    return paginated(res, { bookings: result.items }, result.page, result.limit, result.totalCount, 'Booking history retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getMyPayments = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestPaymentHistory({ guestId: req.guestId, query: req.query });
    return paginated(res, { payments: result.items }, result.page, result.limit, result.totalCount, 'Payment history retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getMyInvoices = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestInvoiceHistory({ guestId: req.guestId, query: req.query });
    return paginated(res, { invoices: result.items }, result.page, result.limit, result.totalCount, 'Invoice history retrieved.');
  } catch (error) {
    return next(error);
  }
};

const create = async (req, res, next) => {
  try {
    const guest = await guestsService.createGuestByStaff(req.body, req.user, req.verifiedHotelId);
    res.locals.auditTargetId = guest.id;
    res.locals.auditHotelId = guest.hotelId || req.verifiedHotelId || null;
    res.locals.auditChanges = { after: guest };
    return created(res, { guest }, 'Guest record created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await guestsService.listGuests(req.query, req.user);
    return paginated(res, { guests: result.guests }, result.page, result.limit, result.totalCount, 'Guests retrieved.');
  } catch (error) {
    return next(error);
  }
};

const searchGlobal = async (req, res, next) => {
  try {
    const result = await guestsService.searchGuestsGlobal(req.query, req.user);
    return paginated(res, { guests: result.guests }, result.page, result.limit, result.totalCount, 'Global guest search results retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const guest = await guestsService.getGuestDetailForStaff(req.params.id, req.user);
    return success(res, { guest }, 'Guest record retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await guestsService.updateGuestByStaff(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.guest.id;
    res.locals.auditHotelId = result.guest.hotelId || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { guest: result.guest }, 'Guest record updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const getBookings = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestBookingHistory({
      guestId: req.params.id,
      actor: req.user,
      query: req.query,
    });
    return paginated(res, { bookings: result.items }, result.page, result.limit, result.totalCount, 'Guest booking history retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getPayments = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestPaymentHistory({
      guestId: req.params.id,
      actor: req.user,
      query: req.query,
    });
    return paginated(res, { payments: result.items }, result.page, result.limit, result.totalCount, 'Guest payment history retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getInvoices = async (req, res, next) => {
  try {
    const result = await guestsService.getGuestInvoiceHistory({
      guestId: req.params.id,
      actor: req.user,
      query: req.query,
    });
    return paginated(res, { invoices: result.items }, result.page, result.limit, result.totalCount, 'Guest invoice history retrieved.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getMe,
  updateMe,
  getMyBookings,
  getMyPayments,
  getMyInvoices,
  create,
  list,
  searchGlobal,
  getOne,
  update,
  getBookings,
  getPayments,
  getInvoices,
};
