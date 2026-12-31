# RideX: Architecture, Contracts and Roadmap

Status: **DRAFT for review** (no code is written until this is approved)
Source: `README.md` (project root). This document finalizes and, where needed, corrects it.
Date: 2026-12-13

---

## 0. Summary of what changed from README.md

The README is a strong starting point. This document keeps its spirit (simple monolith, free tools, no Redis/Kafka/K8s/microservices) and fills the gaps needed to actually build it. The full list with reasoning is in **Section 13 (README gaps and contradictions)**. The headline changes:

1. **Framework version.** Next.js 14 is no longer supported by Vercel (no security patches). **Decided: Next.js 16 (Active LTS).**
2. **Auth library.** Use **next-auth v4 (4.24.x, stable)**. Auth.js v5 is still in beta.
3. **Prisma 7** (current stable) needs a driver adapter and `prisma.config.js`. Setup is spelled out below.
4. **Money in paise everywhere**, including `PricingRule` (README had Int columns but 0.5 / 1.5 per-minute rates).
5. **Next.js → Socket server bridge** defined: a secret-protected `POST /internal/emit` on the socket server. **Socket auth** defined: short-lived JWT from `GET /api/socket/token`.
6. **Ride offers tracked** on the ride (`offeredDriverIds`), which enables **Reject**, safer Accept, and closing offers on other drivers' screens.
7. **NO_DRIVER timeout** implemented as **lazy expiry** (no background timers on Vercel).
8. **Missing endpoints added**: earnings, admin users/rides/stats, geocode proxy, active ride, `me`, socket token, reject.
9. **Nominatim compliance**: server-side proxy + cache, search on submit (autocomplete is forbidden by its usage policy).
10. **Single `package.json`**: the socket server lives in the same repo and shares the Prisma client and event names (README had a separate package).
11. **Roadmap reordered**: driver approval comes before matching; tests are written in every phase, not only at the end.

---

## 1. Final Technology Stack

| Layer            | Choice                                   | Version policy                 | Notes                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js App Router + JavaScript          | **16.x** (decided)             | Route Handlers for REST. `params` is a Promise (await it). Route protection file is `proxy.js` in 16 (`middleware.js` in 14/15).                                                                                                                                                                                       |
| UI               | React 19 + Tailwind CSS 4                | from `create-next-app`         | No component library. Colours are semantic tokens (`bg-surface`, `text-muted`, `bg-brand`) defined once in `src/app/globals.css`; light/dark theme = `data-theme` on `<html>`, saved in `localStorage` (`src/lib/theme.js`, `ThemeToggle`). Fonts: Bricolage Grotesque (headings), Instrument Sans (body), Geist Mono. |
| Maps             | Leaflet 1.9 + react-leaflet 5            | react-leaflet 5 needs React 19 | Client-only component (dynamic import, `ssr: false`).                                                                                                                                                                                                                                                                  |
| Routing / ETA    | OSRM public server                       | `router.project-osrm.org`      | Only the `driving` profile exists publicly; used for all vehicle types.                                                                                                                                                                                                                                                |
| Geocoding        | Nominatim                                | `nominatim.openstreetmap.org`  | Server proxy, cached, max 1 req/s, search on submit only.                                                                                                                                                                                                                                                              |
| Database         | PostgreSQL on Neon (or Supabase)         | Postgres 16+                   | Pooled URL for the app, direct URL for migrations.                                                                                                                                                                                                                                                                     |
| ORM              | Prisma                                   | **7.x**                        | `prisma-client-js` generator, `@prisma/adapter-pg`, `prisma.config.js`.                                                                                                                                                                                                                                                |
| Auth             | next-auth                                | **4.24.x**                     | JWT session strategy, Credentials + Google. No DB adapter.                                                                                                                                                                                                                                                             |
| Real-time        | Socket.IO                                | 4.8.x                          | Separate long-running Node process (`socket-server/`), same repo.                                                                                                                                                                                                                                                      |
| Validation       | Zod                                      | 4.x                            | Shared schemas for API bodies and socket payloads.                                                                                                                                                                                                                                                                     |
| Data fetching    | TanStack Query                           | 5.x                            | Sockets update the cache; polling is the safety net.                                                                                                                                                                                                                                                                   |
| Password hashing | bcryptjs                                 | latest                         | Pure JS, no native build issues.                                                                                                                                                                                                                                                                                       |
| JWT for sockets  | jose                                     | latest                         | Works in Node and edge.                                                                                                                                                                                                                                                                                                |
| Tests            | Vitest                                   | latest                         | Unit tests for pure logic from Phase 1. Playwright optional in final phase.                                                                                                                                                                                                                                            |
| Deploy           | Vercel (web), Render (socket), Neon (DB) | free tiers                     |                                                                                                                                                                                                                                                                                                                        |

Explicitly **not** used: Redis, BullMQ, Kafka, Docker/Kubernetes, microservices, PostGIS, Stripe Connect.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph Browser
      R[Rider UI]
      D[Driver UI]
      A[Admin UI]
    end
    subgraph Vercel
      N[Next.js app<br/>pages + /api route handlers]
    end
    subgraph Render
      S[Socket.IO server<br/>socket-server/index.js]
    end
    DB[(PostgreSQL<br/>Neon)]
    OSRM[OSRM public API]
    NOM[Nominatim API]

    R & D & A -->|HTTPS REST| N
    R & D <-->|WebSocket| S
    N -->|Prisma| DB
    S -->|Prisma: driver location,<br/>room auth checks| DB
    N -->|POST /internal/emit<br/>shared secret| S
    N --> OSRM
    N --> NOM
```

### 2.1 Responsibilities (who owns what)

| Component            | Owns                                                                                                                                      | Never does                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Next.js API**      | All business rules: auth, fare, matching, every ride status change, ratings, admin actions.                                               | Hold WebSocket connections.                                         |
| **Socket.IO server** | Connections, rooms, relaying driver location, saving driver location to DB, verifying room joins. Exposes `/internal/emit` and `/health`. | Change ride status or any business data other than driver location. |
| **PostgreSQL**       | Single source of truth.                                                                                                                   |                                                                     |
| **Browser**          | UI, reading GPS, showing map.                                                                                                             | Calculate fares or decide state (server is authoritative).          |

**Rule of thumb:** _REST changes state, sockets announce it._ Every state change goes through a Next.js endpoint, which writes to the DB and then asks the socket server to broadcast. If a broadcast fails, nothing breaks: clients also poll.

### 2.2 How the two servers talk

**Next.js → Socket server** (`src/lib/realtime.js`):

```http
POST {SOCKET_INTERNAL_URL}/internal/emit
x-internal-secret: {SOCKET_INTERNAL_SECRET}
Content-Type: application/json

{ "rooms": ["user:abc", "ride:xyz"], "event": "ride:status", "payload": { ... } }
```

- Called **after** the DB write succeeds. 2-second timeout. Errors are logged, never thrown to the user.
- Socket.IO delivers once per socket even if a socket is in several of the listed rooms.

**Browser → Socket server authentication:**

1. Logged-in browser calls `GET /api/socket/token` → `{ token }` (HS256 JWT, 1 hour, `{ sub: userId, role, driverProfileId? }`, signed with `SOCKET_JWT_SECRET`).
2. Browser connects: `io(NEXT_PUBLIC_SOCKET_URL, { auth: { token } })`.
3. Socket server verifies with `jose`, stores `socket.data.user`, auto-joins `user:{userId}`.

### 2.3 Real-time strategy: sockets for speed, polling for safety

- Ride pages use TanStack Query with `refetchInterval: 10s` while a ride is active.
- Socket events update the query cache immediately (`setQueryData` / `invalidateQueries`).
- If the socket server is asleep (Render free tier) or down, the app still works, just slower. This also implements the README's "poll every 3 s" fallback without a separate code path.

### 2.4 Request flow: booking to completion

```mermaid
sequenceDiagram
    participant R as Rider
    participant API as Next.js API
    participant DB as Postgres
    participant S as Socket server
    participant D as Driver

    R->>API: POST /api/fare/estimate
    API->>API: OSRM route + fare for BIKE/AUTO/CAR
    API-->>R: distance, duration, route, 3 fares
    R->>API: POST /api/rides
    API->>API: recompute route + fare (never trust client)
    API->>DB: find nearby drivers (Haversine), create Ride REQUESTED with offeredDriverIds
    API->>S: emit ride:offer to user:{driverUserId} (up to 3)
    S->>D: ride:offer
    D->>API: POST /api/rides/:id/accept
    API->>DB: conditional update (only one driver wins)
    API->>S: ride:accepted (rider), ride:offer:closed (others), ride:status
    R->>S: ride:join ; D->>S: ride:join
    loop every ~5 s
        D->>S: driver:location {lat,lng,rideId}
        S->>DB: update DriverProfile lat/lng/lastSeenAt (throttled)
        S->>R: driver:location (ride room)
    end
    D->>API: POST /arrived → POST /start {otp} → POST /complete
    API->>S: ride:status each time
    R->>API: POST /api/rides/:id/rate
