'use strict';

const logger = require('../utils/logger');
const { redactSensitive } = require('./sanitize');
const { recordAudit } = require('../modules/auditLogs/auditLogs.service');

/**
 * auditLogger – middleware factory that records an audit entry for every
 * successful mutating request (POST, PUT, PATCH, DELETE).
 *
 * The write happens after the response is sent, so audit failures never delay
 * or block the API response.
 *
 * Usage: router.post('/', verifyToken, auditLogger('guest.profileUpdated', 'guests'), controller.update)
 */
const auditLogger = (action, targetCollection) => {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 400 || !req.user) return;

      const targetId = res.locals?.auditTargetId || req.params?.id || req.body?._id || null;
      const hotelId =
        res.locals?.auditHotelId !== undefined
          ? res.locals.auditHotelId
          : req.verifiedHotelId || req.params?.hotelId || req.body?.hotelId || null;
      const changes = res.locals?.auditChanges
        ? redactSensitive(res.locals.auditChanges)
        : { after: redactSensitive(req.body || {}) };

      recordAudit({
        hotelId,
        actorId: req.auth?.accountId || req.user.id,
        actorType: req.auth?.type || 'staff',
        actorRole: req.user.role,
        actorEmail: req.user.email,
        action,
        targetCollection,
        targetId,
        changes,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      }).catch((error) => {
        logger.error('Audit log write failed:', error.message);
      });
    });

    return next();
  };
};

module.exports = { auditLogger };
