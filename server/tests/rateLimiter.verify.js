'use strict';

const assert = require('assert');
const http = require('http');
const express = require('express');

Object.assign(process.env, {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/luxurystay_rate_limit_verify',
  JWT_ACCESS_SECRET: 'rate-limit-verification-access-secret-0000000000',
  JWT_REFRESH_SECRET: 'rate-limit-verification-refresh-secret-0000000000',
  COOKIE_SECRET: 'rate-limit-verification-cookie-secret',
  CLIENT_ORIGIN: 'http://localhost:5173',
  TRUST_PROXY: 'false',
  MEDIA_STORAGE_PROVIDER: 'disabled',
  RATE_LIMIT_WINDOW_MINUTES: '15',
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: '1',
  API_RATE_LIMIT_MAX: '3',
  AUTH_RATE_LIMIT_MAX: '3',
  LOGIN_RATE_LIMIT_MAX: '1000',
  AUTH_REGISTER_RATE_LIMIT_MAX: '3',
  REFRESH_RATE_LIMIT_MAX: '5',
});

const { authApiLimiter } = require('../src/middleware/rateLimiter');
const errorHandler = require('../src/middleware/errorHandler');
const User = require('../src/modules/users/users.model');
const Guest = require('../src/modules/guests/guests.model');
const userService = require('../src/modules/users/users.service');
const RefreshToken = require('../src/modules/auth/auth.model');
const { ROLES } = require('../src/config/constants');

const verifyImmediateLoginRetry = async () => {
  const account = new User({
    fullName: 'Rate Limit Test',
    email: 'rate-limit-test@example.com',
    passwordHash: 'not-used-by-this-unit-check',
    role: ROLES.SUPER_ADMIN,
  });
  account.verifyPassword = async (password) => password === 'correct-password';
  account.save = async () => account;
  userService.findStaffByIdentifier = async () => account;
  RefreshToken.create = async (token) => token;

  const { loginStaff } = require('../src/modules/auth/auth.service');
  await assert.rejects(
    loginStaff({ identifier: account.email, password: 'incorrect-password' }),
    (error) => error.statusCode === 401
  );
  const session = await loginStaff({ identifier: account.email, password: 'correct-password' });
  assert.ok(session.accessToken, 'A valid login succeeds immediately after an incorrect password');

  const lockoutFields = [...Object.keys(User.schema.paths), ...Object.keys(Guest.schema.paths)]
    .filter((field) => /failed.*login|login.*failed|lock(?:ed|out).*until|until.*lock/i.test(field));
  assert.deepStrictEqual(lockoutFields, [], 'Account schemas do not contain lockout state');
};

const app = express();
app.use(express.json());
app.use('/api/v1/auth', authApiLimiter);

const requireTestAuth = (req, res, next) => {
  if (req.get('authorization') !== 'Bearer test-access-token') {
    return res.sendStatus(401);
  }
  return next();
};

app.get('/api/v1/health', (req, res) => res.sendStatus(200));
app.get('/api/v1/read', requireTestAuth, (req, res) => res.sendStatus(200));
app.get('/api/v1/search', requireTestAuth, (req, res) => res.sendStatus(200));
app.get('/api/v1/dashboard/summary', requireTestAuth, (req, res) => res.sendStatus(200));
app.get('/api/v1/db-timeout', requireTestAuth, async () => {
  const error = new Error('test database queue timeout');
  error.name = 'MongoWaitQueueTimeoutError';
  throw error;
});

for (const resource of ['users', 'hotels', 'rooms', 'bookings']) {
  app.post(`/api/v1/${resource}`, requireTestAuth, (req, res) => res.sendStatus(201));
}

app.post('/api/v1/auth/login', (req, res) =>
  res.sendStatus(req.query.fail === 'true' ? 401 : 200)
);
app.post('/api/v1/auth/register/guest', (req, res) => res.sendStatus(201));
app.post('/api/v1/auth/refresh', (req, res) => res.sendStatus(200));
app.use(errorHandler);

let server;
let baseUrl;

const request = async (method, path, authenticated = false) => {
  const headers = authenticated ? { Authorization: 'Bearer test-access-token' } : {};
  return fetch(`${baseUrl}${path}`, { method, headers });
};

const requestMany = async (method, path, count, expectedStatus, authenticated = true) => {
  const statuses = [];
  const batchSize = 40;

  for (let offset = 0; offset < count; offset += batchSize) {
    const batchCount = Math.min(batchSize, count - offset);
    const responses = await Promise.all(
      Array.from({ length: batchCount }, () => request(method, path, authenticated))
    );
    statuses.push(...responses.map((response) => response.status));
  }

  assert(
    statuses.every((status) => status === expectedStatus),
    `${method} ${path}: expected ${expectedStatus}, received ${statuses.filter((s) => s !== expectedStatus).join(', ')}`
  );
};

const run = async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  assert.strictEqual((await request('GET', '/api/v1/health')).status, 200);
  assert.strictEqual((await request('GET', '/api/v1/db-timeout', true)).status, 503);
  assert.strictEqual((await request('GET', '/api/v1/health')).status, 200);

  await requestMany('GET', '/api/v1/read', 305, 200);
  await requestMany('GET', '/api/v1/search', 305, 200);
  await requestMany('GET', '/api/v1/dashboard/summary', 305, 200);

  for (const resource of ['users', 'hotels', 'rooms', 'bookings']) {
    await requestMany('POST', `/api/v1/${resource}`, 305, 201);
  }

  assert.strictEqual((await request('POST', '/api/v1/auth/login?fail=true')).status, 401);
  assert.strictEqual((await request('POST', '/api/v1/auth/login')).status, 200);
  await requestMany('POST', '/api/v1/auth/login?fail=true', 999, 401, false);

  const blockedLogin = await request('POST', '/api/v1/auth/login?fail=true');
  assert.strictEqual(blockedLogin.status, 429, 'The generous failed-login allowance is enforced');
  const blockedLoginBody = await blockedLogin.json();
  assert.match(blockedLoginBody.message, /account is not locked/i);

  await requestMany('POST', '/api/v1/auth/register/guest', 3, 201, false);
  const blockedRegistration = await request('POST', '/api/v1/auth/register/guest');
  assert.strictEqual(blockedRegistration.status, 429);
  assert.match((await blockedRegistration.json()).message, /registration request limit/i);

  await requestMany('POST', '/api/v1/auth/refresh', 5, 200, false);
  const blockedRefresh = await request('POST', '/api/v1/auth/refresh');
  assert.strictEqual(blockedRefresh.status, 429);
  assert.match((await blockedRefresh.json()).message, /refresh request limit/i);

  await verifyImmediateLoginRetry();

  console.log('Rate-limit verification passed: >300 reads, searches, dashboard calls, and CRUD writes per route; actual login retry and sensitive limits verified.');
};

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });
