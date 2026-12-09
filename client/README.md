# LuxuryStay HMS — Frontend

The client contains LuxuryStay's public hotel pages and a frontend-only operations demo. The public editorial pages remain available at `/`, `/hotels`, `/hotels/:hotelSlug`, `/hotels/:hotelSlug/rooms/:roomSlug`, and `/booking`.

## Run and validate

```sh
npm install
npm run dev
npm run lint
npm run build
```

## Demo portals

Open `/login` and select a demo persona, or enter its listed email and any non-empty password:

| Role | Demo email | Portal |
| --- | --- | --- |
| Super Admin | `superadmin@luxurystay.demo` | `/super-admin` |
| Hotel Admin | `hoteladmin.geneva@luxurystay.demo` | `/hotel-admin` |
| Manager | `manager.geneva@luxurystay.demo` | `/manager` |
| Receptionist | `reception.geneva@luxurystay.demo` | `/reception` |
| Housekeeping Staff | `housekeeping.geneva@luxurystay.demo` | `/housekeeping` |
| Guest | `eleanor.vance@guest.demo` | `/guest` |

Portal data is seeded from `src/data/` and saved in browser local storage for demo continuity. Role routes and branch/guest filters are UI demonstrations only. The client does not authenticate with a server, validate tokens, process real payments, or enforce production permissions. Never use these demo controls or client-side guards as a production security boundary.

Front-desk reservations use selected stay dates to filter room choices and reject overlapping room assignments. Check-in records the inspected ID type and number; enter fictional values only because details are saved locally. Housekeeping work remains pending until a manager or hotel admin verifies a completed readiness task. Service charges update the linked guest invoice and reservation balance, and fulfilled service requests are added to the folio. Demo operations create local notification and audit records. ID verification, payments, notifications, and audit history are simulated in this browser and are not production controls.

The original design directions remain in place: Luxury Editorial for public booking pages and Navy Executive for operational portals.
