'use strict';

const User = require('./users.model');
const Hotel = require('../hotels/hotels.model');
const RefreshToken = require('../auth/auth.model');
const AppError = require('../../utils/AppError');
const {
  ROLES,
  STAFF_ROLES,
  LEGACY_ROLES,
  ROLE_LABELS,
  ROLE_HIERARCHY,
  PERMISSION_GROUP_LIST,
  PERMISSION_GROUP_META,
  PERMISSION_GROUP_PERMISSIONS,
  STAFF_GRANTABLE_PERMISSIONS,
  normalizeRoleAndGroups,
  resolveUserPermissions,
} = require('../../config/constants');
const { paginate, buildSort } = require('../../utils/pagination');
const { escapeRegex, parseBooleanQuery, assertObjectId } = require('../../utils/queryHelpers');
const { normalizeCloudinaryImageUrl } = require('../../utils/imagePolicy');
const { uploadImageFile, deleteStoredImage } = require('../../utils/mediaStorage');

const USER_ALLOWED_SORT_FIELDS = ['fullName', 'email', 'role', 'lastLogin', 'createdAt', 'updatedAt'];

const initials = (name = '') =>
  String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U';

const roleRank = (role) => {
  const normalized = normalizeRoleAndGroups({ role }).role;
  return ROLE_HIERARCHY.indexOf(normalized);
};

const normalizeHotelIdList = (hotelIds = []) =>
  [...new Set((hotelIds || []).map((h) => String(h?._id || h)).filter(Boolean))];

const normalizePermissionGroups = (groups = []) =>
  [...new Set((Array.isArray(groups) ? groups : []).filter((g) => PERMISSION_GROUP_LIST.includes(g)))];

const normalizeCustomPermissions = (perms = []) =>
  [...new Set((Array.isArray(perms) ? perms : []).filter((p) => STAFF_GRANTABLE_PERMISSIONS.includes(p)))];

const loadHotelsMapForUsers = async (users = []) => {
  const allHotelIds = [...new Set(users.flatMap((u) => normalizeHotelIdList(u?.hotelIds)))];
  if (allHotelIds.length === 0) return new Map();
  const docs = await Hotel.find({ _id: { $in: allHotelIds } })
    .select('_id name slug address')
    .lean();
  return new Map(
    docs.map((h) => [
      String(h._id),
      {
        id: String(h._id),
        name: h.name,
        slug: h.slug || null,
        city: h.address?.city || null,
      },
    ])
  );
};

/**
 * presentStaffUser – the only shape staff account data leaves the API in.
 * Deliberately matches the fields used by client/src/context/AuthContext.jsx.
 */
const presentStaffUser = (user, hotelsById = null) => {
  const id = String(user._id || user.id);
  const hotelIds = normalizeHotelIdList(user.hotelIds);
  const hotels = hotelsById
    ? hotelIds.map((hid) => hotelsById.get(hid)).filter(Boolean)
    : Array.isArray(user.hotels)
      ? user.hotels
      : [];
  const normalized = normalizeRoleAndGroups(user);
  const permissions = resolveUserPermissions(user);
  const permissionGroups = normalized.role === ROLES.STAFF ? normalized.permissionGroups : [];
  const customPermissions = normalized.role === ROLES.STAFF ? normalized.customPermissions : [];

  return {
    id,
    userId: id,
    guestId: null,
    fullName: user.fullName,
    email: user.email,
    username: user.username || null,
    phone: user.phone || null,
    avatar: normalizeCloudinaryImageUrl(user.avatar) || null,
    role: normalized.role,
    roleLabel: ROLE_LABELS[normalized.role] || normalized.role,
    permissionGroups,
    permissionGroupLabels: permissionGroups.map(
      (g) => PERMISSION_GROUP_META[g]?.label || g
    ),
    customPermissions,
    permissions,
    hotelIds,
    hotels,
    isActive: user.isActive !== false,
    lastLogin: user.lastLogin || null,
    avatarInitials: initials(user.fullName),
    type: 'staff',
    createdAt: user.createdAt || null,
    updatedAt: user.updatedAt || null,
  };
};

