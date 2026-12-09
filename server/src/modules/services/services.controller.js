'use strict';

const servicesService = require('./services.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const service = await servicesService.createService(
      req.body,
      req.user,
      req.verifiedHotelId
    );
    res.locals.auditTargetId = service.id;
    res.locals.auditHotelId = service.hotelId;
    res.locals.auditChanges = { after: service };
    return created(res, { service }, 'Hotel service created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await servicesService.listServices(req.query, req.user);
    return paginated(
      res,
      { services: result.services },
      result.page,
      result.limit,
      result.totalCount,
      'Hotel services retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const service = await servicesService.getServiceById(req.params.id, req.user);
    return success(res, { service }, 'Hotel service retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await servicesService.updateService(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.service.id;
    res.locals.auditHotelId = result.service.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { service: result.service }, 'Hotel service updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateActive = (forcedActive = null) => async (req, res, next) => {
  try {
    const isActive = forcedActive !== null ? forcedActive : req.body.isActive;
    const result = await servicesService.setServiceActive(req.params.id, isActive, req.user);
    res.locals.auditTargetId = result.service.id;
    res.locals.auditHotelId = result.service.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(
      res,
      { service: result.service },
      result.service.isActive ? 'Hotel service activated.' : 'Hotel service deactivated.'
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  create,
  list,
  getOne,
  update,
  updateActive,
};
