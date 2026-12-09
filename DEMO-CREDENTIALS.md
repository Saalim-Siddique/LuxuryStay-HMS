# LuxuryStay-HMS — Pakistan Demo Environment Credentials

Shared password for **all** demo accounts below: **`LuxuryDemo@2026`**

> Seeder command (from `server/`):
> `npm run seed:demo`
>
> Safe & idempotent: preserves manually created accounts, existing Super Admin, non-demo passwords, and existing hotels (such as Kumrat Valley Hotel). All monetary figures are in **PKR**.

---

## Role Model (4 Primary Roles)

| Role Key | Label | Access Scope |
|---|---|---|
| `superAdmin` | **Super Admin** | Chain-wide access across all LuxuryStay properties, users, settings, reports, and notifications |
| `hotelAdmin` | **Hotel Admin** | Full management access to assigned hotel only (rooms, staff, permissions, billing, operations, CMS, settings) |
| `staff` | **Staff** | Hotel-scoped employee role governed by assigned permission groups (`frontDesk`, `housekeeping`, `operations`) |
| `guest` | **Guest** | Self-service bookings, invoices, payments, service requests, profile, and feedback |

---

## 1. Super Admin (Global Access)

| Name | Email | Username | Role | Password |
|---|---|---|---|---|
| Tariq Mahmood | `demo.superadmin@luxurystay.pk` | `demo.superadmin` | `superAdmin` | `LuxuryDemo@2026` |

---

## 2. Demo Properties (7 Pakistan Hotels)

| Code | Property Name | City / Region | Slug |
|---|---|---|---|
| `KHI` | LuxuryStay Azure Crown | Karachi · Sindh | `luxurystay-azure-crown-karachi` |
| `LHE` | LuxuryStay Mughal Grand | Lahore · Punjab | `luxurystay-mughal-grand-lahore` |
| `ISB` | LuxuryStay Margalla Royale | Islamabad · ICT | `luxurystay-margalla-royale-islamabad` |
| `MRE` | LuxuryStay Pinecrest Retreat | Murree · Punjab | `luxurystay-pinecrest-retreat-murree` |
| `HNZ` | LuxuryStay Karakoram Heights | Hunza · Gilgit-Baltistan | `luxurystay-karakoram-heights-hunza` |
| `SKD` | LuxuryStay Sapphire Peaks | Skardu · Gilgit-Baltistan | `luxurystay-sapphire-peaks-skardu` |
| `PEW` | LuxuryStay Khyber Imperial | Peshawar · Khyber Pakhtunkhwa | `luxurystay-khyber-imperial-peshawar` |

---

## 3. Hotel Admins (`role: hotelAdmin`, 1 per Hotel)

| Property | Name | Email | Username | Password |
|---|---|---|---|---|
| LuxuryStay Azure Crown (Karachi) | Hamid Raza | `admin.karachi@luxurystay.pk` | `admin.karachi` | `LuxuryDemo@2026` |
| LuxuryStay Mughal Grand (Lahore) | Sadia Bukhari | `admin.lahore@luxurystay.pk` | `admin.lahore` | `LuxuryDemo@2026` |
| LuxuryStay Margalla Royale (Islamabad) | Farhan Qureshi | `admin.islamabad@luxurystay.pk` | `admin.islamabad` | `LuxuryDemo@2026` |
| LuxuryStay Pinecrest Retreat (Murree) | Nadia Siddiqui | `admin.murree@luxurystay.pk` | `admin.murree` | `LuxuryDemo@2026` |
| LuxuryStay Karakoram Heights (Hunza) | Karimullah Baig | `admin.hunza@luxurystay.pk` | `admin.hunza` | `LuxuryDemo@2026` |
| LuxuryStay Sapphire Peaks (Skardu) | Asghar Balti | `admin.skardu@luxurystay.pk` | `admin.skardu` | `LuxuryDemo@2026` |
| LuxuryStay Khyber Imperial (Peshawar) | Salman Afridi | `admin.peshawar@luxurystay.pk` | `admin.peshawar` | `LuxuryDemo@2026` |

---

## 4. Staff — Front Desk (`role: staff`, `permissionGroups: ['frontDesk']`)

| Property | Name | Email | Username | Password |
|---|---|---|---|---|
| LuxuryStay Azure Crown (Karachi) | Anum Memon | `frontdesk.karachi@luxurystay.pk` | `frontdesk.karachi` | `LuxuryDemo@2026` |
| LuxuryStay Mughal Grand (Lahore) | Usman Dar | `frontdesk.lahore@luxurystay.pk` | `frontdesk.lahore` | `LuxuryDemo@2026` |
| LuxuryStay Margalla Royale (Islamabad) | Hira Malik | `frontdesk.islamabad@luxurystay.pk` | `frontdesk.islamabad` | `LuxuryDemo@2026` |
| LuxuryStay Pinecrest Retreat (Murree) | Saqib Satti | `frontdesk.murree@luxurystay.pk` | `frontdesk.murree` | `LuxuryDemo@2026` |
| LuxuryStay Karakoram Heights (Hunza) | Sanaullah Mir | `frontdesk.hunza@luxurystay.pk` | `frontdesk.hunza` | `LuxuryDemo@2026` |
| LuxuryStay Sapphire Peaks (Skardu) | Batool Kazmi | `frontdesk.skardu@luxurystay.pk` | `frontdesk.skardu` | `LuxuryDemo@2026` |
| LuxuryStay Khyber Imperial (Peshawar) | Jawad Yousafzai | `frontdesk.peshawar@luxurystay.pk` | `frontdesk.peshawar` | `LuxuryDemo@2026` |

