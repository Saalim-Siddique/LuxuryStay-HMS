'use strict';

const connectDB = require('./config/db');
const { seedSuperAdmin } = require('./modules/auth/auth.seed');
const { seedDefaultCms } = require('./modules/cms/cms.seed');

let startupPromise;

const initialize = async () => {
  await connectDB();

  if (!startupPromise) {
    startupPromise = (async () => {
      await seedSuperAdmin();
      await seedDefaultCms();
    })().catch((error) => {
      startupPromise = null;
      throw error;
    });
  }

  return startupPromise;
};

module.exports = initialize;
