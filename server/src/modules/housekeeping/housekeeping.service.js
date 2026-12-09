'use strict';

const HousekeepingTask = require('./housekeeping.model');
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
  HOUSEKEEPING_STATUS,
  HOUSEKEEPING_TASK_TYPE,
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_STATUS,
  NOTIFICATION_TYPE,
  hasPermission,
  hasPermissionGroup,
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

const isHousekeepingSupervisor = (actor) =>
  Boolean(actor && actor.role !== ROLES.GUEST && hasPermission(actor, PERMISSIONS.HOUSEKEEPING_SUPERVISE));
const canReadHousekeeping = (actor) =>
  Boolean(
    actor &&
      actor.role !== ROLES.GUEST &&
      (hasPermission(actor, PERMISSIONS.HOUSEKEEPING_READ) || hasPermission(actor, PERMISSIONS.HOUSEKEEPING_SUPERVISE))
  );
const canWriteHousekeeping = (actor) =>
  Boolean(
    actor &&
      actor.role !== ROLES.GUEST &&
      (hasPermission(actor, PERMISSIONS.HOUSEKEEPING_WRITE) || hasPermission(actor, PERMISSIONS.HOUSEKEEPING_SUPERVISE))
  );
const ACTIVE_HOUSEKEEPING_TASK_STATUSES = [
  HOUSEKEEPING_TASK_STATUS.PENDING,
  HOUSEKEEPING_TASK_STATUS.IN_PROGRESS,
  HOUSEKEEPING_TASK_STATUS.COMPLETED,
];

const TASK_TYPE_ALIASES = Object.freeze({
  checkout_cleaning: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
  checkoutcleaning: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
  checkout: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
  regular_cleaning: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING,
  regularcleaning: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING,
  cleaning: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING,
  deep_cleaning: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING,
  deepcleaning: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING,
  deepclean: HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING,
  room_inspection: HOUSEKEEPING_TASK_TYPE.INSPECTION,
  roominspection: HOUSEKEEPING_TASK_TYPE.INSPECTION,
  inspection: HOUSEKEEPING_TASK_TYPE.INSPECTION,
  maintenance_cleaning: HOUSEKEEPING_TASK_TYPE.MAINTENANCE_CLEANING,
  maintenancecleaning: HOUSEKEEPING_TASK_TYPE.MAINTENANCE_CLEANING,
  turndown: HOUSEKEEPING_TASK_TYPE.TURNDOWN,
  other: HOUSEKEEPING_TASK_TYPE.OTHER,
});

const ALLOWED_TASK_STATUS_TRANSITIONS = Object.freeze({
  [HOUSEKEEPING_TASK_STATUS.PENDING]: [
    HOUSEKEEPING_TASK_STATUS.IN_PROGRESS,
    HOUSEKEEPING_TASK_STATUS.COMPLETED,
    HOUSEKEEPING_TASK_STATUS.SKIPPED,
    HOUSEKEEPING_TASK_STATUS.CANCELLED,
  ],
  [HOUSEKEEPING_TASK_STATUS.IN_PROGRESS]: [
    HOUSEKEEPING_TASK_STATUS.PENDING,
    HOUSEKEEPING_TASK_STATUS.COMPLETED,
    HOUSEKEEPING_TASK_STATUS.SKIPPED,
    HOUSEKEEPING_TASK_STATUS.CANCELLED,
  ],
  [HOUSEKEEPING_TASK_STATUS.COMPLETED]: [
    HOUSEKEEPING_TASK_STATUS.VERIFIED,
    HOUSEKEEPING_TASK_STATUS.IN_PROGRESS,
    HOUSEKEEPING_TASK_STATUS.PENDING,
  ],
  [HOUSEKEEPING_TASK_STATUS.VERIFIED]: [],
  [HOUSEKEEPING_TASK_STATUS.SKIPPED]: [],
  [HOUSEKEEPING_TASK_STATUS.CANCELLED]: [],
});

const HOUSEKEEPING_ALLOWED_SORT_FIELDS = [
  'taskNumber',
  'scheduledDate',
  'priority',
  'status',
  'taskType',
  'createdAt',
  'updatedAt',
];

