'use strict';

const mongoose = require('mongoose');
const AuditLog = require('./auditLogs.model');
const logger = require('../../utils/logger');
const AppError = require('../../utils/AppError');
const { ROLES, PERMISSIONS, hasPermission } = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { redactSensitive } = require('../../middleware/sanitize');
const { escapeRegex, assertObjectId, assertActorHotelAccess } = require('../../utils/queryHelpers');

const AUDIT_ALLOWED_SORT_FIELDS = ['createdAt', 'action', 'targetCollection', 'actorRole'];

const toObjectIdOrNull = (value) => {
  if (!value) return null;
  return mongoose.isValidObjectId(value) ? value : null;
};

/**
 * recordAudit – append an immutable audit entry.
 * Never throws: auditing must not break the request that triggered it.
 */
const recordAudit = async ({
  hotelId = null,
  actorId = null,
  actorType = 'staff',
  actorRole = 'system',
  actorEmail = null,
  action,
  targetCollection,
  targetId = null,
  changes = null,
  ipAddress = null,
  userAgent = null,
} = {}) => {
  try {
    if (!action || !targetCollection) {
      throw new Error('action and targetCollection are required for audit entries.');
    }

    return await AuditLog.create({
      hotelId: toObjectIdOrNull(hotelId),
      actorId: toObjectIdOrNull(actorId),
      actorType,
      actorRole: actorRole || 'system',
      actorEmail,
      action,
      targetCollection,
      targetId: toObjectIdOrNull(targetId),
      changes: changes ? redactSensitive(changes) : null,
      ipAddress: ipAddress ? String(ipAddress).slice(0, 64) : null,
      userAgent: userAgent ? String(userAgent).slice(0, 512) : null,
    });
  } catch (error) {
    logger.error('Audit log write failed:', error.message);
    return null;
  }
};

const presentAuditLog = (doc) => {
  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const hotelRef = obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    hotelId: hotelRef
      ? String(hotelRef._id || hotelRef.id)
      : obj.hotelId
      ? String(obj.hotelId)
      : null,
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    actorId: obj.actorId ? String(obj.actorId) : null,
    actorType: obj.actorType || 'staff',
    actorRole: obj.actorRole || 'system',
    actorEmail: obj.actorEmail || null,
    action: obj.action,
    module: obj.targetCollection,
    targetCollection: obj.targetCollection,
    entityId: obj.targetId ? String(obj.targetId) : null,
    targetId: obj.targetId ? String(obj.targetId) : null,
    changes: obj.changes ? redactSensitive(obj.changes) : null,
    ipAddress: obj.ipAddress || null,
    userAgent: obj.userAgent || null,
    createdAt: obj.createdAt || null,
  };
};

const buildAuditHotelFilter = (actor, requestedHotelId = null) => {
  if (!actor || !hasPermission(actor, PERMISSIONS.AUDIT_READ)) {
    throw new AppError('Access denied. Insufficient permissions to view audit logs.', 403);
  }

  if (actor.role === ROLES.SUPER_ADMIN) {
    return requestedHotelId ? { hotelId: assertObjectId(requestedHotelId, 'hotel') } : {};
  }

  const assignedHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    const id = assertObjectId(requestedHotelId, 'hotel');
    if (!assignedHotels.includes(id)) {
      throw new AppError('Access denied. You are not authorised for this hotel audit log.', 403);
    }
    return { hotelId: id };
  }

  if (assignedHotels.length === 0) {
    throw new AppError('Hotel context is required to view audit logs.', 403);
  }

  // Strictly bound Hotel Admin & Manager to their assigned hotelIds (never system-wide hotelId: null).
  return { hotelId: { $in: assignedHotels } };
};

const listAuditLogs = async (query = {}, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, AUDIT_ALLOWED_SORT_FIELDS, '-createdAt');

  const filter = buildAuditHotelFilter(actor, query.hotelId || null);

  const actorFilterId = query.actorId || query.userId;
  if (actorFilterId) {
    filter.actorId = assertObjectId(actorFilterId, 'user');
  }
  if (query.actorType) filter.actorType = query.actorType;
  if (query.actorRole) filter.actorRole = query.actorRole;

  if (query.action && String(query.action).trim()) {
    filter.action = new RegExp(`^${escapeRegex(String(query.action).trim())}`, 'i');
  }

  const moduleFilter = query.module || query.targetCollection;
  if (moduleFilter && String(moduleFilter).trim()) {
    filter.targetCollection = String(moduleFilter).trim();
  }

  const entityFilter = query.entityId || query.targetId;
  if (entityFilter) {
    filter.targetId = assertObjectId(entityFilter, 'entity');
  }

  const fromDate = query.from || query.startDate;
  const toDate = query.to || query.endDate;
  if (fromDate || toDate) {
    const range = {};
    if (fromDate) {
      const start = new Date(fromDate);
      if (Number.isNaN(start.getTime())) throw new AppError('Invalid start date.', 422);
      range.$gte = start;
    }
    if (toDate) {
      const end = new Date(toDate);
      if (Number.isNaN(end.getTime())) throw new AppError('Invalid end date.', 422);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(toDate).trim())) {
        end.setUTCHours(23, 59, 59, 999);
      }
      range.$lte = end;
    }
    if (range.$gte && range.$lte && range.$gte > range.$lte) {
      throw new AppError('Start date must be on or before end date.', 422);
    }
    filter.createdAt = range;
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [
      { action: term },
      { targetCollection: term },
      { actorEmail: term },
      { actorRole: term },
    ];
  }

  const [docs, totalCount] = await Promise.all([
    AuditLog.find(filter)
      .populate('hotelId', 'name slug')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    auditLogs: docs.map(presentAuditLog),
    page,
    limit,
    totalCount,
  };
};

const getAuditLogById = async (auditLogId, actor) => {
  if (!actor || !hasPermission(actor, PERMISSIONS.AUDIT_READ)) {
    throw new AppError('Access denied. Insufficient permissions to view audit logs.', 403);
  }

  const id = assertObjectId(auditLogId, 'audit log');
  const doc = await AuditLog.findById(id).populate('hotelId', 'name slug');
  if (!doc) throw new AppError('Audit log entry not found.', 404);

  if (actor.role !== ROLES.SUPER_ADMIN) {
    if (!doc.hotelId) {
      throw new AppError('Access denied. Platform-level audit logs require Super Admin.', 403);
    }
    assertActorHotelAccess(
      actor,
      doc.hotelId?._id || doc.hotelId,
      'Access denied. You are not authorised for this hotel audit log.'
    );
  }

  return presentAuditLog(doc);
};

module.exports = {
  recordAudit,
  listAuditLogs,
  getAuditLogById,
};
