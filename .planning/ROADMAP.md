# Roadmap: LuxuryStay Hospitality HMS

## Overview

This brownfield roadmap completes the existing React/Vite JavaScript frontend in six dependency-aware vertical MVP slices. It builds on the working Luxury Editorial public site, existing shared components/design tokens, and mock domain seeds; it does not rebuild the public experience or introduce backend/API work. The operational portals use the Navy Executive design system and simulated, session-coherent workflows.

## Phases

- [ ] **Phase 1: Shared Demo Auth & Portal Shell** - Make role-based demo entry, route protection, shared navigation, and common portal interactions work end to end.
- [ ] **Phase 2: Super Admin & Hotel Admin** - Deliver chain-wide and active-branch administration using mock records.
- [ ] **Phase 3: Guest Portal & Public Integration** - Add guest self-service while keeping public discovery and booking intact.
- [ ] **Phase 4: Receptionist Operations** - Complete the front-desk reservation, check-in/out, billing, and payment journey.
- [ ] **Phase 5: Housekeeping Workflows** - Let housekeeping staff manage assigned tasks and report maintenance issues.
- [ ] **Phase 6: Manager Analytics & Integration Polish** - Deliver manager reporting and verify coherent, accessible, responsive behavior across portals.

## Phase Details

### Phase 1: Shared Demo Auth & Portal Shell
**Goal**: Users can enter the correct role-based demo experience through a consistent, usable shared portal shell.
**Depends on**: Nothing (continues the existing React/Vite application and shared UI foundation)
**Requirements**: AUTH-01, AUTH-02, AUTH-03, SHELL-01, SHELL-02
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. A visitor can choose a clearly labeled demo account for each of the six roles and enter without real credentials or a live API call.
  2. A signed-in user lands on the correct role dashboard; another role's protected route is blocked, logout ends the demo session, and the developer role switcher changes the active demo role.
  3. Each portal presents role-appropriate navigation, page headers, breadcrumbs, profile controls, and a layout usable at desktop, tablet, and mobile widths.
  4. Users can use shared search, filters, pagination, status badges, confirmation dialogs, loading/empty/error states, and toast feedback consistently.
**Plans**: TBD
**UI hint**: yes

### Phase 2: Super Admin & Hotel Admin
**Goal**: Platform and hotel administrators can inspect and manage chain-wide and active-branch operations through working mock-data workflows.
**Depends on**: Phase 1
**Requirements**: SUPER-01, SUPER-02, SUPER-03, SUPER-04, HOTEL-01, HOTEL-02, HOTEL-03, HOTEL-04
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. Super Admin can review chain-wide hotels, rooms, bookings, users, and revenue, and filter consolidated reporting by hotel and date.
  2. Super Admin can search and inspect hotel branches, create or edit branch records, and activate or deactivate them with visible feedback.
  3. Super Admin can manage hotel administrators and global users through validated mock-data forms, and review settings, notifications, and audit activity.
  4. Hotel Admin can review active-branch occupancy, bookings, and revenue; manage staff and permissions, guests, room types, pricing, and room status.
  5. Hotel Admin can manage active-branch bookings, services, housekeeping, maintenance, feedback, settings, reports, and notifications.
**Plans**: TBD
**UI hint**: yes

### Phase 3: Guest Portal & Public Integration
**Goal**: Guests can manage their own stay and self-service needs while the established public discovery and reservation experience remains available.
**Depends on**: Phase 2
**Requirements**: GUEST-01, GUEST-02, GUEST-03, GUEST-04, PUBLIC-01
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. A guest can see only their own profile, upcoming reservations, booking history, and reservation details.
  2. A guest can edit their profile and submit eligible reservation cancellation requests with clear outcomes.
  3. A guest can review invoices and payment history, submit service requests and feedback, and interact with notifications.
  4. Guests can browse hotel and room information from the public experience without duplicate or broken discovery pages.
  5. The existing homepage, directory, hotel/room details, and public booking flow remain available and visually consistent with the Luxury Editorial identity.
**Plans**: TBD
**UI hint**: yes

