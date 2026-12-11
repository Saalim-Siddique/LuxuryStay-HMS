'use strict';

const path = require('path');

// Always resolve server/.env relative to this file so the API can be started
// from either the repository root or the server/ directory.
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const problems = [];

const read = (key, fallback = undefined) => {
  const value = process.env[key];
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  return String(value).trim();
};

const toBoolean = (value, fallback = false) => {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const toInteger = (key, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const value = read(key);
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    problems.push(`${key} must be an integer.`);
    return fallback;
  }
  if (parsed < min || parsed > max) {
    problems.push(`${key} must be between ${min} and ${max}.`);
    return fallback;
  }
  return parsed;
};

// ── Runtime ──────────────────────────────────────────────────────────────────
const NODE_ENV = read('NODE_ENV', 'development');
if (!['development', 'test', 'production'].includes(NODE_ENV)) {
  problems.push('NODE_ENV must be one of: development, test, production.');
}

const IS_PRODUCTION = NODE_ENV === 'production';
const IS_DEVELOPMENT = NODE_ENV === 'development';
const IS_TEST = NODE_ENV === 'test';

const TRUST_PROXY_RAW = read('TRUST_PROXY', IS_PRODUCTION ? '1' : 'false');
const TRUST_PROXY = (() => {
  if (TRUST_PROXY_RAW === 'true') return true;
  if (TRUST_PROXY_RAW === 'false') return false;
  const hops = Number.parseInt(TRUST_PROXY_RAW, 10);
  return Number.isFinite(hops) ? hops : false;
})();

// ── Database ─────────────────────────────────────────────────────────────────
const MONGODB_URI = read('MONGODB_URI');

