# NexusLogix frontend

Next.js 16.4 (App Router, React 19.3, Cache Components + Partial Prefetching) frontend for the **NexusLogix Enterprise Logistics Platform**, built from `Full-Stack Logistics System SRS.docx` (SRS-LOG-2026-001 v1.0).

It runs **standalone today**: a server-only, in-memory data layer stands in for the Django 5.2 / DRF API. That layer models the server behaviour the UI depends on (RBAC scoping, field masking, state machines, idempotency, double-entry ledgers). Swapping in the real backend only changes `lib/data/repo.ts` and the Server Actions, not the pages.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build (validates Cache Components rules)
npm run lint
```

Sign in at `/login` by picking a demo user from the dropdown. Password `nexus-demo-2026` (MFA is not prompted in this demo build).

| Persona | Lands on | Try |
|---|---|---|
| Tenant Admin | `/dashboard` | Roles & policies → assign Warehouse Manager to Sofia (SSD 409) |
| Regional Ops Director | `/dashboard` | JIT elevation; approve high variances |
| Warehouse Manager | `/wms` | Release WAVE-332 (hazmat ack), approve count variances, pack & label |
| Inventory Controller | `/wms/cycle-counts` | Blind counts (book qty never sent) |
| Floor Operator | `/rf` | RF picking with tone/buzz/red-flash scan feedback |
| Fleet & Dispatch Mgr (+CS) | `/tms` | Tender → dispatch (DVIR interlock), VRPTW, **switch role** (DSD) |
| Delivery Driver | `/driver` | Pre-trip DVIR, offline ePOD/NDR; go offline in DevTools and watch the queue |
| Hub Cashier | `/finance/cod` | Denomination handover, deposit slip |
| Finance & Freight Auditor | `/finance` | 3-way audit queues, bank match, settlements |
| CS / NDR Agent | `/last-mile/ndr` | Rescue links, reschedule, RTO guard |
| Shipper / Merchant | `/orders` | New order / CSV import, RMA, COD payouts; buy rates are invisible |
| External Carrier | `/tms/tenders` | EDI 990 accept/reject, push EDI 214, submit invoice |
| Auditor | `/admin/audit` | Read-only everywhere, audit export |

Public pages: `/track/<code>` (e.g. `/track/NX9400000IN`) and `/rescue/<token>` (linked from the NDR queue).

## Architecture

```
proxy.ts                 Optimistic redirects only + strips x-middleware-subrequest (RBAC-020)
lib/auth/session.ts      HMAC-signed HttpOnly session cookie (stand-in for BFF token family, RBAC-018)
lib/auth/dal.ts          Data Access Layer: requireUser / requireCap → forbidden(); every page & action re-checks
lib/rbac/model.ts        Roles, capabilities, SSD/DSD rules, personas (SRS §2.2, §4.2, §4.3)
lib/data/repo.ts         ScopedQueryset + RoleFieldAccess equivalents (BOLA 404s, BOPLA field stripping)
lib/data/seed.ts         Deterministic demo dataset (seeded PRNG, fixed demo clock)
lib/data/lmd-sync.ts     Idempotent, ordered offline event processor + geofence check
lib/domain/*             Pure, testable rules: GS1/SSCC/GS1-128, rating (bigint fixed-point),
                         freight-audit tolerance, state machines (§8.1), KPIs, put-away, FEFO
app/actions/*            Server Actions per module (authorize → guard → mutate → audit → refresh)
app/(console)/*          Desktop Control Tower & portals (sidebar filtered by capability)
app/driver, app/rf       Offline-first field PWAs (48px targets, sync badge, Retry Sync Now)
app/api/v1/last-mile/sync  Batch replay endpoint used by the page and the Service Worker
app/api/v1/[...path]     BFF pass-through to DRF when BACKEND_API_URL is set (501 otherwise)
public/sw.js             Shell precache, network-first field navigations, Background Sync replay
```

Rendering rules (Cache Components): request-time reads (`cookies()`) always happen inside `<Suspense>` (the console layout and every field/public page). That is why console routes build as Partial Prerender: a static shell plus streamed, RBAC-scoped content. Authorization never lives in `proxy.ts`.

Because content streams, an RBAC denial inside a page renders the 403/404 UI with HTTP 200 (headers are already sent). The Route Handlers return real 401/403/422 problem+json responses, and DRF remains the authoritative enforcement point.

## Connecting the Django backend

1. Set `BACKEND_API_URL`, and set `SESSION_SECRET` (≥ 32 chars) before handling real data.
2. Replace the session minting in `app/actions/auth.ts` with `POST /api/v1/auth/login/`, keeping the refresh token in the HttpOnly cookie and the access JWT server-side only.
3. Re-implement `lib/data/repo.ts` functions as typed calls (generate the client from drf-spectacular's OpenAPI, INT-API-001). Keep the signatures and the UI keeps working.
4. Replace `lib/rbac/model.ts` capability lookup with `GET /api/v1/auth/me/capabilities/` (UI hints only).

## Requirement coverage (frontend scope)

Each page header lists the SRS IDs it implements. Highlights:

- **OMS** FR-OMS-001…008: intake + CSV import with Idempotency-Key, geocode exception queue, credit/COD risk, COD lock, ATP, split, post-pack lock.
- **WMS** FR-WMS-001…012: GS1-128 parser (FNC1, AI 00/01/10/11/17/21/310n, day-00 rule), SSCC Mod 10, ZPL II at 203/300/600 dpi + SVG GS1-128 preview, WebUSB silent print, WebSerial scale, directed put-away, cross-dock, waves, FIFO/FEFO lot enforcement, blind ABC counts with dual control, double-entry ledger.
- **TMS** FR-TMS-001…008: multi-leg itineraries, routing-guide ranking, EDI 204/990 cascade, EDI 214 milestones, VRPTW jobs with HOS exclusion and stage-2 fit flags, dock & detention.
- **Last mile** FR-LMD-001…008: IndexedDB manifest + UUIDv7 sync queue, ePOD evidence rules (signature + typed name, photos, OTP, probe temp, GPS), 150 m geofence + override, partial delivery, NDR codes, rescue link, RTO guard.
- **Fleet** FR-FLT-001…007, NFR-SAF-001: registry, DVIR interlock, PM at 90%, alerts.
- **RMA** FR-RMA-001…006: window/qty checks, mandatory quarantine, scan verification, A–D grading, 5 dispositions, MRB block, scrap witness (SSD 4), outbox event.
- **Finance** FR-FIN-001…008: immutable versioned rate cards, chargeable-weight formulas without floats, 3-way audit with 4 queues, 5-checkpoint COD, float caps, T+1/T+2 settlements, fraud signals.
- **RBAC** RBAC-001…021 (UI side): capability-filtered nav, server re-checks, SSD 409 / DSD role switch, JIT dual approval, symmetric access review, field masking, audit tiers.
- **UI** UI-001…004: keyboard grid + bulk select, light/dark, 48px field targets, audio/haptic scan feedback, sync transparency.

Not in this frontend (backend/infrastructure per SRS): PostgreSQL RLS, PgBouncer, Celery/OR-Tools solving, EDI translators, MQTT ingest, pghistory triggers, SIEM. The UI is shaped to their contracts.

## Customer parcel portal (`/customer`)

Self-serve portal for individual customers, separate from the staff console.

- **Sign up / sign in** at `/customer/signup` and `/customer/login`. Demo account: `customer@demo.example` / `parcel-demo-2026`. Passwords are scrypt-hashed. The portal uses its own `nx_customer` cookie, so customer and staff sessions never mix.
- **Send a parcel** (`/customer/send`): a 5-step wizard (pickup → recipient → parcel → service & payment → review) with a live, decimal-exact quote from `lib/domain/retail-tariff.ts`. The server recomputes the price on booking.
- **My parcels** (`/customer`) and **parcel details** (`/customer/parcels/[id]`): journey progress, milestones, public tracking link, printable 4×6 GS1-128 label, and free cancellation before pickup.
- **Ops integration**: every booking creates an OMS order (merchant "Retail customers (self-serve)") and a TMS shipment. When staff tender, dispatch or push milestones, the customer sees the progress.

## Demo data (JSON) and sessions

- **Demo data lives in JSON files:** `data/demo-data.json` (orders, inventory, shipments, fleet, finance, the demo customer and their parcels, and so on) and `data/demo-users.json` (the 14 staff personas on the login page). Every server instance, including each Vercel function, loads the same records. Changes made in the app are kept in memory only and reset on restart or redeploy.
- **Editing:** change the JSON files directly and redeploy. To regenerate `demo-data.json` from the generator in `lib/data/seed.ts`, run the dev server and `curl -s http://localhost:3000/api/dev/demo-data > data/demo-data.json`. That route only works in development.
- **No `SESSION_SECRET` needed:** without it, the app signs session cookies with a built-in **demo key** and logs a warning. That key is public in the source, so anyone could forge a login cookie. That's acceptable for fake demo data only. Set `SESSION_SECRET` (≥ 32 random characters) in Vercel before using real data.