### Phase 4: Receptionist Operations
**Goal**: Receptionists can complete the front-desk guest journey from reservation lookup through stay settlement using simulated, linked records.
**Depends on**: Phase 3
**Requirements**: REC-01, REC-02, REC-03, REC-04, REC-05
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. A receptionist can search and inspect guest profiles, register guests, and create or update reservations.
  2. A receptionist can check availability for selected dates and allocate only rooms shown as available.
  3. Check-in and check-out actions update the reservation, room, and housekeeping state consistently, with visible confirmation.
  4. A receptionist can review a bill, add service charges, record and inspect simulated payments, and print an invoice.
  5. A receptionist can inspect reservation details and cancel eligible reservations only after confirming the action.
**Plans**: TBD
**UI hint**: yes

### Phase 5: Housekeeping Workflows
**Goal**: Housekeeping staff can manage their assigned work and report room issues without access to guest or financial portals.
**Depends on**: Phase 4
**Requirements**: HOUSE-01, HOUSE-02, HOUSE-03
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. Staff can view their assigned rooms and tasks and filter the worklist by status and priority.
  2. Staff can update task status, complete cleaning tasks, and report a maintenance issue with visible confirmation.
  3. Staff can review task history and are denied access to guest and financial portal data.
**Plans**: TBD
**UI hint**: yes

### Phase 6: Manager Analytics & Integration Polish
**Goal**: Managers can use operational analytics, and the complete frontend behaves as a coherent, scoped, accessible, responsive mock-data demo.
**Depends on**: Phase 5
**Requirements**: MGR-01, MGR-02, DATA-01, DATA-02, DATA-03, UX-01, UX-02
**Mode:** mvp
**Success Criteria** (what must be TRUE):
  1. A Manager can review occupancy, revenue, booking, room-status, and guest-satisfaction summaries.
  2. A Manager can filter analytics and reports by date range and review staff, housekeeping, maintenance, and feedback performance.
  3. Users can see related mock-record changes reflected across workflows during the demo session, including booking, room, check-in/out, payment, housekeeping, maintenance, service request, feedback, and notification actions.
  4. Guest records remain scoped to the active mock guest, and staff data views respect role and active-branch scope.
  5. Forms provide required/invalid input feedback, destructive actions require confirmation, and outcomes are announced accessibly; all new portals remain usable with keyboard navigation, readable contrast, semantic structure, and responsive layouts.
**Plans**: TBD
**UI hint**: yes

## Requirement Coverage

| Requirement | Phase |
|-------------|-------|
| AUTH-01 | Phase 1 |
| AUTH-02 | Phase 1 |
| AUTH-03 | Phase 1 |
| SHELL-01 | Phase 1 |
| SHELL-02 | Phase 1 |
| SUPER-01 | Phase 2 |
| SUPER-02 | Phase 2 |
| SUPER-03 | Phase 2 |
| SUPER-04 | Phase 2 |
| HOTEL-01 | Phase 2 |
| HOTEL-02 | Phase 2 |
| HOTEL-03 | Phase 2 |
| HOTEL-04 | Phase 2 |
| GUEST-01 | Phase 3 |
| GUEST-02 | Phase 3 |
| GUEST-03 | Phase 3 |
| GUEST-04 | Phase 3 |
| PUBLIC-01 | Phase 3 |
| REC-01 | Phase 4 |
| REC-02 | Phase 4 |
| REC-03 | Phase 4 |
| REC-04 | Phase 4 |
| REC-05 | Phase 4 |
| HOUSE-01 | Phase 5 |
| HOUSE-02 | Phase 5 |
| HOUSE-03 | Phase 5 |
| MGR-01 | Phase 6 |
| MGR-02 | Phase 6 |
| DATA-01 | Phase 6 |
| DATA-02 | Phase 6 |
| DATA-03 | Phase 6 |
| UX-01 | Phase 6 |
| UX-02 | Phase 6 |

**Coverage: 33/33 v1 requirements mapped exactly once.** v2 production integration requirements remain deferred.

## Progress

**Execution Order:** Phases run in dependency order: 1 → 2 → 3 → 4 → 5 → 6.
**Implementation note:** All six portal slices are present in the current frontend worktree. Formal phase plans and phase-level acceptance were not recorded; keep requirements pending until the full manual walkthrough and source-change commit.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Shared Demo Auth & Portal Shell | Not planned | Implemented; acceptance pending | - |
| 2. Super Admin & Hotel Admin | Not planned | Implemented; acceptance pending | - |
| 3. Guest Portal & Public Integration | Not planned | Implemented; acceptance pending | - |
| 4. Receptionist Operations | Not planned | Implemented; acceptance pending | - |
| 5. Housekeeping Workflows | Not planned | Implemented; acceptance pending | - |
| 6. Manager Analytics & Integration Polish | Not planned | Implemented; acceptance pending | - |

