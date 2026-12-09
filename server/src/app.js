'use strict';

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const {
  APP_NAME,
  CLIENT_ORIGINS,
  COOKIE_SECRET,
  IS_PRODUCTION,
  IS_TEST,
  JSON_BODY_LIMIT,
  MEDIA_STORAGE_PROVIDER,
  TRUST_PROXY,
  UPLOAD_LOCAL_DIR,
} = require('./config/env');

const AppError = require('./utils/AppError');
const { apiLimiter } = require('./middleware/rateLimiter');
const { sanitizeBody } = require('./middleware/sanitize');
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const apiRoutes = require('./routes/index');
const initialize = require('./startup');

const app = express();

// ── Secure defaults ──────────────────────────────────────────────────────────
app.disable('x-powered-by');
app.set('etag', false);

// Required so req.ip and express-rate-limit see the real client behind a proxy.
if (TRUST_PROXY !== false) app.set('trust proxy', TRUST_PROXY);

// ── Request identity ─────────────────────────────────────────────────────────
app.use((req, res, next) => {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[\w.-]{8,100}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// ── Security headers ─────────────────────────────────────────────────────────
app.use(
  helmet({
    // The API only returns JSON; this policy applies to accidental HTML output.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
  })
);

// ── CORS ──────────────────────────────────────────────────────────────────────
// credentials: true is required for the httpOnly refresh-token cookie, so the
// allowed origin must be explicit (never "*").
const corsOptions = {
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id', 'X-Total-Count', 'RateLimit', 'RateLimit-Policy'],
  maxAge: 600,
};

app.use(
  cors((req, callback) => {
    const origin = req.get('Origin');
    const selfOrigin = `${req.protocol}://${req.get('host')}`;

    // Non-browser clients (curl, server-to-server, health checks) send no Origin.
    if (!origin) return callback(null, { ...corsOptions, origin: false });

    if (CLIENT_ORIGINS.includes(origin) || origin === selfOrigin) {
      return callback(null, { ...corsOptions, origin: true });
    }

    return callback(new AppError(`CORS: origin "${origin}" is not allowed.`, 403));
  })
);

// ── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: JSON_BODY_LIMIT, strict: true }));
app.use(express.urlencoded({ extended: false, limit: JSON_BODY_LIMIT }));

// Reject MongoDB operator/dotted keys from client payloads.
app.use(sanitizeBody);

// cookieParser(secret) verifies signed cookies; the refresh cookie is httpOnly
// and signed with JWT_REFRESH_SECRET at the token level.
app.use(cookieParser(COOKIE_SECRET));

// ── HTTP request logging ──────────────────────────────────────────────────────
if (!IS_TEST) {
  app.use(
    morgan(IS_PRODUCTION ? 'combined' : 'dev', {
      skip: (req) => req.path === '/api/v1/health',
    })
  );
}

// ── Routes ────────────────────────────────────────────────────────────────────
// Static local upload serving (used only when MEDIA_STORAGE_PROVIDER=local in dev).
if (MEDIA_STORAGE_PROVIDER === 'local') {
  app.use(
    '/uploads',
    (req, res, next) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    },
    express.static(UPLOAD_LOCAL_DIR)
  );
}

// Rate limiting is mounted before route handlers so every API call is budgeted.
app.use('/api', (req, res, next) => {
  initialize().then(() => next()).catch(next);
});
app.use('/api', apiLimiter);
app.use('/api/v1', apiRoutes);

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: `${APP_NAME} API`,
    data: { version: 'v1', health: '/api/v1/health' },
  });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use(notFound);

// ── Global error handler (must be last) ──────────────────────────────────────
app.use(errorHandler);

module.exports = app;
