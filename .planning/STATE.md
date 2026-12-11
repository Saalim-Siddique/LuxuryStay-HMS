---
gsd_state_version: '1.0'
status: review
progress:
  total_phases: 7
  completed_phases: 6
  total_plans: 0
  completed_plans: 0
  percent: 86
---

# Project State

## Project Reference

See: README.md and docs/ (updated 2026-12-11)

**Core value:** Guests and hotel staff can complete their essential hotel journeys in one coherent, premium experience, backed by the live Express + MongoDB API.
**Current focus:** Phase 7 — Remaining QA & Production Readiness (LOCAL QA COMPLETE / MongoDB Atlas and production verification DEFERRED)

## Current Position

Phase: Phase 7 Remaining QA & Production Readiness (local work complete; production verification deferred)
Plan: Configurable Pricing & Tax Policy system implemented and verified locally; legacy role fixtures and guest-registration replica-set transaction concurrency were corrected and reverified.
Status: Local API health passed (HTTP 200, MongoDB connected), client lint passed with warnings/no errors, client build passed, backend verification suites passed on both local standalone and replica-set databases, and Super Admin dashboard/settings browser smoke checks passed against the live local API. Atlas and production verification remain explicitly deferred.
Last activity: 2026-12-11 — Completed a security and data-integrity re-review, fixed guest global-scope and staff identity-conflict vulnerabilities, added replica-set security regressions, updated legacy guest/loyalty fixtures, and reran the available local suites.

Progress: Frontend completion remains unrecorded until manual acceptance. Backend Phases 1–5 are complete; frontend live API wiring (Phase 6) is next.

## Backend Track

### Backend Phase 1 — Foundation, Models & Authentication (complete)

Delivered in `server/`:
- MongoDB Atlas/Mongoose connection, validated environment configuration, centralised errors, standard response envelope, 404 handling, logging, secure Express configuration, pagination utilities, and `/api/v1/health`.
- Models: User, Hotel, Guest, RoomType, Room, RefreshToken, AuditLog (indexes, validation, timestamps, hotel scoping).
- Authentication: staff and guest login, bcrypt hashing, short-lived JWT access tokens, httpOnly refresh cookies with rotation and reuse detection, server-side logout, current-user profile, password change, guest registration, and super-admin seeding from environment variables.
- Authorization: database-backed authentication middleware, role guard, permission matrix, hotel scope and guest self-scope middleware.
- Endpoints mounted: `/api/v1/auth/*`, `/api/v1/guests/me`, `/api/v1/health`.

### Backend Phase 2 — Core Management APIs (complete)

Delivered in `server/`:
- Hotels (`/api/v1/hotels`): CRUD, paginated search/filtering, hotel settings/contact management, activation/deactivation, and public discovery (`/public`, `/public/:slug`), scoped by `superAdmin` vs assigned `hotelIds`.
- Users & Staff (`/api/v1/users`): staff CRUD, paginated search/filtering, self-profile (`/me`), role assignment & anti-escalation guards, hotel assignment, activation/deactivation with session revocation, and critical-account protection.
- Guests (`/api/v1/guests`): staff guest registration, hotel-scoped search/list/detail/update, duplicate prevention (email, username, ID document), guest self-service isolation (`/me*`), and history endpoints (`/bookings`, `/payments`, `/invoices`) returning empty paginated results until Backend Phase 3 models land.
- Room Types (`/api/v1/room-types`): hotel-scoped CRUD, capacity/pricing/amenities configuration, duplicate-name prevention per hotel, activation/deactivation guards, and public active-catalog discovery.
- Rooms (`/api/v1/rooms`): hotel-scoped CRUD, same-hotel room-type enforcement, duplicate room-number prevention per hotel, validated room-status transition matrix & occupancy guards, separate housekeeping-status updates, and activation/deactivation.
- Audit logging: enhanced `auditLogger` & `sanitize` helpers recording `targetId`, `hotelId`, and redacted `{ before, after }` changes across all Phase 2 mutations.

Not yet implemented: frontend live API integration (Phase 6).

Note on transactions: `server/src/utils/transaction.js` uses MongoDB multi-document transactions when supported (replica set / Atlas) and falls back to MongoDB atomic distributed locks (`concurrencyLocks`), unique partial indexes, and conditional atomic updates on standalone MongoDB instances.

### Backend Phase 3 — Bookings, Check-Ins & Billing (complete)