```

---

## 3. Ride Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    [*] --> SCHEDULED: rider books for later
    SCHEDULED --> REQUESTED: pickup time is 10 min away (lazy dispatch)
    SCHEDULED --> CANCELLED: rider cancels
    SCHEDULED --> NO_DRIVER: due but nobody nearby, or 15 min past pickup time
    REQUESTED --> ACCEPTED: driver accepts (first wins)
    REQUESTED --> CANCELLED: rider cancels
    REQUESTED --> NO_DRIVER: 60 s timeout, all offered drivers reject, or no drivers found
    ACCEPTED --> ARRIVED: driver marks arrived
    ACCEPTED --> CANCELLED: rider or driver cancels
    ARRIVED --> STARTED: driver enters correct OTP
    ARRIVED --> CANCELLED: rider or driver cancels (e.g. no-show)
    STARTED --> COMPLETED: driver completes
    COMPLETED --> [*]
    CANCELLED --> [*]
    NO_DRIVER --> [*]
```

### 3.1 Transition table (`src/lib/ride-state.js`)

| From      | To        | Who                      | Extra checks                                                                                   | Timestamp set                       |
| --------- | --------- | ------------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------- |
| SCHEDULED | REQUESTED | System                   | `scheduledFor ≤ now + 10 min`, drivers nearby. Sets `requestedAt = now` and `offeredDriverIds` | `requestedAt`                       |
| SCHEDULED | CANCELLED | Rider (owner)            |                                                                                                | `cancelledAt`, `cancelledBy=RIDER`  |
| SCHEDULED | NO_DRIVER | System                   | due and nobody nearby, or more than 15 min past `scheduledFor`                                 | `cancelledAt`, `cancelledBy=SYSTEM` |
| REQUESTED | ACCEPTED  | Driver                   | driver APPROVED, online, no other active ride, in `offeredDriverIds`, ride younger than 60 s   | `acceptedAt`                        |
| REQUESTED | CANCELLED | Rider (owner)            |                                                                                                | `cancelledAt`, `cancelledBy=RIDER`  |
| REQUESTED | NO_DRIVER | System                   | age > 60 s, or offer list empty                                                                | `cancelledAt`, `cancelledBy=SYSTEM` |
| ACCEPTED  | ARRIVED   | Assigned driver          |                                                                                                | `arrivedAt`                         |
| ACCEPTED  | CANCELLED | Rider or assigned driver |                                                                                                | `cancelledAt`, `cancelledBy`        |
| ARRIVED   | STARTED   | Assigned driver          | `otp` matches                                                                                  | `startedAt`                         |
| ARRIVED   | CANCELLED | Rider or assigned driver |                                                                                                | `cancelledAt`, `cancelledBy`        |
| STARTED   | COMPLETED | Assigned driver          |                                                                                                | `completedAt`                       |

- **Active statuses:** `ACCEPTED`, `ARRIVED`, `STARTED` (driver is busy). For riders, `REQUESTED` also counts as active.
- **Terminal statuses:** `COMPLETED`, `CANCELLED`, `NO_DRIVER`.
- `SCHEDULED` is **not** active: a rider may hold up to 3 scheduled rides and still ride now. If they are on another ride when a scheduled one is dispatched, the unique index refuses it and the scheduled ride is `CANCELLED` by `SYSTEM` with a reason.
- A rider cannot cancel a `STARTED` ride (out of scope; would need partial fares).

### 3.2 Implementation pattern (atomic, race-safe)

Every transition uses one conditional `updateMany`, the same trick the README uses for Accept:

```js
// src/lib/ride-state.js
export const ALLOWED = {
  SCHEDULED: ["REQUESTED", "CANCELLED", "NO_DRIVER"],
  REQUESTED: ["ACCEPTED", "CANCELLED", "NO_DRIVER"],
  ACCEPTED: ["ARRIVED", "CANCELLED"],
  ARRIVED: ["STARTED", "CANCELLED"],
  STARTED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_DRIVER: [],
};

export function canTransition(from, to) {
  return ALLOWED[from].includes(to);
}

export function allowedFrom(to) {
  return Object.keys(ALLOWED).filter((s) => ALLOWED[s].includes(to));
}

// Usage inside a route handler
const result = await prisma.ride.updateMany({
  where: { id, driverId: me.driverProfileId, status: { in: allowedFrom("ARRIVED") } },
  data: { status: "ARRIVED", arrivedAt: new Date() },
});
if (result.count === 0)
  throw new AppError("INVALID_TRANSITION", 409, "Ride can't be marked arrived now");
```

The `WHERE status IN (...)` clause makes the database the referee: if two requests race, only one matches.

### 3.3 NO_DRIVER expiry (lazy, no background job)

Vercel functions can't run timers, so expiry is checked when someone looks:

```js
// src/lib/ride-expiry.js
export const OFFER_TIMEOUT_MS = 60_000;
export async function expireIfStale(rideId) {
  const cutoff = new Date(Date.now() - OFFER_TIMEOUT_MS);
  const res = await prisma.ride.updateMany({
    where: { id: rideId, status: "REQUESTED", requestedAt: { lt: cutoff } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  return res.count > 0; // true → caller emits ride:status + ride:offer:closed
}
```

Called by `GET /api/rides/:id` and `GET /api/rides/active`. Accept also refuses rides older than 60 s. The rider UI shows a 60 s countdown and refetches when it ends, so the status flips on time. Driver offer cards disappear on their own using `expiresAt`.

### 3.4 Scheduled rides (lazy dispatch, no cron)

Same idea as expiry. `dispatchDueScheduledRides()` (`src/lib/rides.js`, helpers in `src/lib/schedule.js`) finds up to 10 `SCHEDULED` rides with `scheduledFor ≤ now + 10 min` and, for each one, runs the normal matching and one conditional update `WHERE id = ? AND status = 'SCHEDULED'` → `REQUESTED` with a fresh `requestedAt`, then emits `ride:offer`. It is called from `GET /api/driver/offers` (online drivers poll it every 3 s, so dispatch happens exactly when there is someone to offer to), `GET /api/rides/:id` and `GET /api/rides/active`. Two servers racing are safe: only one update finds the ride still `SCHEDULED`. Booking rules: 30 min to 7 days ahead, max 3 upcoming per rider, fare is quoted at booking time.

---

## 4. Database Schema (Prisma 7)

Five tables (README said six but listed five). All money is **integer paise**.

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  // URL lives in prisma.config.js (Prisma 7)
}

enum Role         { RIDER DRIVER ADMIN }
enum VehicleType  { BIKE AUTO CAR }
enum RideStatus   { SCHEDULED REQUESTED ACCEPTED ARRIVED STARTED COMPLETED CANCELLED NO_DRIVER }
enum DriverStatus { PENDING APPROVED REJECTED }
enum CancelledBy  { RIDER DRIVER SYSTEM }
enum PaymentMethod { CASH }