const POPULATE_TASK = [
  { path: 'hotelId', select: 'name slug' },
  { path: 'roomId', select: 'roomNumber floor status housekeepingStatus roomTypeId' },
  { path: 'assignedTo', select: 'fullName email role phone' },
  { path: 'assignedBy', select: 'fullName email role' },
  { path: 'createdBy', select: 'fullName email role' },
  { path: 'completedBy', select: 'fullName email role' },
  { path: 'verifiedBy', select: 'fullName email role' },
];

const normalizeTaskType = (value) => {
  if (!value) return null;
  const raw = String(value).trim();
  if (Object.values(HOUSEKEEPING_TASK_TYPE).includes(raw)) return raw;
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  return TASK_TYPE_ALIASES[key] || TASK_TYPE_ALIASES[key.replace(/_/g, '')] || null;
};

const presentTask = (task) => {
  const obj = typeof task.toJSON === 'function' ? task.toJSON() : { ...task };
  const hotelRef =
    obj.hotelId && typeof obj.hotelId === 'object' && obj.hotelId.name ? obj.hotelId : null;
  const roomRef =
    obj.roomId && typeof obj.roomId === 'object' && obj.roomId.roomNumber ? obj.roomId : null;
  const assignedRef =
    obj.assignedTo && typeof obj.assignedTo === 'object' && obj.assignedTo.fullName
      ? obj.assignedTo
      : null;
  const verifiedRef =
    obj.verifiedBy && typeof obj.verifiedBy === 'object' && obj.verifiedBy.fullName
      ? obj.verifiedBy
      : null;
  const completedRef =
    obj.completedBy && typeof obj.completedBy === 'object' && obj.completedBy.fullName
      ? obj.completedBy
      : null;

  return {
    id: String(obj._id || obj.id),
    _id: obj._id || obj.id,
    taskNumber: obj.taskNumber,
    hotelId: hotelRef ? String(hotelRef._id || hotelRef.id) : String(obj.hotelId),
    ...(hotelRef ? { hotel: { id: String(hotelRef._id), name: hotelRef.name, slug: hotelRef.slug } } : {}),
    roomId: roomRef ? String(roomRef._id || roomRef.id) : String(obj.roomId),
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
    bookingId: obj.bookingId ? String(obj.bookingId) : null,
    checkInId: obj.checkInId ? String(obj.checkInId) : null,
    assignedTo: assignedRef
      ? String(assignedRef._id || assignedRef.id)
      : obj.assignedTo
      ? String(obj.assignedTo)
      : null,
    ...(assignedRef
      ? {
          assignedStaff: {
            id: String(assignedRef._id),
            fullName: assignedRef.fullName,
            email: assignedRef.email,
            role: assignedRef.role,
          },
        }
      : {}),
    assignedBy: obj.assignedBy ? String(obj.assignedBy._id || obj.assignedBy) : null,
    assignedAt: obj.assignedAt ?? null,
    createdBy: obj.createdBy ? String(obj.createdBy._id || obj.createdBy) : null,
    taskType: obj.taskType,
    priority: obj.priority,
    status: obj.status,
    scheduledDate: obj.scheduledDate,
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
    checklistItems: (obj.checklistItems || []).map((item) => ({
      id: item._id ? String(item._id) : undefined,
      _id: item._id,
      item: item.item,
      isDone: Boolean(item.isDone),
    })),
    notes: obj.notes ?? null,
    supervisorNotes: obj.supervisorNotes ?? null,
    history: (obj.history || []).map((entry) => ({
      id: entry._id ? String(entry._id) : undefined,
      action: entry.action,
      status: entry.status,
      note: entry.note ?? null,
      changedBy: entry.changedBy ? String(entry.changedBy) : null,
      changedByName: entry.changedByName ?? null,
      changedByRole: entry.changedByRole ?? null,
      timestamp: entry.timestamp,
    })),
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
};

const generateTaskNumber = async (hotelId, session = null) => {
  const compactDate = formatDateCompact(new Date());
  const seq = await nextSequence(`housekeeping:${compactDate}`, session);
  return `HK-${compactDate}-${String(seq).padStart(4, '0')}`;
};

const buildTaskHotelFilter = (actor, requestedHotelId = null) => {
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

const assertActorTaskReadAccess = (actor, task) => {
  if (!actor) throw new AppError('Authentication required.', 401);
  if (!canReadHousekeeping(actor)) {
    throw new AppError('Access denied. Insufficient permissions for housekeeping records.', 403);
  }
  assertActorHotelAccess(actor, task.hotelId?._id || task.hotelId);

  if (!isHousekeepingSupervisor(actor)) {
    const assignedId = task.assignedTo?._id || task.assignedTo;
    if (!assignedId || String(assignedId) !== String(actor.id)) {
      throw new AppError('Access denied. You can only view housekeeping tasks assigned to you.', 403);
    }
  }
};

const validateHousekeepingStaffAssignee = async (staffId, hotelId, session = null) => {
  const id = assertObjectId(staffId, 'staff');
  const staff = await User.findById(id, null, sessionOpts(session)).select(
    '_id fullName email role permissionGroups customPermissions hotelIds isActive'
  );
  if (!staff || staff.isActive === false) {
    throw new AppError('Assigned housekeeping staff account does not exist or is inactive.', 404);
  }
  if (!hasPermissionGroup(staff, PERMISSION_GROUPS.HOUSEKEEPING) && !hasPermission(staff, PERMISSIONS.HOUSEKEEPING_WRITE)) {
    throw new AppError('Housekeeping tasks can only be assigned to staff with Housekeeping permissions.', 422, [
      { field: 'assignedTo', message: 'Select an active staff member with Housekeeping permissions.' },
    ]);
  }
  const staffHotels = (staff.hotelIds || []).map(String);
  if (!staffHotels.includes(String(hotelId))) {
    throw new AppError('Selected housekeeping staff member is not assigned to this hotel.', 400, [
      { field: 'assignedTo', message: 'Staff member must belong to the same hotel.' },
    ]);
  }
  return staff;
};

const pushHistory = (task, { action, status, note = null, actor = null }) => {
  task.history.push({
    action,
    status,
    note: note || null,
    changedBy: actor?.id || null,
    changedByName: actor?.fullName || actor?.email || 'System',
    changedByRole: actor?.role || 'system',
    timestamp: new Date(),
  });
};

const createCheckoutHousekeepingTask = async ({
  hotelId,
  roomId,
  bookingId = null,
  checkInId = null,
  actor = null,
  notes = null,
  session = null,
}) => {
  const existing = await HousekeepingTask.findOne(
    {
      roomId,
      ...(checkInId ? { checkInId } : {}),
      taskType: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
      status: { $in: [HOUSEKEEPING_TASK_STATUS.PENDING, HOUSEKEEPING_TASK_STATUS.IN_PROGRESS] },
    },
    null,
    sessionOpts(session)
  );
  if (existing) return existing;

  const taskNumber = await generateTaskNumber(hotelId, session);
  const now = new Date();
  const [task] = await HousekeepingTask.create(
    [
      {
        taskNumber,
        hotelId,
        roomId,
        bookingId,
        checkInId,
        assignedTo: null,
        createdBy: actor?.id || null,
        taskType: HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
        priority: HOUSEKEEPING_PRIORITY.HIGH,
        status: HOUSEKEEPING_TASK_STATUS.PENDING,
        scheduledDate: now,
        notes: notes || 'Automatic checkout cleaning generated on guest departure.',
        history: [
          {
            action: 'task.autoGeneratedOnCheckout',
            status: HOUSEKEEPING_TASK_STATUS.PENDING,
            note: notes || 'Generated automatically on guest check-out.',
            changedBy: actor?.id || null,
            changedByName: actor?.fullName || actor?.email || 'System',
            changedByRole: actor?.role || 'system',
            timestamp: now,
          },
        ],
      },
    ],
    sessionOpts(session)
  );

  return task;
};

const createTask = async (payload, actor, verifiedHotelId = null) => {
  if (!isHousekeepingSupervisor(actor)) {
    throw new AppError('Only authorized supervisors can create housekeeping tasks.', 403);
  }

  const roomId = assertObjectId(payload.roomId, 'room');
  const room = await Room.findById(roomId);
  if (!room) throw new AppError('Selected room does not exist.', 404);
  if (room.isActive === false) {
    throw new AppError('Cannot create a housekeeping task for an inactive room.', 400);
  }

  const targetHotelId = verifiedHotelId || payload.hotelId || String(room.hotelId);
  assertObjectId(targetHotelId, 'hotel');
  if (String(room.hotelId) !== String(targetHotelId)) {
    throw new AppError('Selected room belongs to a different hotel.', 400);
  }
  assertActorHotelAccess(actor, targetHotelId);

  const hotel = await Hotel.findById(targetHotelId).select('_id isActive').lean();
  if (!hotel || hotel.isActive === false) {
    throw new AppError('Selected hotel does not exist or is inactive.', 400);
  }

  const taskType = normalizeTaskType(payload.taskType);
  if (!taskType) {
    throw new AppError('Invalid housekeeping task type.', 422, [
      { field: 'taskType', message: 'Provide a valid housekeeping task type.' },
    ]);
  }

  let assignee = null;
  if (payload.assignedTo) {
    assignee = await validateHousekeepingStaffAssignee(payload.assignedTo, targetHotelId);
  }

  const checklistItems = Array.isArray(payload.checklistItems)
    ? payload.checklistItems
        .map((entry) =>
          typeof entry === 'string'
            ? { item: entry.trim(), isDone: false }
            : { item: String(entry?.item || '').trim(), isDone: Boolean(entry?.isDone) }
        )
        .filter((entry) => entry.item.length > 0)
    : [];

  const created = await withResourceLock(`room:${roomId}`, async () =>
    runWithTransaction(async (session) => {
      const freshRoom = await Room.findById(roomId, null, sessionOpts(session));
      if (!freshRoom) throw new AppError('Room not found.', 404);

      const taskNumber = await generateTaskNumber(targetHotelId, session);
      const now = new Date();

      const task = new HousekeepingTask({
        taskNumber,
        hotelId: targetHotelId,
        roomId: freshRoom._id,
        bookingId: payload.bookingId || null,
        assignedTo: assignee ? assignee._id : null,
        assignedBy: assignee ? actor.id : null,
        assignedAt: assignee ? now : null,
        createdBy: actor.id,
        taskType,
        priority: payload.priority || HOUSEKEEPING_PRIORITY.MEDIUM,
        status: HOUSEKEEPING_TASK_STATUS.PENDING,
        scheduledDate: payload.scheduledDate ? new Date(payload.scheduledDate) : now,
        checklistItems,
        notes: payload.notes ?? null,
      });

      pushHistory(task, {
        action: assignee ? 'task.createdAndAssigned' : 'task.created',
        status: HOUSEKEEPING_TASK_STATUS.PENDING,
        note: assignee
          ? `Assigned to ${assignee.fullName}${payload.notes ? ` — ${payload.notes}` : ''}`
          : payload.notes || null,
        actor,
      });

      await task.save(sessionOpts(session));

      // Cleaning tasks require verification before the room is considered clean again.
      if (
        [
          HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING,
          HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING,
          HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING,
          HOUSEKEEPING_TASK_TYPE.MAINTENANCE_CLEANING,
        ].includes(taskType) &&
        freshRoom.housekeepingStatus === HOUSEKEEPING_STATUS.CLEAN
      ) {
        freshRoom.housekeepingStatus = HOUSEKEEPING_STATUS.DIRTY;
        await freshRoom.save(sessionOpts(session));
      } else if (
        taskType === HOUSEKEEPING_TASK_TYPE.INSPECTION &&
        freshRoom.housekeepingStatus === HOUSEKEEPING_STATUS.CLEAN
      ) {
        freshRoom.housekeepingStatus = HOUSEKEEPING_STATUS.INSPECTING;
        await freshRoom.save(sessionOpts(session));
      }

      return task;
    })
  );

  await created.populate(POPULATE_TASK);

  if (assignee) {
    await notifyStaffUser({
      userId: assignee._id,
      role: assignee.role,
      hotelId: targetHotelId,
      type: NOTIFICATION_TYPE.HOUSEKEEPING,
      title: `Housekeeping Task Assigned — Room ${room.roomNumber}`,
      message: `${created.taskNumber} (${taskType}, ${created.priority} priority) has been assigned to you.`,
      link: `/housekeeping/tasks/${created._id}`,
      metadata: { taskId: String(created._id), roomId: String(room._id), taskNumber: created.taskNumber },
      createdBy: actor.id,
    });
  }

  return presentTask(created);
};

const listTasks = async (query, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access housekeeping tasks.', 403);
  }

  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, HOUSEKEEPING_ALLOWED_SORT_FIELDS, '-scheduledDate');

  const conditions = [buildTaskHotelFilter(actor, query.hotelId || null)];

  if (!isHousekeepingSupervisor(actor)) {
    conditions.push({ assignedTo: actor.id });
  } else if (query.assignedTo) {
    conditions.push({ assignedTo: assertObjectId(query.assignedTo, 'staff') });
  } else if (parseBooleanQuery(query.unassigned) === true) {
    conditions.push({ assignedTo: null });
  }

  if (query.roomId) conditions.push({ roomId: assertObjectId(query.roomId, 'room') });
  if (query.status) {
    const statuses = String(query.status)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    conditions.push(statuses.length > 1 ? { status: { $in: statuses } } : { status: statuses[0] });
  }
  if (query.priority) conditions.push({ priority: query.priority });
  if (query.taskType) {
    const normalizedType = normalizeTaskType(query.taskType);
    if (normalizedType) conditions.push({ taskType: normalizedType });
    else conditions.push({ taskType: query.taskType });
  }

  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lte = new Date(query.to);
    conditions.push({ scheduledDate: range });
  }

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    const matchingRooms = await Room.find({ roomNumber: term }).select('_id').lean();
    conditions.push({
      $or: [
        { taskNumber: term },
        { notes: term },
        { supervisorNotes: term },
        ...(matchingRooms.length > 0 ? [{ roomId: { $in: matchingRooms.map((r) => r._id) } }] : []),
      ],
    });
  }

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [tasks, totalCount] = await Promise.all([
    HousekeepingTask.find(filter)
      .populate(POPULATE_TASK)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    HousekeepingTask.countDocuments(filter),
  ]);

  return {
    tasks: tasks.map(presentTask),
    page,
    limit,
    totalCount,
  };
};

