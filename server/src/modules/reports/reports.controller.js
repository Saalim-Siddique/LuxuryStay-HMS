'use strict';

const reportsService = require('./reports.service');
const { success, paginated } = require('../../utils/apiResponse');

const occupancy = async (req, res, next) => {
  try {
    const report = await reportsService.getOccupancyReport(req.query, req.user);
    return success(res, { report }, 'Occupancy report generated.');
  } catch (error) {
    return next(error);
  }
};

const revenue = async (req, res, next) => {
  try {
    const report = await reportsService.getRevenueReport(req.query, req.user);
    return success(res, { report }, 'Revenue report generated.');
  } catch (error) {
    return next(error);
  }
};

const bookings = async (req, res, next) => {
  try {
    const result = await reportsService.getBookingReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        bookings: result.bookings,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Booking report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

const payments = async (req, res, next) => {
  try {
    const result = await reportsService.getPaymentReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        payments: result.payments,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Payment report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

const rooms = async (req, res, next) => {
  try {
    const result = await reportsService.getRoomPerformanceReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        rooms: result.rooms,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Room performance report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

const guests = async (req, res, next) => {
  try {
    const result = await reportsService.getGuestTrendsReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        guests: result.guests,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Guest trends report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

const housekeeping = async (req, res, next) => {
  try {
    const result = await reportsService.getHousekeepingReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        staffPerformance: result.staffPerformance,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Housekeeping report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

const maintenance = async (req, res, next) => {
  try {
    const result = await reportsService.getMaintenanceReport(req.query, req.user);
    return paginated(
      res,
      {
        dateRange: result.dateRange,
        summary: result.summary,
        tickets: result.tickets,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Maintenance report generated.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  occupancy,
  revenue,
  bookings,
  payments,
  rooms,
  guests,
  housekeeping,
  maintenance,
};