model User {
  id        String   @id @default(cuid())
  name      String
  email     String   @unique
  password  String?                 // bcrypt hash; null for Google users
  phone     String?
  role      Role     @default(RIDER)
  isActive  Boolean  @default(true) // admin can deactivate
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  driver        DriverProfile?
  ridesAsRider  Ride[]   @relation("RiderRides")
  ratingsGiven  Rating[] @relation("RatingRider")

  @@index([role])
}

model DriverProfile {
  id              String       @id @default(cuid())
  userId          String       @unique
  user            User         @relation(fields: [userId], references: [id])
  status          DriverStatus @default(PENDING)
  rejectionReason String?
  isOnline        Boolean      @default(false)
  vehicleType     VehicleType
  vehicleNo       String       @unique   // stored uppercase, no spaces
  vehicleName     String                 // e.g. "Honda Activa", "Maruti Swift"
  lat             Float?                 // last known location
  lng             Float?
  lastSeenAt      DateTime?
  ratingAvg       Float        @default(0)  // 0 + ratingCount 0 → show "New"
  ratingCount     Int          @default(0)
  approvedAt      DateTime?
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt

  rides           Ride[]
  ratingsReceived Rating[]     @relation("RatingDriver")

  @@index([isOnline, status, vehicleType])
}

model Ride {
  id               String        @id @default(cuid())
  riderId          String
  rider            User          @relation("RiderRides", fields: [riderId], references: [id])
  driverId         String?
  driver           DriverProfile? @relation(fields: [driverId], references: [id])
  status           RideStatus    @default(REQUESTED)
  vehicleType      VehicleType

  pickupLat        Float
  pickupLng        Float
  pickupAddress    String
  dropLat          Float
  dropLng          Float
  dropAddress      String
  distanceKm       Float
  durationMin      Int
  routeGeometry    Json?                       // GeoJSON LineString from OSRM, for drawing the route

  fare             Int                         // paise, final upfront fare (includes boostAmount)
  boostAmount      Int           @default(0)   // paise the rider added (₹10/20/30) to get a driver faster
  surgeMultiplier  Float         @default(1)
  otp              String                      // 4 digits, shown to rider only
  paymentMethod    PaymentMethod @default(CASH)

  offeredDriverIds String[]      @default([])  // DriverProfile ids that received ride:offer

  scheduledFor     DateTime?                   // pickup time of a ride booked for later (null = now)
  riderLat         Float?                      // rider's live position while waiting for pickup
  riderLng         Float?
  riderLocationAt  DateTime?

  requestedAt      DateTime      @default(now())
  acceptedAt       DateTime?
  arrivedAt        DateTime?
  startedAt        DateTime?
  completedAt      DateTime?
  cancelledAt      DateTime?
  cancelledBy      CancelledBy?
  cancelReason     String?

  rating           Rating?

  @@index([riderId, requestedAt])
  @@index([driverId, requestedAt])
  @@index([status])
}

model Rating {
  id        String        @id @default(cuid())
  rideId    String        @unique
  ride      Ride          @relation(fields: [rideId], references: [id])
  riderId   String
  rider     User          @relation("RatingRider", fields: [riderId], references: [id])
  driverId  String
  driver    DriverProfile @relation("RatingDriver", fields: [driverId], references: [id])
  score     Int           // 1..5, checked by Zod
  comment   String?
  createdAt DateTime      @default(now())

  @@index([driverId])
}

model PricingRule {
  id          String      @id @default(cuid())
  vehicleType VehicleType @unique
  baseFare    Int         // paise
  perKm       Int         // paise per km
  perMin      Int         // paise per minute
  minFare     Int         // paise
  updatedAt   DateTime    @updatedAt
}
```

### 4.1 Seed data (`prisma/seed.js`)

| Data             | Values                                                                         |
| ---------------- | ------------------------------------------------------------------------------ |
| PricingRule BIKE | base 2000, perKm 600, perMin 50, min 3000 (₹20, ₹6, ₹0.5, ₹30)                 |
| PricingRule AUTO | base 3000, perKm 1000, perMin 100, min 5000                                    |
| PricingRule CAR  | base 5000, perKm 1400, perMin 150, min 9000                                    |
| Admin            | `admin@ridex.dev` / password from `SEED_ADMIN_PASSWORD` env                    |
| Demo (dev only)  | 1 rider, 3 approved drivers (one per vehicle type) near the default map center |

Seed is idempotent (`upsert`) so it can be re-run safely.

### 4.2 Database guard: one active ride (built in Phase 9)

Two partial unique indexes make Postgres itself refuse a second active ride, even if two requests slip past the app's own check at the same instant:

```sql
CREATE UNIQUE INDEX "Ride_one_active_per_rider" ON "Ride" ("riderId")
WHERE status IN ('REQUESTED','ACCEPTED','ARRIVED','STARTED');
CREATE UNIQUE INDEX "Ride_one_active_per_driver" ON "Ride" ("driverId")
WHERE status IN ('ACCEPTED','ARRIVED','STARTED');
```

They are declared in `schema.prisma` with Prisma's `partialIndexes` preview feature (`@@unique([riderId], where: raw(...))`). The `raw()` text is written in Postgres' normalized form (`status = ANY (ARRAY[...])`) so `prisma migrate diff` shows no drift. A violation surfaces as Prisma error `P2002`, which `rides.js` turns into `409 ACTIVE_RIDE_EXISTS`. The app check stays for friendly errors; the index is the guarantee.

### 4.3 Prisma 7 setup notes

- `prisma.config.js` at repo root holds the schema path, migrations path, seed command and the **direct** DB URL for migrations.
- Runtime client (`src/lib/prisma.js`) uses `@prisma/adapter-pg` with the **pooled** `DATABASE_URL`, and the global singleton pattern to avoid too many clients in dev hot-reload.
- `prisma migrate dev` no longer seeds automatically; run `npm run db:seed`.
- The client is generated into `node_modules` on `postinstall` and imported from `@prisma/client`.

---

## 5. API Contracts

### 5.1 Conventions

- Route Handlers under `src/app/api/**/route.js`. Body/query validated with Zod schemas from `src/lib/validators/`.
- **Every** handler checks auth and role itself via `requireUser()` / `requireRole("DRIVER")`. `proxy.js` (route protection) only redirects pages; it is not a security boundary.
- Envelope:
  ```js
  { success: true, data: { ... }, error: null }
  { success: false, data: null, error: { code, message, details } } // details is optional
  ```
- Money: integers in paise (`fare: 22000` = ₹220). UI formats with `formatINR()`.
- Dates: ISO strings.
- Pagination: `?page=1&limit=20` (max 50) → `{ items, page, limit, total }`.

| Error code           | HTTP | When                                                                                    |
| -------------------- | ---- | --------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`   | 400  | Zod failure (`details` = flattened issues)                                              |
| `INVALID_OTP`        | 400  | Wrong OTP on start                                                                      |
| `UNAUTHENTICATED`    | 401  | No session                                                                              |
| `FORBIDDEN`          | 403  | Wrong role, not your ride, driver not approved, account inactive                        |
| `NOT_FOUND`          | 404  |                                                                                         |
| `CONFLICT`           | 409  | Email or vehicle number already used, already rated                                     |
| `INVALID_TRANSITION` | 409  | Ride not in a state that allows this action                                             |
| `RIDE_TAKEN`         | 409  | Another driver accepted first / offer expired                                           |
| `ACTIVE_RIDE_EXISTS` | 409  | Rider/driver already has an active ride                                                 |
| `PHONE_REQUIRED`     | 400  | Rider tried to book without a mobile number on their account (`PATCH /api/me` adds one) |
| `RATE_LIMITED`       | 429  | Too many login, register, geocode, fare-estimate, ride-request or OTP attempts          |
| `UPSTREAM_ERROR`     | 502  | OSRM / Nominatim failed                                                                 |
| `INTERNAL_ERROR`     | 500  | Anything else (logged)                                                                  |

