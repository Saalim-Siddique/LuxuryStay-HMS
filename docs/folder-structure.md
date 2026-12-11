# Folder Structure — LuxuryStay Hospitality HMS

> **Updated:** 2026-12-11 (post-Phase 7 & production cleanup)

---

## 1. Root Workspace

```text
LuxuryStay-HMS/
├── client/                     ← React 19 + Vite 8 frontend SPA
├── server/                     ← Express 5 + Mongoose 9 REST API
├── docs/                       ← Architecture, API, schema & role documentation
├── .planning/                  ← Current project status & verification records
├── DEMO-CREDENTIALS.md         ← Seeded Pakistan demo property & account reference
├── README.md                   ← Root project overview & setup guide
└── .gitignore
```

---

## 2. Client Application (`client/`)

```text
client/
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js              ← Dev proxy (/api -> http://localhost:5000)
├── .oxlintrc.json
├── .env.example
├── public/
│   ├── favicon.svg
│   └── images/public/          ← Editorial showcase, room, hotel & amenity imagery
└── src/
    ├── main.jsx
    ├── App.jsx                 ← BrandProvider > AuthProvider > HotelProvider > AppRouter > Toaster
    │
    ├── styles/
    │   ├── variables.css       ← Design tokens (colours, typography, spacing, radii)
    │   ├── global.css          ← Global resets, utilities & stat-card styles
    │   ├── components.css      ← Shared buttons, inputs, tables, badges & modals
    │   ├── public.css          ← Luxury Editorial public storefront styles
    │   └── portals.css         ← Navy Executive operational portal styles
    │
    ├── context/
    │   ├── AuthContext.jsx     ← In-memory access token, cookie refresh & RBAC helpers
    │   ├── BrandContext.jsx    ← CMS brand identity & global storefront config
    │   └── HotelContext.jsx    ← Active property scope switcher for global/staff views
    │
    ├── data/public/            ← Static non-secret fallback catalog helpers (amenities, experiences, editorial copy)
    │   ├── amenities.js
    │   ├── experiences.js
    │   └── siteContent.js
    │
    ├── services/               ← Axios client + domain API modules
    │   ├── api.js              ← Axios instance, token-refresh queue & shared fetchAllPages helper
    │   ├── index.js
    │   ├── adminService.js
    │   ├── auditLogService.js
    │   ├── authService.js
    │   ├── bookingService.js
    │   ├── checkInService.js
    │   ├── dashboardService.js
    │   ├── feedbackService.js
    │   ├── guestService.js
    │   ├── hotelService.js
    │   ├── housekeepingService.js
    │   ├── invoiceService.js
    │   ├── maintenanceService.js
    │   ├── notificationService.js
    │   ├── paymentService.js
    │   ├── reportService.js
    │   ├── roomService.js
    │   ├── roomTypeService.js
    │   ├── serviceCatalogService.js
    │   ├── serviceRequestService.js
    │   ├── settingsService.js
    │   └── userService.js
    │
    ├── utils/
    │   ├── constants.js        ← Roles, permission groups, status enums & route maps
    │   ├── formatters.js       ← Currency, date & label formatters
    │   ├── pricingPolicy.js    ← Client-side tax/fee quote & policy breakdown helpers
    │   └── publicHelpers.js    ← Public catalog normalization & stay-date helpers
    │
    ├── components/
    │   ├── index.js
    │   ├── cards/StatCard.jsx
    │   ├── common/             ← Badge, Breadcrumb, Button, Card, ConfirmDialog, Dropdown, EmptyState, ErrorState, LoadingSpinner, ManagedImage, Modal, PageHeader, Pagination
    │   ├── forms/              ← FieldShell, ImageUploadField, Input, SearchInput, Select, Textarea
    │   ├── tables/Table.jsx
    │   └── public/             ← AmenityList, BookingSummary, DateRangeSelector, HeroSection, HotelCard, HotelGallery, HotelSearchForm, PriceDisplay, PublicFooter, PublicLayout, PublicNavbar, RoomCard, SectionHeading, SeoHead, index.js
    │
    ├── routes/
    │   ├── index.jsx           ← AppRouter (lazy-loaded portals & dev design-system route)
    │   ├── PrivateRoute.jsx
    │   └── RoleRoute.jsx
    │
    └── pages/
        ├── auth/
        │   ├── LoginPage.jsx
        │   └── GuestRegistrationPage.jsx
        ├── common/
        │   ├── NotFoundPage.jsx
        │   └── UnauthorizedPage.jsx
        ├── dev/
        │   └── DesignSystemPreviewPage.jsx
        ├── public/
        │   ├── HomePage.jsx
        │   ├── HotelsPage.jsx
        │   ├── HotelDetailPage.jsx
        │   ├── RoomDetailPage.jsx
        │   └── BookingPage.jsx
        └── portals/
            ├── PortalPage.jsx              ← Unified lazy-loaded portal workspace
            ├── portalConfig.js             ← Portal navigation, form schemas & column configs
            ├── PortalOverview.jsx          ← Role-specific KPI & quick-action dashboard
            ├── PortalReportsAndSettings.jsx ← Analytics reports, role permissions & settings
            ├── PortalProfileAndForms.jsx   ← Staff/guest profiles, pricing policy & CMS editors
            ├── GuestDetailsModal.jsx       ← Guest profile inspection modal
            ├── GuestSelectorField.jsx      ← Async searchable guest picker
            ├── PricingBreakdownModal.jsx   ← Line-item tax/fee/night breakdown modal
            ├── PricingPolicyEditor.jsx     ← Tax, discount & fee configuration controls
            └── PrintableDocument.jsx       ← Printable booking confirmation & invoice view
```

