'use strict';

const roomsService = require('./rooms.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const room = await roomsService.createRoom(req.body, req.verifiedHotelId);
    res.locals.auditTargetId = room.id;
    res.locals.auditHotelId = room.hotelId;
    res.locals.auditChanges = { after: room };
    return created(res, { room }, 'Room created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await roomsService.listRooms(req.query, req.user);
    return paginated(res, { rooms: result.rooms }, result.page, result.limit, result.totalCount, 'Rooms retrieved.');
  } catch (error) {
    return next(error);
  }
};

const listAvailable = async (req, res, next) => {
  try {
    const result = await roomsService.listAvailableRooms(req.query);
    return paginated(
      res,
      { rooms: result.rooms },
      result.page,
      result.limit,
      result.totalCount,
      'Available rooms retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const room = await roomsService.getRoomById(req.params.id, req.user);
    return success(res, { room }, 'Room retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await roomsService.updateRoom(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.room.id;
    res.locals.auditHotelId = result.room.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { room: result.room }, 'Room updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const assignRoomType = async (req, res, next) => {
  try {
    const result = await roomsService.assignRoomType(req.params.id, req.body.roomTypeId, req.user);
    res.locals.auditTargetId = result.room.id;
    res.locals.auditHotelId = result.room.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { room: result.room }, 'Room type assigned successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateStatus = async (req, res, next) => {
  try {
    const result = await roomsService.updateRoomStatus(req.params.id, req.body.status, req.user);
    res.locals.auditTargetId = result.room.id;
    res.locals.auditHotelId = result.room.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { room: result.room }, 'Room status updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateHousekeepingStatus = async (req, res, next) => {
  try {
    const result = await roomsService.updateHousekeepingStatus(
      req.params.id,
      req.body.housekeepingStatus,
      req.user
    );
    res.locals.auditTargetId = result.room.id;
    res.locals.auditHotelId = result.room.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { room: result.room }, 'Housekeeping status updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateActive = (explicitActive = null) => async (req, res, next) => {
  try {
    const nextActive = explicitActive !== null ? explicitActive : req.body.isActive;
    const result = await roomsService.setRoomActive(req.params.id, nextActive, req.user);
    res.locals.auditTargetId = result.room.id;
    res.locals.auditHotelId = result.room.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    const message = result.room.isActive
      ? 'Room activated successfully.'
      : 'Room deactivated successfully.';
    return success(res, { room: result.room }, message);
  } catch (error) {
    return next(error);
  }
};

const uploadMedia = async (req, res, next) => {
  try {
    const room = await roomsService.uploadRoomMedia(req.params.id, req.files, req.user);
    res.locals.auditTargetId = room.id;
    res.locals.auditHotelId = room.hotelId;
    res.locals.auditChanges = { after: { media: room.media, coverImage: room.coverImage } };
    return success(res, { room }, 'Room images uploaded successfully.');
  } catch (error) {
    return next(error);
  }
};

const replaceMedia = async (req, res, next) => {
  try {
    const room = await roomsService.replaceRoomMedia(
      req.params.id,
      req.query.publicId,
      req.file,
      req.user
    );
    res.locals.auditTargetId = room.id;
    res.locals.auditHotelId = room.hotelId;
    res.locals.auditChanges = { after: { media: room.media, coverImage: room.coverImage } };
    return success(res, { room }, 'Room image replaced successfully.');
  } catch (error) {
    return next(error);
  }
};

const removeMedia = async (req, res, next) => {
  try {
    const room = await roomsService.removeRoomMedia(
      req.params.id,
      req.query.publicId,
      req.user
    );
    res.locals.auditTargetId = room.id;
    res.locals.auditHotelId = room.hotelId;
    res.locals.auditChanges = { after: { media: room.media, coverImage: room.coverImage } };
    return success(res, { room }, 'Room image removed successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  listAvailable,
  getOne,
  update,
  uploadMedia,
  replaceMedia,
  removeMedia,
  assignRoomType,
  updateStatus,
  updateHousekeepingStatus,
  updateActive,
};
