'use strict';

const bookingsService = require('./bookings.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const booking = await bookingsService.createBooking(req.body, req.user, req.verifiedHotelId);
    res.locals.auditTargetId = booking.id;
    res.locals.auditHotelId = booking.hotelId;
    res.locals.auditChanges = { after: booking };
    return created(res, { booking }, 'Reservation created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await bookingsService.listBookings(req.query, req.user);
    return paginated(
      res,
      { bookings: result.bookings },
      result.page,
      result.limit,
      result.totalCount,
      'Reservations retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const checkAvailability = async (req, res, next) => {
  try {
    const result = await bookingsService.checkRoomAvailability(req.query);
    return paginated(
      res,
      { rooms: result.rooms },
      result.page,
      result.limit,
      result.totalCount,
      'Room availability retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const booking = await bookingsService.getBookingById(req.params.id, req.user);
    return success(res, { booking }, 'Reservation retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await bookingsService.updateBooking(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { booking: result.booking }, 'Reservation updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const confirm = async (req, res, next) => {
  try {
    const result = await bookingsService.confirmBooking(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { booking: result.booking }, 'Reservation confirmed successfully.');
  } catch (error) {
    return next(error);
  }
};

const assignRoom = async (req, res, next) => {
  try {
    const result = await bookingsService.assignRoom(req.params.id, req.body.roomId, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { booking: result.booking }, 'Room assigned to reservation successfully.');
  } catch (error) {
    return next(error);
  }
};

const cancel = async (req, res, next) => {
  try {
    const reason = req.body.reason || req.body.cancellationReason || null;
    const result = await bookingsService.cancelBooking(req.params.id, reason, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { booking: result.booking }, 'Reservation cancelled successfully.');
  } catch (error) {
    return next(error);
  }
};

const reprice = async (req, res, next) => {
  try {
    const result = await bookingsService.repriceBooking(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = {
      before: result.before,
      after: result.after,
      reason: req.body.reason,
    };
    return success(res, { booking: result.booking }, 'Reservation repriced successfully.');
  } catch (error) {
    return next(error);
  }
};

const markNoShow = async (req, res, next) => {
  try {
    const result = await bookingsService.markNoShow(req.params.id, req.user);
    res.locals.auditTargetId = result.booking.id;
    res.locals.auditHotelId = result.booking.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { booking: result.booking }, 'Reservation marked as no-show.');
  } catch (error) {
    return next(error);
  }
};

const getByGuest = async (req, res, next) => {
  try {
    const result = await bookingsService.getBookingsByGuest(req.params.guestId, req.query, req.user);
    return paginated(
      res,
      { bookings: result.bookings },
      result.page,
      result.limit,
      result.totalCount,
      'Guest booking history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  checkAvailability,
  getOne,
  update,
  confirm,
  assignRoom,
  reprice,
  cancel,
  markNoShow,
  getByGuest,
};
