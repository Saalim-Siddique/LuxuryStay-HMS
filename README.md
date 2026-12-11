# LuxuryStay Hospitality — Hotel Management System (HMS)

A multi-property hotel management platform built with the MERN stack, combining a luxury editorial public booking storefront with role-scoped operational portals backed by Express, MongoDB, JWT refresh-cookie authentication, and Cloudinary media storage.

---

## Architecture Overview

- **Frontend (`client/`)**: React **19** + Vite **8** SPA with Bootstrap **5**, React Router **v7**, custom CSS design tokens (`Luxury Editorial` for public booking pages, `Navy Executive` for operational portals), Axios interceptors with automatic in-memory token refresh, and lazy-loaded operational portals.
- **Backend (`server/`)**: Node.js + Express **5** + Mongoose **9** REST API under `/api/v1` featuring Helmet, credentialed multi-origin CORS, request sanitization, `express-validator` validation, JWT access tokens (`15m`) paired with `httpOnly` refresh cookies (`7d`), multi-hotel data isolation (`requireHotelAccess` / `hotelScopeFilter`), guest ownership isolation, MongoDB transactions for bookings/check-ins/invoices/payments, Cloudinary uploads, and audit logging.
- **Role & Portal Model**:
  - **4 primary database roles** (`superAdmin`, `hotelAdmin`, `staff`, `guest`) where `staff` accounts receive granular permission groups (`frontDesk`, `housekeeping`, `operations`) supporting all 6 hospitality operational experiences:
    - **Super Admin** (`/super-admin`): Chain-wide hotels, users, global pricing/tax settings, reports, audit logs, CMS content/media, and notifications.
    - **Hotel Admin** (`/hotel-admin`): Assigned property profile, rooms, room types, staff permission management, operations, CMS media/copy, hotel settings, reports, and audit logs.
    - **Staff — Front Desk / Reception** (`/staff`, legacy `/reception` redirects): Reservations, room allocation, check-in/check-out, guest profiles, invoices, and payments.
    - **Staff — Housekeeping** (`/staff`, legacy `/housekeeping` redirects): Room-readiness tasks, interactive checklists, verification, and maintenance reporting.
    - **Staff — Operations / Manager** (`/staff`, legacy `/manager` redirects): Cross-department operations overview, feedback moderation, services & requests, and reporting.
    - **Guest** (`/guest`): Self-service reservations, invoices, payments, service requests, stay feedback, profile management, and printable booking/invoice receipts.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 8, React Router v7, Bootstrap 5, Axios, React Hot Toast, React Icons, Oxlint |
| **Backend** | Node.js ≥ 18, Express 5, Mongoose 9, `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `express-validator`, `multer`, `cloudinary`, `morgan` |
| **Database** | MongoDB (replica set recommended for multi-document ACID transactions) |

---

## Documentation

| Document | Contents |
|---|---|
| [`DEMO-CREDENTIALS.md`](./DEMO-CREDENTIALS.md) | Idempotent Pakistan demo seed accounts, hotel slugs, roles, and shared password |
| [`docs/api-reference.md`](./docs/api-reference.md) | `/api/v1` endpoint contracts, payloads, and status codes |
| [`docs/system-architecture.md`](./docs/system-architecture.md) | Request lifecycle, auth model, and multi-tenant isolation |
| [`docs/database-design.md`](./docs/database-design.md) | MongoDB schemas, relationships, and indexes |
| [`docs/role-permission-matrix.md`](./docs/role-permission-matrix.md) | Role and staff permission-group matrix |
| [`docs/business-rules.md`](./docs/business-rules.md) | Backend-enforced reservation, billing, and operational rules |
| [`docs/architecture-diagram.md`](./docs/architecture-diagram.md) | System, authentication, and booking lifecycle diagrams |
| [`docs/folder-structure.md`](./docs/folder-structure.md) | Current client, server, and test directory layout |
| [`docs/development-roadmap.md`](./docs/development-roadmap.md) | Phased implementation roadmap |

---

## Local Setup

### Prerequisites

- **Node.js** `>= 18.0.0` and **npm**
- **MongoDB** (Atlas cluster or local MongoDB replica set so Mongoose transactions succeed cleanly)

### 1. Install Dependencies

```bash
npm --prefix server install
npm --prefix client install
```

### 2. Configure Environment Files

Create local `.env` files from the provided templates (never commit real secrets or `.env` files):

```powershell
# PowerShell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Review `server/.env` and provide values for:
- `MONGODB_URI` — MongoDB Atlas URI or local replica set connection string
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` — Distinct random strings (`>= 32` characters)
- `COOKIE_SECRET` — Random secret for cookie signing
- Optional `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` for live image uploads (existing seeded/static imagery continues to work without Cloudinary upload credentials)
- Optional `SUPER_ADMIN_*` variables to bootstrap an initial Super Admin on startup

Review `client/.env`:
- `VITE_API_BASE_URL=http://localhost:5000/api/v1` (Vite also proxies `/api` to `http://localhost:5000` in development)

### 3. Seed Demo Data (Optional / Evaluator Environment)

From `server/`, run the idempotent Pakistan demo seeder (all pricing in **PKR**):

```bash
npm --prefix server run seed:demo
```

See [`DEMO-CREDENTIALS.md`](./DEMO-CREDENTIALS.md) for all seeded Super Admin, Hotel Admin, Front Desk/Housekeeping/Operations staff, and Guest accounts.

### 4. Run in Development

Start both processes in separate terminals:

```bash
# Terminal 1 — Express API (port 5000)
npm --prefix server run dev

# Terminal 2 — Vite SPA (port 5173)
npm --prefix client run dev
```

Health check endpoint: `GET http://localhost:5000/api/v1/health`

---

## Verification & Scripts

### Frontend (`client/`)

- `npm --prefix client run lint` — Runs `oxlint`
- `npm --prefix client run build` — Builds production bundle into `client/dist/`
- `npm --prefix client run preview` — Previews production build

### Backend (`server/`)

> Important: Verification scripts under `server/tests/` perform destructive database setup/cleanup (`dropDatabase()`). Always point `VERIFY_MONGO_URI` at an isolated test database or temporary local replica set — never at your development or production database.

- `npm --prefix server run test:security` — Runs `tests/securityScope.verify.js` (tenant isolation, staff/guest identity separation, guest ownership)
- `npm --prefix server run test:rate-limit` — Runs `tests/rateLimiter.verify.js` (login brute-force, registration, and token-refresh rate limiting)
- Additional standalone verification scripts in `server/tests/`:
  - `node server/tests/guestAccountLinking.verify.js`
  - `node server/tests/phase4.verify.js`
  - `node server/tests/phase5.verify.js`
  - `node server/tests/phase7.verify.js`
  - `node server/tests/phase7.pricing.verify.js`
  - `node server/tests/cms.verify.js`
  - `node server/tests/rolesAndSeed.verify.js`
