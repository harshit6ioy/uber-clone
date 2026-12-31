# 🚖 RideX: Uber Clone (Next.js, Fresher-Friendly Edition)

A ride-hailing app where **riders** book rides, **drivers** accept them, and the rider sees the driver's live location on a map.

This version is intentionally **Uber-like but simple**: every tool is free, beginner-friendly, and easy to explain in an interview. No Redis, no microservices, no Kubernetes. Only what you can build, run, and defend.

> Educational project. Not affiliated with Uber.

**Status:** all 9 build phases are done: auth with roles, map booking with real routes and fares, driver matching, live tracking over Socket.IO with a polling fallback, OTP start, ratings, earnings and an admin dashboard. Deploy guide: [docs/DEPLOY.md](docs/DEPLOY.md). Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Interview guide to the code: [docs/CODE_WALKTHROUGH.md](docs/CODE_WALKTHROUGH.md).

| Live tracking                                                                        | Trip complete and rating                                                          |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| ![Rider watching the driver approach on the map](docs/screenshots/live-tracking.jpg) | ![Rider fare summary and 4-star rating](docs/screenshots/rider-trip-complete.jpg) |

| Admin overview                                                                       | On a phone                                                                              |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| ![Admin dashboard with revenue and ride counts](docs/screenshots/admin-overview.jpg) | ![Rider booking, driver OTP entry and earnings on a phone](docs/screenshots/mobile.jpg) |

---

## Table of Contents

