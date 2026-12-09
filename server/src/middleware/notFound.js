'use strict';

/**
 * 404 Not Found handler.
 * Mounted after all routes in app.js.
 */
const notFound = (req, res) => {
  const payload = {
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  };
  if (req.id) payload.requestId = req.id;
  res.status(404).json(payload);
};

module.exports = notFound;