if (!MONGODB_URI) {
  problems.push('MONGODB_URI is required.');
} else {
  if (!/^mongodb(\+srv)?:\/\/.+/.test(MONGODB_URI)) {
    problems.push('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  }
  if (/<[^>]+>/.test(MONGODB_URI)) {
    problems.push('MONGODB_URI still contains a placeholder such as <username> or <password>.');
  }
}

// ── JWT ──────────────────────────────────────────────────────────────────────
const JWT_ACCESS_SECRET = read('JWT_ACCESS_SECRET');
const JWT_REFRESH_SECRET = read('JWT_REFRESH_SECRET');
const MIN_SECRET_LENGTH = 32;

for (const [key, value] of [
  ['JWT_ACCESS_SECRET', JWT_ACCESS_SECRET],
  ['JWT_REFRESH_SECRET', JWT_REFRESH_SECRET],
]) {
  if (!value) problems.push(`${key} is required.`);
  else if (value.length < MIN_SECRET_LENGTH) {
    problems.push(`${key} must be at least ${MIN_SECRET_LENGTH} characters long.`);
  }
}

if (JWT_ACCESS_SECRET && JWT_REFRESH_SECRET && JWT_ACCESS_SECRET === JWT_REFRESH_SECRET) {
  problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different values.');
}

// ── Cookies ──────────────────────────────────────────────────────────────────
const COOKIE_SECRET = read('COOKIE_SECRET', IS_PRODUCTION ? undefined : 'luxurystay-development-cookie-secret-only');
if (!COOKIE_SECRET) problems.push('COOKIE_SECRET is required in production.');

const SAME_SITE_MAP = { strict: 'Strict', lax: 'Lax', none: 'None' };
const COOKIE_SAME_SITE_RAW = read('COOKIE_SAME_SITE', IS_PRODUCTION ? 'strict' : 'lax').toLowerCase();
const COOKIE_SAME_SITE = SAME_SITE_MAP[COOKIE_SAME_SITE_RAW];
if (!COOKIE_SAME_SITE) problems.push('COOKIE_SAME_SITE must be one of: strict, lax, none.');

const COOKIE_SECURE = toBoolean(read('COOKIE_SECURE'), IS_PRODUCTION);
if (COOKIE_SAME_SITE === 'None' && !COOKIE_SECURE) {
  problems.push('COOKIE_SAME_SITE=None requires COOKIE_SECURE=true.');
}

// ── CORS ─────────────────────────────────────────────────────────────────────
const CLIENT_ORIGIN = read('CLIENT_ORIGIN', 'http://localhost:5173');
const CLIENT_ORIGINS = CLIENT_ORIGIN
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (CLIENT_ORIGINS.length === 0) {
  problems.push('CLIENT_ORIGIN must contain at least one origin.');
}
if (CLIENT_ORIGINS.includes('*')) {
  problems.push('CLIENT_ORIGIN cannot be "*" while credentialed requests are enabled.');
}

// ── Super Admin seed ─────────────────────────────────────────────────────────
// Optional: when both the email and a strong password are supplied the first
// super admin is created on boot. Values are never logged.
const SUPER_ADMIN_EMAIL = read('SUPER_ADMIN_EMAIL');
const SUPER_ADMIN_PASSWORD = read('SUPER_ADMIN_PASSWORD');
const SUPER_ADMIN_NAME = read('SUPER_ADMIN_NAME', 'Super Admin');
const SUPER_ADMIN_USERNAME = read('SUPER_ADMIN_USERNAME');

if (SUPER_ADMIN_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(SUPER_ADMIN_EMAIL)) {
  problems.push('SUPER_ADMIN_EMAIL must be a valid email address.');
}
if (SUPER_ADMIN_PASSWORD && SUPER_ADMIN_PASSWORD.length < 12) {
  problems.push('SUPER_ADMIN_PASSWORD must be at least 12 characters long.');
}
if (Boolean(SUPER_ADMIN_EMAIL) !== Boolean(SUPER_ADMIN_PASSWORD)) {
  problems.push('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set together.');
}
if (SUPER_ADMIN_USERNAME && !/^[a-z0-9._-]{3,40}$/i.test(SUPER_ADMIN_USERNAME)) {
  problems.push('SUPER_ADMIN_USERNAME must be 3-40 characters using letters, numbers, dot, underscore or dash.');
}

// ── Rate limiting ────────────────────────────────────────────────────────────
const RATE_LIMIT_WINDOW_MINUTES = toInteger('RATE_LIMIT_WINDOW_MINUTES', 15, { min: 1, max: 1440 });
const LOGIN_RATE_LIMIT_WINDOW_MINUTES = toInteger('LOGIN_RATE_LIMIT_WINDOW_MINUTES', 1, { min: 1, max: 60 });
const LOGIN_RATE_LIMIT_MAX = toInteger('LOGIN_RATE_LIMIT_MAX', 1000, { min: 100, max: 100000 });
const AUTH_REGISTER_RATE_LIMIT_MAX = toInteger('AUTH_REGISTER_RATE_LIMIT_MAX', 20, { min: 3, max: 1000 });
const REFRESH_RATE_LIMIT_MAX = toInteger('REFRESH_RATE_LIMIT_MAX', 120, { min: 5, max: 5000 });

// ── Media / Cloudinary storage ───────────────────────────────────────────────
const CLOUDINARY_CLOUD_NAME = read('CLOUDINARY_CLOUD_NAME');
const CLOUDINARY_API_KEY = read('CLOUDINARY_API_KEY');
const CLOUDINARY_API_SECRET = read('CLOUDINARY_API_SECRET');
const CLOUDINARY_BASE_FOLDER = read('CLOUDINARY_BASE_FOLDER', 'luxurystay');
const hasCloudinaryCredentials = Boolean(
  CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET
);
const MEDIA_STORAGE_PROVIDER = read(
  'MEDIA_STORAGE_PROVIDER',
  hasCloudinaryCredentials ? 'cloudinary' : 'disabled'
).toLowerCase();

if (!['cloudinary', 'disabled'].includes(MEDIA_STORAGE_PROVIDER)) {
  problems.push('MEDIA_STORAGE_PROVIDER must be either cloudinary or disabled.');
}
if (MEDIA_STORAGE_PROVIDER === 'cloudinary' && !hasCloudinaryCredentials) {
  problems.push(
    'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when MEDIA_STORAGE_PROVIDER=cloudinary.'
  );
}

const MAX_UPLOAD_SIZE_MB = toInteger('MAX_UPLOAD_SIZE_MB', 8, { min: 1, max: 25 });
const UPLOAD_LOCAL_DIR = read('UPLOAD_LOCAL_DIR', path.resolve(__dirname, '../../uploads'));

// ── Fail fast on invalid configuration (names/messages only, never values) ──
if (problems.length > 0) {
  // eslint-disable-next-line no-console
  console.error('❌ Invalid environment configuration:');
  problems.forEach((problem) => {
    // eslint-disable-next-line no-console
    console.error(`   • ${problem}`);
  });
  process.exit(1);
}

module.exports = {
  APP_NAME: read('APP_NAME', 'LuxuryStay HMS'),

  PORT: toInteger('PORT', 5000, { min: 1, max: 65535 }),
  HOST: read('HOST', IS_PRODUCTION ? '0.0.0.0' : '127.0.0.1'),
  NODE_ENV,
  IS_PRODUCTION,
  IS_DEVELOPMENT,
  IS_TEST,
  TRUST_PROXY,
  JSON_BODY_LIMIT: read('JSON_BODY_LIMIT', '1mb'),

  // MongoDB
  MONGODB_URI,
  MONGO_SERVER_SELECTION_TIMEOUT_MS: toInteger('MONGO_SERVER_SELECTION_TIMEOUT_MS', 10000, { min: 1000, max: 120000 }),
  MONGO_MAX_POOL_SIZE: toInteger('MONGO_MAX_POOL_SIZE', 10, { min: 1, max: 200 }),
  MONGO_WAIT_QUEUE_TIMEOUT_MS: toInteger('MONGO_WAIT_QUEUE_TIMEOUT_MS', 10000, { min: 1000, max: 120000 }),

  // JWT
  JWT_ACCESS_SECRET,
  JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRES_IN: read('JWT_ACCESS_EXPIRES_IN', '15m'),
  JWT_REFRESH_EXPIRES_IN: read('JWT_REFRESH_EXPIRES_IN', '7d'),
  JWT_ISSUER: read('JWT_ISSUER', 'luxurystay-hms'),
  JWT_AUDIENCE: read('JWT_AUDIENCE', 'luxurystay-client'),

  // Password hashing
  BCRYPT_SALT_ROUNDS: toInteger('BCRYPT_SALT_ROUNDS', 12, { min: 10, max: 15 }),

  // CORS
  CLIENT_ORIGIN,
  CLIENT_ORIGINS,

  // Refresh-token cookie
  REFRESH_TOKEN_COOKIE_NAME: read('REFRESH_TOKEN_COOKIE_NAME', 'hms_rt'),
  COOKIE_SECRET,
  COOKIE_SECURE,
  COOKIE_SAME_SITE,
  COOKIE_DOMAIN: read('COOKIE_DOMAIN'),

  // Rate limiting
  RATE_LIMIT_WINDOW_MINUTES,
  LOGIN_RATE_LIMIT_WINDOW_MINUTES,
  LOGIN_RATE_LIMIT_MAX,
  AUTH_REGISTER_RATE_LIMIT_MAX,
  REFRESH_RATE_LIMIT_MAX,

  // Super admin bootstrap
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_PASSWORD,
  SUPER_ADMIN_NAME,
  SUPER_ADMIN_USERNAME,

  // Email (reserved for notification delivery)
  EMAIL_HOST: read('EMAIL_HOST'),
  EMAIL_PORT: toInteger('EMAIL_PORT', 587, { min: 1, max: 65535 }),
  EMAIL_USER: read('EMAIL_USER'),
  EMAIL_PASS: read('EMAIL_PASS'),

  // Media / Cloudinary storage
  MEDIA_STORAGE_PROVIDER,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  CLOUDINARY_BASE_FOLDER,
  MAX_UPLOAD_SIZE_MB,
  UPLOAD_LOCAL_DIR,
};
