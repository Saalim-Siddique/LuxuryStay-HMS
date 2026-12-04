# Technology Stack

**Analysis Date:** 2026-12-04

## Languages

**Primary:**
- JavaScript (ES modules and JSX) - React frontend in `client/src/`
- JavaScript (CommonJS) - Express backend in `server/src/`

**Secondary:**
- CSS - Frontend styling in `client/src/styles/`
- HTML - Vite document shell in `client/index.html`

## Runtime

**Environment:**
- Node.js; backend declares `>=18.0.0` in `server/package.json`
- Browser SPA built and served by Vite

**Package Manager:**
- npm
- Lockfiles: present (`client/package-lock.json`, `server/package-lock.json`)

## Frameworks

**Core:**
- React `^19.3.1` - Frontend UI (`client/package.json`)
- Vite `^8.3.6` and `@vitejs/plugin-react` `^6.1.2` - Frontend dev server and build (`client/package.json`, `client/vite.config.js`)
- Express `^5.3.0` - Backend HTTP API (`server/package.json`, `server/src/app.js`)
- Mongoose `^9.13.1` - MongoDB ODM (`server/package.json`, `server/src/config/db.js`)

**UI and routing:**
- Bootstrap `^5.3.9`, React Router DOM `^7.18.7`, React Icons `^5.7.0`, and React Hot Toast `^2.6.1` - Frontend dependencies (`client/package.json`)
- Recharts `^3.11.1` - Installed chart library (`client/package.json`)

**Testing:**
- Not detected in the package scripts or dependencies (`client/package.json`, `server/package.json`)

**Build/Dev:**
- Oxlint `^1.90.0` - Client lint script (`client/package.json`)
- ESLint command and Nodemon `^3.1.9` - Server lint and development scripts (`server/package.json`)

## Key Dependencies

**Critical:**
- Axios `^1.21.1` - Browser HTTP client and token refresh interceptors (`client/src/services/api.js`)
- `jsonwebtoken` `^9.0.3` and `bcryptjs` `^3.0.3` - JWT and password-authentication support (`server/package.json`)
- `mongoose` `^9.13.1` - MongoDB connection and ODM (`server/src/config/db.js`)

**Infrastructure:**
- `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, and `morgan` - HTTP security, CORS, cookies, throttling, and request logging (`server/src/app.js`)
- `dotenv` `^18.0.10` - Backend environment loading (`server/src/config/env.js`)
- `express-validator` `^7.3.2` - Request validation support (`server/package.json`)

## Configuration

**Environment:**
- Backend loads environment configuration through `dotenv` in `server/src/config/env.js`; required keys are `MONGODB_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.
- Frontend API base URL is configurable through `VITE_API_BASE_URL` in `client/src/services/api.js`.
- Environment template files exist at `.env.example`, `client/.env.example`, and `server/.env.example`; their contents were not inspected.

**Build:**
- Vite settings, React plugin, development proxy, output directory, and sourcemap setting are in `client/vite.config.js`.
- Separate npm scripts and dependency manifests are in `client/package.json` and `server/package.json`.

## Platform Requirements

**Development:**
- Node.js and npm; run client and server from their respective package directories (`README.md`).
- MongoDB connection required at backend startup (`server/src/server.js`, `server/src/config/db.js`).

**Production:**
- Deployment target is not specified in repository configuration.

---

*Stack analysis: 2026-12-04*
