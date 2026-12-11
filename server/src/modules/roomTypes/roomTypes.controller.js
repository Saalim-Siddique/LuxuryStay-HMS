'use strict';

const roomTypesService = require('./roomTypes.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const roomType = await roomTypesService.createRoomType(req.body, req.verifiedHotelId);
    res.locals.auditTargetId = roomType.id;
    res.locals.auditHotelId = roomType.hotelId;
    res.locals.auditChanges = { after: roomType };
    return created(res, { roomType }, 'Room type created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await roomTypesService.listRoomTypes(req.query, req.user);
    return paginated(
      res,
      { roomTypes: result.roomTypes },
      result.page,
      result.limit,
      result.totalCount,
      'Room types retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const listPublic = async (req, res, next) => {
  try {
    const result = await roomTypesService.listPublicRoomTypes(req.query);
    return paginated(
      res,
      { roomTypes: result.roomTypes },
      result.page,
      result.limit,
      result.totalCount,
      'Room types retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const roomType = await roomTypesService.getRoomTypeById(req.params.id, req.user);
    return success(res, { roomType }, 'Room type retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await roomTypesService.updateRoomType(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.roomType.id;
    res.locals.auditHotelId = result.roomType.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { roomType: result.roomType }, 'Room type updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateStatus = (explicitStatus = null) => async (req, res, next) => {
  try {
    const nextStatus = explicitStatus !== null ? explicitStatus : req.body.isActive;
    const result = await roomTypesService.setRoomTypeStatus(req.params.id, nextStatus, req.user);
    res.locals.auditTargetId = result.roomType.id;
    res.locals.auditHotelId = result.roomType.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    const message = result.roomType.isActive
      ? 'Room type activated successfully.'
      : 'Room type deactivated successfully.';
    return success(res, { roomType: result.roomType }, message);
  } catch (error) {
    return next(error);
  }
};

const uploadMedia = async (req, res, next) => {
  try {
    const roomType = await roomTypesService.uploadRoomTypeMedia(req.params.id, req.files, req.user);
    res.locals.auditTargetId = roomType.id;
    res.locals.auditHotelId = roomType.hotelId;
    res.locals.auditChanges = { after: { media: roomType.media } };
    return success(res, { roomType }, 'Room images uploaded successfully.');
  } catch (error) {
    return next(error);
  }
};

const replaceMedia = async (req, res, next) => {
  try {
    const roomType = await roomTypesService.replaceRoomTypeMedia(
      req.params.id,
      req.query.publicId,
      req.file,
      req.user
    );
    res.locals.auditTargetId = roomType.id;
    res.locals.auditHotelId = roomType.hotelId;
    res.locals.auditChanges = { after: { media: roomType.media } };
    return success(res, { roomType }, 'Room image replaced successfully.');
  } catch (error) {
    return next(error);
  }
};

const removeMedia = async (req, res, next) => {
  try {
    const roomType = await roomTypesService.removeRoomTypeMedia(
      req.params.id,
      req.query.publicId,
      req.user
    );
    res.locals.auditTargetId = roomType.id;
    res.locals.auditHotelId = roomType.hotelId;
    res.locals.auditChanges = { after: { media: roomType.media } };
    return success(res, { roomType }, 'Room image removed successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  listPublic,
  getOne,
  update,
  uploadMedia,
  replaceMedia,
  removeMedia,
  updateStatus,
};
