# Codebase Structure

**Analysis Date:** 2026-12-04

## Directory Layout

```text
LuxuryStay-HMS/
├── .planning/codebase/     # Existing generated codebase reference documents
├── client/                 # React + Vite single-page application
│   ├── public/images/      # Static public-showcase photography and assets
│   └── src/                # App entry, routes, pages, components, state, data, services, styles
├── docs/                   # Architecture, schema, requirements, and roadmap documentation
└── server/
    └── src/                # Express entry, config, middleware, routes, modules, utilities
```

## Directory Purposes

**`client/src/`:**
- Purpose: Frontend application source.
- Contains: `App.jsx`, `main.jsx`, `routes/`, `pages/`, `components/`, `context/`, `hooks/`, `data/`, `services/`, `styles/`, and `utils/`.
- Key files: `client/src/main.jsx`, `client/src/App.jsx`, `client/src/routes/index.jsx`.

**`client/src/pages/`:**
- Purpose: Route-level screens.
- Contains: `public/` pages (home, collection, hotel/room details, booking), `auth/`, `common/`, and `dev/`.
- Key files: `client/src/pages/public/HomePage.jsx`, `client/src/pages/public/HotelsPage.jsx`, `client/src/pages/public/BookingPage.jsx`.

**`client/src/components/`:**
- Purpose: Reusable presentation components.
- Contains: `common/`, `forms/`, `public/`, `tables/`, `cards/`, and the `components/index.js` export barrel.
- Key files: `client/src/components/public/PublicLayout.jsx`, `client/src/components/index.js`.

**`client/src/context/`, `client/src/hooks/`, `client/src/services/`:**
- Purpose: Shared client state, reusable stateful logic, and API access.
- Contains: Auth/hotel providers and hooks, shared Axios wrapper, domain service modules.
- Key files: `client/src/context/AuthContext.jsx`, `client/src/context/HotelContext.jsx`, `client/src/services/api.js`.

**`client/src/data/`:**
- Purpose: Local showcase and seed-shaped client data.
- Contains: `public/` hotel/room/offer data plus domain seed files such as `bookings/`, `guests/`, and `rooms/`.
- Key files: `client/src/data/public/index.js`, `client/src/data/index.js`.

**`server/src/`:**
- Purpose: Backend HTTP application and domain scaffold.
- Contains: `server.js`, `app.js`, and `config/`, `middleware/`, `routes/`, `modules/`, `utils/`.
- Key files: `server/src/server.js`, `server/src/app.js`, `server/src/routes/index.js`.

**`server/src/modules/`:**
- Purpose: Domain-oriented API components.
- Contains: 18 folders: `auditLogs/`, `auth/`, `bookings/`, `checkIns/`, `feedback/`, `guests/`, `hotels/`, `housekeeping/`, `invoices/`, `maintenance/`, `notifications/`, `payments/`, `rooms/`, `roomTypes/`, `serviceRequests/`, `services/`, `settings/`, and `users/`.
- Key files: Domain-specific `*.routes.js`, `*.controller.js`, `*.service.js`, `*.model.js`; most modules also include `*.validator.js`. Many current files are stubs.

**`docs/`:**
- Purpose: Project-level architecture and planning references.
- Contains: `system-architecture.md`, `architecture-diagram.md`, `database-design.md`, `folder-structure.md`, `business-rules.md`, `role-permission-matrix.md`, and `development-roadmap.md`.

## Key File Locations

**Entry Points:**
- `client/index.html`: Browser HTML shell.
- `client/src/main.jsx`: React DOM mount and global frontend styles.
- `server/src/server.js`: Backend startup, DB connection, listener, and shutdown handlers.
- `server/src/app.js`: Express app and middleware setup.

**Configuration:**
- `client/vite.config.js`: Vite React plugin, dev server port/API proxy, build settings.
- `client/package.json`, `server/package.json`: Separate client/server scripts and dependencies.
- `server/src/config/env.js`: Backend runtime environment validation.
- `server/src/config/db.js`: Mongoose connection setup.
- `.env.example`, `client/.env.example`, `server/.env.example`: Environment variable templates; do not put real secrets in tracked files.

**Core Logic:**
- `client/src/routes/index.jsx`: Client route definitions.
- `client/src/data/public/`: Public showcase source data and query helpers.
- `client/src/services/api.js`: Centralized Axios configuration.
- `server/src/routes/index.js`: API root router and health route.
- `server/src/modules/`: Backend domain module layout.
- `server/src/middleware/`: Shared auth, authorization, hotel-scope, audit, rate-limit, and error middleware.

**Testing:**
- No test directory or test files were present in the inspected `client/src/` and `server/src/` source trees.

## Naming Conventions

**Files:**
- React components/pages use PascalCase `.jsx`, e.g. `client/src/components/public/HotelCard.jsx` and `client/src/pages/public/HotelsPage.jsx`.
- Client hooks and services use camelCase `.js`, e.g. `client/src/hooks/useHotel.js` and `client/src/services/hotelService.js`.
- Backend domain files use `<domain>.<purpose>.js`, e.g. `server/src/modules/bookings/bookings.controller.js`.
- Backend middleware utilities use camelCase names with `.js`, e.g. `server/src/middleware/auth.middleware.js`.

**Directories:**
- Client source groups use lowercase descriptive names (`pages/`, `components/`, `services/`); page/component categories are nested beneath them.
- Backend domain folders use camelCase where names contain multiple words, e.g. `server/src/modules/serviceRequests/` and `server/src/modules/roomTypes/`.

## Where to Add New Code

**New Feature:**
- Client page: add route-level UI under the matching `client/src/pages/<area>/`; add shared UI under `client/src/components/<area>/`.
- Client API access: add methods in a domain service under `client/src/services/`; use the shared client in `client/src/services/api.js`.
- Backend implementation: add or extend a domain folder under `server/src/modules/<domain>/`, keeping routes/controllers/services/models in the established per-domain layout.
- Backend exposure: mount the module router in `server/src/routes/index.js`; existing module route files are not automatically registered.
- Tests: no existing test location/pattern was detected; coordinate a test setup before introducing tests.

**New Component/Module:**
- Reusable frontend components: `client/src/components/<category>/`; export through the relevant barrel such as `client/src/components/index.js` when appropriate.
- Backend domain module: `server/src/modules/<domain>/`.

**Utilities:**
- Shared client helpers: `client/src/utils/`.
- Shared backend helpers: `server/src/utils/`.
- Cross-cutting Express behavior: `server/src/middleware/`.

## Special Directories

**`client/public/`:**
- Purpose: Static assets served directly by Vite, including the public hotel images.
- Generated: No.
- Committed: Source assets are in the repository.

**`client/dist/`:**
- Purpose: Vite production build output (`client/vite.config.js`).
- Generated: Yes.
- Committed: Excluded from the source layout; build output is generated locally.

**`client/node_modules/`, `server/node_modules/`:**
- Purpose: Installed JavaScript dependencies.
- Generated: Yes.
- Committed: No; package manifests and lockfiles are the reproducible dependency definitions.

---

*Structure analysis: 2026-12-04*
