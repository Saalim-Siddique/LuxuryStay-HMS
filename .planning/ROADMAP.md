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
