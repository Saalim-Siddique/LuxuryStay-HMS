'use strict';

/**
 * Non-destructive, idempotent role migration script for LuxuryStay HMS.
 *
 * Maps legacy 6-role staff documents to the 4-role + permission-group model:
 *   superAdmin   -> role: 'superAdmin', permissionGroups: []
 *   hotelAdmin   -> role: 'hotelAdmin', permissionGroups: []
 *   manager      -> role: 'staff',      permissionGroups: ['operations']
 *   receptionist -> role: 'staff',      permissionGroups: ['frontDesk']
 *   housekeeping -> role: 'staff',      permissionGroups: ['housekeeping']
 *   staff        -> preserved with existing permissionGroups
 *
 * Usage:
 *   npm run migrate:roles             (from server/)
 *   npm run migrate:roles:rollback    (reverts migrated accounts using migratedFromRole)
 */

require('../config/env');
const connectDB = require('../config/db');
const { disconnectDB } = require('../config/db');
const logger = require('../utils/logger');
const User = require('../modules/users/users.model');
const {
  ROLES,
  LEGACY_ROLE_MIGRATION_MAP,
  PERMISSION_GROUP_LIST,
} = require('../config/constants');

const migrateUserRoles = async () => {
  const collection = User.collection;
  const users = await collection
    .find({}, { projection: { _id: 1, email: 1, role: 1, permissionGroups: 1, migratedFromRole: 1 } })
    .toArray();

  const summary = {
    inspected: users.length,
    migrated: 0,
    alreadyCurrent: 0,
    unchangedDetails: [],
    migratedDetails: [],
  };

  for (const user of users) {
    const legacyTarget = LEGACY_ROLE_MIGRATION_MAP[user.role];
    if (legacyTarget) {
      const existingGroups = Array.isArray(user.permissionGroups)
        ? user.permissionGroups.filter((g) => PERMISSION_GROUP_LIST.includes(g))
        : [];
      const mergedGroups = [
        ...new Set([...existingGroups, ...legacyTarget.permissionGroups]),
      ];

      await collection.updateOne(
        { _id: user._id },
        {
          $set: {
            role: legacyTarget.role,
            permissionGroups: mergedGroups,
            migratedFromRole: user.migratedFromRole || user.role,
          },
        }
      );

      summary.migrated += 1;
      summary.migratedDetails.push({
        id: String(user._id),
        email: user.email,
        fromRole: user.role,
        toRole: legacyTarget.role,
        permissionGroups: mergedGroups,
      });
      continue;
    }

    if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.HOTEL_ADMIN) {
      const hasGroups = Array.isArray(user.permissionGroups) && user.permissionGroups.length > 0;
      if (hasGroups) {
        await collection.updateOne(
          { _id: user._id },
          { $set: { permissionGroups: [] } }
        );
      }
      summary.alreadyCurrent += 1;
      continue;
    }

    summary.alreadyCurrent += 1;
  }

  return summary;
};

const rollbackUserRoles = async () => {
  const collection = User.collection;
  const migratedUsers = await collection
    .find(
      { migratedFromRole: { $in: Object.keys(LEGACY_ROLE_MIGRATION_MAP) } },
      { projection: { _id: 1, email: 1, role: 1, migratedFromRole: 1 } }
    )
    .toArray();

  const summary = {
    inspected: migratedUsers.length,
    rolledBack: 0,
    details: [],
  };

  for (const user of migratedUsers) {
    const originalRole = user.migratedFromRole;
    await collection.updateOne(
      { _id: user._id },
      {
        $set: { role: originalRole },
        $unset: { migratedFromRole: '' },
      }
    );
    summary.rolledBack += 1;
    summary.details.push({
      id: String(user._id),
      email: user.email,
      restoredRole: originalRole,
    });
  }

  return summary;
};

if (require.main === module) {
  const isRollback = process.argv.includes('--rollback');
  connectDB()
    .then(async () => {
      if (isRollback) {
        const res = await rollbackUserRoles();
        logger.info(`✅ Role migration rollback complete: ${JSON.stringify(res)}`);
      } else {
        const res = await migrateUserRoles();
        logger.info(`✅ Role migration complete: ${JSON.stringify(res)}`);
      }
      await disconnectDB();
      process.exit(0);
    })
    .catch(async (error) => {
      logger.error('❌ Role migration failed:', error.message);
      await disconnectDB().catch(() => {});
      process.exit(1);
    });
}

module.exports = { migrateUserRoles, rollbackUserRoles };