const normalizeIdentifier = (identifier = '') => String(identifier).trim().toLowerCase();

/**
 * findStaffByIdentifier – email or username lookup including the hidden
 * credential fields required by the login flow.
 */
const findStaffByIdentifier = (identifier) => {
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return null;

  return User.findOne({
    role: { $in: STAFF_ROLES },
    $or: [{ email: normalized }, { username: normalized }],
  })
    .select('+passwordHash +tokenVersion');
};

const revokeUserSessions = async (user) => {
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
};

const assertRoleAssignableByActor = (actor, targetRole) => {
  if (!STAFF_ROLES.includes(targetRole)) {
    throw new AppError('Invalid staff role.', 422);
  }
  if (roleRank(targetRole) >= roleRank(actor.role)) {
    throw new AppError('You cannot assign a role equal to or higher than your own.', 403);
  }
};

const assertActorCanManageTargetUser = (actor, targetUser) => {
  if (String(actor.id) === String(targetUser._id)) {
    throw new AppError('You cannot modify your own role, hotel assignments, or account status.', 403);
  }
  if (targetUser.role === ROLES.SUPER_ADMIN) {
    throw new AppError('Super Admin accounts cannot be modified or deactivated through staff management.', 403);
  }
  if (actor.role !== ROLES.SUPER_ADMIN && roleRank(targetUser.role) >= roleRank(actor.role)) {
    throw new AppError('You cannot modify a user with a role equal to or higher than your own.', 403);
  }

  if (actor.role !== ROLES.SUPER_ADMIN) {
    const actorHotels = new Set(normalizeHotelIdList(actor.hotelIds));
    const targetHotels = normalizeHotelIdList(targetUser.hotelIds);
    const sharesHotel = targetHotels.some((hid) => actorHotels.has(hid));
    if (!sharesHotel) {
      throw new AppError('Access denied. This staff member does not belong to your assigned hotel.', 403);
    }
    const hasUnmanagedHotels = targetHotels.some((hid) => !actorHotels.has(hid));
    if (hasUnmanagedHotels) {
      throw new AppError(
        'Access denied. Staff assigned across other hotels can only be modified by a Super Admin.',
        403
      );
    }
  }
};

const resolveAndValidateHotels = async ({ rawHotelIds, rawHotelId, actor, required = true }) => {
  let candidateIds = Array.isArray(rawHotelIds) ? [...rawHotelIds] : [];
  if (rawHotelId) candidateIds.push(rawHotelId);
  candidateIds = [...new Set(candidateIds.map((id) => String(id).trim()).filter(Boolean))];

  if (candidateIds.length === 0 && actor.role !== ROLES.SUPER_ADMIN) {
    const actorHotels = normalizeHotelIdList(actor.hotelIds);
    if (actorHotels.length === 1) {
      candidateIds = [actorHotels[0]];
    }
  }

  if (required && candidateIds.length === 0) {
    throw new AppError('At least one assigned hotel is required for this staff role.', 422, [
      { field: 'hotelIds', message: 'Select at least one valid hotel.' },
    ]);
  }

  if (actor.role !== ROLES.SUPER_ADMIN) {
    const actorHotels = new Set(normalizeHotelIdList(actor.hotelIds));
    const unauthorized = candidateIds.filter((id) => !actorHotels.has(id));
    if (unauthorized.length > 0) {
      throw new AppError('Access denied. You can only assign staff to your own hotel(s).', 403);
    }
  }

  if (candidateIds.length > 0) {
    const hotels = await Hotel.find({ _id: { $in: candidateIds } }).select('_id isActive').lean();
    if (hotels.length !== candidateIds.length) {
      throw new AppError('One or more selected hotels do not exist.', 404, [
        { field: 'hotelIds', message: 'One or more hotels could not be found.' },
      ]);
    }
    const inactive = hotels.filter((h) => h.isActive === false);
    if (inactive.length > 0) {
      throw new AppError('Cannot assign staff to an inactive hotel.', 400, [
        { field: 'hotelIds', message: 'All assigned hotels must be active.' },
      ]);
    }
  }

  return candidateIds;
};

