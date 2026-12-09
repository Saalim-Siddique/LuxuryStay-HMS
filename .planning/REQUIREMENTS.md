# Requirements: LuxuryStay Hospitality HMS

**Defined:** 2026-12-04
**Core Value:** Guests and hotel staff can complete their essential hotel journeys in one coherent, premium experience without relying on a live backend.

## v1 Requirements

### Demo Authentication and Shared Shell

- [ ] **AUTH-01**: A visitor can enter a clearly identified demo account for each of the six roles without using real credentials.
- [ ] **AUTH-02**: A signed-in demo user is redirected to their role's dashboard, cannot open another role's protected routes, and can log out.
- [ ] **AUTH-03**: A developer can switch demo roles without changing backend services or calling a live API.
- [ ] **SHELL-01**: Each portal has role-appropriate navigation, page headers, breadcrumbs, profile controls, and responsive layouts using shared components.
- [ ] **SHELL-02**: Shared search, filters, pagination, status badges, dialogs, loading/empty/error states, and toast feedback behave consistently.

### Super Admin

- [ ] **SUPER-01**: Super Admin can review chain-wide hotels, rooms, bookings, users, and revenue in an overview dashboard.
- [ ] **SUPER-02**: Super Admin can search, inspect, create, edit, activate, and deactivate hotel branches using mock data.
- [ ] **SUPER-03**: Super Admin can manage hotel administrators and global users through validated mock-data forms.
- [ ] **SUPER-04**: Super Admin can filter consolidated reports by hotel and date, review revenue analytics, settings, notifications, and audit activity.

### Hotel Admin

- [ ] **HOTEL-01**: Hotel Admin can review branch operations, occupancy, bookings, and revenue for the active hotel.
- [ ] **HOTEL-02**: Hotel Admin can create, edit, deactivate, and assign staff with role-appropriate permissions.
- [ ] **HOTEL-03**: Hotel Admin can manage guests, room types, room pricing, and room status.
- [ ] **HOTEL-04**: Hotel Admin can manage bookings, services, housekeeping, maintenance, feedback, settings, reports, and notifications for the active branch.

### Manager

- [ ] **MGR-01**: Manager can review occupancy, revenue, booking, room-status, and guest-satisfaction summaries.
- [ ] **MGR-02**: Manager can filter analytics and reports by date range and view staff, housekeeping, maintenance, and feedback performance.

### Receptionist

- [ ] **REC-01**: Receptionist can search guests, view guest profiles, register guests, and create or update reservations.
- [ ] **REC-02**: Receptionist can check availability for selected dates and allocate only available rooms.
- [ ] **REC-03**: Receptionist can check guests in and out, updating booking, room, and housekeeping mock state consistently.
- [ ] **REC-04**: Receptionist can review bills, add service charges, record payments, view payment records, and print an invoice.
- [ ] **REC-05**: Receptionist can inspect reservation details and cancel eligible mock reservations with confirmation.

### Housekeeping

- [ ] **HOUSE-01**: Housekeeping staff can view their assigned rooms and tasks and filter them by status and priority.
- [ ] **HOUSE-02**: Housekeeping staff can update cleaning task status, complete tasks, and report maintenance issues with visible confirmation.
- [ ] **HOUSE-03**: Housekeeping staff can review task history and cannot access guest or financial portal data.

### Guest Portal

- [ ] **GUEST-01**: A guest can view only their own profile, upcoming reservations, booking history, and booking details.
- [ ] **GUEST-02**: A guest can edit their profile and manage eligible cancellation requests.
- [ ] **GUEST-03**: A guest can view invoices and payment history, submit service requests and feedback, and interact with notifications.
- [ ] **GUEST-04**: A guest can browse hotels, rooms, and room details without duplicating or breaking the existing public site.

### Mock Data, Integration, and Quality

