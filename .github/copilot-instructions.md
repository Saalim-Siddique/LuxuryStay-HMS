# LuxuryStay HMS Project Instructions

- Read `.planning/PROJECT.md`, `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`, and relevant `.planning/codebase/` notes before substantial work.
- This is a brownfield React/Vite JavaScript application. Preserve existing functionality and conventions; do not rebuild or redesign the completed public Luxury Editorial website.
- For the active frontend scope, work only under `client/`. Do not modify the Express backend, add real API integration, or implement production authentication or payment processing.
- Use the existing Navy Executive design tokens and reusable components for staff portals, and integrate the existing mock data instead of creating duplicate datasets.
- Keep role access and guest data scoping explicit, and make mock actions update related records consistently.
- Validate frontend changes with `npm run lint` and `npm run build` from `client/`. Avoid large test suites unless specifically requested.
