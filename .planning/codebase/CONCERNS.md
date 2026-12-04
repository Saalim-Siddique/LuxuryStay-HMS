# Codebase Concerns

**Analysis Date:** 2026-12-04

## Tech Debt

**Frontend is still a prototype at the data boundary:**
- Issue: The public collection and pricing logic is implemented against static fixtures, while the HTTP domain services are not wired into the public pages.
- Files: `client/src/data/public/index.js`, `client/src/pages/public/HotelsPage.jsx`, `client/src/pages/public/BookingPage.jsx`, `client/src/services/bookingService.js`
- Impact: Data shown as availability, prices, offers, and hotel details can diverge from persisted inventory and server-side business rules.
- Fix approach: Treat server responses as authoritative; move availability, offer validation, and final price calculation to API-backed flows before using the reservation UI operationally.

**Reservation confirmation is client-only:**
- Issue: `BookingPage` validates locally, waits 450 ms, generates a random reference, and renders a prototype folio without creating a booking.
- Files: `client/src/pages/public/BookingPage.jsx`
- Impact: Confirmation does not reserve inventory or persist guest details; refresh loses the reservation.
- Fix approach: Submit a validated payload through the booking API, render the server-issued booking reference, and handle pending, duplicate-submit, and API error states.

## Known Bugs

**Authentication entry point is not implemented:**
- Symptoms: The routed login page explicitly displays “Login coming in Phase 1”; protected portal routes therefore have no usable sign-in UI.
- Files: `client/src/pages/auth/LoginPage.jsx`, `client/src/routes/index.jsx`
- Trigger: Navigate to `/login` or attempt any protected portal flow.
- Workaround: None in the application; the demo-account data is not connected to authentication.

## Security Considerations

**Do not treat client-side reservation calculations as enforcement:**
- Risk: Availability and pricing are computed from browser-bundled fixtures and can be altered or stale.
- Files: `client/src/data/public/index.js`, `client/src/pages/public/BookingPage.jsx`
- Current mitigation: The UI labels the flow a prototype and states that no payment is processed.
- Recommendations: Recalculate availability, discounts, taxes, and totals on the server at booking time; keep the frontend display advisory.

**Production source maps are enabled:**
- Risk: The production build emits a roughly 2.4 MB JavaScript source map, which can expose bundled source when deployed alongside public assets.
- Files: `client/vite.config.js`
- Current mitigation: No production-specific source-map handling is configured.
- Recommendations: Disable public source maps for production or upload them privately to an observability service and exclude them from public hosting.

## Performance Bottlenecks

**Single frontend bundle exceeds Vite’s size warning threshold:**
- Problem: The production build emits a 511.69 kB minified JavaScript chunk and reports a chunk-size warning.
- Files: `client/src/routes/index.jsx`, `client/vite.config.js`
- Cause: Routes and feature pages are statically imported into one entry bundle.
- Improvement path: Lazy-load route-level pages with `import()`/`React.lazy`, then review chunk composition after the portal pages are added.

## Fragile Areas

**API integrations are ahead of the server route wiring:**
- Files: `client/src/services/api.js`, `client/src/services/authService.js`, `client/src/services/bookingService.js`, `server/src/routes/index.js`
- Why fragile: The client expects auth and booking endpoints, but module mounts in `server/src/routes/index.js` are commented out; only the health route is active. Calls will fail until server routes are mounted and contracts match.
- Safe modification: Implement and mount one endpoint at a time, verify request/response shapes against its client service, and cover loading/error/empty states before switching UI away from fixtures.
- Test coverage: No frontend test files or test script are present in `client/package.json`.

## Scaling Limits

**Browser-side catalog queries scale with all bundled fixture data:**
- Current capacity: The current showcase evaluates local hotel and room arrays in `client/src/data/public/index.js`.
- Limit: Larger live catalogs increase shipped data and client-side filtering work; pagination currently slices only after filtering the full in-memory collection.
- Scaling path: Use server-side search, filtering, sorting, and pagination before replacing fixture data with production-sized collections.

## Dependencies at Risk

Not detected.

## Missing Critical Features

**Public booking-to-backend path:**
- Problem: The public booking submission does not call `bookingService`, and backend route mounting is disabled.
- Files: `client/src/pages/public/BookingPage.jsx`, `client/src/services/bookingService.js`, `server/src/routes/index.js`
- Blocks: Persisted reservations, inventory holds, and reliable confirmation.

**Operational portal implementation:**
- Problem: Role routes render “Coming in Phase” placeholders rather than portal pages.
- Files: `client/src/routes/index.jsx`
- Blocks: Staff workflows beyond the public showcase and access to operational features.

## Test Coverage Gaps

**Frontend behavior is untested:**
- What's not tested: No frontend `*.test.*`/`*.spec.*` files or test runner script were found; reservation validation/pricing, route guards, auth restoration, and URL-synchronized filters have no automated checks.
- Files: `client/src/pages/public/BookingPage.jsx`, `client/src/data/public/index.js`, `client/src/context/AuthContext.jsx`, `client/src/routes/`
- Risk: Regressions in booking totals, availability behavior, or protected navigation can pass lint/build unnoticed.
- Priority: High before connecting the public flow to live booking APIs.

---

*Concerns audit: 2026-12-04*