const assertUniqueEmailAndUsername = async ({ email, username, excludeUserId = null }) => {
  if (email) {
    const normalizedEmail = normalizeIdentifier(email);
    const staffDup = await User.exists({
      email: normalizedEmail,
      ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {}),
    });
    if (staffDup) {
      throw new AppError('An account with that email address already exists.', 409, [
        { field: 'email', message: 'This email address is already registered.' },
      ]);
    }
  }

  if (username) {
    const normalizedUsername = normalizeIdentifier(username);
    const staffDup = await User.exists({
      username: normalizedUsername,
      ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {}),
    });
    if (staffDup) {
      throw new AppError('That username is already taken.', 409, [
        { field: 'username', message: 'This username is already taken.' },
      ]);
    }
  }
};

const getAssignableRoles = (actor) => {
  const actorRank = roleRank(actor.role);
  const assignable = STAFF_ROLES.filter((role) => roleRank(role) < actorRank);
  return assignable.map((role) => ({
    role,
    label: ROLE_LABELS[role] || role,
    permissions: resolveUserPermissions({ role }),
  }));
};

const getAssignableMetadata = (actor) => ({
  roles: getAssignableRoles(actor),
  permissionGroups: PERMISSION_GROUP_LIST.map((key) => ({
    ...PERMISSION_GROUP_META[key],
    permissions: PERMISSION_GROUP_PERMISSIONS[key] || [],
  })),
  grantablePermissions: STAFF_GRANTABLE_PERMISSIONS,
});

const createStaffUser = async (payload, actor) => {
  assertRoleAssignableByActor(actor, payload.role);

  const email = normalizeIdentifier(payload.email);
  const username = payload.username ? normalizeIdentifier(payload.username) : null;

  await assertUniqueEmailAndUsername({ email, username });

  const hotelIds = await resolveAndValidateHotels({
    rawHotelIds: payload.hotelIds,
    rawHotelId: payload.hotelId,
    actor,
    required: payload.role !== ROLES.SUPER_ADMIN,
  });

  const permissionGroups =
    payload.role === ROLES.STAFF ? normalizePermissionGroups(payload.permissionGroups) : [];
  const customPermissions =
    payload.role === ROLES.STAFF ? normalizeCustomPermissions(payload.customPermissions) : [];

  if (payload.role === ROLES.STAFF && permissionGroups.length === 0 && customPermissions.length === 0) {
    throw new AppError('Select at least one permission group for a Staff account.', 422, [
      { field: 'permissionGroups', message: 'Choose Front Desk, Housekeeping, or Operations.' },
    ]);
  }

  const user = await User.create({
    fullName: payload.fullName,
    email,
    ...(username ? { username } : {}),
    passwordHash: payload.password,
    role: payload.role,
    permissionGroups,
    customPermissions,
    hotelIds,
    phone: payload.phone ?? null,
    avatar: normalizeCloudinaryImageUrl(payload.avatar) || null,
    isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
    createdBy: actor.id,
  });

  return presentStaffUser(user);
};