const getMyTasks = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, HOUSEKEEPING_ALLOWED_SORT_FIELDS, '-scheduledDate');
  const filter = { assignedTo: actor.id };

  if (query.hotelId) {
    assertActorHotelAccess(actor, query.hotelId);
    filter.hotelId = query.hotelId;
  }
  if (query.status) {
    const statuses = String(query.status)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }
  if (query.priority) filter.priority = query.priority;
  if (query.taskType) {
    filter.taskType = normalizeTaskType(query.taskType) || query.taskType;
  }

  const [tasks, totalCount] = await Promise.all([
    HousekeepingTask.find(filter)
      .populate(POPULATE_TASK)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    HousekeepingTask.countDocuments(filter),
  ]);

  return {
    tasks: tasks.map(presentTask),
    page,
    limit,
    totalCount,
  };
};

const getTaskById = async (taskId, actor) => {
  const id = assertObjectId(taskId, 'housekeeping task');
  const task = await HousekeepingTask.findById(id).populate(POPULATE_TASK);
  if (!task) throw new AppError('Housekeeping task not found.', 404);

  assertActorTaskReadAccess(actor, task);
  return presentTask(task);
};

const assignTask = async (taskId, payload, actor) => {
  if (!isHousekeepingSupervisor(actor)) {
    throw new AppError('Only authorized supervisors can assign housekeeping tasks.', 403);
  }

  const id = assertObjectId(taskId, 'housekeeping task');
  const existing = await HousekeepingTask.findById(id);
  if (!existing) throw new AppError('Housekeeping task not found.', 404);

  assertActorHotelAccess(actor, existing.hotelId);

  if (
    [
      HOUSEKEEPING_TASK_STATUS.VERIFIED,
      HOUSEKEEPING_TASK_STATUS.SKIPPED,
      HOUSEKEEPING_TASK_STATUS.CANCELLED,
    ].includes(existing.status)
  ) {
    throw new AppError(
      `Cannot assign a housekeeping task in "${existing.status}" status.`,
      400
    );
  }

  const assignee = await validateHousekeepingStaffAssignee(payload.assignedTo, existing.hotelId);
  const before = presentTask(existing);

  existing.assignedTo = assignee._id;
  existing.assignedBy = actor.id;
  existing.assignedAt = new Date();
  if (payload.priority) existing.priority = payload.priority;
  if (payload.notes) existing.notes = payload.notes;

  pushHistory(existing, {
    action: 'task.assigned',
    status: existing.status,
    note: `Assigned to ${assignee.fullName}${payload.notes ? ` — ${payload.notes}` : ''}`,
    actor,
  });

  await existing.save();
  await existing.populate(POPULATE_TASK);
  const after = presentTask(existing);

  await notifyStaffUser({
    userId: assignee._id,
    role: assignee.role,
    hotelId: existing.hotelId,
    type: NOTIFICATION_TYPE.HOUSEKEEPING,
    title: `Housekeeping Task Assigned — Room ${after.room?.roomNumber || ''}`.trim(),
    message: `${existing.taskNumber} (${existing.taskType}, ${existing.priority} priority) has been assigned to you.`,
    link: `/staff/housekeeping`,
    metadata: { taskId: String(existing._id), roomId: after.roomId, taskNumber: existing.taskNumber },
    createdBy: actor.id,
  });

  return { task: after, before, after };
};