Shared Zod building blocks:

```js
const Lat = z.number().min(-90).max(90);
const Lng = z.number().min(-180).max(180);
const Point = z.object({ lat: Lat, lng: Lng });
const Place = Point.extend({ address: z.string().trim().min(1).max(300) });
const VehicleType = z.enum(["BIKE", "AUTO", "CAR"]);
const Id = z.string().cuid();
const Pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
```

`RideDTO` (what ride endpoints return):

```js
{
  id, status, vehicleType,
  pickup: { lat, lng, address }, drop: { lat, lng, address },
  distanceKm, durationMin, fare, boostAmount, scheduledFor, surgeMultiplier, paymentMethod,
  routeGeometry,                 // GeoJSON LineString or null
  otp?: string,                  // ONLY when the caller is the rider and status is ACCEPTED or ARRIVED
  rider: { id, name, phone?,     // phone only to the assigned driver while ACCEPTED/ARRIVED/STARTED
           location: null | { lat, lng, at } }, // rider + assigned driver, only while ACCEPTED/ARRIVED
  driver: null | { id, name, phone? /* rider only, same window */, rating: { avg, count }, vehicleType, vehicleNo, vehicleName, lat?, lng? },
  rating: null | { score, comment },
  requestedAt, acceptedAt, arrivedAt, startedAt, completedAt, cancelledAt, cancelledBy, cancelReason,
  offerExpiresAt?: string        // when status is REQUESTED
}
```

### 5.2 Auth and session

| Method & path                      | Role   | Request                                                                                                                                | Response `data`                                                                                                                           | Notes                                                                             |
| ---------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `POST /api/auth/register`          | Public | `{ name: string 2-80, email: email (lowercased), password: string 8-72, phone: /^[6-9]\d{9}$/ (required), role: "RIDER" \| "DRIVER" }` | `{ id, name, email, role }`                                                                                                               | 409 if email exists. ADMIN can't self-register. Rate-limited.                     |
| `GET/POST /api/auth/[...nextauth]` | Public | NextAuth                                                                                                                               | NextAuth                                                                                                                                  | Credentials + Google. Google sign-ups get role RIDER. Inactive users are refused. |
| `GET /api/me`                      | Any    | none                                                                                                                                   | `{ id, name, email, phone, role, driverProfile: null \| { id, status, isOnline, vehicleType, vehicleNo, vehicleName, rejectionReason } }` | Used by UI to decide what to show.                                                |
| `PATCH /api/me`                    | Any    | `{ phone: /^[6-9]\d{9}$/ }`                                                                                                            | `{ id, phone }`                                                                                                                           | Google sign-ups and older accounts add their number here. Booking needs it.       |
| `GET /api/socket/token`            | Any    | none                                                                                                                                   | `{ token, expiresAt }`                                                                                                                    | 1 h JWT for the socket server.                                                    |

### 5.3 Places and fare

| Method & path                        | Role  | Request                                                  | Response `data`                                                                                                              | Notes                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------ | ----- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/geocode/search?q=`         | Any   | `q: string 3-200`                                        | `{ results: [{ label, lat, lng }] }` (max 5)                                                                                 | Proxies Nominatim; cached 24 h; 1 req/s throttle; called on submit, not per keystroke.                                                                                                                                                                                                                                                                       |
| `GET /api/geocode/reverse?lat=&lng=` | Any   | `Point` (coerced)                                        | `{ label }`                                                                                                                  | Used for map taps, pin drags and "use my location". Nominatim `zoom=18&addressdetails=1`; label built from spot name → street → colony/sector → city. If nothing finer than the city exists in OSM, adds "Near <closest named colony within 1 km>" from Overpass (best effort, 4 s timeout, cached per ~110 m). Cached on coordinates rounded to 4 decimals. |
| `POST /api/fare/estimate`            | Rider | `{ pickup: Point, drop: Point }` (must differ by > 50 m) | `{ distanceKm, durationMin, routeGeometry, options: [{ vehicleType, fare, surgeMultiplier, nearbyDrivers, nearbyRating }] }` | One OSRM call, fares for all three types. `nearbyDrivers` = count within 5 km (helps UI show "No bikes nearby"). `nearbyRating` = average ★ of those drivers who have ratings, or null. Fares exclude any boost (the UI adds it).                                                                                                                            |

### 5.4 Rides (rider side)

| Method & path                         | Role                   | Request                                                                                                        | Response `data`                                                | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/rides`                     | Rider                  | `{ pickup: Place, drop: Place, vehicleType, boostRupees?: 0 \| 10 \| 20 \| 30, scheduledFor?: ISO date-time }` | `{ ride: RideDTO, offeredCount: number }`                      | 400 `PHONE_REQUIRED` without a phone. Recomputes route + fare; `fare` = calculated fare + boost (`boostAmount` stores the boost in paise). With `scheduledFor` (30 min to 7 days ahead, max 3 upcoming → 409 `CONFLICT`) the ride is saved as `SCHEDULED` and not offered yet (§3.4). Otherwise: 409 `ACTIVE_RIDE_EXISTS`, generates OTP, runs matching, offers to the nearest ≤3 (≤5 when boosted). If 0 drivers, ride is created directly as `NO_DRIVER` so the history is honest. |
| `GET /api/rides?status=&page=&limit=` | Rider / Driver         | `Pagination & { status?: RideStatus }`                                                                         | `{ items: RideDTO[], page, limit, total }`                     | Rider sees own rides; driver sees rides assigned to them.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /api/rides/active`               | Rider / Driver         | none                                                                                                           | `{ ride: RideDTO \| null }`                                    | Restores UI after refresh. Runs lazy expiry.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /api/rides/:id`                  | Rider / Driver / Admin | `id`                                                                                                           | `{ ride: RideDTO }`                                            | Only the rider, the assigned driver, an offered driver (limited view, while REQUESTED) or admin. Runs lazy expiry.                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /api/rides/:id/cancel`          | Rider / Driver         | `{ reason?: string ≤200 }`                                                                                     | `{ ride: RideDTO }`                                            | Allowed per state table. Emits `ride:status`; if it was REQUESTED, emits `ride:offer:closed` to offered drivers.                                                                                                                                                                                                                                                                                                                                                                     |
| `PATCH /api/rides/:id/rider-location` | Rider (owner)          | `Point`                                                                                                        | `{ ok: true }`                                                 | Only while ACCEPTED/ARRIVED (else 409 `INVALID_TRANSITION`). Saves `riderLat/riderLng/riderLocationAt`, then emits `rider:location` to `ride:{id}`. Sent every ~5 s by the rider's ride page.                                                                                                                                                                                                                                                                                        |
| `GET /api/rides/:id/driver-reviews`   | Rider (owner)          | none                                                                                                           | `{ reviews: [{ score, comment, createdAt, riderFirstName }] }` | Latest 3 reviews of the assigned driver (empty before a driver accepts). Shown while waiting for pickup.                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /api/rides/:id/rate`            | Rider                  | `{ score: int 1-5, comment?: string ≤500 }`                                                                    | `{ rating: { score, comment } }`                               | 201. Only COMPLETED, own ride, once (409 `CONFLICT`; the unique `rideId` catches double clicks). Transaction: create Rating, then one atomic `UPDATE` sets `ratingAvg = (avg×count + score)/(count+1)`, `ratingCount + 1`.                                                                                                                                                                                                                                                           |

### 5.5 Rides (driver side)

