'use strict';

const maintenanceService = require('./maintenance.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const ticket = await maintenanceService.createRequest(req.body, req.user, req.verifiedHotelId);
    res.locals.auditTargetId = ticket.id;
    res.locals.auditHotelId = ticket.hotelId;
    res.locals.auditChanges = { after: ticket };
    return created(res, { ticket }, 'Maintenance request created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await maintenanceService.listRequests(req.query, req.user);
    return paginated(
      res,
      { tickets: result.tickets },
      result.page,
      result.limit,
      result.totalCount,
      'Maintenance requests retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const ticket = await maintenanceService.getRequestById(req.params.id, req.user);
    return success(res, { ticket }, 'Maintenance request retrieved.');
  } catch (error) {
    return next(error);
  }
};

const assign = async (req, res, next) => {
  try {
    const result = await maintenanceService.assignRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance staff assigned successfully.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await maintenanceService.updateRequestProgress(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance request updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const addNote = async (req, res, next) => {
  try {
    const result = await maintenanceService.addWorkNote(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance note added successfully.');
  } catch (error) {
    return next(error);
  }
};

const complete = async (req, res, next) => {
  try {
    const result = await maintenanceService.completeRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance request completed.');
  } catch (error) {
    return next(error);
  }
};

const verify = async (req, res, next) => {
  try {
    const result = await maintenanceService.verifyRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance verification recorded.');
  } catch (error) {
    return next(error);
  }
};

const cancel = async (req, res, next) => {
  try {
    const result = await maintenanceService.cancelRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.ticket.id;
    res.locals.auditHotelId = result.ticket.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { ticket: result.ticket }, 'Maintenance request cancelled.');
  } catch (error) {
    return next(error);
  }
};

const roomHistory = async (req, res, next) => {
  try {
    const result = await maintenanceService.getRoomMaintenanceHistory(
      req.params.roomId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { room: result.room, tickets: result.tickets },
      result.page,
      result.limit,
      result.totalCount,
      'Room maintenance history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  getOne,
  assign,
  update,
  addNote,
  complete,
  verify,
  cancel,
  roomHistory,
};
