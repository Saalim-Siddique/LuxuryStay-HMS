'use strict';

const mongoose = require('mongoose');

const {
  MONGODB_URI,
  NODE_ENV,
  MONGO_SERVER_SELECTION_TIMEOUT_MS,
  MONGO_MAX_POOL_SIZE,
  MONGO_WAIT_QUEUE_TIMEOUT_MS,
} = require('./env');
const logger = require('../utils/logger');

let listenersAttached = false;
let connectionPromise;

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected. The driver will attempt to reconnect.');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB reconnected.');
  });

  mongoose.connection.on('error', (error) => {
    logger.error('MongoDB connection error:', error.message);
  });
};

/**
 * connectDB – establishes (or reuses) the Mongoose connection.
 * Throws on failure so the caller decides whether the process should exit.
 */
const connectDB = async () => {
  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(MONGODB_URI, {
        serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
        maxPoolSize: MONGO_MAX_POOL_SIZE,
        waitQueueTimeoutMS: MONGO_WAIT_QUEUE_TIMEOUT_MS,
        // Build declared indexes when models are registered. Disabled only for
        // automated test runs, where the database is created and dropped per run.
        autoIndex: NODE_ENV !== 'test',
      })
      .then(() => {
        logger.info(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
        return mongoose.connection;
      });
  }

  try {
    return await connectionPromise;
  } finally {
    connectionPromise = null;
  }
};

/**
 * disconnectDB – closes the connection during graceful shutdown.
 */
const disconnectDB = async () => {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
  connectionPromise = null;
  logger.info('MongoDB connection closed.');
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.disconnectDB = disconnectDB;