Delivered in `server/`:
- Concurrency & Pricing (`server/src/utils/transaction.js`, `server/src/config/constants.js`): `runWithTransaction` with standalone fallback, `withResourceLock` atomic MongoDB lock collection, atomic sequence counters (`counters`), currency rounding, and `DEFAULT_SETTINGS` policy fallback.
- Bookings (`/api/v1/bookings` + date-aware `/api/v1/rooms/available`): reservation CRUD, overlap & maintenance guards, concurrent double-booking prevention, server-side rate/tax/discount calculation, room assignment/transfers, confirmation, cancellation policy window enforcement, no-show, and guest booking history.
- Check-Ins & Check-Outs (`/api/v1/check-ins` + `/api/v1/bookings/:id/check-out`): confirmed-booking & walk-in check-in, mandatory ID verification, duplicate active check-in DB+service guards, check-out settlement & balance validation, room `occupied`/`available` + `dirty` housekeeping synchronization, and check-in/check-out history.
- Invoices & Service Charges (`/api/v1/invoices` + `/api/v1/bookings/:id/charges`): invoice generation with immutable hotel/guest/booking snapshots, duplicate-invoice prevention, service charges (`service`, `food`, `laundry`, `restaurant`, `other`), manager-authorized discounts, issuing/voiding, and printable invoice output.
- Payments & Refunds (`/api/v1/payments`): multi-payment recording against invoices/bookings, idempotency & duplicate reference prevention, overpayment/negative guards, atomic balance updates, manager-authorized partial/full refunds with preserved payment history, and audit logging across all mutations.

### Backend Phase 4 — Hotel Operations (complete)

Delivered in `server/`:
- Housekeeping (`/api/v1/housekeeping`): task creation, staff assignment, `/my-tasks` personal worklist, checklist & timestamp enforcement, supervisor inspection & verification (`/verify`) gating room `clean` readiness, automatic `checkoutCleaning` task creation on guest check-out & room moves, room cleaning history, and staff assignment tracking.
- Maintenance (`/api/v1/maintenance`): room and facility maintenance reporting, priority/category filtering, staff assignment, lifecycle transitions (`open`, `assigned`, `inProgress`, `onHold`, `completed`, `cancelled`), work notes & preserved `workHistory`, supervisor verification/cancellation, room-blocking booking/check-in enforcement without auto-cleaning dirty rooms, and room maintenance history.
- Hotel Services Catalogue (`/api/v1/services`): hotel-scoped service CRUD, duplicate-name guards, activation/deactivation, category/pricing/availability management, and public/guest catalog discovery.
- Guest Service Requests & Billing Integration (`/api/v1/service-requests`): guest self-service request submission & cancellation, backend-authoritative pricing, active-stay checks, staff assignment/acceptance/completion, manager-authorized complimentary/discounts, and duplicate-safe invoice posting (`/post-to-invoice`) preserving existing payment history.
- Notifications (`/api/v1/notifications`): user/guest-scoped in-app notifications, pagination & filtering, unread counts, mark-one/mark-all read, and automatic triggers for bookings, cancellations, check-ins/check-outs, housekeeping, maintenance, service requests, and billing events.
- Audit logging & security: `auditLogger` coverage across all Phase 4 mutations, strict housekeeping isolation from guest PII and financial data, and server-side enforcement of all role, hotel, ownership, and pricing rules.

### Backend Phase 5 — Administration & Reporting (complete)

