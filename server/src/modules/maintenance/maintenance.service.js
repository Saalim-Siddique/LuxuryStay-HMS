'use strict';

const MaintenanceRequest = require('./maintenance.model');
const Hotel = require('../hotels/hotels.model');
const Room = require('../rooms/rooms.model');
const User = require('../users/users.model');
const {
  notifyStaffUser,
  notifyHotelStaffRoles,
} = require('../notifications/notifications.service');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  PERMISSION_GROUPS,
  PERMISSIONS,
  ROOM_STATUS,
  MAINTENANCE_PRIORITY,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
} = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const {
  escapeRegex,
  parseBooleanQuery,
  assertObjectId,
  assertActorHotelAccess,
} = require('../../utils/queryHelpers');
const {
  sessionOpts,
  runWithTransaction,
  withResourceLock,
  nextSequence,
  formatDateCompact,
} = require('../../utils/transaction');

const isMaintenanceSupervisor = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.MAINTENANCE_SUPERVISE));
const ACTIVE_MAINTENANCE_STATUSES = [
  MAINTENANCE_STATUS.OPEN,
  MAINTENANCE_STATUS.ASSIGNED,
  MAINTENANCE_STATUS.IN_PROGRESS,
  MAINTENANCE_STATUS.ON_HOLD,
];

const ALLOWED_MAINTENANCE_TRANSITIONS = Object.freeze({
  [MAINTENANCE_STATUS.OPEN]: [
    MAINTENANCE_STATUS.ASSIGNED,
    MAINTENANCE_STATUS.IN_PROGRESS,
    MAINTENANCE_STATUS.ON_HOLD,
    MAINTENANCE_STATUS.COMPLETED,
    MAINTENANCE_STATUS.CANCELLED,
  ],
  [MAINTENANCE_STATUS.ASSIGNED]: [
    MAINTENANCE_STATUS.IN_PROGRESS,
    MAINTENANCE_STATUS.ON_HOLD,
    MAINTENANCE_STATUS.COMPLETED,
    MAINTENANCE_STATUS.CANCELLED,
  ],
  [MAINTENANCE_STATUS.IN_PROGRESS]: [
    MAINTENANCE_STATUS.ON_HOLD,
    MAINTENANCE_STATUS.COMPLETED,
    MAINTENANCE_STATUS.CANCELLED,
  ],
  [MAINTENANCE_STATUS.ON_HOLD]: [
    MAINTENANCE_STATUS.ASSIGNED,
    MAINTENANCE_STATUS.IN_PROGRESS,
    MAINTENANCE_STATUS.COMPLETED,
    MAINTENANCE_STATUS.CANCELLED,
  ],
  [MAINTENANCE_STATUS.COMPLETED]: [MAINTENANCE_STATUS.IN_PROGRESS],
  [MAINTENANCE_STATUS.CANCELLED]: [],
});

const MAINTENANCE_ALLOWED_SORT_FIELDS = [
  'ticketNumber',
  'priority',
  'category',
  'status',
  'createdAt',
  'updatedAt',
];

const POPULATE_MAINTENANCE = [
  { path: 'hotelId', select: 'name slug' },
  { path: 'roomId', select: 'roomNumber floor status housekeepingStatus' },
  { path: 'reportedBy', select: 'fullName email role' },
  { path: 'assignedTo', select: 'fullName email role phone' },
  { path: 'assignedBy', select: 'fullName email role' },
  { path: 'completedBy', select: 'fullName email role' },
  { path: 'verifiedBy', select: 'fullName email role' },
  { path: 'cancelledBy', select: 'fullName email role' },
];