const listStaffUsers = async (query, actor) => {
  const { page, limit, skip } = paginate(query);
  const sort = buildSort(query.sort, USER_ALLOWED_SORT_FIELDS, '-createdAt');

  const filter = {};
  const actorHotels = normalizeHotelIdList(actor.hotelIds);

  if (actor.role !== ROLES.SUPER_ADMIN) {
    // Non-superAdmins only view staff in their assigned hotels and never superAdmins.
    filter.role = { $ne: ROLES.SUPER_ADMIN };
    if (query.hotelId) {
      const requested = String(query.hotelId);
      if (!actorHotels.includes(requested)) {
        throw new AppError('Access denied. You are not authorised for this hotel.', 403);
      }
      filter.hotelIds = requested;
    } else {
      filter.hotelIds = { $in: actorHotels };
    }
  } else if (query.hotelId) {
    filter.hotelIds = String(query.hotelId);
  }

  if (query.role) {
    if (actor.role !== ROLES.SUPER_ADMIN && query.role === ROLES.SUPER_ADMIN) {
      throw new AppError('Access denied. Cannot query Super Admin accounts.', 403);
    }
    if (query.role === ROLES.STAFF) {
      filter.role = { $in: [ROLES.STAFF, ...Object.values(LEGACY_ROLES)] };
    } else {
      filter.role = query.role;
    }
  }

  if (query.permissionGroup) {
    filter.permissionGroups = query.permissionGroup;
  }

  const activeFilter = parseBooleanQuery(query.isActive);
  if (activeFilter !== undefined) filter.isActive = activeFilter;

  const search = query.q || query.search;
  if (search && String(search).trim()) {
    const term = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ fullName: term }, { email: term }, { username: term }, { phone: term }];
  }

  const [users, totalCount] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  const hotelsById = await loadHotelsMapForUsers(users);
  return {
    users: users.map((u) => presentStaffUser(u, hotelsById)),
    page,
    limit,
    totalCount,
  };
};

const getStaffUserById = async (userId, actor) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id);
  if (!user) throw new AppError('Staff user not found.', 404);

  if (actor.role !== ROLES.SUPER_ADMIN && String(actor.id) !== String(user._id)) {
    if (user.role === ROLES.SUPER_ADMIN) {
      throw new AppError('Access denied.', 403);
    }
    const actorHotels = new Set(normalizeHotelIdList(actor.hotelIds));
    const sharesHotel = normalizeHotelIdList(user.hotelIds).some((hid) => actorHotels.has(hid));
    if (!sharesHotel) {
      throw new AppError('Access denied. This staff member does not belong to your assigned hotel.', 403);
    }
  }

  const hotelsById = await loadHotelsMapForUsers([user]);
  return presentStaffUser(user, hotelsById);
};

const updateMyProfile = async (actorId, payload) => {
  const user = await User.findById(actorId);
  if (!user) throw new AppError('Staff account not found.', 404);

  const hotelsById = await loadHotelsMapForUsers([user]);
  const before = presentStaffUser(user, hotelsById);

  if (payload.fullName !== undefined) user.fullName = payload.fullName;
  if (payload.phone !== undefined) user.phone = payload.phone;
  if (payload.avatar !== undefined) {
    user.avatar = normalizeCloudinaryImageUrl(payload.avatar) || null;
  }

  await user.save();
  const after = presentStaffUser(user, hotelsById);
  return { user: after, before, after };
};

const uploadMyAvatar = async (actorId, file) => {
  const user = await User.findById(actorId);
  if (!user) throw new AppError('Staff account not found.', 404);
  if (!file) throw new AppError('Profile photograph file is required.', 422);

  const uploaded = await uploadImageFile(file, {
    folder: `staff/${String(user._id)}/avatar`,
  });
  user.avatar = uploaded.url;
  await user.save();

  const hotelsById = await loadHotelsMapForUsers([user]);
  return presentStaffUser(user, hotelsById);
};

const removeMyAvatar = async (actorId) => {
  const user = await User.findById(actorId);
  if (!user) throw new AppError('Staff account not found.', 404);

  user.avatar = null;
  await user.save();

  const hotelsById = await loadHotelsMapForUsers([user]);
  return presentStaffUser(user, hotelsById);
};

