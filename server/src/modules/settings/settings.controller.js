'use strict';

const settingsService = require('./settings.service');
const { success } = require('../../utils/apiResponse');

const getHotelSettings = async (req, res, next) => {
  try {
    const requestedHotelId = req.params.hotelId || req.query.hotelId || null;
    const settings = await settingsService.getHotelSettings(requestedHotelId, req.user);
    return success(res, { settings }, 'Hotel settings retrieved.');
  } catch (error) {
    return next(error);
  }
};

const updateHotelSettings = async (req, res, next) => {
  try {
    const requestedHotelId = req.params.hotelId || req.body.hotelId || req.query.hotelId || null;
    const result = await settingsService.updateHotelSettings(requestedHotelId, req.body, req.user);
    res.locals.auditTargetId = result.settings.id || result.hotelId;
    res.locals.auditHotelId = result.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { settings: result.settings }, 'Hotel settings updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const getSystemSettings = async (req, res, next) => {
  try {
    const settings = await settingsService.getSystemSettings();
    return success(res, { settings }, 'System settings retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getPublicBrand = async (req, res, next) => {
  try {
    const brand = await settingsService.getPublicBrandSettings();
    return success(res, { brand }, 'Public brand settings retrieved.');
  } catch (error) {
    return next(error);
  }
};

const updateSystemSettings = async (req, res, next) => {
  try {
    const result = await settingsService.updateSystemSettings(req.body, req.user);
    res.locals.auditTargetId = result.settings.id || null;
    res.locals.auditHotelId = null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { settings: result.settings }, 'System settings updated successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getHotelSettings,
  updateHotelSettings,
  getSystemSettings,
  getPublicBrand,
  updateSystemSettings,
};
