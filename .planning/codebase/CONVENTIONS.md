# Coding Conventions

**Analysis Date:** 2026-12-04

## Naming Patterns

**Files:**
- Use `PascalCase.jsx` for React components and pages, e.g. `client/src/components/common/Button.jsx` and `client/src/pages/public/BookingPage.jsx`.
- Use `use` + camelCase for hooks (`client/src/hooks/usePagination.js`), camelCase + `Service` for client service modules (`client/src/services/bookingService.js`), and `<domain>.<purpose>.js` for server modules (`server/src/modules/bookings/bookings.service.js`).
- Client utilities use camelCase `.js` names; backend middleware uses camelCase names with `.middleware.js` where applicable, e.g. `server/src/middleware/auth.middleware.js`.

**Functions:**
- Use camelCase for functions and handlers; use PascalCase for React component functions (`Button` in `client/src/components/common/Button.jsx`).
- Prefix custom React hooks with `use`, as in `useAuth` in `client/src/context/AuthContext.jsx`.

**Variables:**
- Use camelCase for local variables and state setters (`isRefreshing`, `setAccessToken` in `client/src/services/api.js`).
- Use uppercase snake case for environment variables; module-level configuration may use uppercase names such as `BASE_URL` in `client/src/services/api.js`.

**Types:**
- JavaScript is used in both applications; TypeScript types/interfaces are not present in the inspected source.
- Use PascalCase for class names, e.g. `AppError` in `server/src/utils/AppError.js`.

## Code Style

**Formatting:**
- No repository Prettier/formatter configuration was detected.
- Follow the observed style: two-space indentation, semicolons, and single-quoted JavaScript strings (examples: `client/src/main.jsx`, `server/src/app.js`).
- Client React modules use JSX in `.jsx` files; server modules use `.js`.

**Linting:**
- Client linting uses Oxlint via `client/package.json`; `client/.oxlintrc.json` enables the `react` and `oxc` plugins and makes `react/rules-of-hooks` an error.
- The client config also warns on `react/only-export-components`, allowing constant exports.
- `server/package.json` defines `eslint src/**/*.js`, but no ESLint configuration or local ESLint executable was detected. Do not assume backend lint is available without setting it up.

## Import Organization

**Order:**
1. External packages (for example `react`, `axios`, and Express middleware).
2. Relative application modules.
3. Stylesheets/assets in frontend entry modules.

This order is visible in `client/src/main.jsx`, `client/src/context/AuthContext.jsx`, and `server/src/app.js`; follow it for consistency.

**Path Aliases:**
- No import path aliases were detected. Use relative imports, as in `client/src/services/api.js` and `server/src/app.js`.

## Error Handling

**Patterns:**
- In the client, propagate failed requests as rejected promises and handle session-specific cleanup at the context/interceptor boundary; see `client/src/services/api.js` and `client/src/context/AuthContext.jsx`.
- On the server, throw `AppError` from service logic and let `server/src/middleware/errorHandler.js` produce the HTTP error response; `server/src/utils/AppError.js` defines the error shape.
- Preserve the shared `server/src/utils/apiResponse.js` response helper when implementing API handlers (the domain handler files are largely stubs).

## Logging

**Framework:** Morgan for HTTP request logs in `server/src/app.js`; `server/src/utils/logger.js` is the application logger module.

**Patterns:**
- Configure request logging centrally in `server/src/app.js`; avoid adding ad hoc request logging in route handlers.

## Comments

**When to Comment:**
- Add comments for non-obvious security/session behavior and decisions; `client/src/services/api.js` and `server/src/app.js` document token refresh and CORS behavior.
- Section dividers are used to separate major setup stages in `server/src/app.js`.

**JSDoc/TSDoc:**
- JSDoc-style block comments document selected components/utilities, e.g. `Button` in `client/src/components/common/Button.jsx` and `AppError` in `server/src/utils/AppError.js`.
- No uniform requirement for documenting every function was detected.

## Function Design

**Size:** No enforced size rule or formatter rule was detected. Keep route/controller work focused and move business logic into `*.service.js`, following the repository guidance in `README.md`.

**Parameters:** Use ordinary named parameters for functions and destructured props for React components, as in `client/src/components/common/Button.jsx`.

**Return Values:** Return JSX from components and promises/results from async client services. Server service errors should use `AppError`; API responses should use the shared response utility in `server/src/utils/apiResponse.js`.

## Module Design

**Exports:** Client UI components commonly use a default export; shared hooks/context utilities also use named exports (`client/src/context/AuthContext.jsx`). Server modules use CommonJS `require`/`module.exports` (`server/src/app.js`, `server/src/utils/AppError.js`).

**Barrel Files:** Use existing barrels where present, such as `client/src/components/index.js` and `client/src/components/public/index.js`; no repository-wide barrel requirement was detected.

---

*Convention analysis: 2026-12-04*