const updateStaffUser = async (userId, payload, actor) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw new AppError('Staff user not found.', 404);

  assertActorCanManageTargetUser(actor, user);

  const before = presentStaffUser(user);
  let mustRevokeSessions = false;

  if (payload.email !== undefined || payload.username !== undefined) {
    await assertUniqueEmailAndUsername({
      email: payload.email !== undefined ? payload.email : null,
      username: payload.username !== undefined ? payload.username : null,
      excludeUserId: user._id,
    });
  }

  if (payload.role !== undefined && payload.role !== user.role) {
    assertRoleAssignableByActor(actor, payload.role);
    user.role = payload.role;
    if (payload.role !== ROLES.STAFF) {
      user.permissionGroups = [];
      user.customPermissions = [];
    }
    mustRevokeSessions = true;
  }

  if (payload.permissionGroups !== undefined) {
    const nextGroups =
      user.role === ROLES.STAFF ? normalizePermissionGroups(payload.permissionGroups) : [];
    if (
      user.role === ROLES.STAFF &&
      nextGroups.length === 0 &&
      normalizeCustomPermissions(payload.customPermissions ?? user.customPermissions).length === 0
    ) {
      throw new AppError('Select at least one permission group for a Staff account.', 422, [
        { field: 'permissionGroups', message: 'Choose Front Desk, Housekeeping, or Operations.' },
      ]);
    }
    user.permissionGroups = nextGroups;
    mustRevokeSessions = true;
  }

  if (payload.customPermissions !== undefined) {
    user.customPermissions =
      user.role === ROLES.STAFF ? normalizeCustomPermissions(payload.customPermissions) : [];
    mustRevokeSessions = true;
  }

  if (payload.hotelIds !== undefined || payload.hotelId !== undefined) {
    const newHotelIds = await resolveAndValidateHotels({
      rawHotelIds: payload.hotelIds,
      rawHotelId: payload.hotelId,
      actor,
      required: user.role !== ROLES.SUPER_ADMIN,
    });
    user.hotelIds = newHotelIds;
    mustRevokeSessions = true;
  }

  if (payload.fullName !== undefined) user.fullName = payload.fullName;
  if (payload.email !== undefined) user.email = normalizeIdentifier(payload.email);
  if (payload.username !== undefined) {
    user.username = payload.username ? normalizeIdentifier(payload.username) : undefined;
  }
  if (payload.phone !== undefined) user.phone = payload.phone;
  if (payload.avatar !== undefined) {
    user.avatar = normalizeCloudinaryImageUrl(payload.avatar) || null;
  }

  if (payload.isActive !== undefined) {
    const nextActive = Boolean(payload.isActive);
    if (user.isActive !== nextActive && nextActive === false) {
      mustRevokeSessions = true;
    }
    user.isActive = nextActive;
  }

  if (mustRevokeSessions) {
    await revokeUserSessions(user);
  }

  await user.save();
  const after = presentStaffUser(user);
  return { user: after, before, after };
};

const assignUserRole = async (userId, newRole, actor, permissionGroups = undefined) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw new AppError('Staff user not found.', 404);

  assertActorCanManageTargetUser(actor, user);
  assertRoleAssignableByActor(actor, newRole);

  const before = {
    role: normalizeRoleAndGroups(user).role,
    permissionGroups: user.permissionGroups || [],
    permissions: resolveUserPermissions(user),
  };

  let changed = false;
  if (user.role !== newRole) {
    user.role = newRole;
    changed = true;
  }

  if (newRole !== ROLES.STAFF) {
    if ((user.permissionGroups || []).length > 0 || (user.customPermissions || []).length > 0) {
      user.permissionGroups = [];
      user.customPermissions = [];
      changed = true;
    }
  } else if (permissionGroups !== undefined) {
    const nextGroups = normalizePermissionGroups(permissionGroups);
    if (nextGroups.length === 0 && (user.customPermissions || []).length === 0) {
      throw new AppError('Select at least one permission group for a Staff account.', 422);
    }
    user.permissionGroups = nextGroups;
    changed = true;
  }

  if (changed) {
    await revokeUserSessions(user);
    await user.save();
  }

  const after = {
    role: normalizeRoleAndGroups(user).role,
    permissionGroups: user.permissionGroups || [],
    permissions: resolveUserPermissions(user),
  };
  return { user: presentStaffUser(user), before, after };
};

