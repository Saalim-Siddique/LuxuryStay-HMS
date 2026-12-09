'use strict';

const { Router } = require('express');

const controller = require('./admin.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { requireSuperAdmin } = require('../../middleware/role.middleware');

const router = Router();

router.use(verifyToken);
router.use(requireSuperAdmin);

router.get('/summary', controller.summary);
router.get('/health', controller.health);

module.exports = router;