| Method & path                  | Role   | Request              | Response `data`     | Notes                                                                                                                                                                                                                                                          |
| ------------------------------ | ------ | -------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/rides/:id/accept`   | Driver | none                 | `{ ride: RideDTO }` | Checks driver approved, online, no active ride. Conditional update `WHERE status=REQUESTED AND driverId IS NULL AND offeredDriverIds HAS me AND requestedAt >= now-60s`. 0 rows → 409 `RIDE_TAKEN`. Emits `ride:accepted`, `ride:status`, `ride:offer:closed`. |
| `POST /api/rides/:id/reject`   | Driver | none                 | `{ ok: true }`      | Atomically removes driver from `offeredDriverIds` (`array_remove`). If the list becomes empty → `NO_DRIVER` + emit to rider.                                                                                                                                   |
| `POST /api/rides/:id/arrived`  | Driver | none                 | `{ ride: RideDTO }` | ACCEPTED → ARRIVED.                                                                                                                                                                                                                                            |
| `POST /api/rides/:id/start`    | Driver | `{ otp: /^\d{4}$/ }` | `{ ride: RideDTO }` | ARRIVED → STARTED only if OTP matches (constant-time compare). Wrong → 400 `INVALID_OTP`. After 5 tries in 10 min for one ride → 429 `RATE_LIMITED` (a 4-digit code is guessable).                                                                             |
| `POST /api/rides/:id/complete` | Driver | none                 | `{ ride: RideDTO }` | STARTED → COMPLETED. Fare stays the upfront fare.                                                                                                                                                                                                              |

### 5.6 Driver profile

| Method & path                                            | Role   | Request                                                                                               | Response `data`                                                                                                                | Notes                                                                                                                                                                                                                    |
| -------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/driver/onboard`                               | Driver | `{ vehicleType, vehicleNo: string 4-15 (normalized uppercase, no spaces), vehicleName: string 2-60 }` | `{ driverProfile }`                                                                                                            | Creates profile as PENDING. If REJECTED, re-submitting updates it and resets to PENDING. 409 if vehicle number taken.                                                                                                    |
| `GET /api/driver/me`                                     | Driver | none                                                                                                  | `{ driverProfile, activeRide: RideDTO \| null }`                                                                               |                                                                                                                                                                                                                          |
| `GET /api/driver/offers`                                 | Driver | none                                                                                                  | `{ offers: [{ rideId, vehicleType, pickup, drop, distanceKm, durationMin, fare, boostAmount, pickupDistanceKm, expiresAt }] }` | Open offers for this driver (still REQUESTED, < 60 s old). Polling fallback for the `ride:offer` socket event; added in Phase 5. Dispatches due scheduled rides first (§3.4).                                            |
| `PATCH /api/driver/status`                               | Driver | `{ isOnline: boolean }`                                                                               | `{ isOnline }`                                                                                                                 | 403 unless APPROVED. Can't go offline with an active ride (409).                                                                                                                                                         |
| `PATCH /api/driver/location`                             | Driver | `Point`                                                                                               | `{ ok: true }`                                                                                                                 | Fallback for when the socket is down. Updates lat/lng/lastSeenAt.                                                                                                                                                        |
| `GET /api/driver/earnings?range=today\|week\|month\|all` | Driver | query                                                                                                 | `{ total, rideCount, avgFare, daily: [{ date, amount, rides }], ratingAvg, ratingCount }`                                      | Default range `week`. Sum of `fare` (paise) over COMPLETED rides by `completedAt`; days are India time (UTC+5:30), `week` = last 7 local days incl. today, `month` = 30. Driver keeps 100%; commission is a future idea. |

### 5.7 Admin

| Method & path                                                      | Role  | Request                                                                                     | Response `data`                                                                                                                                                                                                             | Notes                                                                                                                                                                                             |
| ------------------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/admin/stats`                                             | Admin | none                                                                                        | `{ users: { riders, drivers }, drivers: { pending, approved, online }, rides: { today, completedToday, cancelledToday, active }, revenueToday, ridesByStatus: { [status]: count }, last7Days: [{ date, rides, revenue }] }` | Simple `count`/`groupBy` queries. Days are India time; `cancelledToday` includes NO_DRIVER; `active` includes REQUESTED. Stale REQUESTED rides are expired first. Admin UI refetches every 10 s.  |
| `GET /api/admin/drivers?status=PENDING&page=`                      | Admin | `Pagination & { status?: DriverStatus }`                                                    | paged `{ id, user: { name, email, phone }, vehicleType, vehicleNo, vehicleName, status, createdAt }`                                                                                                                        |                                                                                                                                                                                                   |
| `PATCH /api/admin/drivers/:id`                                     | Admin | `{ status: "APPROVED" \| "REJECTED", reason?: string ≤200 }` (reason required for REJECTED) | `{ driverProfile }`                                                                                                                                                                                                         | Rejecting also sets `isOnline=false`. Emits `driver:approval` to the driver.                                                                                                                      |
| `GET /api/admin/users?role=&q=&page=`                              | Admin | `Pagination & { role?, q?: string }`                                                        | paged `{ id, name, email, phone, role, isActive, createdAt, rideCount }`                                                                                                                                                    | `q` matches name/email (case-insensitive) or phone. Also returns `driverStatus`, `isOnline`.                                                                                                      |
| `PATCH /api/admin/users/:id`                                       | Admin | `{ isActive: boolean }`                                                                     | `{ id, isActive }`                                                                                                                                                                                                          | Can't deactivate yourself (403). Can't deactivate someone with a ride in progress (409 `CONFLICT`). Deactivated drivers are forced offline. Their API calls get 403 at once and login is refused. |
| `GET /api/admin/rides?status=&page=`                               | Admin | `Pagination & { status?: RideStatus \| "ACTIVE" }`                                          | paged `RideDTO` (no OTP)                                                                                                                                                                                                    | Ride monitoring; active rides refetch every 10 s.                                                                                                                                                 |
| `GET /api/admin/pricing` / `PATCH /api/admin/pricing/:vehicleType` | Admin | `{ baseFare, perKm, perMin, minFare }` (ints 0–1,000,000 paise, `minFare` ≥ 100)            | `{ rules }` / `{ pricingRule }`                                                                                                                                                                                             | Built in Phase 8. The UI edits in rupees and previews a 5 km / 15 min trip. New prices apply to new estimates and bookings only. Surge is still not built (optional idea).                        |

---

## 6. Socket.IO Contracts

Room names and the documented event payloads live in `src/lib/socket-events.js` and are imported by both the browser and `socket-server/` so names and payloads can't drift.

### 6.1 Connection

- URL: `NEXT_PUBLIC_SOCKET_URL`. Handshake: `auth: { token }` from `GET /api/socket/token`.
- On success the server joins the socket to `user:{userId}`. Invalid token → `connect_error` with message `UNAUTHORIZED`; client fetches a fresh token and retries once.
- CORS restricted to `CORS_ORIGIN` (the Vercel URL and localhost).

### 6.2 Rooms

| Room            | Members                                 | Joined by                                            |
| --------------- | --------------------------------------- | ---------------------------------------------------- |
| `user:{userId}` | All sockets of one user (multiple tabs) | Server, automatically                                |
| `ride:{rideId}` | Rider + assigned driver of a ride       | Client emits `ride:join`; server checks DB ownership |

### 6.3 Client → Server

| Event             | Sender         | Payload (Zod)                                           | Ack                                    | Server behavior                                                                                                                                                  |
| ----------------- | -------------- | ------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ride:join`       | Rider / Driver | `{ rideId: Id }`                                        | `{ ok: true } \| { ok: false, error }` | Joins `ride:{rideId}` only if caller is the rider or the assigned driver.                                                                                        |
| `ride:leave`      | Rider / Driver | `{ rideId }`                                            | none                                   | Leaves the room.                                                                                                                                                 |
| `driver:location` | Driver         | `{ lat: Lat, lng: Lng, heading?: number, rideId?: Id }` | none                                   | Writes `lat/lng/lastSeenAt` to `DriverProfile` at most every 4 s per driver. If `rideId` is given **and** the socket is in `ride:{rideId}`, relays to that room. |

### 6.4 Server → Client

