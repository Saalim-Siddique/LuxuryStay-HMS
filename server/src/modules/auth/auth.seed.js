'use strict';

const User = require('../users/users.model');
const logger = require('../../utils/logger');
const {
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_PASSWORD,
  SUPER_ADMIN_NAME,
  SUPER_ADMIN_USERNAME,
} = require('../../config/env');
const { ROLES } = require('../../config/constants');

const isStrongEnough = (password) =>
  typeof password === 'string' &&
  password.length >= 12 &&
  /[A-Za-z]/.test(password) &&
  /\d/.test(password);

/**
 * seedSuperAdmin – creates the first super administrator when the environment
 * supplies credentials. Idempotent and non-destructive:
 *   • skipped when credentials are absent,
 *   • skipped when a super admin already exists,
 *   • never overwrites an existing account.
 *
 * The password is hashed by the User model's pre-save hook and is never logged.
 */
const seedSuperAdmin = async () => {
  if (!SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
    logger.info('Super admin bootstrap skipped: SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD are not set.');
    return null;
  }

  if (!isStrongEnough(SUPER_ADMIN_PASSWORD)) {
    logger.error(
      'Super admin bootstrap skipped: SUPER_ADMIN_PASSWORD must be at least 12 characters and include a letter and a number.'
    );
    return null;
  }

  const existingSuperAdmin = await User.exists({ role: ROLES.SUPER_ADMIN });
  if (existingSuperAdmin) {
    logger.info('Super admin bootstrap skipped: a super admin account already exists.');
    return null;
  }

  const email = SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const existingAccount = await User.findOne({ email });
  if (existingAccount) {
    logger.warn(`Super admin bootstrap skipped: ${email} is already used by another account.`);
    return null;
  }

  try {
    const user = await User.create({
      fullName: SUPER_ADMIN_NAME,
      email,
      ...(SUPER_ADMIN_USERNAME ? { username: SUPER_ADMIN_USERNAME.toLowerCase() } : {}),
      passwordHash: SUPER_ADMIN_PASSWORD,
      role: ROLES.SUPER_ADMIN,
      hotelIds: [],
      isActive: true,
    });

    logger.info(`✅ Super admin account created for ${user.email}. Sign in and change the seeded password.`);
    return user;
  } catch (error) {
    logger.error(`Super admin bootstrap failed: ${error.message}`);
    return null;
  }
};

module.exports = { seedSuperAdmin };
