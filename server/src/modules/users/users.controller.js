'use strict';

const usersService = require('./users.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const getRoles = async (req, res) => {
  const metadata = usersService.getAssignableMetadata(req.user);
  return success(res, metadata, 'Assignable roles and permission groups retrieved.');
};

const getMe = async (req, res, next) => {
  try {
    const user = await usersService.getStaffUserById(req.user.id, req.user);
    return success(res, { user }, 'Profile retrieved.');
  } catch (error) {
    return next(error);
  }
};

const updateMe = async (req, res, next) => {
  try {
    const result = await usersService.updateMyProfile(req.user.id, req.body);
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { user: result.user }, 'Profile updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const uploadMyAvatar = async (req, res, next) => {
  try {
    const user = await usersService.uploadMyAvatar(req.user.id, req.file);
    res.locals.auditTargetId = user.id;
    res.locals.auditHotelId = user.hotelIds?.[0] || null;
    res.locals.auditChanges = { after: { avatar: user.avatar } };
    return success(res, { user }, 'Profile photograph uploaded successfully.');
  } catch (error) {
    return next(error);
  }
};

const removeMyAvatar = async (req, res, next) => {
  try {
    const user = await usersService.removeMyAvatar(req.user.id);
    res.locals.auditTargetId = user.id;
    res.locals.auditHotelId = user.hotelIds?.[0] || null;
    res.locals.auditChanges = { after: { avatar: null } };
    return success(res, { user }, 'Profile photograph removed successfully.');
  } catch (error) {
    return next(error);
  }
};

const create = async (req, res, next) => {
  try {
    const user = await usersService.createStaffUser(req.body, req.user);
    res.locals.auditTargetId = user.id;
    res.locals.auditHotelId = user.hotelIds?.[0] || null;
    res.locals.auditChanges = { after: user };
    return created(res, { user }, 'Staff account created successfully.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await usersService.listStaffUsers(req.query, req.user);
    return paginated(res, { users: result.users }, result.page, result.limit, result.totalCount, 'Staff retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const user = await usersService.getStaffUserById(req.params.id, req.user);
    return success(res, { user }, 'Staff profile retrieved.');
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const result = await usersService.updateStaffUser(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { user: result.user }, 'Staff account updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const assignRole = async (req, res, next) => {
  try {
    const result = await usersService.assignUserRole(
      req.params.id,
      req.body.role,
      req.user,
      req.body.permissionGroups
    );
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { user: result.user }, 'Staff role updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const assignPermissions = async (req, res, next) => {
  try {
    const result = await usersService.assignUserPermissions(
      req.params.id,
      {
        permissionGroups: req.body.permissionGroups,
        customPermissions: req.body.customPermissions,
      },
      req.user
    );
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { user: result.user }, 'Staff permissions updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const assignHotels = async (req, res, next) => {
  try {
    const result = await usersService.assignUserHotels(req.params.id, req.body.hotelIds, req.user);
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { user: result.user }, 'Staff hotel assignments updated successfully.');
  } catch (error) {
    return next(error);
  }
};

const updateStatus = (explicitStatus = null) => async (req, res, next) => {
  try {
    const nextStatus = explicitStatus !== null ? explicitStatus : req.body.isActive;
    const result = await usersService.setUserStatus(req.params.id, nextStatus, req.user);
    res.locals.auditTargetId = result.user.id;
    res.locals.auditHotelId = result.user.hotelIds?.[0] || null;
    res.locals.auditChanges = { before: result.before, after: result.after };
    const message = result.user.isActive
      ? 'Staff account activated successfully.'
      : 'Staff account deactivated successfully.';
    return success(res, { user: result.user }, message);
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getRoles,
  getMe,
  updateMe,
  uploadMyAvatar,
  removeMyAvatar,
  create,
  list,
  getOne,
  update,
  assignRole,
  assignPermissions,
  assignHotels,
  updateStatus,
};