const assignUserPermissions = async (userId, { permissionGroups, customPermissions }, actor) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw new AppError('Staff user not found.', 404);

  assertActorCanManageTargetUser(actor, user);

  const normalized = normalizeRoleAndGroups(user);
  if (normalized.role !== ROLES.STAFF) {
    throw new AppError('Permission groups can only be assigned to Staff accounts.', 400);
  }

  const before = {
    permissionGroups: normalized.permissionGroups,
    customPermissions: normalized.customPermissions,
    permissions: resolveUserPermissions(user),
  };

  const nextGroups =
    permissionGroups !== undefined
      ? normalizePermissionGroups(permissionGroups)
      : normalized.permissionGroups;
  const nextCustom =
    customPermissions !== undefined
      ? normalizeCustomPermissions(customPermissions)
      : normalized.customPermissions;

  if (nextGroups.length === 0 && nextCustom.length === 0) {
    throw new AppError('A Staff account must have at least one permission group.', 422, [
      { field: 'permissionGroups', message: 'Select Front Desk, Housekeeping, or Operations.' },
    ]);
  }

  // Ensure legacy accounts migrated in-place if updated
  user.role = ROLES.STAFF;
  user.permissionGroups = nextGroups;
  user.customPermissions = nextCustom;
  await revokeUserSessions(user);
  await user.save();

  const after = {
    permissionGroups: user.permissionGroups,
    customPermissions: user.customPermissions,
    permissions: resolveUserPermissions(user),
  };
  return { user: presentStaffUser(user), before, after };
};

const assignUserHotels = async (userId, hotelIds, actor) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw new AppError('Staff user not found.', 404);

  assertActorCanManageTargetUser(actor, user);

  const validatedHotelIds = await resolveAndValidateHotels({
    rawHotelIds: hotelIds,
    actor,
    required: user.role !== ROLES.SUPER_ADMIN,
  });

  const before = { hotelIds: normalizeHotelIdList(user.hotelIds) };
  user.hotelIds = validatedHotelIds;
  await revokeUserSessions(user);
  await user.save();

  const after = { hotelIds: normalizeHotelIdList(user.hotelIds) };
  return { user: presentStaffUser(user), before, after };
};

const setUserStatus = async (userId, isActive, actor) => {
  const id = assertObjectId(userId, 'user');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw new AppError('Staff user not found.', 404);

  assertActorCanManageTargetUser(actor, user);

  const nextStatus = Boolean(isActive);
  if (!nextStatus && user.role === ROLES.SUPER_ADMIN) {
    const activeSuperAdmins = await User.countDocuments({ role: ROLES.SUPER_ADMIN, isActive: true });
    if (activeSuperAdmins <= 1) {
      throw new AppError('Cannot deactivate the last active Super Admin account.', 400);
    }
  }

  const before = { isActive: user.isActive };
  user.isActive = nextStatus;
  if (!nextStatus) {
    await revokeUserSessions(user);
  }
  await user.save();

  return {
    user: presentStaffUser(user),
    before,
    after: { isActive: user.isActive },
  };
};

module.exports = {
  presentStaffUser,
  findStaffByIdentifier,
  normalizeIdentifier,
  getAssignableRoles,
  getAssignableMetadata,
  createStaffUser,
  listStaffUsers,
  getStaffUserById,
  updateMyProfile,
  uploadMyAvatar,
  removeMyAvatar,
  updateStaffUser,
  assignUserRole,
  assignUserPermissions,
  assignUserHotels,
  setUserStatus,
};