Delivered in `server/`:
- Dashboard Analytics (`/api/v1/dashboard` + `/super-admin`, `/hotel-admin`, `/manager`, `/receptionist`, `/housekeeping`, `/guest`): role-specific KPIs from real MongoDB collections, default 30-day period window with custom date filters, empty-database safety, strict housekeeping privacy isolation, and hotel scoping.
- Reporting (`/api/v1/reports` — `/occupancy`, `/revenue`, `/bookings`, `/payments`, `/rooms`, `/guests`, `/housekeeping`, `/maintenance`): MongoDB aggregation reports with date ranges, authorized hotel filtering, and pagination; excludes voided invoices, cancelled/no-show bookings, and failed payments, and separates billed revenue, gross/net payments, refunds, and invoiced vs unbilled outstanding balances.
- Hotel & System Settings (`/api/v1/settings`, `/hotel/:hotelId`, `/system`): `Settings` Mongoose model supporting hotel-scoped policies/taxes/fees/preferences (synced with `Hotel` and `getHotelPolicyConfig`) and Super Admin platform settings, preserving untouched fields on partial updates.
- Feedback & Reviews (`/api/v1/feedback`): `Feedback` model & endpoints enforcing verified checked-out guest stays, one review per stay, guest self-isolation, public sanitized reviews (`/public/:hotelId`), rating summary (`/summary`), and Hotel Admin/Manager responses (`/respond`) & moderation (`/moderate`) with immutable guest ratings/comments.
- Audit Log Read APIs (`/api/v1/audit-logs`, `/:id`): paginated, filterable (`hotelId`, `userId`/`actorId`, `action`, `module`, `entityId`, `actorRole`, `actorType`, `from`/`to`, `q`) read-only endpoints with Super Admin platform access, Hotel Admin/Manager hotel isolation, secret redaction, and HTTP/Mongoose immutability.
- System Administration (`/api/v1/admin/summary`, `/api/v1/admin/health`): Super Admin platform overview and runtime/database health diagnostics.
- Verification (`server/tests/phase5.verify.js`): all 7 Phase 5 suites and all 7 Phase 4 regression suites passed against an isolated local MongoDB throwaway instance (`127.0.0.1:27099`).
### Backend Phase 6 — Frontend Live API Integration (complete)

Delivered in `client/src/`:
- Centralized API layer (`client/src/services/api.js` + 21 domain service modules): Axios `VITE_API_BASE_URL` configuration, `withCredentials: true`, in-memory `accessToken`, single-flight `POST /auth/refresh` lock preventing concurrent refresh races and loops, response/error normalization (`normalizeApiError`), and pagination helper (`unwrapPaginated`).
- Real Authentication & Session Security (`AuthContext.jsx`, `HotelContext.jsx`, `LoginPage.jsx`, `GuestRegistrationPage.jsx`, `PrivateRoute.jsx`, `routes/index.jsx`, `App.jsx`): staff login (`/auth/login`), guest login (`/auth/login/guest`), guest signup (`/auth/register/guest`), session bootstrap (`/auth/refresh` + `/auth/me`), logout (`/auth/logout`), password update (`/auth/password`), removed `DemoDataProvider` runtime usage.
- Connected Portals (`PortalPage.jsx`, `portalConfig.js`, `PortalOverview.jsx`, `PortalReportsAndSettings.jsx`, `PortalProfileAndForms.jsx`): Super Admin, Hotel Admin, Manager, Receptionist, Housekeeping, and Guest journeys wired to `/admin/*`, `/hotels`, `/room-types`, `/rooms`, `/users`, `/guests`, `/bookings`, `/check-ins`, `/invoices`, `/payments`, `/housekeeping`, `/maintenance`, `/services`, `/service-requests`, `/feedback`, `/notifications`, `/settings`, `/reports/*`, `/dashboard/*`, and `/audit-logs`.
- Public Website (`HomePage.jsx`, `HotelsPage.jsx`, `HotelDetailPage.jsx`, `RoomDetailPage.jsx`, `BookingPage.jsx`, `publicHelpers.js`): live public hotels (`/hotels/public`, `/hotels/public/:slug`), public room types (`/room-types/public`), date/guest availability + server-computed pricing (`/bookings/availability`), public reviews (`/feedback/public/:hotelId`), and inline guest authentication + booking submission (`POST /bookings`).
- Legacy mock context (`client/src/context/DemoDataContext.jsx`) and seed files remain unused in runtime and disconnected from production pages.
- Verification (`npm --prefix client run build` & `lint`, plus isolated HTTP integration suite on `127.0.0.1:27099`): `vite build` 0 errors (178 modules), `oxlint` 0 errors (11 warnings), 8/8 API integration suites passed covering auth/CORS/cookies, multi-hotel staff RBAC, public discovery/availability/booking, check-in/walk-in/billing/check-out, housekeeping isolation + supervisor verify, maintenance room blocking, notifications, feedback, and reports.
- Remaining limitations: `server/.env` still holds a placeholder `MONGODB_URI` for live Atlas startup; live interactive browser UI testing against Atlas awaits configuring `server/.env` `MONGODB_URI` and seeding an initial Super Admin account.

### Backend Phase 7 — Remaining QA & Production Readiness (in progress / blocked)

