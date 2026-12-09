# API Documentation – LuxuryStay Hospitality HMS (Pricing, Settings, Bookings & Billing)

> **Base URL:** `/api/v1`
> **Updated:** 2026-12-06 (Phase 7 Configurable Pricing & Tax Policy)

---

## 1. Hotel & System Settings (`/settings`)

| Method | Endpoint | Roles | Description |
|--------|----------|-------|-------------|
| `GET` | `/settings/system` | `superAdmin` | Retrieve platform defaults including `defaultPricingPolicy`. |
| `PATCH` / `PUT` | `/settings/system` | `superAdmin` | Update platform defaults including `defaultPricingPolicy`. |
| `GET` | `/settings` | `superAdmin`, `hotelAdmin` | Retrieve scoped hotel settings (uses `?hotelId=...` or single assigned hotel). |
| `GET` | `/settings/hotel/:hotelId` | `superAdmin`, `hotelAdmin` | Retrieve hotel settings & normalized `pricingPolicy` (falls back to system defaults if hotel settings doc does not exist). |
| `PATCH` / `PUT` | `/settings/hotel/:hotelId` | `superAdmin`, `hotelAdmin` | Update hotel settings & `pricingPolicy`. Managers and Receptionists receive `403`. Cross-hotel Hotel Admins receive `403`. |

### `pricingPolicy` Object Schema
```json
{
  "standardTax": {
    "enabled": true,
    "rate": 10,
    "applyToServiceCharge": true,
    "applyToResortFee": false,
    "applyToCityTax": false,
    "applyToAdditionalServices": true
  },
  "serviceCharge": {
    "enabled": true,
    "rate": 10,
    "appliesTo": "roomAndServices",
    "taxable": true
  },
  "resortFee": {
    "enabled": true,
    "amount": 25,
    "basis": "perRoomPerNight",
    "taxable": false
  },
  "cityTax": {
    "enabled": true,
    "amount": 5,
    "basis": "perGuestPerNight",
    "exemptChildren": true,
    "taxable": false
  },
  "cancellationFee": {
    "enabled": true,
    "percentage": 50,
    "basis": "roomSubtotal",
    "freeCancellationHours": 48
  },
  "calculationPreferences": {
    "includeAdditionalServicesInServiceCharge": true,
    "discountApplication": "afterServiceCharge",
    "discountTaxApplication": "afterTax",
    "eligibleServiceCategories": ["service", "food", "laundry", "restaurant", "other"]
  }
}
```

**Validation Rules:**
- All percentages (`standardTax.rate`, `serviceCharge.rate`, `cancellationFee.percentage`) must be `0`–`100`.
- All monetary amounts (`resortFee.amount`, `cityTax.amount`) must be `>= 0`.
- `freeCancellationHours` must be an integer `0`–`720`.
- `cityTax.exemptChildren: true` is rejected (`422`) when `cityTax.basis === "perChildPerNight"`.

---

## 2. Public Availability & Pricing Preview (`/bookings/availability`)

- `GET /bookings/availability?hotelId=...&roomTypeId=...&checkInDate=YYYY-MM-DD&checkOutDate=YYYY-MM-DD&adults=2&children=1`
- Public (unauthenticated).
- Computes `estimatedPricing` via the authoritative pricing engine (`calculateStayPricing`), returning `roomSubtotal`, `serviceChargeAmount`, `resortFeeAmount`, `cityTaxAmount`, `feesTotal`, `taxRate`, `taxAmount`, `totalAmount`, `breakdown`, and `cancellationPolicy`.

---

## 3. Bookings & Audited Repricing (`/bookings`)

| Method | Endpoint | Roles | Description |
|--------|----------|-------|-------------|
| `POST` | `/bookings` | `guest`, `receptionist`, `manager`, `hotelAdmin`, `superAdmin` | Create booking with server-calculated pricing & immutable `pricingSnapshot`. |
| `PATCH` / `PUT` | `/bookings/:id` | Booking actors | Modify stay/guests/discount using the booking's saved `pricingSnapshot.policy`. |
| `POST` | `/bookings/:id/reprice` | `manager`, `hotelAdmin`, `superAdmin` | Explicitly reprice an active booking against current hotel policy. Requires `{ reason (min 5 chars), useCurrentRoomRate? }`. Blocked (`409`) if an issued/paid invoice exists. Appends to `repricingHistory` and writes `booking.repriced` audit log. |
| `PATCH` / `PUT` | `/bookings/:id/cancel` | Booking actors | Evaluates cancellation window & fee from saved `pricingSnapshot`. Auto-voids unpaid invoice if fee is `0`; creates `Cancellation Fee Invoice` if fee > 0 and preserves existing deposits (`balanceDue`, `refundableCredit`) without automatic refunds. |
| `PATCH` / `PUT` | `/bookings/:id/no-show` | Staff (`receptionist`+) | Marks confirmed past-due booking as `noShow` and voids any unpaid (`amountPaid === 0`) pre-generated invoice. |

---

## 4. Check-Ins (`/check-ins`)

- `POST /check-ins/walk-in`: Uses the authoritative pricing engine and saves `pricingSnapshot` (`source: "walk_in_checkin"`) on the created booking.
- `POST /check-ins/:id/check-out` & `POST /bookings/:id/check-out`: Ensures folio invoice exists, preserves snapshot fee/tax calculations, and finalizes invoice status.

---

## 5. Invoices & Charges (`/invoices`)

| Method | Endpoint | Roles | Description |
|--------|----------|-------|-------------|
| `POST` | `/invoices` | `receptionist`+ | Generates invoice copying `booking.pricingSnapshot` and itemizing `room`, `serviceCharge`, `resortFee`, and `cityTax` line items. |
| `POST` | `/invoices/:id/charges` | `receptionist`+ | Adds manual service charge (`eligibleForServiceCharge`, `isTaxable` optional booleans, default `true`) and recalculates using `invoice.pricingSnapshot.policy`. |
| `PATCH` | `/invoices/:id/discount` | `manager`+ | Applies invoice discount and recalculates using `invoice.pricingSnapshot.policy`. |
| `GET` | `/invoices/:id/print` | Authorized invoice actors | Returns printable folio including itemized fee/tax/discount summary and `refundableCredit`. |

---

## 6. Payments & Reports (`/payments`, `/reports`)

- `POST /payments`: Allows settling open balances on `isCancellationInvoice: true` invoices even when the linked booking is `cancelled`.
- `POST /payments/:id/refund` (`manager`+): Preserves `refundHistory` and keeps `booking.balanceDue` & `booking.refundableCredit` synchronized for both stay and cancellation-fee invoices.
- `GET /reports/revenue`: Summary includes `roomRevenue`, `serviceRevenue`, `feeRevenue`, `serviceChargeRevenue`, `resortFeeRevenue`, `cityTaxRevenue`, `cancellationFeeRevenue`, `taxAmount`, `discountAmount`, `billedRevenue`, `netPaymentsReceived`, and `outstandingBalance`.
