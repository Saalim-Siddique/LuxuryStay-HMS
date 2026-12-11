'use strict';

const { Router } = require('express');

const controller = require('./auth.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { validate } = require('../../middleware/validate');
const {
  loginValidator,
  registerGuestValidator,
  changePasswordValidator,
} = require('./auth.validator');

const router = Router();

// ── Public ───────────────────────────────────────────────────────────────────
router.post('/login', loginValidator, validate, controller.login);
router.post('/login/guest', loginValidator, validate, controller.loginGuest);
router.post('/register/guest', registerGuestValidator, validate, controller.registerGuest);
router.post('/refresh', controller.refresh);
router.post('/logout', controller.logout);

// ── Authenticated ────────────────────────────────────────────────────────────
router.get('/me', verifyToken, controller.me);
router.patch('/password', verifyToken, changePasswordValidator, validate, controller.changePassword);

module.exports = router;
