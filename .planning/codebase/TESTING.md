# Testing Patterns

**Analysis Date:** 2026-12-04

## Test Framework

**Runner:**
- Not detected. No test/spec files, test-runner configuration, or test dependencies were found under `client/` or `server/`.
- Config: Not applicable.

**Assertion Library:**
- Not detected.

**Run Commands:**
```bash
# Client static checks (run from client/)
npm run lint           # oxlint
npm run build          # vite build

# Server (run from server/)
npm run lint           # eslint src/**/*.js (tool/config not present in this checkout)
npm run dev            # nodemon src/server.js; manual runtime check, not a test suite
```

## Test File Organization

**Location:**
- No test files or established test directory pattern were detected in `client/src/` or `server/src/`.
- Place future tests alongside the related client/server domain or in a clearly named test directory, and add an explicit package script and runner configuration before relying on them.

**Naming:**
- No test naming convention is established; no `*.test.*` or `*.spec.*` files were found.

**Structure:**
```
client/src/        # application source; no tests detected
server/src/        # application source; no tests detected
```

## Test Structure

**Suite Organization:**
- Not applicable; no executable test suites or fixtures were detected.

**Patterns:**
- Setup, teardown, and assertion patterns are not established.
- The server has domain module files such as `server/src/modules/bookings/bookings.service.js`, but matching controller/validator files may still be stubs rather than tested implementations.

## Mocking

**Framework:** Not detected.

**Patterns:**
- No mock or spy usage was found.

**What to Mock:**
- Not established.

**What NOT to Mock:**
- Not established.

## Fixtures and Factories

**Test Data:**
- No test fixture or factory pattern was detected. `client/src/data/` contains application/demo seed data, not an identified test fixture collection.

**Location:**
- Not applicable for tests; existing client demo data is under `client/src/data/`.

## Coverage

**Requirements:** None detected or enforced.

**View Coverage:**
```bash
# No coverage command is configured in either package.json.
```

## Test Types

**Unit Tests:**
- Not detected.

**Integration Tests:**
- Not detected.

**E2E Tests:**
- Not detected; no browser test framework or configuration was found.

## Common Patterns

**Async Testing:**
- Not established. There are no test examples for asynchronous flows such as `client/src/services/api.js` token refresh or server request handlers.

**Error Testing:**
- Not established. The application defines server error handling in `server/src/utils/AppError.js` and `server/src/middleware/errorHandler.js`, but no tests cover these paths.

## Available Validation

- Run `npm run lint` and `npm run build` in `client/`; the root `README.md` lists both as frontend checks.
- Client linting is Oxlint (`client/.oxlintrc.json`). Backend's `npm run lint` references ESLint in `server/package.json`, but no local ESLint executable or ESLint config was detected.
- The root `README.md` documents starting the server with `npm run dev` from `server/` and manually checking `GET /api/v1/health`. This is a manual smoke check, not automated test coverage.
- No server build, test, or coverage script is configured in `server/package.json`.

---

*Testing analysis: 2026-12-04*