| Event               | Sent to                                                    | Payload                                                                                                                        | Triggered by                                                              |
| ------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `ride:offer`        | `user:{driverUserId}` (≤3 drivers, ≤5 if boosted)          | `{ rideId, vehicleType, pickup: Place, drop: Place, distanceKm, durationMin, fare, boostAmount, pickupDistanceKm, expiresAt }` | `POST /api/rides`, scheduled-ride dispatch                                |
| `ride:offer:closed` | offered drivers who didn't win                             | `{ rideId, reason: "TAKEN" \| "CANCELLED" \| "EXPIRED" }`                                                                      | accept, cancel, expiry                                                    |
| `ride:accepted`     | `user:{riderId}`                                           | `{ rideId, driver: { name, phone, rating, vehicleType, vehicleNo, vehicleName, lat, lng } }`                                   | accept                                                                    |
| `ride:status`       | `ride:{rideId}` + `user:{riderId}` + `user:{driverUserId}` | `{ rideId, status, at, cancelledBy? }`                                                                                         | every status change                                                       |
| `driver:location`   | `ride:{rideId}`                                            | `{ rideId, lat, lng, heading?, at }`                                                                                           | driver's `driver:location`                                                |
| `rider:location`    | `ride:{rideId}`                                            | `{ rideId, lat, lng, at }`                                                                                                     | `PATCH /api/rides/:id/rider-location` (REST writes first, then announces) |
| `driver:approval`   | `user:{driverUserId}`                                      | `{ status: "APPROVED" \| "REJECTED", reason? }`                                                                                | admin decision                                                            |

The client treats every server event as a hint: it updates the cache, and the next REST fetch is the truth.

### 6.5 Socket server HTTP endpoints

| Endpoint              | Auth                       | Purpose                                                                                                          |
| --------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `POST /internal/emit` | `x-internal-secret` header | `{ rooms: string[], event: ServerEvent, payload }` → `io.to(rooms).emit(event, payload)`; returns `{ ok: true }` |
| `GET /health`         | none                       | `{ ok: true, connections }` (Render health check + wake-up ping)                                                 |

---

## 7. Core Algorithms

### 7.1 Fare (`src/lib/fare.js`, pure function)

```js
export function calculateFare(rule, distanceKm, durationMin, surge = 1) {
  const raw = rule.baseFare + rule.perKm * distanceKm + rule.perMin * durationMin;
  const withSurge = Math.max(rule.minFare, raw) * surge;
  return Math.ceil(withSurge / 100) * 100; // round UP to the whole rupee, in paise
}
```

Example: CAR, 10 km, 20 min → 5000 + 14000 + 3000 = 22000 paise = **₹220**.

**Surge (optional, Phase 8):** for a vehicle type, if `REQUESTED rides created in last 10 min / online drivers > 2` → `surge = 1.5`. Estimate and booking use the same function; the ride stores `surgeMultiplier`.

### 7.2 Matching (`src/lib/matching.js`)

```text
1. Query DriverProfile where:
     isOnline = true, status = APPROVED, vehicleType = requested,
     lastSeenAt >= now - 30 s, lat/lng not null, user.isActive = true,
     and no ride with status in (ACCEPTED, ARRIVED, STARTED)
   plus a cheap bounding box prefilter (pickup ± 0.05° ≈ 5.5 km)
2. Compute haversineKm(pickup, driver) in JS
3. Keep ≤ 5 km, sort ascending, take 3
4. Store their ids in ride.offeredDriverIds, emit ride:offer to each
```

Constants (`MATCH_RADIUS_KM = 5`, `MAX_OFFERS = 3`, `DRIVER_STALE_MS = 30_000`, `OFFER_TIMEOUT_MS = 60_000`) live in `src/lib/constants.js`.

A driver who closes the tab simply stops sending location; after 30 s they're excluded from matching. No need to flip `isOnline` on disconnect.

### 7.3 Haversine

As in the README. Unit-tested against known city pairs (e.g. Delhi → Mumbai ≈ 1150 km).

### 7.4 OSRM (`src/lib/osrm.js`)

```
GET {OSRM_URL}/route/v1/driving/{pickupLng},{pickupLat};{dropLng},{dropLat}?overview=full&geometries=geojson
```

- **Order is lng,lat** (classic bug).
- Returns `{ distanceKm: round(meters/1000, 1 decimal), durationMin: ceil(seconds/60), geometry }`.
- 5 s timeout; `code !== "Ok"` or no route → `UPSTREAM_ERROR` with a friendly message.
- Public demo server only supports car routing, so BIKE/AUTO use the same route and duration. Acceptable for a demo; noted in the README's "what I'd improve".

### 7.5 Nominatim (`src/lib/geocode.js`)

- Server-side only. Sends `User-Agent: {NOMINATIM_USER_AGENT}` (identifies the app; set in env).
- In-memory LRU cache (Map, 500 entries, 24 h TTL) and a simple 1 request/second queue per server instance.
- Search triggers on form submit / Enter, never on each keystroke (Nominatim policy forbids autocomplete on its public server).
- Optional `NOMINATIM_COUNTRY_CODES=in` to bias results.

### 7.6 OTP

`crypto.randomInt(0, 10000).toString().padStart(4, "0")`. Stored on the ride, returned only to the rider while ACCEPTED/ARRIVED, compared with `crypto.timingSafeEqual`.

---

## 8. Security Checklist

| Concern           | Measure                                                                                                                                                                                                                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passwords         | bcryptjs, cost 10. Never returned.                                                                                                                                                                                                                                                                       |
| Sessions          | next-auth JWT in httpOnly cookie; `NEXTAUTH_SECRET` from env.                                                                                                                                                                                                                                            |
| Authorization     | `requireRole()` in every handler; ownership checks on every ride read/write. `proxy.js` only for page redirects.                                                                                                                                                                                         |
| Validation        | Zod on every body, query and socket payload.                                                                                                                                                                                                                                                             |
| Fare tampering    | Fare always computed on server from DB pricing + OSRM.                                                                                                                                                                                                                                                   |
| Race conditions   | Conditional `updateMany` on every transition.                                                                                                                                                                                                                                                            |
| OTP leakage       | OTP only in rider's `RideDTO`; never in socket payloads or driver responses.                                                                                                                                                                                                                             |
| Socket abuse      | JWT handshake, room joins verified, location throttled, payloads validated.                                                                                                                                                                                                                              |
| Internal emit     | Shared secret header, constant-time compare.                                                                                                                                                                                                                                                             |
| Rate limits       | Simple in-memory limiter: register 5/15 min per IP, login 10/15 min per IP+email, geocode 30/min, fare estimate 30/min, ride requests 10/10 min per user, OTP 5 tries/10 min per ride. Best-effort on serverless (each instance has its own memory); a shared store such as Upstash would make it exact. |
| Deactivated users | Refused at login; `requireUser()` re-checks `isActive` from DB on writes.                                                                                                                                                                                                                                |
| Secrets           | `.env` git-ignored; `.env.example` committed; env validated with Zod at startup (`src/lib/env.js`).                                                                                                                                                                                                      |

---

## 9. Folder Structure