---

## 5. Staff — Housekeeping (`role: staff`, `permissionGroups: ['housekeeping']`)

| Property | Name | Email | Username | Password |
|---|---|---|---|---|
| LuxuryStay Azure Crown (Karachi) | Shabana Bibi | `hk.karachi@luxurystay.pk` | `hk.karachi` | `LuxuryDemo@2026` |
| LuxuryStay Mughal Grand (Lahore) | Nasreen Akhtar | `hk.lahore@luxurystay.pk` | `hk.lahore` | `LuxuryDemo@2026` |
| LuxuryStay Margalla Royale (Islamabad) | Kausar Parveen | `hk.islamabad@luxurystay.pk` | `hk.islamabad` | `LuxuryDemo@2026` |
| LuxuryStay Pinecrest Retreat (Murree) | Gulzar Awan | `hk.murree@luxurystay.pk` | `hk.murree` | `LuxuryDemo@2026` |
| LuxuryStay Karakoram Heights (Hunza) | Mumtaz Begum | `hk.hunza@luxurystay.pk` | `hk.hunza` | `LuxuryDemo@2026` |
| LuxuryStay Sapphire Peaks (Skardu) | Aliya Shigri | `hk.skardu@luxurystay.pk` | `hk.skardu` | `LuxuryDemo@2026` |
| LuxuryStay Khyber Imperial (Peshawar) | Shafiullah Jan | `hk.peshawar@luxurystay.pk` | `hk.peshawar` | `LuxuryDemo@2026` |

---

## 6. Staff — Operations (`role: staff`, `permissionGroups: ['operations']`)

| Property | Name | Email | Username | Password |
|---|---|---|---|---|
| LuxuryStay Azure Crown (Karachi) | Zafarullah Shaikh | `operations.karachi@luxurystay.pk` | `operations.karachi` | `LuxuryDemo@2026` |
| LuxuryStay Mughal Grand (Lahore) | Mehwish Gillani | `operations.lahore@luxurystay.pk` | `operations.lahore` | `LuxuryDemo@2026` |
| LuxuryStay Margalla Royale (Islamabad) | Kamran Abbasi | `operations.islamabad@luxurystay.pk` | `operations.islamabad` | `LuxuryDemo@2026` |
| LuxuryStay Pinecrest Retreat (Murree) | Rashid Kiyani | `operations.murree@luxurystay.pk` | `operations.murree` | `LuxuryDemo@2026` |
| LuxuryStay Karakoram Heights (Hunza) | Fozia Hunzai | `operations.hunza@luxurystay.pk` | `operations.hunza` | `LuxuryDemo@2026` |
| LuxuryStay Sapphire Peaks (Skardu) | Waqar Hussain | `operations.skardu@luxurystay.pk` | `operations.skardu` | `LuxuryDemo@2026` |
| LuxuryStay Khyber Imperial (Peshawar) | Junaid Khattak | `operations.peshawar@luxurystay.pk` | `operations.peshawar` | `LuxuryDemo@2026` |

---

## 7. Demo Guests (`role: guest`, Login Portal: `/login`)

| Name | Email | Username | Password |
|---|---|---|---|
| Ayesha Zaidi | `ayesha.zaidi@guest.luxurystay.pk` | `ayesha.zaidi` | `LuxuryDemo@2026` |
| Bilal Chaudhry | `bilal.chaudhry@guest.luxurystay.pk` | `bilal.chaudhry` | `LuxuryDemo@2026` |
| Sana Durrani | `sana.durrani@guest.luxurystay.pk` | `sana.durrani` | `LuxuryDemo@2026` |
| Hamza Tiwana | `hamza.tiwana@guest.luxurystay.pk` | `hamza.tiwana` | `LuxuryDemo@2026` |
| Zainab Hashmi | `zainab.hashmi@guest.luxurystay.pk` | `zainab.hashmi` | `LuxuryDemo@2026` |
| Omar Suleman | `omar.suleman@guest.luxurystay.pk` | `omar.suleman` | `LuxuryDemo@2026` |
| Mariam Jadoon | `mariam.jadoon@guest.luxurystay.pk` | `mariam.jadoon` | `LuxuryDemo@2026` |
| Faisal Soomro | `faisal.soomro@guest.luxurystay.pk` | `faisal.soomro` | `LuxuryDemo@2026` |
| Hina Gilani | `hina.gilani@guest.luxurystay.pk` | `hina.gilani` | `LuxuryDemo@2026` |
| Danish Niazi | `danish.niazi@guest.luxurystay.pk` | `danish.niazi` | `LuxuryDemo@2026` |
| Amna Qazi | `amna.qazi@guest.luxurystay.pk` | `amna.qazi` | `LuxuryDemo@2026` |
| Saad Bangash | `saad.bangash@guest.luxurystay.pk` | `saad.bangash` | `LuxuryDemo@2026` |
| Maham Bhatti | `maham.bhatti@guest.luxurystay.pk` | `maham.bhatti` | `LuxuryDemo@2026` |
| Taha Ispahani | `taha.ispahani@guest.luxurystay.pk` | `taha.ispahani` | `LuxuryDemo@2026` |
