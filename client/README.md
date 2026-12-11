# LuxuryStay HMS — Frontend (`client/`)

React **19** + Vite **8** single-page application serving the LuxuryStay public hotel storefront, booking flow, authentication pages, and role-scoped operational portals.

## Prerequisites & Configuration

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (optional if using the Vite `/api` proxy in development):
   ```powershell
   Copy-Item .env.example .env
   ```
   Defaults:
   - `VITE_API_BASE_URL=http://localhost:5000/api/v1`
   - `VITE_APP_NAME=LuxuryStay HMS`

3. Ensure the backend API (`../server`) is running on port `5000`.

## Available Scripts

- `npm run dev` — Starts Vite dev server at `http://localhost:5173` (proxies `/api` to `http://localhost:5000`)
- `npm run lint` — Runs `oxlint` across `src/`
- `npm run build` — Outputs optimized production bundle to `dist/`
- `npm run preview` — Serves `dist/` locally

## Routes & Architecture

- **Public Storefront**: `/`, `/hotels`, `/hotels/:hotelSlug`, `/hotels/:hotelSlug/rooms/:roomSlug`, `/booking`
- **Authentication**: `/login`, `/register`, `/unauthorized`
- **Role-Protected Portals** (lazy-loaded via `PortalPage.jsx` and configured in `src/pages/portals/portalConfig.js`):
  - `/guest/*` (`guest`)
  - `/staff/*` (`staff`, with permission-group views for Front Desk, Housekeeping, and Operations; legacy `/reception/*`, `/housekeeping/*`, `/manager/*` paths redirect cleanly to `/staff`)
  - `/hotel-admin/*` (`hotelAdmin`)
  - `/super-admin/*` (`superAdmin`)
- **Development-only Design System Showcase**: `/design-system` (mounted only when `import.meta.env.DEV` is true)

See [`../DEMO-CREDENTIALS.md`](../DEMO-CREDENTIALS.md) for seeded demo login credentials when testing locally.
