'use strict';

const adminService = require('./admin.service');
const { success } = require('../../utils/apiResponse');

const summary = async (req, res, next) => {
  try {
    const data = await adminService.getPlatformSummary();
    return success(res, { summary: data }, 'Platform administration summary retrieved.');
  } catch (error) {
    return next(error);
  }
};

const health = async (req, res, next) => {
  try {
    const data = await adminService.getSystemHealth();
    return success(res, { health: data }, 'System health diagnostics retrieved.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  summary,
  health,
};
