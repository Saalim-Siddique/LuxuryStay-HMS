'use strict';

const housekeepingService = require('./housekeeping.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const task = await housekeepingService.createTask(req.body, req.user, req.verifiedHotelId);
    res.locals.auditTargetId = task.id;
    res.locals.auditHotelId = task.hotelId;
    res.locals.auditChanges = { after: task };
    return created(res, { task }, 'Housekeeping task created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await housekeepingService.listTasks(req.query, req.user);
    return paginated(
      res,
      { tasks: result.tasks },
      result.page,
      result.limit,
      result.totalCount,
      'Housekeeping tasks retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const myTasks = async (req, res, next) => {
  try {
    const result = await housekeepingService.getMyTasks(req.query, req.user);
    return paginated(
      res,
      { tasks: result.tasks },
      result.page,
      result.limit,
      result.totalCount,
      'Assigned housekeeping tasks retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const task = await housekeepingService.getTaskById(req.params.id, req.user);
    return success(res, { task }, 'Housekeeping task retrieved.');
  } catch (error) {
    return next(error);
  }
};

const assign = async (req, res, next) => {
  try {
    const result = await housekeepingService.assignTask(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.task.id;
    res.locals.auditHotelId = result.task.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { task: result.task }, 'Housekeeping task assigned successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateProgress = async (req, res, next) => {
  try {
    const result = await housekeepingService.updateTaskProgress(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.task.id;
    res.locals.auditHotelId = result.task.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { task: result.task }, 'Housekeeping task updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const verify = async (req, res, next) => {
  try {
    const result = await housekeepingService.verifyTask(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.task.id;
    res.locals.auditHotelId = result.task.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { task: result.task }, 'Housekeeping task verified successfully.');
  } catch (error) {
    return next(error);
  }
};

const roomHistory = async (req, res, next) => {
  try {
    const result = await housekeepingService.getRoomCleaningHistory(
      req.params.roomId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { room: result.room, tasks: result.tasks },
      result.page,
      result.limit,
      result.totalCount,
      'Room cleaning history retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const staffAssignments = async (req, res, next) => {
  try {
    const result = await housekeepingService.getStaffAssignments(
      req.params.staffId,
      req.query,
      req.user
    );
    return paginated(
      res,
      { staff: result.staff, tasks: result.tasks },
      result.page,
      result.limit,
      result.totalCount,
      'Staff housekeeping assignments retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  myTasks,
  getOne,
  assign,
  updateProgress,
  verify,
  roomHistory,
  staffAssignments,
};