1. [What You Will Build](#1-what-you-will-build)
2. [Tech Stack (and Why)](#2-tech-stack-and-why)
3. [What You Need Before Starting](#3-what-you-need-before-starting)
4. [System Design](#4-system-design)
5. [Ride Lifecycle](#5-ride-lifecycle)
6. [Database Schema](#6-database-schema)
7. [API Endpoints](#7-api-endpoints)
8. [Real-Time Tracking](#8-real-time-tracking)
9. [Driver Matching (Simple Version)](#9-driver-matching-simple-version)
10. [Fare Calculation](#10-fare-calculation)
11. [Folder Structure](#11-folder-structure)
12. [Environment Variables](#12-environment-variables)
13. [Getting Started](#13-getting-started)
14. [Build Plan (Week by Week)](#14-build-plan-week-by-week)
15. [What I Skipped and How I'd Scale It](#15-what-i-skipped-and-how-id-scale-it)
16. [Interview Q&A Cheat Sheet](#16-interview-qa-cheat-sheet)

---

## 1. What You Will Build

### Rider

- Sign up / login (email + password, Google)
- Pick pickup and drop-off on a map (with address search)
- See distance, ETA and fare for Bike / Auto / Car
- Request a ride and see the driver coming **live**
- Add a **+₹10 / +₹20 / +₹30 boost** to get a driver faster
- **Schedule a ride** for later (30 min to 7 days ahead)
- See nearby drivers' average rating while choosing, and the assigned driver's **recent reviews** while waiting
- **Call the driver** during the ride (numbers are hidden again once the ride ends)
- Ride history and rating of the driver

### Driver

- Sign up as driver, add vehicle details
- Go **Online / Offline**
- Receive a ride request, **Accept / Reject**
- See the rider's **live location** while heading to pickup, and call them
- Update trip status: Arrived → Start (OTP) → Complete
- See earnings

### Admin (basic)

- Approve drivers
- View all rides and users

### Core "Uber" Features Covered

| Feature                            | Included    | How                                                    |
| ---------------------------------- | ----------- | ------------------------------------------------------ |
| Live map                           | Yes         | Leaflet + OpenStreetMap                                |
| Live driver tracking               | Yes         | Socket.IO                                              |
| Live rider location (until pickup) | Yes         | REST every 5 s + Socket.IO announce                    |
| Scheduled rides                    | Yes         | `SCHEDULED` status, lazy dispatch 10 min before pickup |
| Fare boost                         | Yes         | +₹10/20/30, offered to more drivers                    |
| Masked phone numbers               | Yes         | Shared only while the ride is active                   |
| Nearby driver matching             | Yes         | Haversine distance                                     |
| Fare estimate                      | Yes         | Base + per km + per min                                |
| Ride state machine                 | Yes         | Enum + validated transitions                           |
| OTP ride start                     | Yes         | 4-digit code                                           |
| Ratings                            | Yes         | 1-5 stars                                              |
| Payments                           | Mock / Cash | Optional Stripe/Razorpay test mode                     |

---

## 2. Tech Stack (and Why)

| Layer            | Tool                                                                                   | Why it's fresher-friendly                           |
| ---------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Framework        | **Next.js 16 (App Router) + JavaScript**                                               | Frontend + backend in one project                   |
| Styling          | **Tailwind CSS** + a few colour tokens                                                 | Fast UI; light/dark theme by swapping CSS variables |
| Maps             | **Leaflet + react-leaflet + OpenStreetMap**                                            | Free, **no credit card or API key**                 |
| Routing / ETA    | **OSRM public API**                                                                    | Free route, distance, duration                      |
| Address search   | **Nominatim (OpenStreetMap)**                                                          | Free geocoding                                      |
| Database         | **PostgreSQL (Neon / Supabase free tier)**                                             | Relational, interview-standard                      |
| ORM              | **Prisma**                                                                             | Easy schema, readable queries                       |
| Auth             | **NextAuth (Auth.js)**                                                                 | Credentials + Google login built in                 |
| Real-time        | **Socket.IO** (small separate Node server)                                             | Easy events, well known                             |
| Validation       | **Zod**                                                                                | Simple request validation                           |
| State / fetching | **TanStack Query**                                                                     | Less boilerplate                                    |
| Deployment       | AWS Lightsail (one server: Next.js + Socket.IO behind Caddy HTTPS), or Vercel + Render | Simple, no containers                               |

**Deliberately NOT used:** Redis, BullMQ, Kafka, Docker/K8s, microservices, Stripe Connect. Mention them in interviews as _future improvements_ (see section 15).

> **Heads-up:** RideX deploys to one AWS Lightsail server where both Node processes run side by side under PM2. If you host on Vercel instead, note that Vercel can't keep WebSocket connections open, so the Socket.IO server must run as a separate small Node app (Render/Railway). Fallback if you want zero extra servers: **poll every 3 seconds** with `setInterval`/TanStack Query `refetchInterval`. It's less elegant but fully works for a demo.

---

## 3. What You Need Before Starting

### Knowledge

- JavaScript basics, React + hooks
- Next.js basics (pages, route handlers)
- SQL basics (tables, joins) and what an ORM does
- REST APIs and JWT/session concept

### Accounts (all free)

| Service              | For                                                     |
| -------------------- | ------------------------------------------------------- |
| Neon or Supabase     | PostgreSQL database                                     |
| Google Cloud Console | Google OAuth (optional)                                 |
| AWS (Lightsail)      | One server for the app + Socket.IO (or Vercel + Render) |
| GitHub               | Code + CI                                               |

### Tools

- Node.js 20+, Git, VS Code
- Postman / Thunder Client for API testing

No Google Maps key, no paid APIs.

---

## 4. System Design

### Architecture

```mermaid
flowchart LR
    R[Rider Browser] --> N[Next.js App<br/>Pages + API Routes]
    D[Driver Browser] --> N
    A[Admin] --> N
    R <-->|live events| S[Socket.IO Server]
    D <-->|live events| S
    N --> DB[(PostgreSQL<br/>via Prisma)]
    S --> DB
    N --> OSRM[OSRM: routes]
    N --> NOM[Nominatim: search]
```

### Components

| Component            | Responsibility                                          |
| -------------------- | ------------------------------------------------------- |
| **Next.js app**      | UI, authentication, REST API (rides, drivers, fare)     |
| **Socket.IO server** | Driver location pushes, ride offers, status updates     |
| **PostgreSQL**       | Users, drivers, rides, ratings (single source of truth) |
| **OSRM / Nominatim** | Route distance/time and address search                  |

### Design Decisions (say these in interviews)

- **Monolith first:** one codebase is easier to build and debug; split services only when needed.
- **DB as source of truth:** the driver's latest location is stored on the `DriverProfile` row (updated every ~5s). Simple, works well for hundreds of drivers.
- **Server-side fare calculation:** never trust the fare sent by the client.
- **State machine for rides:** prevents invalid jumps (e.g. COMPLETED → REQUESTED).

---

## 5. Ride Lifecycle

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> ACCEPTED: driver accepts
    REQUESTED --> CANCELLED: rider cancels
    REQUESTED --> NO_DRIVER: timeout
    ACCEPTED --> ARRIVED
    ACCEPTED --> CANCELLED
    ARRIVED --> STARTED: OTP verified
    STARTED --> COMPLETED
    COMPLETED --> [*]
```

### Booking Sequence

```mermaid
sequenceDiagram
    participant R as Rider
    participant API as Next.js API
    participant S as Socket Server
    participant D as Driver
    R->>API: POST /api/rides (pickup, drop, vehicle)
    API->>API: Get route (OSRM) + calculate fare
    API->>API: Save ride (REQUESTED) + find nearby drivers
    API->>S: Notify nearest drivers
    S->>D: ride:offer
    D->>API: POST /api/rides/:id/accept
    API->>S: ride:accepted
    S->>R: driver details
    loop every 5 sec
        D->>S: driver:location
        S->>R: driver:location
    end
    D->>API: start (OTP) then complete
    API->>R: Fare summary + rate driver
```

---

## 6. Database Schema

Keep it to **6 tables**. Easy to draw on a whiteboard.

```prisma
enum Role          { RIDER DRIVER ADMIN }
enum VehicleType   { BIKE AUTO CAR }
enum RideStatus    { REQUESTED ACCEPTED ARRIVED STARTED COMPLETED CANCELLED NO_DRIVER }
enum DriverStatus  { PENDING APPROVED REJECTED }

model User {
  id        String   @id @default(cuid())
  name      String
  email     String   @unique
  password  String?              // hashed (bcrypt), null for Google users
  phone     String?
  role      Role     @default(RIDER)
  createdAt DateTime @default(now())
  driver    DriverProfile?
  rides     Ride[]   @relation("RiderRides")
}

model DriverProfile {
  id          String       @id @default(cuid())
  userId      String       @unique
  user        User         @relation(fields: [userId], references: [id])
  status      DriverStatus @default(PENDING)
  isOnline    Boolean      @default(false)
  vehicleType VehicleType
  vehicleNo   String
  vehicleName String
  lat         Float?                // last known location
  lng         Float?
  lastSeenAt  DateTime?
  rating      Float        @default(5)
  rides       Ride[]
}

model Ride {
  id            String     @id @default(cuid())
  riderId       String
  rider         User       @relation("RiderRides", fields: [riderId], references: [id])
  driverId      String?
  driver        DriverProfile? @relation(fields: [driverId], references: [id])
  status        RideStatus @default(REQUESTED)
  vehicleType   VehicleType
  pickupLat     Float
  pickupLng     Float
  pickupAddress String
  dropLat       Float
  dropLng       Float
  dropAddress   String
  distanceKm    Float
  durationMin   Int
  fare          Int                  // store money as integer (paise/cents)
  otp           String
  paymentMethod String     @default("CASH")
  requestedAt   DateTime   @default(now())
  startedAt     DateTime?
  completedAt   DateTime?
  rating        Rating?
}

model Rating {
  id       String  @id @default(cuid())
  rideId   String  @unique
  ride     Ride    @relation(fields: [rideId], references: [id])
  score    Int
  comment  String?
}

model PricingRule {
  id          String      @id @default(cuid())
  vehicleType VehicleType @unique
  baseFare    Int
  perKm       Int
  perMin      Int
  minFare     Int
}
```

**Optional extras later:** `Payment`, `SavedPlace`, `PromoCode`.

---

## 7. API Endpoints

Use Next.js **Route Handlers** (`app/api/.../route.js`) and validate input with **Zod**.

| Method | Endpoint                  | Who          | Purpose                            |
| ------ | ------------------------- | ------------ | ---------------------------------- |
| POST   | `/api/auth/register`      | Public       | Create rider/driver account        |
| POST   | `/api/auth/[...nextauth]` | Public       | Login (NextAuth)                   |
| POST   | `/api/fare/estimate`      | Rider        | Fare for all vehicle types         |
| POST   | `/api/rides`              | Rider        | Request a ride                     |
| GET    | `/api/rides/:id`          | Rider/Driver | Ride details                       |
| GET    | `/api/rides`              | Rider/Driver | Ride history                       |
| POST   | `/api/rides/:id/cancel`   | Rider        | Cancel                             |
| POST   | `/api/rides/:id/rate`     | Rider        | Rate driver                        |
| POST   | `/api/driver/onboard`     | Driver       | Submit vehicle info                |
| PATCH  | `/api/driver/status`      | Driver       | Online / Offline                   |
| PATCH  | `/api/driver/location`    | Driver       | Save location (fallback to socket) |
| POST   | `/api/rides/:id/accept`   | Driver       | Accept ride                        |
| POST   | `/api/rides/:id/arrived`  | Driver       | Mark arrived                       |
| POST   | `/api/rides/:id/start`    | Driver       | Start (OTP required)               |
| POST   | `/api/rides/:id/complete` | Driver       | Complete trip                      |
| GET    | `/api/admin/drivers`      | Admin        | Pending drivers                    |
| PATCH  | `/api/admin/drivers/:id`  | Admin        | Approve / reject                   |

### Response Format

```json
{ "success": true, "data": {}, "error": null }
```

### Important rule: accepting a ride safely

Two drivers may tap Accept at the same time. Use a conditional update so only one wins:

```js
const result = await prisma.ride.updateMany({
  where: { id: rideId, status: "REQUESTED", driverId: null },
  data: { status: "ACCEPTED", driverId },
});
if (result.count === 0) return error("Ride already taken");
```

---

## 8. Real-Time Tracking

### Socket Events

| Event             | From → To       | Payload                          |
| ----------------- | --------------- | -------------------------------- |
| `driver:location` | Driver → Server | `{ lat, lng }` every ~5 s        |
| `driver:location` | Server → Rider  | `{ rideId, lat, lng }`           |
| `ride:offer`      | Server → Driver | `{ rideId, pickup, drop, fare }` |
| `ride:accepted`   | Server → Rider  | driver + vehicle info            |
| `ride:status`     | Server → Both   | `{ rideId, status }`             |

### Rooms

- `user:{userId}`: private messages
- `ride:{rideId}`: rider + assigned driver

### Driver-side location (browser)

```js
navigator.geolocation.watchPosition((pos) => {
  socket.emit("driver:location", {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
  });
});
```

> Testing tip: use Chrome DevTools → Sensors to fake GPS, and a small **driver simulator script** that moves a dot along a route.

---

## 9. Driver Matching (Simple Version)

No Redis needed. Use the **Haversine formula** on online, approved drivers.

```text
1. Rider requests ride (status = REQUESTED)
2. Fetch drivers where isOnline = true, status = APPROVED,
   vehicleType matches, lastSeenAt within last 30 s, not on a ride
3. Calculate Haversine distance from pickup to each driver
4. Keep drivers within 5 km, sort by distance
5. Send ride:offer to the nearest 3 drivers (first to accept wins)
6. If nobody accepts in 60 s -> status = NO_DRIVER
```

```js
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
```

---

## 10. Fare Calculation

```
fare = max(minFare, baseFare + perKm * distanceKm + perMin * durationMin)
```

| Vehicle | Base | Per km | Per min | Min fare |
| ------- | ---- | ------ | ------- | -------- |
| Bike    | 20   | 6      | 0.5     | 30       |
| Auto    | 30   | 10     | 1       | 50       |
| Car     | 50   | 14     | 1.5     | 90       |

- Distance and duration come from **OSRM**.
- Store pricing in the `PricingRule` table so it's editable.
- **Bonus (easy to explain):** simple surge. If `requests / onlineDrivers > 2` in the last 10 minutes, multiply by 1.5.

---

## 11. Folder Structure

```
ridex/
├── prisma/
│   ├── schema.prisma
│   └── seed.js                  # pricing rules + admin user
├── socket-server/               # separate small Node app
│   ├── index.js
│   └── package.json
├── src/
│   ├── app/
│   │   ├── (auth)/login/ register/
│   │   ├── rider/               # book, ride/[id], history
│   │   ├── driver/              # dashboard, onboarding, trip/[id]
│   │   ├── admin/
│   │   └── api/
│   │       ├── auth/ rides/ driver/ fare/ admin/
│   ├── components/
│   │   ├── map/ (MapView, RouteLine, DriverMarker)
│   │   ├── ride/ (VehicleCard, FareCard, RideStatusBar)
│   │   └── ui/
│   ├── lib/
│   │   ├── prisma.js
│   │   ├── auth.js
│   │   ├── osrm.js              # route helper
│   │   ├── geocode.js           # Nominatim helper
│   │   ├── fare.js
│   │   ├── matching.js          # haversine + nearby drivers
│   │   └── validators.js        # zod schemas
│   └── hooks/ (useSocket, useRide)
├── .env.example
└── README.md
```

---

## 12. Environment Variables

Every variable, with comments, is in [`.env.example`](.env.example). The important ones:

```env
DATABASE_URL=postgresql://user:pass@host/ridex        # pooled URL (app + socket server)
DIRECT_URL=postgresql://user:pass@host/ridex          # direct URL (migrations)
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=generate_with_openssl_rand_base64_32
SEED_ADMIN_PASSWORD=choose_one                        # admin@ridex.dev

NEXT_PUBLIC_SOCKET_URL=http://localhost:4000          # browser → socket server
SOCKET_INTERNAL_URL=http://localhost:4000             # Next.js → socket server
SOCKET_JWT_SECRET=random_string                       # same on both servers
SOCKET_INTERNAL_SECRET=random_string                  # same on both servers
CORS_ORIGIN=http://localhost:3000                     # socket server only

GOOGLE_CLIENT_ID=                                     # optional
GOOGLE_CLIENT_SECRET=
```

No map keys required.

---

## 13. Getting Started

Requires **Node.js 20.19+** (22 recommended) and a PostgreSQL database (Neon free tier, or local Postgres 16).

```bash
# 1. Clone and install (postinstall runs `prisma generate`)
git clone https://github.com/<you>/ridex.git
cd ridex
npm install

# 2. Env
cp .env.example .env     # set DATABASE_URL, DIRECT_URL, NEXTAUTH_SECRET, SEED_ADMIN_PASSWORD,
                         # SOCKET_JWT_SECRET, SOCKET_INTERNAL_SECRET

# 3. Database (Prisma 7 does not seed automatically)
npm run db:migrate
npm run db:seed

# 4. Run the app: starts Next.js (:3000) and the socket server (:4000) together
npm run dev

# Quality gate (lint + tests)
npm run check
```

Seeded accounts (dev only): `admin@ridex.dev` (password from `SEED_ADMIN_PASSWORD`), `rider@ridex.dev`, `driver.bike@ridex.dev`, `driver.auto@ridex.dev`, `driver.car@ridex.dev` (password `Password@123`).

Health check: http://localhost:3000/api/health

Open http://localhost:3000. Use **two browsers** (or one normal + one incognito): one as rider, one as driver.

No second person to play the driver? Run a fake driver that drives real roads:

```bash
npm run simulate:driver -- --email driver.car@ridex.dev --auto-accept
```

To put it online on AWS (one Lightsail server + Neon), follow [docs/DEPLOY.md](docs/DEPLOY.md).

---

## 14. Build Plan (Week by Week)

| Week  | Goal                                                                   | Outcome                      |
| ----- | ---------------------------------------------------------------------- | ---------------------------- |
| **1** | Setup, Prisma schema, auth (rider/driver/admin roles)                  | Login works with roles       |
| **2** | Leaflet map, address search, OSRM route, fare estimate                 | Rider can see route + prices |
| **3** | Create ride, driver online toggle, nearby matching, accept ride        | Ride gets assigned           |
| **4** | Socket.IO live tracking, status updates, OTP start, complete           | Full ride flow live          |
| **5** | Ratings, history, admin approval, polish UI, error handling            | Feature complete             |
| **6** | Tests, deploy, README with screenshots / demo GIF, record a demo video | Interview-ready              |

### MVP Checklist

- [x] Register / login with roles
- [x] Map with pickup + drop selection
- [x] Fare estimate
- [x] Request ride
- [x] Driver online + accept
- [x] Live driver location on rider's map
- [x] OTP start + complete
- [x] Ride history + rating

---

## 15. What I Skipped and How I'd Scale It

Knowing the _next step_ impresses interviewers more than over-building.

| Simplified here                   | Production approach                                         |
| --------------------------------- | ----------------------------------------------------------- |
| Driver location in Postgres       | **Redis GEO** (`GEOADD`/`GEOSEARCH`) for fast nearby search |
| Haversine over all online drivers | PostGIS spatial index or **H3 / geohash** cells             |
| Single Socket.IO server           | Multiple servers + **Redis adapter**                        |
| Matching inside API request       | **Queue (BullMQ / Kafka)** + dedicated matching service     |
| Cash / mock payments              | Stripe / Razorpay with **webhooks + idempotency keys**      |
| Simple surge rule                 | Demand/supply per map cell, updated every minute            |
| Monolith                          | Split matching, payments, notifications into services       |
| Public OSRM / Nominatim           | Self-hosted or Google/Mapbox for reliability and SLAs       |
| No push notifications             | Firebase Cloud Messaging                                    |

---

## 16. Interview Q&A Cheat Sheet

**Q: Why a monolith?**
Faster to build and debug; clear module boundaries (`lib/matching`, `lib/fare`) make splitting later easy.

**Q: How do you find nearby drivers?**
Drivers send location every ~5 s. I filter online, approved drivers by vehicle type and recent `lastSeenAt`, compute Haversine distance, sort, and offer to the nearest few. At scale I'd use Redis GEO or H3.

**Q: What if two drivers accept the same ride?**
A conditional `updateMany` (`WHERE status = REQUESTED AND driverId IS NULL`). Only one update succeeds; the other gets "already taken."

**Q: How does live tracking work?**
Driver browser uses the Geolocation API → emits over WebSocket → server forwards to the `ride:{id}` room → rider's map marker moves.

**Q: How do you stop invalid ride states?**
A state machine: each endpoint checks the current status is an allowed predecessor before updating.

**Q: Why OTP to start a ride?**
Makes sure the right passenger boards the right car.

**Q: How do you secure the app?**
Hashed passwords (bcrypt), NextAuth sessions, role checks on every route, Zod validation, fare computed on the server, rate limiting on login.

**Q: Why store money as integers?**
Floats cause rounding errors; integers (paise/cents) are exact.

**Q: How would you handle 1 million users?**
Redis GEO for locations, Socket.IO with Redis adapter, queue-based matching, DB read replicas, shard by city, CDN for static assets.

**Q: Biggest challenge you faced?**
(Suggested story: handling race conditions on ride acceptance, or keeping location updates smooth without overloading the DB.)

---

## Contributing

Fork → branch → commit (Conventional Commits) → PR.

## License

MIT © Your Name