---

## Backend Track (post-frontend)

Backend work continues the existing Express scaffold under `server/` and is tracked separately from the six frontend phases above. It uses JavaScript, Express, MongoDB Atlas, Mongoose, and the existing `/api/v1` modular architecture.

### Backend Phase 1: Foundation, Models & Authentication
**Goal**: The API has a secure, validated foundation, the core data models, and real authentication/authorization that the frontend can adopt.
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Environment validation, MongoDB connection, centralised errors, response envelope, request validation/sanitisation, logging, secure Express configuration, pagination utilities, and a database-aware health check.
  2. Mongoose models for User, Hotel, Guest, RoomType, Room, RefreshToken, and AuditLog with validation, relationships, timestamps, and indexes.
  3. Staff and guest authentication with bcrypt hashing, short-lived JWT access tokens, httpOnly refresh cookies, rotation with reuse detection, server-side logout, profile, password change, guest registration, and super-admin seeding.
  4. Reusable authentication, role, permission, hotel-scope, and guest-scope middleware.

### Backend Phase 2: Core Management APIs (Hotels, Users/Staff, Guests, Room Types & Rooms)
**Goal**: Super Admins, Hotel Admins, and authorised staff can manage hotels, staff accounts, guests, room types, and rooms through validated, role-enforced, hotel-scoped APIs with audit logging.
**Depends on**: Backend Phase 1
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Hotel Management (`/api/v1/hotels`): creation, paginated search/filtering, detail views, profile/contact/settings updates, activation/deactivation, and public active-hotel discovery.
  2. User & Staff Management (`/api/v1/users`): staff creation, paginated search/filtering, self-service profile, updates, role assignment with anti-escalation & token-version invalidation, hotel assignment, activation/deactivation, and critical-account protection.
  3. Guest Management (`/api/v1/guests`): staff registration, search/list with hotel scoping, detail/update with duplicate email/username/ID checks, guest portal self-service isolation, and graceful booking/payment/invoice history stubs pending Backend Phase 3.
  4. Room Type Management (`/api/v1/room-types`): hotel-scoped CRUD, capacity/amenities/pricing configuration, duplicate-name prevention per hotel, activation/deactivation with busy-room guards, and public active-room-type discovery.
  5. Room Management (`/api/v1/rooms`): hotel-scoped CRUD, room type validation within the same hotel, duplicate room-number prevention per hotel, room status transition matrix & occupancy conflict guards, separate housekeeping-status endpoint, and activation/deactivation.

### Backend Phase 3: Bookings, Check-Ins & Billing
**Goal**: Receptionists and guests can manage reservations, check guests in/out, and record payments and invoices.
**Depends on**: Backend Phase 2
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Reservations (`/api/v1/bookings` & date-aware `/api/v1/rooms/available`): creation, paginated search/filtering, date-range availability checks, overlap & double-booking prevention (MongoDB transactions with atomic distributed lock fallback), server-side pricing/tax calculation, room assignment/transfers, confirmation, policy-window cancellation, no-show, and guest history.
  2. Check-In & Check-Out (`/api/v1/check-ins`): confirmed-reservation check-in, walk-in check-in, guest ID verification, duplicate active check-in guards, check-out settlement & outstanding-balance validation, room occupancy/dirty-housekeeping sync, and check-in/check-out history.
  3. Invoices & Service Charges (`/api/v1/invoices` & `/api/v1/bookings/:id/charges`): immutable hotel/guest/booking snapshots, duplicate-invoice prevention, itemized service charges, manager-authorized discounts, issuing/voiding, paid/partiallyPaid/unpaid balance tracking, and printable invoice payloads.
  4. Payments & Refunds (`/api/v1/payments`): multi-payment settlement against invoices/bookings, idempotency/duplicate prevention, overpayment & negative-amount guards, atomic balance updates, manager-authorized partial/full refunds with immutable refund history, and audit logging.

