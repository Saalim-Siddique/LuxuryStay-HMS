<!-- refreshed: 2026-12-04 -->
# Architecture

**Analysis Date:** 2026-12-04

## System Overview

```text
┌─────────────────────────────────────────────────────────────┐
│ React SPA (`client/src`)                                    │
│ Public pages, route guards, contexts, shared UI             │
│ Entry: `client/src/main.jsx` → `client/src/App.jsx`         │
└──────────────────────────┬──────────────────────────────────┘
                           │ Axios `/api/v1` (Vite proxy in dev)
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ Express API (`server/src`)                                  │
│ App middleware → `/api/v1` router → health endpoint         │
│ Domain route files exist, but are not mounted in router      │
└──────────────────────────┬──────────────────────────────────┘
                           │ Mongoose connection at startup
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ MongoDB (`server/src/config/db.js`)                         │
│ Connection scaffold; no domain API routes currently serve   │
│ database-backed requests                                     │
└─────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| Client bootstrap | Mounts React and global styles | `client/src/main.jsx` |
| App providers | Wraps routes in auth/hotel contexts and toast UI | `client/src/App.jsx` |
| Client router | Declares public pages, login, protected portal placeholders, and 404 | `client/src/routes/index.jsx` |
| API client | Axios base URL, in-memory access token, refresh/retry interceptors | `client/src/services/api.js` |
| Express app | Security, CORS, parsing, logging, rate limiting, routes, errors | `server/src/app.js` |
| API router | Exposes health endpoint; domain mounts are commented out | `server/src/routes/index.js` |
| Domain modules | Separate route/controller/service/model/validator files by business area | `server/src/modules/` |
| DB lifecycle | Opens Mongoose connection before listening | `server/src/config/db.js`, `server/src/server.js` |

## Pattern Overview

**Overall:** Two independently run applications: a React SPA and a single Express API, organized as a modular-monolith backend scaffold.

**Key Characteristics:**
- Client route trees and UI are implemented for public hotel discovery and booking; these pages currently read from local public data rather than the API (`client/src/pages/public/`, `client/src/data/public/`).
- Backend business domains are partitioned into 18 module directories under `server/src/modules/`, with role, auth, hotel-scope, and audit middleware in `server/src/middleware/`.
- The implemented API surface is currently limited to `GET /api/v1/health`; all domain mounts in `server/src/routes/index.js` are commented out and example module files are stubs.

## Layers

**Client presentation and navigation:**
- Purpose: Render pages and select views from the URL.
- Location: `client/src/pages/`, `client/src/components/`, `client/src/routes/`
- Contains: Public pages, reusable components, route guards, and portal placeholders.
- Depends on: Context/hooks, local data, and service modules.
- Used by: Browser users through the SPA entry `client/src/main.jsx`.

**Client state and API access:**
- Purpose: Share user/hotel UI state and provide a centralized HTTP client.
- Location: `client/src/context/`, `client/src/hooks/`, `client/src/services/`
- Contains: `AuthContext`, `HotelContext`, API wrapper, and domain service wrappers.
- Depends on: React Context and Axios.
- Used by: Routes and pages; API service calls currently target backend paths that are not mounted.

**Backend HTTP and cross-cutting middleware:**
- Purpose: Configure the Express app and handle shared request concerns.
- Location: `server/src/app.js`, `server/src/routes/`, `server/src/middleware/`, `server/src/utils/`
- Contains: Helmet/CORS, parsers, request logging, rate limiter, health route, auth/role/scope middleware, error handlers, response helpers.
- Depends on: Express and configuration in `server/src/config/`.
- Used by: `server/src/server.js` when it starts the HTTP listener.

**Backend domain modules:**
- Purpose: Group domain-specific API components.
- Location: `server/src/modules/{domain}/`
- Contains: Per-domain route, controller, service, and model files; validators exist for most domains.
- Depends on: Intended shared middleware, utilities, and Mongoose.
- Used by: Intended to be mounted by `server/src/routes/index.js`; those mounts are currently disabled.

**Persistence and runtime configuration:**
- Purpose: Validate runtime settings and establish the database connection.
- Location: `server/src/config/`
- Contains: Environment validation, MongoDB connection, and constants.
- Depends on: Environment variables and Mongoose.
- Used by: `server/src/server.js` before the API listens.

## Data Flow

### Public discovery and booking UI

1. `client/src/main.jsx` mounts `App`, which installs `AuthProvider` and `HotelProvider` (`client/src/App.jsx`).
2. `client/src/routes/index.jsx` matches `/`, `/hotels`, hotel/room details, or `/booking`.
3. Public pages derive hotels, availability, and pricing from `client/src/data/public/` (for example `client/src/pages/public/HotelsPage.jsx` and `client/src/pages/public/BookingPage.jsx`).
4. The resulting page renders shared UI from `client/src/components/public/`; the booking flow is a client-side showcase and does not submit to a mounted booking API.

### API process startup and request handling

1. `server/src/server.js` imports `server/src/app.js`, validates environment through `server/src/config/env.js`, and awaits `connectDB()` from `server/src/config/db.js`.
2. Once connected, `server/src/server.js` starts the HTTP listener.
3. `server/src/app.js` applies security/CORS, body and cookie parsing, Morgan, and `/api` rate limiting, then mounts `server/src/routes/index.js` at `/api/v1`.
4. The router answers `/health`; unmatched paths go through `server/src/middleware/notFound.js` and then `server/src/middleware/errorHandler.js`.

**State Management:**
- Client auth user profile is held in React state and persisted in localStorage; access tokens are held in a module variable in `client/src/services/api.js`. `HotelContext` keeps the active hotel in React state and localStorage.
- Backend request identity is attached to `req.user` by `server/src/middleware/auth.middleware.js`; persistence is intended to use MongoDB through Mongoose.

## Key Abstractions

**Domain module:**
- Purpose: Keep API concerns grouped by domain.
- Examples: `server/src/modules/bookings/`, `server/src/modules/hotels/`, `server/src/modules/users/`
- Pattern: Domain-prefixed files for routes, controllers, services, models, and (where present) validators.

**Client service/API wrapper:**
- Purpose: Give UI code a shared Axios instance and domain-named API methods.
- Examples: `client/src/services/api.js`, `client/src/services/hotelService.js`, `client/src/services/bookingService.js`
- Pattern: Service methods wrap HTTP verbs; API base URL defaults to `/api/v1` at `http://localhost:5000` and the Vite dev server proxies `/api` (`client/vite.config.js`).

