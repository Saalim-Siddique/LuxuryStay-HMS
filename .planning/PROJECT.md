# LuxuryStay Hospitality HMS

## What This Is

LuxuryStay HMS is a multi-property hotel management platform for guests and hotel-chain staff. Its existing Luxury Editorial public booking experience is built on React and mock showcase data; the current work completes the role-based operational portals as a cohesive, responsive frontend using realistic mock data and simulated interactions.

## Core Value

Guests and hotel staff can complete their essential hotel journeys in one coherent, premium experience without relying on a live backend.

## Business Context

- **Customer**: Luxury hotel operators and their guests.
- **Revenue model**: Hotel room bookings and hospitality services; pricing details are outside this frontend scope.
- **Success metric**: Each of the six role-based portals supports its defined primary workflows, while existing public discovery and booking remain intact.

## Requirements

### Validated

- ✓ Visitors can discover properties through the Luxury Editorial homepage and hotel directory — existing.
- ✓ Visitors can view hotel and room details and use the public reservation flow — existing.
- ✓ The client has a reusable component library, shared design tokens, React Router structure, and initial auth/hotel contexts — existing.

### Active

- [ ] Complete frontend-only demo authentication, role-specific route protection, and role-based navigation for six staff/guest roles.
- [ ] Build working Super Admin and Hotel Admin portals for platform and branch operations.
- [ ] Build working Manager and Receptionist portals for analytics, reservations, check-in/out, billing, and payments.
- [ ] Build working Housekeeping and Guest portals for assigned tasks and guest self-service.
- [ ] Keep mock records coherent across workflows, with shared state, form validation, search/filtering, status changes, and useful feedback.
- [ ] Preserve the existing public website and Luxury Editorial design while making every portal responsive and accessible.

### Out of Scope

- Backend or database changes — this task is frontend-only.
- Real API integration, production authentication, JWT handling, or real payment processing — use clearly identified demo data and simulated interactions.
- Rebuilding or redesigning the public site — preserve its existing pages, visual identity, and working behavior.

## Context

- This is a brownfield repository with existing architecture and product documentation under `docs/`; the implementation must continue from that foundation.
- The client uses React 19, Vite, JavaScript, Bootstrap 5, React Router, Axios, React Icons, Recharts, and React Hot Toast.
- The Navy Executive admin design system uses deep navy `#101B2D`, ivory `#F8F6F0`, white cards, restrained gold `#C8A45D`, and Inter.
- The public site uses the Luxury Editorial identity, Playfair Display headings, Inter interface typography, and existing hotel photography.
- Mock domain seed files are already present in the working tree for authentication, hotels, users, guests, rooms, bookings, payments, housekeeping, maintenance, services, feedback, notifications, and reports. Preserve and integrate them rather than recreating them.
- Existing backend scaffolding and its documentation remain untouched by this frontend scope.

## Constraints

- **Scope**: Modify the frontend only — the master task explicitly excludes backend work.
- **Architecture**: Continue using the existing React/Vite/JavaScript and React Router setup; no TypeScript migration or framework rewrite.
- **Data**: Use realistic mock data and frontend state only; do not introduce live API dependencies.
- **Preservation**: Avoid duplicating or refactoring the completed public website and shared design system.
- **Quality**: Keep pages responsive and accessible, reuse existing primitives, and avoid inert controls or unnecessary dependencies.
- **Validation**: Run targeted static checks/builds; do not run a large automated test suite.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Continue the existing React/Vite application | The project already has a working public experience and reusable foundations | — Pending |
| Complete the admin and self-service experiences with mock data only | Keeps the task frontend-only while allowing end-to-end demo workflows | — Pending |
| Preserve the public Luxury Editorial site and Navy Executive admin identity | Both are explicit completed work and part of the existing product design | — Pending |
| Track GSD planning artifacts in the repository | The task began because the repository had no tracked `.planning/` workflow | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition**:
1. Move verified requirements to Validated and update traceability.
2. Record changed scope and decisions.
3. Keep the product description and core value aligned with the implementation.

**After each milestone**:
1. Review the project context and active scope.
2. Confirm exclusions remain intentional.
3. Update context with the delivered product state.

---
*Last updated: 2026-12-04 after project initialization*
