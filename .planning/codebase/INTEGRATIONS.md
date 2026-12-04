# External Integrations

**Analysis Date:** 2026-12-04

## APIs & External Services

**Application API:**
- Express JSON API - Client services use Axios to call `/api/v1` (`client/src/services/api.js`, `server/src/app.js`).
  - Local development fallback: `http://localhost:5000/api/v1`; Vite proxies `/api` to port 5000 (`client/vite.config.js`).
  - `VITE_API_BASE_URL` can override the client base URL (`client/src/services/api.js`).
  - Only the health route is mounted; domain route registrations are commented out (`server/src/routes/index.js`).

**Email:**
- SMTP configuration keys (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`) are read in `server/src/config/env.js`, but no mail transport dependency or sending implementation is present in `server/src/`.
- Email notifications are described as planned, not currently integrated (`docs/development-roadmap.md`).

## Data Storage

**Databases:**
- MongoDB, described as Atlas or local MongoDB in `README.md`.
  - Connection: `MONGODB_URI` (`server/src/config/env.js`)
  - Client: Mongoose (`server/src/config/db.js`)
  - Backend connects before starting its HTTP listener (`server/src/server.js`).

**File Storage:**
- Static frontend assets are stored under `client/public/`; no external file-storage client is detected.

**Caching:**
- No external or application cache is detected.

## Authentication & Identity

**Auth Provider:**
- Custom application authentication; no third-party identity provider is detected.
  - Implementation dependencies: `jsonwebtoken` and `bcryptjs` (`server/package.json`).
  - Browser stores the access token in module memory and sends the refresh cookie with Axios credentials (`client/src/services/api.js`).
  - Backend cookie parsing and credentialed CORS are configured in `server/src/app.js`; token secrets are required by `server/src/config/env.js`.
  - Authentication route mounting is currently commented out (`server/src/routes/index.js`).

## Monitoring & Observability

**Error Tracking:**
- No external error-tracking integration is detected.

**Logs:**
- Morgan logs HTTP requests; `server/src/utils/logger.js` is used by the server entry point (`server/src/app.js`, `server/src/server.js`).

## CI/CD & Deployment

**Hosting:**
- Not detected in repository configuration.

**CI Pipeline:**
- Not detected.

## Environment Configuration

**Required env vars:**
- `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` are mandatory at backend startup (`server/src/config/env.js`).
- `VITE_API_BASE_URL` is an optional frontend API URL override (`client/src/services/api.js`).
- `CLIENT_ORIGIN` configures allowed browser origins; cookie settings and SMTP keys are also read in `server/src/config/env.js`.

**Secrets location:**
- `.env.example`, `client/.env.example`, and `server/.env.example` exist as template files; actual secret values were not inspected.

## Webhooks & Callbacks

**Incoming:**
- No webhook handlers are detected. The only mounted route is `GET /api/v1/health` (`server/src/routes/index.js`).

**Outgoing:**
- No outbound webhook integration is detected.
- No payment-provider SDK is present; payment domain modules do not establish an external payment integration (`server/package.json`, `server/src/modules/payments/`).

---

*Integration audit: 2026-12-04*
