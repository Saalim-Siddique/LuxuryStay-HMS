'use strict';

const notificationsService = require('./notifications.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const list = async (req, res, next) => {
  try {
    const result = await notificationsService.listMyNotifications(req.query, req.user);
    return paginated(
      res,
      {
        notifications: result.notifications,
        unreadCount: result.unreadCount,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Notifications retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const unreadCount = async (req, res, next) => {
  try {
    const result = await notificationsService.getUnreadCount(req.query, req.user);
    return success(res, result, 'Unread notification count retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const notification = await notificationsService.getNotificationById(req.params.id, req.user);
    return success(res, { notification }, 'Notification retrieved.');
  } catch (error) {
    return next(error);
  }
};

const markRead = async (req, res, next) => {
  try {
    const result = await notificationsService.markNotificationRead(req.params.id, req.user);
    res.locals.auditTargetId = result.notification.id;
    res.locals.auditHotelId = result.notification.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { notification: result.notification }, 'Notification marked as read.');
  } catch (error) {
    return next(error);
  }
};

const markAllRead = async (req, res, next) => {
  try {
    const result = await notificationsService.markAllNotificationsRead(req.query, req.user);
    res.locals.auditHotelId = req.query.hotelId || null;
    res.locals.auditChanges = { after: result };
    return success(res, result, 'All notifications marked as read.');
  } catch (error) {
    return next(error);
  }
};

const send = async (req, res, next) => {
  try {
    const notification = await notificationsService.sendNotification(req.body, req.user);
    res.locals.auditTargetId = notification.id;
    res.locals.auditHotelId = notification.hotelId;
    res.locals.auditChanges = { after: notification };
    return created(res, { notification }, 'Notification sent successfully.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  list,
  unreadCount,
  getOne,
  markRead,
  markAllRead,
  send,
};
