'use strict';

const auditLogsService = require('./auditLogs.service');
const { success, paginated } = require('../../utils/apiResponse');

const list = async (req, res, next) => {
  try {
    const result = await auditLogsService.listAuditLogs(req.query, req.user);
    return paginated(
      res,
      { auditLogs: result.auditLogs },
      result.page,
      result.limit,
      result.totalCount,
      'Audit logs retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const auditLog = await auditLogsService.getAuditLogById(req.params.id, req.user);
    return success(res, { auditLog }, 'Audit log retrieved.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  list,
  getOne,
};