---

## 3. Server Application (`server/`)

```text
server/
├── package.json
├── package-lock.json
├── nodemon.json
├── .env.example
├── tests/                      ← Standalone verification suites (require isolated DB / replica set)
│   ├── cms.verify.js
│   ├── guestAccountLinking.verify.js
│   ├── phase4.verify.js
│   ├── phase5.verify.js
│   ├── phase7.pricing.verify.js
│   ├── phase7.verify.js
│   ├── rateLimiter.verify.js
│   ├── rolesAndSeed.verify.js
│   └── securityScope.verify.js
└── src/
    ├── index.js
    ├── server.js               ← HTTP server bootstrap & graceful shutdown
    ├── startup.js              ← Super Admin & default CMS initialization
    ├── app.js                  ← Express app pipeline (Helmet, CORS, sanitize, routes, errorHandler)
    ├── config/
    │   ├── constants.js        ← Roles, permission groups, enums & defaults
    │   ├── db.js               ← Mongoose connection handler
    │   └── env.js              ← Required env validation
    ├── middleware/
    │   ├── auditLogger.js
    │   ├── auth.middleware.js
    │   ├── errorHandler.js
    │   ├── guestScope.middleware.js
    │   ├── hotelScope.middleware.js
    │   ├── notFound.js
    │   ├── rateLimiter.js
    │   ├── role.middleware.js
    │   ├── sanitize.js
    │   └── validate.js
    ├── routes/
    │   └── index.js            ← /api/v1 router & /health endpoint
    ├── scripts/
    │   ├── demoData.catalog.js
    │   ├── migrateRoles.js
    │   └── seedDemoData.js
    ├── utils/
    │   ├── analyticsHelpers.js
    │   ├── apiResponse.js
    │   ├── AppError.js
    │   ├── cookieOptions.js
    │   ├── hotelScope.js
    │   ├── imagePolicy.js
    │   ├── logger.js
    │   ├── mediaSchema.js
    │   ├── mediaStorage.js
    │   ├── pagination.js
    │   ├── queryHelpers.js
    │   ├── tokens.js
    │   └── transaction.js
    └── modules/
        ├── admin/              ← Cross-property executive summary routes
        ├── auditLogs/
        ├── auth/
        ├── bookings/
        ├── checkIns/
        ├── cms/                ← Site config, managed media & public showcase content
        ├── dashboard/          ← Portal overview KPI aggregations
        ├── feedback/
        ├── guests/
        ├── hotels/
        ├── housekeeping/
        ├── invoices/
        ├── maintenance/
        ├── notifications/
        ├── payments/
        ├── pricing/            ← Shared server-side tax, discount & fee calculation engine
        ├── reports/
        ├── rooms/
        ├── roomTypes/
        ├── serviceRequests/
        ├── services/
        ├── settings/
        └── users/
```

---

## 4. Naming Conventions

| Category | Convention | Example |
|---|---|---|
| Server module files | `camelCase.purpose.js` | `bookings.service.js` |
| React components & pages | `PascalCase.jsx` | `BookingPage.jsx` |
| Client API services | `camelCase + Service.js` | `bookingService.js` |
| CSS classes | `kebab-case` (prefixed `ls-` / `portal-`) | `.portal-stat`, `.ls-card` |
| Environment variables | `SCREAMING_SNAKE_CASE` | `MONGODB_URI` |