See `.planning/PHASE7-VERIFICATION.md` for full evidence and findings:
- **Frontend Manager portal fixes:** Added `Invoices` and `Payments` links to `PORTAL_CONFIG[ROLES.MANAGER]` (`client/src/pages/portals/portalConfig.js`) and wired `renderInvoiceActionForms()` into both `revenue` and `billing`/`invoices` views in `client/src/pages/portals/PortalPage.jsx` (`oxlint` 0 errors / 6 warnings; `vite build` 0 errors).
- **Remaining Browser QA (isolated replica set `rs0` on `127.0.0.1:27117`):** 13/13 headless Edge CDP checks passed for Manager (partial refund, invoice discount + Revenue form check, invoice void, updated balances, audit trail) and Receptionist (manual invoice charge, reservation cancellation + availability restoration + auto-void invoice, reservation no-show + availability restoration + invoice guard, audit trail), with 0 console/page/HTTP errors.
- **Local Replica-Set Transaction Verification:** `server/tests/phase7.verify.js` passed 7/7 suites against MongoDB 8.0.28 `rs0` (`127.0.0.1:27117`) with real multi-document ACID transactions (`session.withTransaction`) and zero standalone fallback warnings.
- **Hotel Fee Settings Audit:** `serviceChargeRate`, `resortFeePerNight`, `cityTaxPerGuestNight`, and `cancellationFeePercent` are saved/validated in `Settings` (`settings.model.js` / `settings.service.js`), but are not integrated into `getHotelPolicyConfig` (only `cancellationFeePercent` is read, never charged), `calculateBookingPricing`, `createInvoiceCore` / `recalculateInvoiceTotals`, `syncInvoiceWithBooking`, or `cancelBooking`, and `resortFeePerNight` / `cityTaxPerGuestNight` / `cancellationFeePercent` have no Hotel Admin settings UI inputs. Financial calculations remain untouched pending business rule confirmation.
- **Atlas Verification:** Not yet executed; `server/.env` remains untouched with placeholder `MONGODB_URI`.

**Velocity:**
- Total plans completed: 0
- Average duration: N/A
- Total execution time: 0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: None
- Trend: Not established

## Accumulated Context

### Decisions

Recent decisions from PROJECT.md:
- Continue the existing React/Vite/JavaScript frontend; treat this as brownfield work.
- Use mock data and simulated interactions only; do not modify backend services or introduce live APIs.
- Preserve the Luxury Editorial public site and Navy Executive portal design system.
- Deliver the active portal scope as six dependency-aware vertical MVP slices.

### Pending Todos

- Production-only: configure `server/.env` with a real MongoDB Atlas `MONGODB_URI` when production readiness is requested.
- Production-only: verify `/api/v1/health`, `phase7.verify.js`, `phase7.pricing.verify.js`, and live UI walkthrough against an isolated Atlas test database.
- Decide whether to commit the frontend & backend changes (Git operations intentionally left to user).
- Optionally retry the Hotel Admin Room Types and check-in UI workflows in a browser using an account available in the local database.

### Blockers/Concerns

- **MongoDB Atlas / Production Verification:** Deferred until explicitly requested. `server/.env` was not modified and no Atlas connection or credentials were used.
- **Backend lint dependency:** `server/package.json` declares `eslint src/**/*.js`, but ESLint is not installed or configured in the server workspace.
- **Manual role walkthrough:** Super Admin login, dashboard, and Pricing & Tax settings were browser-verified against the live local API. A Hotel Admin account available to this local database was not available for a role-specific live Room Types or check-in walkthrough.
- **Legacy demo cleanup:** Removed unused `DemoDataContext.jsx`, unused `client/src/data/*` mock seeds (retaining static editorial helpers `amenities.js`, `experiences.js`, `siteContent.js`), unused `hooks/*`, unused `recharts`, and obsolete Dec-4 GSD phase files during final production cleanup.

## Deferred Items

| Category | Item | Status | Deferred At |
|----------|------|--------|-------------|
| Production integration | PROD-01–03: server-enforced authentication, backend/database workflows, and production payment/notification/audit integrations | Deferred to v2 | Initial roadmap |
| MongoDB Atlas verification | Atlas URI, credentials, health and transaction verification | Deferred until production-readiness testing is requested | 2026-12-11 |

## Session Continuity

Last session: 2026-12-11
Stopped at: Phase 7 local QA and browser smoke verification completed. Atlas and production verification explicitly deferred; live local API health and local replica-set transaction suites verified.
Resume file: .planning/PHASE7-VERIFICATION.md