```
ridex/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.js                      # pricing, admin, demo users/drivers
├── prisma.config.js                 # Prisma 7 CLI config
├── socket-server/                   # long-running Socket.IO process (same package.json)
│   ├── index.js                     # entry: reads env, creates Prisma, listens on PORT
│   ├── server.js                    # createSocketServer(): auth, rooms, location relay, /internal/emit, /health
│   └── server.test.js               # in-process tests with a fake Prisma
├── scripts/
│   ├── dev.js                       # `npm run dev`: starts Next.js + socket server together
│   └── simulate-driver.js           # moves a fake driver along an OSRM route
├── src/
│   ├── app/
│   │   ├── (auth)/login/page.jsx
│   │   ├── (auth)/register/page.jsx
│   │   ├── rider/
│   │   │   ├── page.jsx             # book: map, search, fare options
│   │   │   ├── ride/[id]/page.jsx   # live tracking, OTP, status, rate
│   │   │   └── history/page.jsx
│   │   ├── driver/
│   │   │   ├── page.jsx             # dashboard: online toggle, offers
│   │   │   ├── onboarding/page.jsx
│   │   │   ├── trip/[id]/page.jsx   # navigate, arrived, OTP, complete
│   │   │   ├── earnings/page.jsx
│   │   │   └── history/page.jsx
│   │   ├── admin/
│   │   │   ├── page.jsx             # stats
│   │   │   ├── drivers/page.jsx
│   │   │   ├── users/page.jsx
│   │   │   └── rides/page.jsx
│   │   ├── api/
│   │   │   ├── auth/register/route.js
│   │   │   ├── auth/[...nextauth]/route.js
│   │   │   ├── me/route.js
│   │   │   ├── socket/token/route.js
│   │   │   ├── geocode/search/route.js
│   │   │   ├── geocode/reverse/route.js
│   │   │   ├── fare/estimate/route.js
│   │   │   ├── rides/route.js                     # GET list, POST create
│   │   │   ├── rides/active/route.js
│   │   │   ├── rides/[id]/route.js
│   │   │   ├── rides/[id]/{accept,reject,arrived,start,complete,cancel,rate}/route.js
│   │   │   ├── driver/{onboard,me,status,location,earnings}/route.js
│   │   │   └── admin/{stats,drivers,drivers/[id],users,users/[id],rides,pricing}/route.js
│   │   ├── layout.jsx
│   │   ├── providers.jsx            # SessionProvider + QueryClientProvider
│   │   └── page.jsx                 # landing → redirect by role
│   ├── components/
│   │   ├── map/                     # MapView (client-only), RouteLine, DriverMarker, LocationPicker
│   │   ├── ride/                    # VehicleCard, FareCard, RideStatusBar, OtpDisplay, RatingForm, OfferCard
│   │   ├── admin/                   # StatCard, DataTable
│   │   └── ui/                      # Button, Input, Card, Badge, Spinner, EmptyState
│   ├── hooks/                       # useSocket, useRide, useDriverLocation, useGeolocation
│   ├── lib/
│   │   ├── prisma.js                # singleton client with adapter-pg
│   │   ├── auth.js                  # next-auth options
│   │   ├── auth-guard.js            # requireUser, requireRole
│   │   ├── roles.js                 # ROLE_HOME, routeDecision() used by proxy.js
│   │   ├── rate-limit.js            # in-memory fixed-window limiter
│   │   ├── api-client.js            # apiFetch() for the browser, unwraps the envelope
│   │   ├── api.js                   # ok(), fail(), handle()
│   │   ├── errors.js                # AppError + error codes (no Next.js imports)
│   │   ├── env.js                   # zod-validated env
│   │   ├── constants.js
│   │   ├── fare.js (+ fare.test.js)
│   │   ├── matching.js / haversine.js (+ tests)
│   │   ├── ride-state.js (+ test)
│   │   ├── ride-dto.js              # toRideDTO(ride, viewer) hides OTP etc.
│   │   ├── rides.js                 # ride service: create, accept, reject, cancel, offers, expiry
│   │   ├── otp.js                   # generateOtp, otpMatches (constant time)
│   │   ├── driver.js                # driver profile helpers + online/offline rules
│   │   ├── osrm.js / geocode.js
│   │   ├── ttl-cache.js             # in-memory cache + 1 req/s throttle for Nominatim
│   │   ├── fare-estimate.js         # estimateFares(): OSRM + pricing + nearby drivers
│   │   ├── pricing.js / map-config.js
│   │   ├── realtime.js              # emitToRooms() → socket server
│   │   ├── socket-events.js         # shared room names + event payload docs
│   │   ├── format.js                # formatINR, formatDistance
│   │   └── validators/              # auth.js, ride.js, driver.js, admin.js, common.js
│   └── proxy.js                     # page protection by role (Next 16)
├── .env.example
├── CLAUDE.md
├── docs/ARCHITECTURE.md             # this file
└── README.md
```

`package.json` scripts:

```json
{
  "dev": "node scripts/dev.js",
  "dev:web": "next dev",
  "dev:socket": "node --watch socket-server/index.js",
  "build": "next build",
  "start": "next start",
  "start:socket": "node socket-server/index.js",
  "lint": "eslint .",
  "test": "vitest run",
  "check": "npm run lint && npm run test",
  "db:migrate": "prisma migrate dev",
  "db:seed": "prisma db seed",
  "db:studio": "prisma studio",
  "simulate:driver": "node scripts/simulate-driver.js",
  "postinstall": "prisma generate"
}
```

---

## 10. Environment Variables

```env
# Database (Neon)
DATABASE_URL=postgresql://...-pooler.../ridex?sslmode=require   # pooled, used at runtime
DIRECT_URL=postgresql://.../ridex?sslmode=require                # direct, used by migrations

# Auth
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=                     # openssl rand -base64 32
GOOGLE_CLIENT_ID=                    # optional
GOOGLE_CLIENT_SECRET=                # optional

# Realtime
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000   # browser → socket server
SOCKET_INTERNAL_URL=http://localhost:4000      # Next.js server → socket server
SOCKET_INTERNAL_SECRET=              # random string, same value on both servers
SOCKET_JWT_SECRET=                   # random string, same value on both servers
CORS_ORIGIN=http://localhost:3000    # socket server only
PORT=4000                            # socket server only

# Maps
OSRM_URL=https://router.project-osrm.org
NOMINATIM_URL=https://nominatim.openstreetmap.org
NOMINATIM_USER_AGENT=RideX-demo/1.0 (your-contact)
NOMINATIM_COUNTRY_CODES=in           # optional
NEXT_PUBLIC_DEFAULT_CENTER=28.6139,77.2090    # map start point (New Delhi)

# Seed
SEED_ADMIN_PASSWORD=
```

---

## 11. Deployment

Step-by-step guide: [DEPLOY.md](DEPLOY.md).

**Primary: one AWS Lightsail server (Ubuntu 24.04).** `deploy/aws/setup.sh` installs Node 22, PM2 and Caddy, writes `.env` with fresh secrets, runs `prisma migrate deploy` + seed, builds, and starts `deploy/aws/ecosystem.config.cjs` (Next.js on :3000, Socket.IO on :4000). Caddy terminates HTTPS (`<ip>.sslip.io` or your own domain) and routes `/socket.io/*` to :4000, everything else to :3000; `/internal/emit` is only reachable on localhost. `deploy/aws/update.sh` pulls, migrates, builds and reloads. One server means no sleeping socket server and a same-origin socket URL.

| Piece               | Where                                                           | Settings                                                                           |
| ------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Next.js + Socket.IO | AWS Lightsail (2 GB, same region as Neon)                       | PM2 processes `ridex-web`, `ridex-socket`; Caddy on 80/443. Firewall: 22, 80, 443. |
| Database            | Neon (free)                                                     | Pooled `DATABASE_URL` for the apps, direct `DIRECT_URL` for migrations.            |
| Alternative         | Vercel (`vercel.json`, `vercel-build`) + Render (`render.yaml`) | Same code; Render free tier sleeps, polling covers it.                             |
| CI                  | GitHub Actions                                                  | On PR: `npm ci`, `prisma generate`, `npm run check`.                               |

---

## 12. Development Roadmap

Each phase ends with a **gate**: `npm run check` is green, the listed manual scenario passes in two browsers, and docs are updated. A phase is not "done" until its gate passes.