## Entry Points

**Frontend:**
- Location: `client/src/main.jsx`
- Triggers: Browser loads `client/index.html`.
- Responsibilities: Import Bootstrap/global styling and mount the React app.

**Backend:**
- Location: `server/src/server.js`
- Triggers: `npm start` or `npm run dev` in `server/`.
- Responsibilities: Connect MongoDB, start Express listener, and close the HTTP server on termination signals.

## Architectural Constraints

- **Threading:** Node.js event loop; no worker-thread usage detected.
- **Global state:** Axios token/interceptor queue in `client/src/services/api.js`; process-wide Mongoose connection guard in `server/src/config/db.js`.
- **Circular imports:** Not detected in the examined entry and routing paths.
- **Startup dependency:** Backend listener starts only after `connectDB()` succeeds (`server/src/server.js`).
- **API wiring:** Add backend endpoints to `server/src/routes/index.js`; creating a module route file alone does not expose it.
- **Frontend/backend parity:** Service wrappers under `client/src/services/` call domain paths, but these paths are not currently mounted by the server router.

## Anti-Patterns

### Unmounted domain module scaffolds

**What happens:** Domain route, controller, service, and model files exist, but the root route mounts are commented out and representative files such as `server/src/modules/hotels/hotels.routes.js` are stubs.
**Why it's wrong:** Client service calls to domain API paths cannot reach these modules; the health endpoint is the only mounted route found.
**Do this instead:** Implement the domain flow and explicitly mount its router in `server/src/routes/index.js` before treating it as an available API.

### Client showcase data treated as operational persistence

**What happens:** Public pages such as `client/src/pages/public/HotelsPage.jsx` and `client/src/pages/public/BookingPage.jsx` use `client/src/data/public/` directly while corresponding API service wrappers also exist.
**Why it's wrong:** UI pricing, availability, and booking display are local showcase behavior and are not backed by a server-side reservation transaction.
**Do this instead:** For new persisted behavior, route page actions through `client/src/services/` and an implemented, mounted backend domain module.

## Error Handling

**Strategy:** Express sends unmatched requests to `server/src/middleware/notFound.js` and routes errors to the final global handler in `server/src/middleware/errorHandler.js`.

**Patterns:**
- Shared API response helpers and `AppError` are defined in `server/src/utils/apiResponse.js` and `server/src/utils/AppError.js`.
- `server/src/middleware/errorHandler.js` maps Mongoose validation/duplicate/cast errors, JWT errors, CORS failures, and generic errors to JSON responses.
- Backend async startup is awaited before listen; database connection failure exits from `server/src/config/db.js`.

## Cross-Cutting Concerns

**Logging:** Morgan request logging in `server/src/app.js`; app-level logger in `server/src/utils/logger.js`.
**Validation:** Environment validation at startup in `server/src/config/env.js`; domain validators are scaffolded in `server/src/modules/`.
**Authentication:** Client route guards in `client/src/routes/`; backend token/role/hotel-scope middleware in `server/src/middleware/`. Protected API routes are not currently mounted.

---

*Architecture analysis: 2026-12-04*