const updateTaskProgress = async (taskId, payload, actor) => {
  if (!canWriteHousekeeping(actor)) {
    throw new AppError('You are not authorized to update housekeeping tasks.', 403);
  }

  const id = assertObjectId(taskId, 'housekeeping task');
  const existing = await HousekeepingTask.findById(id);
  if (!existing) throw new AppError('Housekeeping task not found.', 404);

  assertActorHotelAccess(actor, existing.hotelId);

  if (!isHousekeepingSupervisor(actor)) {
    if (!existing.assignedTo || String(existing.assignedTo) !== String(actor.id)) {
      throw new AppError(
        'Access denied. Housekeeping staff can only update tasks assigned to them.',
        403
      );
    }
    if (
      payload.status &&
      [HOUSEKEEPING_TASK_STATUS.CANCELLED, HOUSEKEEPING_TASK_STATUS.VERIFIED].includes(payload.status)
    ) {
      throw new AppError(
        'Housekeeping staff cannot verify or cancel tasks. Supervisor authorization is required.',
        403
      );
    }
    if (payload.priority !== undefined || payload.scheduledDate !== undefined) {
      throw new AppError('Only supervisors can change task priority or scheduled date.', 403);
    }
  }

  if (payload.status === HOUSEKEEPING_TASK_STATUS.VERIFIED) {
    throw new AppError('Use the supervisor verification endpoint to verify completed tasks.', 400);
  }

  const before = presentTask(existing);

  const updated = await withResourceLock([`housekeeping:${id}`, `room:${existing.roomId}`], async () =>
    runWithTransaction(async (session) => {
      const task = await HousekeepingTask.findById(id, null, sessionOpts(session));
      if (!task) throw new AppError('Housekeeping task not found.', 404);

      if (
        [
          HOUSEKEEPING_TASK_STATUS.VERIFIED,
          HOUSEKEEPING_TASK_STATUS.SKIPPED,
          HOUSEKEEPING_TASK_STATUS.CANCELLED,
        ].includes(task.status)
      ) {
        throw new AppError(`Cannot modify a task in "${task.status}" status.`, 400);
      }

      if (Array.isArray(payload.checklistItems)) {
        task.checklistItems = payload.checklistItems.map((entry) => ({
          ...(entry._id ? { _id: entry._id } : {}),
          item: String(entry.item || '').trim(),
          isDone: Boolean(entry.isDone),
        }));
      }

      if (payload.notes !== undefined) {
        task.notes = payload.notes;
      }
      if (payload.priority !== undefined) {
        task.priority = payload.priority;
      }
      if (payload.scheduledDate !== undefined) {
        task.scheduledDate = new Date(payload.scheduledDate);
      }

      const nextStatus = payload.status;
      if (nextStatus && nextStatus !== task.status) {
        const allowed = ALLOWED_TASK_STATUS_TRANSITIONS[task.status] || [];
        if (!allowed.includes(nextStatus)) {
          throw new AppError(
            `Invalid housekeeping task status transition from "${task.status}" to "${nextStatus}".`,
            400
          );
        }

        if (nextStatus === HOUSEKEEPING_TASK_STATUS.COMPLETED) {
          const incomplete = (task.checklistItems || []).filter((item) => !item.isDone);
          if (incomplete.length > 0) {
            throw new AppError(
              'All checklist items must be marked complete before completing this task.',
              422,
              [{ field: 'checklistItems', message: `${incomplete.length} checklist item(s) remain incomplete.` }]
            );
          }
          const now = new Date();
          if (!task.startedAt) task.startedAt = now;
          task.completedAt = now;
          task.completedBy = actor.id;
        } else if (nextStatus === HOUSEKEEPING_TASK_STATUS.IN_PROGRESS) {
          task.startedAt = task.startedAt || new Date();
          task.completedAt = null;
          task.completedBy = null;
        }

        task.status = nextStatus;

        const room = await Room.findById(task.roomId, null, sessionOpts(session));
        if (room) {
          if (
            nextStatus === HOUSEKEEPING_TASK_STATUS.COMPLETED &&
            room.housekeepingStatus !== HOUSEKEEPING_STATUS.OUT_OF_SERVICE
          ) {
            // Room requires supervisor verification before becoming clean.
            room.housekeepingStatus = HOUSEKEEPING_STATUS.INSPECTING;
            await room.save(sessionOpts(session));
          } else if (
            nextStatus === HOUSEKEEPING_TASK_STATUS.IN_PROGRESS &&
            room.housekeepingStatus === HOUSEKEEPING_STATUS.CLEAN
          ) {
            room.housekeepingStatus = HOUSEKEEPING_STATUS.DIRTY;
            await room.save(sessionOpts(session));
          }
        }
      }

      pushHistory(task, {
        action:
          nextStatus === HOUSEKEEPING_TASK_STATUS.COMPLETED
            ? 'task.completed'
            : nextStatus
            ? `task.status.${nextStatus}`
            : 'task.progressUpdated',
        status: task.status,
        note: payload.notes ?? null,
        actor,
      });

      await task.save(sessionOpts(session));
      return task;
    })
  );

  await updated.populate(POPULATE_TASK);
  const after = presentTask(updated);

  if (after.status === HOUSEKEEPING_TASK_STATUS.COMPLETED && before.status !== HOUSEKEEPING_TASK_STATUS.COMPLETED) {
    await notifyHotelStaffRoles({
      hotelId: after.hotelId,
      roles: [ROLES.HOTEL_ADMIN],
      permissionGroups: [PERMISSION_GROUPS.OPERATIONS],
      type: NOTIFICATION_TYPE.HOUSEKEEPING,
      title: `Room ${after.room?.roomNumber || ''} Ready for Inspection`.trim(),
      message: `${after.taskNumber} was completed by ${actor.fullName || actor.email} and awaits supervisor verification.`,
      link: `/staff/housekeeping`,
      metadata: { taskId: after.id, roomId: after.roomId, taskNumber: after.taskNumber },
      excludeUserId: actor.id,
      createdBy: actor.id,
    });
  }

  return { task: after, before, after };
};