### Backend Phase 4: Hotel Operations
**Goal**: Housekeeping, maintenance, hotel services catalogue, guest service requests with billing integration, and in-app notifications are available through the API.
**Depends on**: Backend Phase 3
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Housekeeping (`/api/v1/housekeeping`): task creation, staff assignment, paginated/filtered listing, personal worklist (`/my-tasks`), checklist & cleaning notes tracking, supervisor inspection/verification (`/verify`) gating room `clean` readiness, automatic `checkoutCleaning` task generation on guest check-out, room cleaning history, and staff assignment tracking.
  2. Maintenance (`/api/v1/maintenance`): room and facility ticket creation, priority/category classification, staff assignment, lifecycle transitions (`open`, `assigned`, `inProgress`, `onHold`, `completed`, `cancelled`), work notes & immutable `workHistory`, supervisor verification/cancellation, room-blocking availability enforcement without auto-cleaning dirty rooms, and room maintenance history.
  3. Hotel Services Catalogue (`/api/v1/services`): hotel-scoped service CRUD, activation/deactivation, category/pricing/availability management, and active-catalog browsing (`/public` and authenticated guest read).
  4. Guest Service Requests & Billing Integration (`/api/v1/service-requests`): guest self-service request submission & cancellation, backend-authoritative pricing, active-stay validation, staff acceptance/assignment/completion, manager-authorized complimentary/discounts, and idempotent invoice charge posting (`/post-to-invoice`) preserving existing payment history.
  5. Notifications (`/api/v1/notifications`): user/guest-scoped in-app notifications, pagination & filtering, unread counts, mark-one/mark-all read, and automatic triggers across bookings, cancellations, check-ins/check-outs, housekeeping, maintenance, service requests, and billing events.

### Backend Phase 5: Administration, Feedback, Settings, Audit Reads & Reporting
**Goal**: Role-specific dashboards, reporting APIs, hotel/system settings, guest feedback/reviews, immutable audit-log reads, and system administration oversight are available through the API.
**Depends on**: Backend Phase 4
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Dashboard Analytics (`/api/v1/dashboard` + `/super-admin`, `/hotel-admin`, `/manager`, `/receptionist`, `/housekeeping`, `/guest`): role-specific KPIs derived from real MongoDB records, sensible 30-day default date ranges with custom date filters, empty-database safety, strict housekeeping privacy isolation, and cross-hotel isolation.
  2. Reporting APIs (`/api/v1/reports` — `/occupancy`, `/revenue`, `/bookings`, `/payments`, `/rooms`, `/guests`, `/housekeeping`, `/maintenance`): MongoDB aggregation reports supporting date ranges, authorized hotel filtering, and pagination; excludes voided invoices, cancelled/no-show bookings, and failed payments while distinguishing revenue, gross/net payments, refunds, and invoiced vs unbilled outstanding balances.
  3. Hotel & System Settings (`/api/v1/settings`, `/hotel/:hotelId`, `/system`): Hotel Admin & Super Admin hotel settings management (profile/contact, check-in/out times, booking & cancellation policies, taxes/fees/service charges, currency & operational preferences) with partial update preservation and `Hotel` + `getHotelPolicyConfig` synchronization, plus Super Admin platform settings.
  4. Guest Feedback & Reviews (`/api/v1/feedback`): checked-out stay verification, one-review-per-booking enforcement, guest self-isolation, public sanitized hotel reviews (`/public/:hotelId`), rating summary (`/summary`), and Hotel Admin/Manager responses (`/respond`) & moderation (`/moderate`) without allowing unauthorized edits or deletion.
  5. Immutable Audit Log Read APIs (`/api/v1/audit-logs`, `/:id`): paginated, filterable (`hotelId`, `userId`/`actorId`, `action`, `module`, `entityId`, `actorRole`, `actorType`, `from`/`to`, `q`) read-only endpoints with Super Admin platform-wide access, Hotel Admin/Manager strict hotel scoping, secret redaction, and Mongoose/HTTP immutability.
  6. System Administration (`/api/v1/admin/summary`, `/api/v1/admin/health`): Super Admin platform overview and database/runtime health diagnostics without duplicating Phase 2 hotel/user CRUD.

