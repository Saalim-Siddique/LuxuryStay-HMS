'use strict';

const checkInsService = require('./checkIns.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const checkIn = async (req, res, next) => {
  try {
    const result = await checkInsService.performCheckIn(req.body, req.user);
    res.locals.auditTargetId = result.id;
    res.locals.auditHotelId = result.hotelId;
    res.locals.auditChanges = { after: result };
    return created(res, { checkIn: result }, 'Guest checked in successfully.');
  } catch (error) {
    return next(error);
  }
};

const walkInCheckIn = async (req, res, next) => {
  try {
    const result = await checkInsService.performWalkInCheckIn(
      req.body,
      req.user,
      req.verifiedHotelId
    );
    res.locals.auditTargetId = result.checkIn.id;
    res.locals.auditHotelId = result.checkIn.hotelId;
    res.locals.auditChanges = { after: result };
    return created(res, result, 'Walk-in guest checked in successfully.');
  } catch (error) {
    return next(error);
  }
};

const checkOut = ({ byBooking = false } = {}) => async (req, res, next) => {
  try {
    const result = await checkInsService.processCheckOut(req.params.id, req.body, req.user, {
      byBooking,
    });
    res.locals.auditTargetId = result.checkIn.id;
    res.locals.auditHotelId = result.checkIn.hotelId;
    res.locals.auditChanges = { after: result };
    return success(res, result, 'Guest checked out successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await checkInsService.listCheckIns(req.query, req.user);
    return paginated(
      res,
      { checkIns: result.checkIns },
      result.page,
      result.limit,
      result.totalCount,
      'Check-in history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const listCheckOuts = async (req, res, next) => {
  try {
    const result = await checkInsService.listCheckIns(
      { ...req.query, status: 'checkedOut' },
      req.user
    );
    return paginated(
      res,
      { checkOuts: result.checkIns },
      result.page,
      result.limit,
      result.totalCount,
      'Check-out history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const record = await checkInsService.getCheckInById(req.params.id, req.user);
    return success(res, { checkIn: record }, 'Check-in record retrieved.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  checkIn,
  walkInCheckIn,
  checkOut,
  list,
  listCheckOuts,
  getOne,
};