| #   | Phase                                   | Scope                                                                                                                                                                                                | Tests added                                        | Gate (manual demo)                                                                                              |
| --- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 0   | **Design approval**                     | This document + CLAUDE.md                                                                                                                                                                            |                                                    | You approve.                                                                                                    |
| 1   | **Foundation**                          | `create-next-app`, Tailwind, ESLint/Prettier, Vitest, Prisma 7 + Neon, full schema + first migration, seed, `lib/api.js`, `lib/env.js`, `lib/prisma.js`, GitHub Actions CI, `.env.example`.          | `api.js` envelope, env parsing                     | `npm run dev` shows a page; `db:seed` creates pricing + admin; CI green.                                        |
| 2   | **Auth & roles**                        | Register (rider/driver), credentials + Google login, JWT callbacks (id, role), `requireUser/requireRole`, `proxy.js` redirects, role layouts with nav, `/api/me`.                                    | validators, role guard                             | Rider, driver, admin each land in their own area; cross-role page and API access is refused.                    |
| 3   | **Maps, search, fare**                  | `MapView` (client-only), pickup/drop by search or map tap, reverse geocode, OSRM route line, `fare.js`, `/api/fare/estimate`, vehicle cards UI.                                                      | fare, OSRM parsing (mocked fetch), geocode cache   | Rider picks two places and sees route, distance, ETA and 3 fares.                                               |
| 4   | **Driver onboarding & approval**        | Onboarding form, admin pending-driver list, approve/reject, driver dashboard, online toggle, location via `PATCH /api/driver/location` (watchPosition every 5 s).                                    | onboarding validator, status rules                 | New driver onboards → admin approves → driver goes online and location appears in DB.                           |
| 5   | **Booking & matching (REST + polling)** | `POST /api/rides`, matching, `ride-state.js`, offers via polling, accept (race-safe), reject, cancel, `rides/active`, lazy expiry, rider "searching" screen with countdown.                          | haversine, matching filter, state machine, OTP gen | Rider books; driver sees offer (polling) and accepts; second driver gets `RIDE_TAKEN`; timeout gives NO_DRIVER. |
| 6   | **Real-time**                           | `socket-server/`, token endpoint, `realtime.js`, `useSocket`, offers/status/location over sockets, ride rooms, `simulate-driver.js`.                                                                 | socket payload validators                          | Rider sees driver marker move smoothly; stopping the socket server falls back to polling without errors.        |
| 7   | **Trip lifecycle & history**            | Arrived, OTP start, complete, fare summary, rating, rider/driver history, driver earnings page.                                                                                                      | rating average math, DTO hides OTP                 | Full ride end to end, rating updates driver average, earnings show the trip.                                    |
| 8   | **Admin dashboard**                     | Stats, users (search, deactivate), rides monitor, optional pricing editor and surge.                                                                                                                 | stats aggregation helpers, surge                   | Admin sees live counts; deactivated user can't log in.                                                          |
| 9   | **Hardening & deploy**                  | Loading/empty/error states, responsive pass (mobile first), rate limits, partial unique index, Playwright golden-path (optional), Vercel + Render + Neon deploy, README update with screenshots/GIF. | e2e golden path (optional)                         | Deployed demo: rider and driver on two phones complete a ride.                                                  |

Phases 1 and 2 map to README week 1, 3 to week 2, 4–5 to week 3, 6–7 to week 4, 8 to week 5 and 9 to week 6.

---

## 13. README Gaps and Contradictions (and how this doc resolves them)

| #   | README says / misses                                                      | Problem                                                                                                                                                                                      | Resolution                                                                          |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | Next.js 14                                                                | 14.x is listed as **unsupported** on nextjs.org/support-policy (16 is Active LTS, 15 gets security fixes only until 31 Jan 2027). Also react-leaflet 5 needs React 19, which 14 doesn't use. | Decided: Next.js 16.                                                                |
| 2   | "NextAuth (Auth.js)"                                                      | Auth.js v5 is still beta (and the project is now maintained by the Better Auth team).                                                                                                        | next-auth **v4.24** (stable, supports Next 14–16).                                  |
| 3   | Prisma, `prisma migrate dev` seeds                                        | Prisma 7 requires a driver adapter, `prisma.config.js`, an explicit generator `output`, and no longer auto-seeds.                                                                            | Setup in §4.3; explicit `db:seed`.                                                  |
| 4   | `PricingRule` columns are `Int` but per-min rates are 0.5 / 1.5           | Can't store fractional rupees in Int.                                                                                                                                                        | All pricing in paise (50, 150).                                                     |
| 5   | "Keep it to 6 tables"                                                     | Only 5 are listed.                                                                                                                                                                           | 5 tables. Payment/SavedPlace/PromoCode stay optional.                               |
| 6   | Google login + DB                                                         | NextAuth's DB adapter would need Account/Session/VerificationToken tables.                                                                                                                   | JWT strategy, no adapter; `signIn` callback upserts the User (role RIDER).          |
| 7   | "API → Socket server: notify drivers"                                     | No mechanism or auth described; socket connections unauthenticated.                                                                                                                          | `/internal/emit` with shared secret; JWT socket handshake.                          |
| 8   | "If nobody accepts in 60 s → NO_DRIVER"                                   | Nothing can run a 60 s timer on Vercel.                                                                                                                                                      | Lazy expiry on read + accept refuses stale rides + client countdown.                |
| 9   | Driver can "Accept / Reject", nearest 3 get offers                        | No reject endpoint; offers not recorded, so any driver could accept any ride and other drivers' offers never close.                                                                          | `offeredDriverIds` column, `POST /reject`, `ride:offer:closed`.                     |
| 10  | Cancel only from REQUESTED/ACCEPTED by rider                              | No driver cancel, no no-show cancel at pickup, no record of who cancelled.                                                                                                                   | State table §3.1, `cancelledBy`, `cancelReason`.                                    |
| 11  | Endpoint list                                                             | Missing: earnings, admin users/rides/stats, geocode, active ride, `me`, socket token, reject. Needed by the stated features.                                                                 | Added in §5.                                                                        |
| 12  | Nominatim "free geocoding"                                                | Usage policy: max 1 req/s, identifying User-Agent, caching required, **no autocomplete**. Direct browser calls risk getting blocked.                                                         | Server proxy with cache + throttle; search on submit.                               |
| 13  | OSRM per vehicle                                                          | Public OSRM only offers car routing; it's a fair-use demo server.                                                                                                                            | Same route for all types; one call per estimate; 5 s timeout and friendly error.    |
| 14  | Build plan: approval in week 5, matching in week 3                        | Matching needs approved drivers; testing only in week 6.                                                                                                                                     | Approval moved to Phase 4; tests every phase.                                       |
| 15  | `DriverProfile.rating @default(5)`                                        | Can't compute a correct running average without a count; new drivers look perfect.                                                                                                           | `ratingAvg` + `ratingCount`; show "New" when count is 0.                            |
| 16  | Admin "user management" (your goal)                                       | No field to block a user.                                                                                                                                                                    | `User.isActive`.                                                                    |
| 17  | Rider and driver signup                                                   | Unclear whether one account can be both; Google users have no role choice.                                                                                                                   | One role per account. Google → RIDER. Drivers register with the form.               |
| 18  | Separate `socket-server/package.json`                                     | Socket server needs Prisma too; two installs and two generated clients.                                                                                                                      | One `package.json`; socket server shares the Prisma client and event names.         |
| 19  | Render free tier                                                          | Sleeps when idle; first connection can take ~30–60 s.                                                                                                                                        | Polling fallback + `/health` ping on page load.                                     |
| 20  | Login rate limiting                                                       | In-memory limits are per serverless instance.                                                                                                                                                | Accept as best-effort for the demo; mention Redis/Upstash as the production answer. |
| 21  | `driverId` in Ride references `DriverProfile`, Rating has no rider/driver | Awkward to query "ratings for driver X".                                                                                                                                                     | Rating stores `riderId` and `driverId`.                                             |

---

## 14. Decisions Assumed (tell me if you want any changed)

1. One role per account (rider OR driver OR admin).
2. Cash only; `paymentMethod` enum leaves room for a mock online payment later.
3. Fare is fixed upfront at booking; not recalculated at completion.
4. Driver keeps 100% of the fare (no platform commission yet).
5. Offers go to up to 3 nearest drivers at once, one round only (no re-offer to the next 3).
6. No cancellation fees.
7. Surge pricing and admin pricing editor are optional (Phase 8).
8. Indian context: ₹, paise, Indian mobile number format, default map center New Delhi.