### Backend Phase 6: Frontend Live API Integration
**Goal**: Wire the approved React portals and public site to the live Express API.
**Depends on**: Backend Phase 5
**Status**: Complete (2026-12-04)
**Delivered**:
  1. Centralized API Client & Services (`client/src/services/`): configured `VITE_API_BASE_URL` Axios client (`withCredentials: true`, in-memory `accessToken`, single-flight `/auth/refresh` queue with no-refresh loop guards, standardized error normalization & pagination unwrapping) plus 21 domain service modules (`authService`, `hotelService`, `roomTypeService`, `roomService`, `userService`, `guestService`, `bookingService`, `checkInService`, `invoiceService`, `paymentService`, `housekeepingService`, `maintenanceService`, `serviceCatalogService`, `serviceRequestService`, `notificationService`, `feedbackService`, `settingsService`, `auditLogService`, `dashboardService`, `reportService`, `adminService`).
  2. Real Authentication & Route Guards (`AuthContext.jsx`, `HotelContext.jsx`, `PrivateRoute.jsx`, `LoginPage.jsx`, `GuestRegistrationPage.jsx`, `App.jsx`): replaced `DemoDataContext` / demo accounts with real JWT access token + `hms_rt` cookie session restoration, staff/guest login, guest registration, password changes, profile editing, role routing, and hotel scope synchronization.
  3. All 6 Live Portals (`PortalPage.jsx`, `portalConfig.js`, `PortalOverview.jsx`, `PortalReportsAndSettings.jsx`, `PortalProfileAndForms.jsx`): wired Super Admin, Hotel Admin, Manager, Receptionist, Housekeeping, and Guest dashboards, CRUD tables, bookings/check-in/walk-in/check-out, invoices/charges/payments/discounts/refunds, housekeeping assignment/verification, maintenance room blocking, services/requests, feedback moderation/submission, notifications, settings, audit logs, and reports while preserving the Navy Executive layout.
  4. Public Luxury Editorial Website (`HomePage.jsx`, `HotelsPage.jsx`, `HotelDetailPage.jsx`, `RoomDetailPage.jsx`, `BookingPage.jsx`, `PublicNavbar.jsx`, `HotelCard.jsx`, `RoomCard.jsx`, `BookingSummary.jsx`): connected `/hotels/public`, `/hotels/public/:slug`, `/room-types/public`, `/bookings/availability`, `/feedback/public/:hotelId`, and authenticated guest booking (`POST /bookings`) with server-calculated totals.

### Backend Phase 7: QA & Production Readiness
**Goal**: Verify remaining Manager/Receptionist browser journeys, multi-document MongoDB transactions, configurable hotel Pricing & Tax Policy system, and MongoDB Atlas production readiness.
**Depends on**: Backend Phase 6
**Status**: In Progress / Blocked (2026-12-06 — see `.planning/PHASE7-VERIFICATION.md`; automated local checks passed, pending MongoDB Atlas verification and manual UI walkthrough)
**Completed**:
  1. Local replica-set transaction verification: `server/tests/phase7.pricing.verify.js` (8/8), `server/tests/phase7.verify.js` (7/7), `server/tests/phase5.verify.js` (7/7), and `server/tests/phase4.verify.js` (7/7) passed against isolated MongoDB `8.0.28` replica set `rs0` (`127.0.0.1:27117`) using live `session.withTransaction(...)`.
  2. Manager & Receptionist browser QA (pre-pricing refactor): Fixed Manager `Invoices`/`Payments` navigation (`portalConfig.js`) and `Revenue` inline invoice action forms (`PortalPage.jsx`), and passed 13/13 headless Edge CDP checks covering refunds, discounts, invoice voiding, service charges, booking cancellation, no-show, and audit logs.
  3. Implemented configurable Hotel Pricing & Tax Policy system (`pricing.service.js`, system/hotel `settings`, `PricingPolicyEditor`, `PricingBreakdownModal`, immutable booking/invoice snapshots, audited Manager+ repricing, snapshot-evaluated cancellation fees/invoices without auto-refunds, walk-in guest counts, and service charge eligibility/taxability flags).
**Remaining Blockers**:
  1. Supply a real MongoDB Atlas `MONGODB_URI` in `server/.env`, verify `/api/v1/health`, and verify `server/tests/phase7.pricing.verify.js` and `server/tests/phase7.verify.js` against an isolated Atlas test database.
  2. Complete manual end-to-end UI acceptance walkthrough across the public booking summary, guest booking details, portal Pricing & Tax Policy editor, booking/invoice breakdown modal, walk-in check-in, manual charges, and cancellation flows.
