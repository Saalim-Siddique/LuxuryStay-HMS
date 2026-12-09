'use strict';

const dashboardService = require('./dashboard.service');
const { success } = require('../../utils/apiResponse');

const overview = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getOverviewForRole(req.query, req.user);
    return success(res, { dashboard }, 'Dashboard summary retrieved.');
  } catch (error) {
    return next(error);
  }
};

const superAdmin = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getSuperAdminDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Super Admin dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const hotelAdmin = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getHotelAdminDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Hotel Admin dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const staff = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getStaffDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Staff dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const manager = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getManagerDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Manager dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const receptionist = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getReceptionistDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Receptionist dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const housekeeping = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getHousekeepingDashboard(req.query, req.user);
    return success(res, { dashboard }, 'Housekeeping dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

const guest = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getGuestDashboard(req.user);
    return success(res, { dashboard }, 'Guest dashboard retrieved.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  overview,
  superAdmin,
  hotelAdmin,
  staff,
  manager,
  receptionist,
  housekeeping,
  guest,
};