const verifyTask = async (taskId, payload = {}, actor) => {
  if (!isHousekeepingSupervisor(actor)) {
    throw new AppError(
      'Only authorized supervisors can verify housekeeping tasks.',
      403
    );
  }

  const id = assertObjectId(taskId, 'housekeeping task');
  const existing = await HousekeepingTask.findById(id);
  if (!existing) throw new AppError('Housekeeping task not found.', 404);

  assertActorHotelAccess(actor, existing.hotelId);

  const before = presentTask(existing);
  const approved = payload.approved !== false;

  const updated = await withResourceLock([`housekeeping:${id}`, `room:${existing.roomId}`], async () =>
    runWithTransaction(async (session) => {
      const task = await HousekeepingTask.findById(id, null, sessionOpts(session));
      if (!task) throw new AppError('Housekeeping task not found.', 404);

      if (task.status !== HOUSEKEEPING_TASK_STATUS.COMPLETED) {
        throw new AppError(
          `Only completed tasks can be inspected and verified (current status: "${task.status}").`,
          400
        );
      }

      const now = new Date();
      task.supervisorNotes = payload.supervisorNotes ?? task.supervisorNotes;

      const room = await Room.findById(task.roomId, null, sessionOpts(session));

      if (approved) {
        task.status = HOUSEKEEPING_TASK_STATUS.VERIFIED;
        task.verifiedBy = actor.id;
        task.verifiedAt = now;

        pushHistory(task, {
          action: 'task.verified',
          status: HOUSEKEEPING_TASK_STATUS.VERIFIED,
          note: payload.supervisorNotes || 'Inspection passed and verified.',
          actor,
        });

        await task.save(sessionOpts(session));

        if (room && room.housekeepingStatus !== HOUSEKEEPING_STATUS.OUT_OF_SERVICE) {
          const remainingOpenTasks = await HousekeepingTask.exists({
            _id: { $ne: task._id },
            roomId: room._id,
            status: { $in: ACTIVE_HOUSEKEEPING_TASK_STATUSES },
          }).session(session || null);

          if (!remainingOpenTasks) {
            // Keep room.status (occupancy) untouched; only housekeepingStatus transitions to clean.
            room.housekeepingStatus = HOUSEKEEPING_STATUS.CLEAN;
            await room.save(sessionOpts(session));
          }
        }
      } else {
        task.status = HOUSEKEEPING_TASK_STATUS.IN_PROGRESS;
        task.completedAt = null;
        task.completedBy = null;
        task.verifiedBy = null;
        task.verifiedAt = null;

        pushHistory(task, {
          action: 'task.inspectionRejected',
          status: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS,
          note: payload.supervisorNotes || 'Inspection did not pass; rework requested.',
          actor,
        });

        await task.save(sessionOpts(session));

        if (room && room.housekeepingStatus !== HOUSEKEEPING_STATUS.OUT_OF_SERVICE) {
          room.housekeepingStatus = HOUSEKEEPING_STATUS.DIRTY;
          await room.save(sessionOpts(session));
        }
      }

      return task;
    })
  );

  await updated.populate(POPULATE_TASK);
  const after = presentTask(updated);

  if (after.assignedTo) {
    await notifyStaffUser({
      userId: after.assignedTo,
      role: ROLES.STAFF,
      hotelId: after.hotelId,
      type: NOTIFICATION_TYPE.HOUSEKEEPING,
      title: approved
        ? `Task Verified — Room ${after.room?.roomNumber || ''}`.trim()
        : `Rework Requested — Room ${after.room?.roomNumber || ''}`.trim(),
      message: approved
        ? `${after.taskNumber} passed supervisor inspection.`
        : `${after.taskNumber} requires rework: ${after.supervisorNotes || 'Check supervisor notes.'}`,
      link: `/staff/housekeeping`,
      metadata: { taskId: after.id, roomId: after.roomId, approved },
      createdBy: actor.id,
    });
  }

  return { task: after, before, after };
};

