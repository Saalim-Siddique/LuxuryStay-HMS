'use strict';

const { Router } = require('express');

const controller = require('./auth.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { validate } = require('../../middleware/validate');
const { authLimiter, refreshLimiter } = require('../../middleware/rateLimiter');
const {
  loginValidator,
  registerGuestValidator,
  changePasswordValidator,
} = require('./auth.validator');

const router = Router();

// ── Public ───────────────────────────────────────────────────────────────────
router.post('/login', authLimiter, loginValidator, validate, controller.login);
router.post('/login/guest', authLimiter, loginValidator, validate, controller.loginGuest);
router.post('/register/guest', authLimiter, registerGuestValidator, validate, controller.registerGuest);
router.post('/refresh', refreshLimiter, controller.refresh);
router.post('/logout', controller.logout);

// ── Authenticated ────────────────────────────────────────────────────────────
router.get('/me', verifyToken, controller.me);
router.patch('/password', verifyToken, changePasswordValidator, validate, controller.changePassword);

module.exports = router;
