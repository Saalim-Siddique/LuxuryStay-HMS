'use strict';

const hotelsService = require('./hotels.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const hotel = await hotelsService.createHotel(req.body, req.user);
    res.locals.auditTargetId = hotel.id;
    res.locals.auditHotelId = hotel.id;
    res.locals.auditChanges = { after: hotel };
    return created(res, { hotel }, 'Hotel created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await hotelsService.listHotels(req.query, req.user);
    return paginated(res, { hotels: result.hotels }, result.page, result.limit, result.totalCount, 'Hotels retrieved.');
  } catch (error) {
    return next(error);
  }
};

const listPublic = async (req, res, next) => {
  try {
    const result = await hotelsService.listPublicHotels(req.query);
    return paginated(res, { hotels: result.hotels }, result.page, result.limit, result.totalCount, 'Hotels retrieved.');
  } catch (error) {
    return next(error);
  }
};

const listPublicCities = async (req, res, next) => {
  try {
    const cities = await hotelsService.getPublicHotelCities();
    return success(res, { cities }, 'Registered hotel cities retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getBySlugPublic = async (req, res, next) => {
  try {
    const hotel = await hotelsService.getPublicHotelBySlug(req.params.slug);
    return success(res, { hotel }, 'Hotel retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const hotel = await hotelsService.getHotelById(req.params.id, req.user);
    return success(res, { hotel }, 'Hotel retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await hotelsService.updateHotel(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.hotel.id;
    res.locals.auditHotelId = result.hotel.id;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { hotel: result.hotel }, 'Hotel updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateStatus = (explicitStatus = null) => async (req, res, next) => {
  try {
    const nextStatus = explicitStatus !== null ? explicitStatus : req.body.isActive;
    const result = await hotelsService.setHotelStatus(req.params.id, nextStatus);
    res.locals.auditTargetId = result.hotel.id;
    res.locals.auditHotelId = result.hotel.id;
    res.locals.auditChanges = { before: result.before, after: result.after };
    const message = result.hotel.isActive ? 'Hotel activated successfully.' : 'Hotel deactivated successfully.';
    return success(res, { hotel: result.hotel }, message);
  } catch (error) {
    return next(error);
  }
};

const uploadCover = async (req, res, next) => {
  try {
    const hotel = await hotelsService.uploadHotelCover(req.params.id, req.file, req.user);
    res.locals.auditTargetId = hotel.id;
    res.locals.auditHotelId = hotel.id;
    res.locals.auditChanges = { after: { coverImage: hotel.coverImage, media: hotel.media } };
    return success(res, { hotel }, 'Hotel cover image uploaded successfully.');
  } catch (error) {
    return next(error);
  }
};

const removeCover = async (req, res, next) => {
  try {
    const hotel = await hotelsService.removeHotelCover(req.params.id, req.user);
    res.locals.auditTargetId = hotel.id;
    res.locals.auditHotelId = hotel.id;
    res.locals.auditChanges = { after: { coverImage: null, media: [] } };
    return success(res, { hotel }, 'Hotel cover image removed successfully.');
  } catch (error) {
    return next(error);
  }
};

const getSettings = async (req, res, next) => {
  try {
    const settings = await hotelsService.getHotelSettings(req.params.id, req.user);
    return success(res, { settings }, 'Hotel settings retrieved.');
  } catch (error) {
    return next(error);
  }
};

const updateSettings = async (req, res, next) => {
  try {
    const result = await hotelsService.updateHotelSettings(req.params.id, req.body, req.user);
    res.locals.auditTargetId = req.params.id;
    res.locals.auditHotelId = req.params.id;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { settings: result.settings }, 'Hotel settings updated successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  listPublic,
  listPublicCities,
  getBySlugPublic,
  getOne,
  update,
  uploadCover,
  removeCover,
  updateStatus,
  getSettings,
  updateSettings,
};