- [ ] **DATA-01**: Mock data remains separate from page components and shared updates persist coherently across related records during the demo session.
- [ ] **DATA-02**: Booking, room allocation, check-in/out, payments, housekeeping, maintenance, service request, feedback, and notification actions provide real state changes rather than inert controls.
- [ ] **DATA-03**: Guest-facing portal data is scoped to the active mock guest; staff views respect role and active-branch scope.
- [ ] **UX-01**: Forms validate required and invalid input, dialogs confirm destructive actions, and success/error results are announced accessibly.
- [ ] **UX-02**: All new portals work at desktop, tablet, and mobile widths and retain readable contrast, keyboard access, and semantic structure.
- [ ] **PUBLIC-01**: Existing homepage, hotel directory, hotel and room details, and public booking behavior remain available and visually consistent.

## v2 Requirements

### Production Integration

- **PROD-01**: Replace demo authentication with production authentication and server-enforced authorization. _(Implemented across `client/src/services/api.js`, `AuthContext.jsx`, `LoginPage.jsx`, `GuestRegistrationPage.jsx`, and `PrivateRoute.jsx` using in-memory JWT access tokens and httpOnly refresh cookies.)_
- **PROD-02**: Replace frontend mock data with the existing backend API and persistent database workflows. _(Implemented across all 6 portals and public pages in Phase 6 via 21 domain API service modules under `client/src/services/`, server-authoritative pricing/totals, RBAC, and hotel/guest isolation.)_
- **PROD-03**: Integrate production payment processing, invoicing, notification delivery, and audit persistence. _(Frontend wired to backend `/invoices`, `/payments`, `/notifications`, `/audit-logs`; live third-party payment gateway & email delivery remain out of scope.)_

## Out of Scope

| Feature | Reason |
|---------|--------|
| Backend routes, models, or database changes | Excluded from the frontend milestone; now handled by the backend track (Backend Phase 1 onward). |
| Real API integration | The interfaces must run on mock data and simulated interactions. |
| Production-grade authentication or real credentials | Demo auth is explicitly frontend-only and must not be presented as secure. |
| Real payment processing | Payments are simulated; no provider integration is requested. |
| Public website redesign | The public experience is already implemented and must be preserved. |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 1 | Pending |
| AUTH-02 | Phase 1 | Pending |
| AUTH-03 | Phase 1 | Pending |
| SHELL-01 | Phase 1 | Pending |
| SHELL-02 | Phase 1 | Pending |
| SUPER-01 | Phase 2 | Pending |
| SUPER-02 | Phase 2 | Pending |
| SUPER-03 | Phase 2 | Pending |
| SUPER-04 | Phase 2 | Pending |
| HOTEL-01 | Phase 2 | Pending |
| HOTEL-02 | Phase 2 | Pending |
| HOTEL-03 | Phase 2 | Pending |
| HOTEL-04 | Phase 2 | Pending |
| GUEST-01 | Phase 3 | Pending |
| GUEST-02 | Phase 3 | Pending |
| GUEST-03 | Phase 3 | Pending |
| GUEST-04 | Phase 3 | Pending |
| PUBLIC-01 | Phase 3 | Pending |
| REC-01 | Phase 4 | Pending |
| REC-02 | Phase 4 | Pending |
| REC-03 | Phase 4 | Pending |
| REC-04 | Phase 4 | Pending |
| REC-05 | Phase 4 | Pending |
| HOUSE-01 | Phase 5 | Pending |
| HOUSE-02 | Phase 5 | Pending |
| HOUSE-03 | Phase 5 | Pending |
| MGR-01 | Phase 6 | Pending |
| MGR-02 | Phase 6 | Pending |
| DATA-01 | Phase 6 | Pending |
| DATA-02 | Phase 6 | Pending |
| DATA-03 | Phase 6 | Pending |
| UX-01 | Phase 6 | Pending |
| UX-02 | Phase 6 | Pending |

**Coverage:**
- v1 requirements: 33 total
- Mapped to phases: 33
- Unmapped: 0

---
*Requirements defined: 2026-12-04*
*Last updated: 2026-12-04 after initial definition*
