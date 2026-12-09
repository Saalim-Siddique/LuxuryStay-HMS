'use strict';

const serviceRequestsService = require('./serviceRequests.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const create = async (req, res, next) => {
  try {
    const serviceRequest = await serviceRequestsService.createServiceRequest(req.body, req.user);
    res.locals.auditTargetId = serviceRequest.id;
    res.locals.auditHotelId = serviceRequest.hotelId;
    res.locals.auditChanges = { after: serviceRequest };
    return created(res, { serviceRequest }, 'Service request submitted successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.listServiceRequests(req.query, req.user);
    return paginated(
      res,
      { serviceRequests: result.serviceRequests },
      result.page,
      result.limit,
      result.totalCount,
      'Service requests retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const serviceRequest = await serviceRequestsService.getServiceRequestById(req.params.id, req.user);
    return success(res, { serviceRequest }, 'Service request retrieved.');
  } catch (error) {
    return next(error);
  }
};

const assign = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.assignServiceRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.serviceRequest.id;
    res.locals.auditHotelId = result.serviceRequest.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { serviceRequest: result.serviceRequest }, 'Service request assigned successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateStatus = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.updateServiceRequestStatus(
      req.params.id,
      req.body,
      req.user
    );
    res.locals.auditTargetId = result.serviceRequest.id;
    res.locals.auditHotelId = result.serviceRequest.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(
      res,
      {
        serviceRequest: result.serviceRequest,
        ...(result.invoice ? { invoice: result.invoice } : {}),
      },
      'Service request updated successfully.'
    );
  } catch (error) {
    return next(error);
  }
};

const complete = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.completeServiceRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.serviceRequest.id;
    res.locals.auditHotelId = result.serviceRequest.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(
      res,
      {
        serviceRequest: result.serviceRequest,
        ...(result.invoice ? { invoice: result.invoice } : {}),
      },
      'Service request completed successfully.'
    );
  } catch (error) {
    return next(error);
  }
};

const cancel = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.cancelServiceRequest(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.serviceRequest.id;
    res.locals.auditHotelId = result.serviceRequest.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { serviceRequest: result.serviceRequest }, 'Service request cancelled.');
  } catch (error) {
    return next(error);
  }
};

const postToInvoice = async (req, res, next) => {
  try {
    const result = await serviceRequestsService.postToInvoice(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.invoice.id;
    res.locals.auditHotelId = result.invoice.hotelId;
    res.locals.auditChanges = { before: result.beforeInvoice, after: result.afterInvoice };
    return success(
      res,
      {
        serviceRequest: result.serviceRequest,
        invoice: result.invoice,
      },
      'Service request charge posted to invoice successfully.'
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
  updateStatus,
  complete,
  cancel,
  postToInvoice,
};