const getRoomCleaningHistory = async (roomId, query, actor) => {
  if (actor.role === ROLES.GUEST) {
    throw new AppError('Guests cannot access room cleaning history.', 403);
  }
  const id = assertObjectId(roomId, 'room');
  const room = await Room.findById(id).select('_id hotelId roomNumber housekeepingStatus status').lean();
  if (!room) throw new AppError('Room not found.', 404);

  assertActorHotelAccess(actor, room.hotelId);

  const result = await listTasks({ ...query, roomId: id }, actor);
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

const getStaffAssignments = async (staffId, query, actor) => {
  if (!isHousekeepingSupervisor(actor) && String(actor.id) !== String(staffId)) {
    throw new AppError('Only supervisors can view other staff members’ assignments.', 403);
  }

  const id = assertObjectId(staffId, 'staff');
  const staff = await User.findById(id).select('_id fullName email role hotelIds isActive').lean();
  if (!staff) throw new AppError('Staff member not found.', 404);

  if (actor.role !== ROLES.SUPER_ADMIN) {
    const actorHotels = new Set((actor.hotelIds || []).map(String));
    const sharesHotel = (staff.hotelIds || []).some((hid) => actorHotels.has(String(hid)));
    if (!sharesHotel) {
      throw new AppError('Access denied. This staff member does not belong to your hotel.', 403);
    }
  }

  const result = await listTasks({ ...query, assignedTo: id }, actor);
  return {
    staff: {
      id: String(staff._id),
      fullName: staff.fullName,
      email: staff.email,
      role: staff.role,
      isActive: staff.isActive !== false,
    },
    ...result,
  };
};

module.exports = {
  ACTIVE_HOUSEKEEPING_TASK_STATUSES,
  ALLOWED_TASK_STATUS_TRANSITIONS,
  normalizeTaskType,
  presentTask,
  createCheckoutHousekeepingTask,
  createTask,
  listTasks,
  getMyTasks,
  getTaskById,
  assignTask,
  updateTaskProgress,
  verifyTask,
  getRoomCleaningHistory,
  getStaffAssignments,
};
