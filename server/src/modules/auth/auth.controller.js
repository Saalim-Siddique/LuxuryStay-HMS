'use strict';

const authService = require('./auth.service');
const { success } = require('../../utils/apiResponse');
const {
  refreshTokenCookieOptions,
  clearRefreshTokenCookieOptions,
} = require('../../utils/cookieOptions');
const { REFRESH_TOKEN_COOKIE_NAME } = require('../../config/env');
const { recordAudit } = require('../auditLogs/auditLogs.service');

const setRefreshCookie = (res, token) => {
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, token, refreshTokenCookieOptions());
};

const clearRefreshCookie = (res) => {
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, clearRefreshTokenCookieOptions());
};

const requestMeta = (req) => ({
  ip: req.ip,
  userAgent: req.get('user-agent'),
});

const login = async (req, res, next) => {
  try {
    const identifier = req.body.email || req.body.username || req.body.identifier;
    const result = await authService.loginStaff({
      identifier,
      password: req.body.password,
      ...requestMeta(req),
    });

    setRefreshCookie(res, result.refreshToken);

    recordAudit({
      actorId: result.user.id,
      actorType: 'staff',
      actorRole: result.user.role,
      actorEmail: result.user.email,
      action: 'auth.login',
      targetCollection: 'users',
      targetId: result.user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    }).catch(() => {});

    return success(res, { user: result.user, accessToken: result.accessToken }, 'Signed in successfully.');
  } catch (error) {
    return next(error);
  }
};

const loginGuest = async (req, res, next) => {
  try {
    const identifier = req.body.email || req.body.username || req.body.identifier;
    const result = await authService.loginGuest({
      identifier,
      password: req.body.password,
      ...requestMeta(req),
    });

    setRefreshCookie(res, result.refreshToken);

    recordAudit({
      actorId: result.user.id,
      actorType: 'guest',
      actorRole: 'guest',
      actorEmail: result.user.email,
      action: 'auth.guestLogin',
      targetCollection: 'guests',
      targetId: result.user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    }).catch(() => {});

    return success(res, { user: result.user, accessToken: result.accessToken }, 'Signed in successfully.');
  } catch (error) {
    return next(error);
  }
};

const registerGuest = async (req, res, next) => {
  try {
    const result = await authService.registerGuest({
      payload: req.body,
      ...requestMeta(req),
    });

    setRefreshCookie(res, result.refreshToken);

    recordAudit({
      actorId: result.user.id,
      actorType: 'guest',
      actorRole: 'guest',
      actorEmail: result.user.email,
      action: 'guest.registered',
      targetCollection: 'guests',
      targetId: result.user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    }).catch(() => {});

    return success(res, { user: result.user, accessToken: result.accessToken }, 'Guest account created successfully.', 201);
  } catch (error) {
    return next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    const result = await authService.refreshSession({
      rawToken: req.cookies?.[REFRESH_TOKEN_COOKIE_NAME],
      ...requestMeta(req),
    });

    setRefreshCookie(res, result.refreshToken);
    return success(res, { user: result.user, accessToken: result.accessToken }, 'Session refreshed.');
  } catch (error) {
    clearRefreshCookie(res);
    return next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    await authService.logout({ rawToken: req.cookies?.[REFRESH_TOKEN_COOKIE_NAME] });
    clearRefreshCookie(res);
    return success(res, null, 'Signed out successfully.');
  } catch (error) {
    clearRefreshCookie(res);
    return next(error);
  }
};

const me = async (req, res) => success(res, { user: req.user }, 'Profile retrieved.');

const changePassword = async (req, res, next) => {
  try {
    await authService.changePassword({
      account: { id: req.auth.accountId, type: req.auth.type },
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword,
    });

    clearRefreshCookie(res);

    recordAudit({
      actorId: req.auth.accountId,
      actorType: req.auth.type,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      action: 'auth.passwordChanged',
      targetCollection: req.auth.type === 'guest' ? 'guests' : 'users',
      targetId: req.auth.accountId,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    }).catch(() => {});

    return success(res, null, 'Password updated. Please sign in again.');
  } catch (error) {
    return next(error);
  }
};

module.exports = { login, loginGuest, registerGuest, refresh, logout, me, changePassword };
