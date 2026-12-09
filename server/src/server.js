'use strict';

const app = require('./app');
const connectDB = require('./config/db');
const { disconnectDB } = require('./config/db');
const { PORT, HOST, NODE_ENV } = require('./config/env');
const logger = require('./utils/logger');
const { seedSuperAdmin } = require('./modules/auth/auth.seed');
const { seedDefaultCms } = require('./modules/cms/cms.seed');

const startServer = async () => {
  try {
    await connectDB();
    await seedSuperAdmin();
    await seedDefaultCms();
  } catch (error) {
    logger.error('Startup failed:', error.message);
    process.exit(1);
  }

  const server = app.listen(PORT, HOST, () => {
    logger.info(`🚀 LuxuryStay HMS API running on http://${HOST}:${PORT}`);
    logger.info(`   Environment : ${NODE_ENV}`);
    logger.info(`   Health      : http://${HOST}:${PORT}/api/v1/health`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${PORT} is already in use.`);
    } else {
      logger.error('HTTP server error:', error.message);
    }
    process.exit(1);
  });

  // ── Graceful shutdown ───────────────────────────────────────────────────────
  let shuttingDown = false;

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received. Shutting down gracefully…`);

    server.close(async () => {
      try {
        await disconnectDB();
      } catch (error) {
        logger.error('Error while closing MongoDB connection:', error.message);
      }
      process.exit(0);
    });

    // Do not hang forever on lingering keep-alive connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection:', reason instanceof Error ? reason.stack : reason);
    shutdown('unhandledRejection');
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception:', error.stack || error.message);
    shutdown('uncaughtException');
  });
};

startServer();