const presentMaintenance = (ticket) => {
  const obj = typeof ticket.toJSON === 'function' ? ticket.toJSON() : { ...ticket };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const roomRef =
    obj.roomId && typeof obj.roomId === 'object' && obj.roomId.roomNumber ? obj.roomId : null;
  const reportedRef =
    obj.reportedBy && typeof obj.reportedBy === 'object' && obj.reportedBy.fullName
      ? obj.reportedBy
      : null;
  const assignedRef =
    obj.assignedTo && typeof obj.assignedTo === 'object' && obj.assignedTo.fullName
      ? obj.assignedTo
      : null;
  const completedRef =
    obj.completedBy && typeof obj.completedBy === 'object' && obj.completedBy.fullName
      ? obj.completedBy
      : null;
  const verifiedRef =
    obj.verifiedBy && typeof obj.verifiedBy === 'object' && obj.verifiedBy.fullName
      ? obj.verifiedBy
      : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    ticketNumber: obj.ticketNumber,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    roomId: roomRef
      ? String(roomRef._id || roomRef.id)
      : obj.roomId
      ? String(obj.roomId)
      : null,
    ...(roomRef
      ? {
          room: {
            id: String(roomRef._id),
            roomNumber: roomRef.roomNumber,
            floor: roomRef.floor ?? null,
            status: roomRef.status,
            housekeepingStatus: roomRef.housekeepingStatus,
          },
        }
      : {}),
    location: obj.location,
    category: obj.category,
    issue: obj.issue,
    description: obj.description ?? null,
    priority: obj.priority,
    status: obj.status,
    blocksRoom: Boolean(obj.blocksRoom),
    isVerified: Boolean(obj.verifiedBy && obj.verifiedAt),
    reportedBy: reportedRef ? String(reportedRef._id) : String(obj.reportedBy),
    ...(reportedRef
      ? {
          reporter: {
            id: String(reportedRef._id),
            fullName: reportedRef.fullName,
            email: reportedRef.email,
            role: reportedRef.role,
          },
        }
      : {}),
    assignedTo: assignedRef
      ? String(assignedRef._id)
      : obj.assignedTo
      ? String(obj.assignedTo)
      : null,
    ...(assignedRef
      ? {
          assignee: {
            id: String(assignedRef._id),
            fullName: assignedRef.fullName,
            email: assignedRef.email,
            role: assignedRef.role,
          },
        }
      : {}),
    assignedBy: obj.assignedBy ? String(obj.assignedBy._id || obj.assignedBy) : null,
    assignedAt: obj.assignedAt ?? null,
    startedAt: obj.startedAt ?? null,
    completedAt: obj.completedAt ?? null,
    completedBy: completedRef
      ? String(completedRef._id)
      : obj.completedBy
      ? String(obj.completedBy)
      : null,
    ...(completedRef ? { completedByName: completedRef.fullName } : {}),
    verifiedAt: obj.verifiedAt ?? null,
    verifiedBy: verifiedRef
      ? String(verifiedRef._id)
      : obj.verifiedBy
      ? String(obj.verifiedBy)
      : null,
    ...(verifiedRef ? { verifiedByName: verifiedRef.fullName } : {}),
    cancelledAt: obj.cancelledAt ?? null,
    cancelledBy: obj.cancelledBy ? String(obj.cancelledBy._id || obj.cancelledBy) : null,
    cancellationReason: obj.cancellationReason ?? null,
    resolutionNotes: obj.resolutionNotes ?? null,
    verificationNotes: obj.verificationNotes ?? null,
    images: obj.images || [],
    workHistory: (obj.workHistory || []).map((entry) => ({
      id: entry._id ? String(entry._id) : undefined,
      action: entry.action,
      status: entry.status,
      note: entry.note ?? null,
      performedBy: entry.performedBy ? String(entry.performedBy) : null,
      performedByName: entry.performedByName ?? null,
      performedByRole: entry.performedByRole ?? null,
      timestamp: entry.timestamp,
    })),
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const generateTicketNumber = async (hotelId, session = null) => {
  const compactDate = formatDateCompact(new Date());
  const seq = await nextSequence(`maintenance:${compactDate}`, session);
  return `MNT-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const buildMaintenanceHotelFilter = (actor, requestedHotelId = null) => {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return requestedHotelId ? { hotelId: requestedHotelId } : {};
  }

  const actorHotels = (actor.hotelIds || []).map((id) => String(id));
  if (requestedHotelId) {
    if (!actorHotels.includes(String(requestedHotelId))) {
      throw new AppError('Access denied. You are not authorised for this hotel.', 403);
    }
    return { hotelId: requestedHotelId };
  }

  if (actorHotels.length === 0) {
    throw new AppError('Hotel context is required for this operation.', 403);
  }

  return { hotelId: { $in: actorHotels } };
};

const pushWorkHistory = (ticket, { action, status, note = null, actor = null }) => {
  ticket.workHistory.push({
    action,
    status,
    note: note || null,
    performedBy: actor?.id || null,
    performedByName: actor?.fullName || actor?.email || 'System',
    performedByRole: actor?.role || 'system',
    timestamp: new Date(),
  });
};

const validateAssigneeForHotel = async (userId, hotelId, session = null) => {
  const id = assertObjectId(userId, 'staff');
  const staff = await User.findById(id, null, sessionOpts(session)).select(
    '_id fullName email role hotelIds isActive'
  );
  if (!staff || staff.isActive === false) {
    throw new AppError('Assigned staff account does not exist or is inactive.', 404);
  }
  if (staff.role !== ROLES.SUPER_ADMIN) {
    const staffHotels = (staff.hotelIds || []).map(String);
    if (!staffHotels.includes(String(hotelId))) {
      throw new AppError('Assigned staff member does not belong to this hotel.', 400);
    }
  }
  return staff;
};

/**
 * Synchronizes room.status with active blocking maintenance tickets.
 * IMPORTANT: Never modifies room.housekeepingStatus (completing maintenance
 * must never automatically mark a dirty room as clean).
 */
const syncRoomMaintenanceState = async (roomId, session = null) => {
  if (!roomId) return null;
  const room = await Room.findById(roomId, null, sessionOpts(session));
  if (!room) return null;

  const hasActiveBlocking = await MaintenanceRequest.exists({
    roomId: room._id,
    blocksRoom: true,
    status: { $in: ACTIVE_MAINTENANCE_STATUSES },
  }).session(session || null);

  if (hasActiveBlocking) {
    if (![ROOM_STATUS.OCCUPIED, ROOM_STATUS.OUT_OF_ORDER, ROOM_STATUS.MAINTENANCE].includes(room.status)) {
      room.status = ROOM_STATUS.MAINTENANCE;
      await room.save(sessionOpts(session));
    }
  } else if (room.status === ROOM_STATUS.MAINTENANCE) {
    room.status = ROOM_STATUS.AVAILABLE;
    await room.save(sessionOpts(session));
  }

  return room;
};

const createRequest = async (payload, actor, verifiedHotelId = null) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot submit internal maintenance tickets.', 403);
  }

  let room = null;
  if (payload.roomId) {
    const roomId = assertObjectId(payload.roomId, 'room');
    room = await Room.findById(roomId);
    if (!room) throw new AppError('Selected room does not exist.', 404);
  }

  const targetHotelId = verifiedHotelId || payload.hotelId || (room ? String(room.hotelId) : null);
  if (!targetHotelId) {
    throw new AppError('hotelId is required to create a maintenance request.', 422);
  }
  assertObjectId(targetHotelId, 'hotel');
  assertActorHotelAccess(actor, targetHotelId);

  if (room && String(room.hotelId) !== String(targetHotelId)) {
    throw new AppError('Selected room belongs to a different hotel.', 400);
  }

  const hotel = await Hotel.findById(targetHotelId).select('_id isActive').lean();
  if (!hotel || hotel.isActive === false) {
    throw new AppError('Selected hotel does not exist or is inactive.', 400);
  }

  let assignee = null;
  if (payload.assignedTo) {
    if (!isMaintenanceSupervisor(actor)) {
      throw new AppError('Only authorized supervisors can assign maintenance staff.', 403);
    }
    assignee = await validateAssigneeForHotel(payload.assignedTo, targetHotelId);
  }

  const priority = payload.priority || MAINTENANCE_PRIORITY.MEDIUM;
  const blocksRoom = Boolean(
    room &&
      (payload.blocksRoom !== undefined
        ? payload.blocksRoom
        : [MAINTENANCE_PRIORITY.HIGH, MAINTENANCE_PRIORITY.CRITICAL].includes(priority))
  );

  const location =
    (payload.location && String(payload.location).trim()) ||
    (room ? `Room ${room.roomNumber}` : null);
  if (!location) {
    throw new AppError('Location is required for facility maintenance requests.', 422, [
      { field: 'location', message: 'Provide a room or facility location.' },
    ]);
  }

  const lockKey = room ? `room:${room._id}` : `maintenance:hotel:${targetHotelId}`;

  const created = await withResourceLock(lockKey, async () =>
    runWithTransaction(async (session) => {
      const ticketNumber = await generateTicketNumber(targetHotelId, session);
      const now = new Date();
      const initialStatus = assignee ? MAINTENANCE_STATUS.ASSIGNED : MAINTENANCE_STATUS.OPEN;

      const ticket = new MaintenanceRequest({
        ticketNumber,
        hotelId: targetHotelId,
        roomId: room ? room._id : null,
        location,
        category: payload.category || MAINTENANCE_CATEGORY.OTHER,
        issue: payload.issue,
        description: payload.description ?? null,
        priority,
        status: initialStatus,
        blocksRoom,
        reportedBy: actor.id,
        assignedTo: assignee ? assignee._id : null,
        assignedBy: assignee ? actor.id : null,
        assignedAt: assignee ? now : null,
        images: Array.isArray(payload.images) ? payload.images : [],
      });

      pushWorkHistory(ticket, {
        action: assignee ? 'maintenance.createdAndAssigned' : 'maintenance.reported',
        status: initialStatus,
        note: `${payload.issue}${assignee ? ` (Assigned to ${assignee.fullName})` : ''}`,
        actor,
      });

      await ticket.save(sessionOpts(session));

      if (room && blocksRoom) {
        await syncRoomMaintenanceState(room._id, session);
      }

      return ticket;
    })
  );

  await created.populate(POPULATE_MAINTENANCE);
  const presented = presentMaintenance(created);

  await notifyHotelStaffRoles({
    hotelId: targetHotelId,
    roles: [ROLES.HOTEL_ADMIN],
    permissionGroups: [PERMISSION_GROUPS.OPERATIONS],
    type: NOTIFICATION_TYPE.MAINTENANCE,
    title: `Maintenance Ticket Opened — ${presented.location}`,
    message: `${presented.ticketNumber} (${presented.priority}, ${presented.category}): ${presented.issue}`,
    link: `/staff/maintenance`,
    metadata: {
      maintenanceId: presented.id,
      ticketNumber: presented.ticketNumber,
      roomId: presented.roomId,
      priority: presented.priority,
      blocksRoom: presented.blocksRoom,
    },
    excludeUserId: actor.id,
    createdBy: actor.id,
  });

  if (assignee && String(assignee._id) !== String(actor.id)) {
    await notifyStaffUser({
      userId: assignee._id,
      role: assignee.role,
      hotelId: targetHotelId,
      type: NOTIFICATION_TYPE.MAINTENANCE,
      title: `Maintenance Assigned — ${presented.location}`,
      message: `${presented.ticketNumber} (${presented.priority}) has been assigned to you.`,
      link: `/manager/maintenance/${presented.id}`,
      metadata: { maintenanceId: presented.id, ticketNumber: presented.ticketNumber },
      createdBy: actor.id,
    });
  }

  return presented;
};

const listRequests = async (query, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access internal maintenance tickets.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, MAINTENANCE_ALLOWED_SORT_FIELDS, '-createdAt');

  const conditions = [buildMaintenanceHotelFilter(actor, query.hotelId || null)];

  if (!isMaintenanceSupervisor(actor)) {
    conditions.push({
      $or: [{ reportedBy: actor.id }, { assignedTo: actor.id }],
    });
  }

  if (query.roomId) conditions.push({ roomId: assertObjectId(query.roomId, 'room') });
  if (query.priority) conditions.push({ priority: query.priority });
  if (query.category) conditions.push({ category: query.category });
  if (query.status) conditions.push({ status: query.status });
  if (query.assignedTo) conditions.push({ assignedTo: assertObjectId(query.assignedTo, 'staff') });

  const blocksRoomFilter = parseBooleanQuery(query.blocksRoom);
  if (blocksRoomFilter !== undefined) conditions.push({ blocksRoom: blocksRoomFilter });

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ createdAt: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    conditions.push({
      $or: [
        { ticketNumber: term },
        { location: term },
        { issue: term },
        { description: term },
        { resolutionNotes: term },
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [tickets, totalCount] = await Promise.all([
    MaintenanceRequest.find(filter)
      .populate(POPULATE_MAINTENANCE)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    MaintenanceRequest.countDocuments(filter),
  ]);

  return {
    tickets: tickets.map(presentMaintenance),
    page,
    limit,
    totalCount,
  };
};

const getRequestById = async (ticketId, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access internal maintenance tickets.', 403);
  }
  const id = assertObjectId(ticketId, 'maintenance ticket');
  const ticket = await MaintenanceRequest.findById(id).populate(POPULATE_MAINTENANCE);
  if (!ticket) throw new AppError('Maintenance ticket not found.', 404);

  assertActorHotelAccess(actor, ticket.hotelId?._id || ticket.hotelId);

  if (!isMaintenanceSupervisor(actor)) {
    const isReporter = String(ticket.reportedBy?._id || ticket.reportedBy) === String(actor.id);
    const isAssignee =
      ticket.assignedTo && String(ticket.assignedTo?._id || ticket.assignedTo) === String(actor.id);
    if (!isReporter && !isAssignee) {
      throw new AppError('Access denied. You can only view maintenance tickets you reported or are assigned to.', 403);
    }
  }

  return presentMaintenance(ticket);
};

const assignRequest = async (ticketId, payload, actor) => {
  if (!isMaintenanceSupervisor(actor)) {
    throw new AppError('Only authorized supervisors can assign maintenance requests.', 403);
  }

  const id = assertObjectId(ticketId, 'maintenance ticket');
  const existing = await MaintenanceRequest.findById(id);
  if (!existing) throw new AppError('Maintenance ticket not found.', 404);
  assertActorHotelAccess(actor, existing.hotelId);

  if ([MAINTENANCE_STATUS.COMPLETED, MAINTENANCE_STATUS.CANCELLED].includes(existing.status)) {
    throw new AppError(
      `Cannot assign a maintenance ticket in "${existing.status}" status.`,
      400
    );
  }

  const assignee = await validateAssigneeForHotel(payload.assignedTo, existing.hotelId);
  const before = presentMaintenance(existing);

  existing.assignedTo = assignee._id;
  existing.assignedBy = actor.id;
  existing.assignedAt = new Date();
  if (existing.status === MAINTENANCE_STATUS.OPEN) {
    existing.status = MAINTENANCE_STATUS.ASSIGNED;
  }
  if (payload.priority) existing.priority = payload.priority;

  pushWorkHistory(existing, {
    action: 'maintenance.assigned',
    status: existing.status,
    note: `Assigned to ${assignee.fullName}${payload.note ? ` — ${payload.note}` : ''}`,
    actor,
  });

  await existing.save();
  await existing.populate(POPULATE_MAINTENANCE);
  const after = presentMaintenance(existing);

  await notifyStaffUser({
    userId: assignee._id,
    role: assignee.role,
    hotelId: existing.hotelId,
    type: NOTIFICATION_TYPE.MAINTENANCE,
    title: `Maintenance Assigned — ${after.location}`,
    message: `${after.ticketNumber} (${after.priority}) has been assigned to you.`,
    link: `/manager/maintenance/${after.id}`,
    metadata: { maintenanceId: after.id, ticketNumber: after.ticketNumber },
    createdBy: actor.id,
  });

  return { ticket: after, before, after };
};

const updateRequestProgress = async (ticketId, payload, actor) => {
  const id = assertObjectId(ticketId, 'maintenance ticket');
  const existing = await MaintenanceRequest.findById(id);
  if (!existing) throw new AppError('Maintenance ticket not found.', 404);

  assertActorHotelAccess(actor, existing.hotelId);

  const isManagerOrAbove = isMaintenanceSupervisor(actor);
  const isAssignee = existing.assignedTo && String(existing.assignedTo) === String(actor.id);

  if (!isManagerOrAbove && !isAssignee) {
    throw new AppError(
      'Access denied. Only supervisors or the assigned staff member can update maintenance progress.',
      403
    );
  }

  if (payload.status === MAINTENANCE_STATUS.CANCELLED && !isManagerOrAbove) {
    throw new AppError(
      'Only authorized supervisors (Manager, Hotel Admin, Super Admin) can cancel maintenance tasks.',
      403
    );
  }

  if (payload.status === MAINTENANCE_STATUS.COMPLETED && !isManagerOrAbove && !isAssignee) {
    throw new AppError('Only authorized staff can complete maintenance tasks.', 403);
  }

  const before = presentMaintenance(existing);
  const lockKey = existing.roomId ? `room:${existing.roomId}` : `maintenance:${id}`;

  const updated = await withResourceLock(lockKey, async () =>
    runWithTransaction(async (session) => {
      const ticket = await MaintenanceRequest.findById(id, null, sessionOpts(session));
      if (!ticket) throw new AppError('Maintenance ticket not found.', 404);

      if (ticket.status === MAINTENANCE_STATUS.CANCELLED) {
        throw new AppError('Cancelled maintenance tickets cannot be modified.', 400);
      }

      if (payload.priority !== undefined) {
        if (!isManagerOrAbove) {
          throw new AppError('Only supervisors can change maintenance priority.', 403);
        }
        ticket.priority = payload.priority;
      }
      if (payload.category !== undefined) {
        if (!isManagerOrAbove) {
          throw new AppError('Only supervisors can change maintenance category.', 403);
        }
        ticket.category = payload.category;
      }
      if (payload.blocksRoom !== undefined) {
        if (!isManagerOrAbove) {
          throw new AppError('Only supervisors can change room-blocking status.', 403);
        }
        if (payload.blocksRoom && !ticket.roomId) {
          throw new AppError('Only room-linked maintenance tickets can block a room.', 422);
        }
        ticket.blocksRoom = Boolean(payload.blocksRoom);
      }
      if (payload.description !== undefined) ticket.description = payload.description;
      if (payload.resolutionNotes !== undefined) ticket.resolutionNotes = payload.resolutionNotes;
      if (Array.isArray(payload.images)) ticket.images = payload.images;

      const nextStatus = payload.status;
      if (nextStatus && nextStatus !== ticket.status) {
        const allowed = ALLOWED_MAINTENANCE_TRANSITIONS[ticket.status] || [];
        if (!allowed.includes(nextStatus)) {
          throw new AppError(
            `Invalid maintenance status transition from "${ticket.status}" to "${nextStatus}".`,
            400
          );
        }

        if (nextStatus === MAINTENANCE_STATUS.ASSIGNED && !ticket.assignedTo) {
          throw new AppError('Assign a staff member before marking status as assigned.', 422);
        }

        const now = new Date();
        if (nextStatus === MAINTENANCE_STATUS.IN_PROGRESS) {
          ticket.startedAt = ticket.startedAt || now;
          if (ticket.status === MAINTENANCE_STATUS.COMPLETED) {
            ticket.completedAt = null;
            ticket.completedBy = null;
            ticket.verifiedAt = null;
            ticket.verifiedBy = null;
          }
        } else if (nextStatus === MAINTENANCE_STATUS.COMPLETED) {
          if (!ticket.startedAt) ticket.startedAt = now;
          ticket.completedAt = now;
          ticket.completedBy = actor.id;
        } else if (nextStatus === MAINTENANCE_STATUS.CANCELLED) {
          ticket.cancelledAt = now;
          ticket.cancelledBy = actor.id;
          ticket.cancellationReason =
            payload.cancellationReason || payload.note || 'Cancelled by authorized supervisor.';
        }

        ticket.status = nextStatus;
      }

      pushWorkHistory(ticket, {
        action: nextStatus ? `maintenance.status.${nextStatus}` : 'maintenance.updated',
        status: ticket.status,
        note: payload.note || payload.resolutionNotes || payload.cancellationReason || null,
        actor,
      });

      await ticket.save(sessionOpts(session));

      if (ticket.roomId) {
        await syncRoomMaintenanceState(ticket.roomId, session);
      }

      return ticket;
    })
  );

  await updated.populate(POPULATE_MAINTENANCE);
  const after = presentMaintenance(updated);

  if (
    after.status === MAINTENANCE_STATUS.COMPLETED &&
    before.status !== MAINTENANCE_STATUS.COMPLETED
  ) {
    await notifyHotelStaffRoles({
      hotelId: after.hotelId,
      roles: [ROLES.HOTEL_ADMIN],
      permissionGroups: [PERMISSION_GROUPS.OPERATIONS],
      type: NOTIFICATION_TYPE.MAINTENANCE,
      title: `Maintenance Completed — ${after.location}`,
      message: `${after.ticketNumber} was marked completed by ${actor.fullName || actor.email}.`,
      link: `/staff/maintenance`,
      metadata: { maintenanceId: after.id, ticketNumber: after.ticketNumber, roomId: after.roomId },
      excludeUserId: actor.id,
      createdBy: actor.id,
    });

    if (after.reportedBy && after.reportedBy !== String(actor.id)) {
      await notifyStaffUser({
        userId: after.reportedBy,
        hotelId: after.hotelId,
        type: NOTIFICATION_TYPE.MAINTENANCE,
        title: `Reported Issue Completed — ${after.location}`,
        message: `${after.ticketNumber} (${after.issue}) has been completed.`,
        link: `/staff/maintenance`,
        metadata: { maintenanceId: after.id, ticketNumber: after.ticketNumber },
        createdBy: actor.id,
      });
    }
  }

  return { ticket: after, before, after };
};

const addWorkNote = async (ticketId, payload, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot add internal maintenance notes.', 403);
  }

  const id = assertObjectId(ticketId, 'maintenance ticket');
  const ticket = await MaintenanceRequest.findById(id);
  if (!ticket) throw new AppError('Maintenance ticket not found.', 404);
  assertActorHotelAccess(actor, ticket.hotelId);

  const isManagerOrAbove = isMaintenanceSupervisor(actor);
  const isRelated =
    String(ticket.reportedBy) === String(actor.id) ||
    (ticket.assignedTo && String(ticket.assignedTo) === String(actor.id));

  if (!isManagerOrAbove && !isRelated) {
    throw new AppError('You can only add notes to maintenance tickets you reported or are assigned to.', 403);
  }

  const before = presentMaintenance(ticket);
  pushWorkHistory(ticket, {
    action: 'maintenance.noteAdded',
    status: ticket.status,
    note: payload.note,
    actor,
  });

  await ticket.save();
  await ticket.populate(POPULATE_MAINTENANCE);
  const after = presentMaintenance(ticket);
  return { ticket: after, before, after };
};

const completeRequest = async (ticketId, payload, actor) => {
  return updateRequestProgress(
    ticketId,
    {
      status: MAINTENANCE_STATUS.COMPLETED,
      resolutionNotes: payload.resolutionNotes,
      note: payload.note || payload.resolutionNotes || 'Maintenance work completed.',
    },
    actor
  );
};

const verifyRequest = async (ticketId, payload = {}, actor) => {
  if (!isMaintenanceSupervisor(actor)) {
    throw new AppError('Only authorized supervisors can verify maintenance work.', 403);
  }

  const id = assertObjectId(ticketId, 'maintenance ticket');
  const existing = await MaintenanceRequest.findById(id);
  if (!existing) throw new AppError('Maintenance ticket not found.', 404);
  assertActorHotelAccess(actor, existing.hotelId);

  if (existing.status !== MAINTENANCE_STATUS.COMPLETED) {
    throw new AppError(
      `Only completed maintenance tickets can be verified (current status: "${existing.status}").`,
      400
    );
  }

  const approved = payload.approved !== false;
  const before = presentMaintenance(existing);
  const lockKey = existing.roomId ? `room:${existing.roomId}` : `maintenance:${id}`;

  const updated = await withResourceLock(lockKey, async () =>
    runWithTransaction(async (session) => {
      const ticket = await MaintenanceRequest.findById(id, null, sessionOpts(session));
      if (!ticket) throw new AppError('Maintenance ticket not found.', 404);

      ticket.verificationNotes = payload.verificationNotes ?? ticket.verificationNotes;

      if (approved) {
        ticket.verifiedBy = actor.id;
        ticket.verifiedAt = new Date();
        pushWorkHistory(ticket, {
          action: 'maintenance.verified',
          status: MAINTENANCE_STATUS.COMPLETED,
          note: payload.verificationNotes || 'Maintenance completion verified.',
          actor,
        });
      } else {
        ticket.status = MAINTENANCE_STATUS.IN_PROGRESS;
        ticket.completedAt = null;
        ticket.completedBy = null;
        ticket.verifiedBy = null;
        ticket.verifiedAt = null;
        pushWorkHistory(ticket, {
          action: 'maintenance.verificationRejected',
          status: MAINTENANCE_STATUS.IN_PROGRESS,
          note: payload.verificationNotes || 'Verification failed; reopened for further work.',
          actor,
        });
      }

      await ticket.save(sessionOpts(session));

      if (ticket.roomId) {
        await syncRoomMaintenanceState(ticket.roomId, session);
      }

      return ticket;
    })
  );

  await updated.populate(POPULATE_MAINTENANCE);
  const after = presentMaintenance(updated);
  return { ticket: after, before, after };
};

const cancelRequest = async (ticketId, payload, actor) => {
  if (!isMaintenanceSupervisor(actor)) {
    throw new AppError('Only authorized supervisors can cancel maintenance tickets.', 403);
  }
  return updateRequestProgress(
    ticketId,
    {
      status: MAINTENANCE_STATUS.CANCELLED,
      cancellationReason: payload.reason || payload.cancellationReason,
      note: payload.reason || payload.cancellationReason || 'Maintenance ticket cancelled.',
    },
    actor
  );
};

const getRoomMaintenanceHistory = async (roomId, query, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access maintenance history.', 403);
  }
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id).select('_id hotelId roomNumber status housekeepingStatus').lean();
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  const result = await listRequests({ ...query, roomId: id }, actor);
  return {
    room: {
      id: String(room._id),
      roomNumber: room.roomNumber,
      status: room.status,
      housekeepingStatus: room.housekeepingStatus,
    },
    ...result,
  };
};

module.exports = {
  ACTIVE_MAINTENANCE_STATUSES,
  ALLOWED_MAINTENANCE_TRANSITIONS,
  presentMaintenance,
  syncRoomMaintenanceState,
  createRequest,
  listRequests,
  getRequestById,
  assignRequest,
  updateRequestProgress,
  addWorkNote,
  completeRequest,
  verifyRequest,
  cancelRequest,
  getRoomMaintenanceHistory,
};
