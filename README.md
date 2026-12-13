# 🚖 RideX: Uber Clone (Next.js)

A ride-hailing app where **riders** book rides, **drivers** accept them, and the rider watches the driver arrive on a live map. Its main idea is **fair pricing**: the price is locked and signed before booking, and fare disputes are settled automatically from recorded evidence.

> Educational project. Not affiliated with Uber. Payments run in **Razorpay test mode** only.

---

## Table of Contents
1. [Features](#1-features)
2. [Tech Stack](#2-tech-stack)
3. [Architecture](#3-architecture)
4. [Ride Lifecycle](#4-ride-lifecycle)
5. [Fair Pricing and Dispute Handling](#5-fair-pricing-and-dispute-handling)
6. [Payments](#6-payments)
7. [Driver Matching](#7-driver-matching)
8. [Real-Time Tracking](#8-real-time-tracking)
9. [Database Schema](#9-database-schema)
10. [API Reference](#10-api-reference)
11. [Project Structure](#11-project-structure)
12. [API Keys: What You Need](#12-api-keys-what-you-need)
13. [Getting Started](#13-getting-started)
14. [Testing the Full Flow](#14-testing-the-full-flow)
15. [Security Notes](#15-security-notes)
16. [Known Limitations and Scaling Path](#16-known-limitations-and-scaling-path)
17. [Interview Cheat Sheet](#17-interview-cheat-sheet)

---

## 1. Features

**Rider**: sign up, search pickup and drop (Google Places), see traffic-aware prices for Bike / Auto / Car, book with a locked price, watch the driver live, share an OTP to start the trip, pay cash or online, rate the driver, report a fare problem.

**Driver**: sign up with vehicle details, wait for admin approval, go online/offline, receive nearby requests, accept, mark arrived (GPS must be within 300 m of pickup), start with the rider's OTP, complete, see wallet and rating.

**Admin**: approve or reject drivers.

**Platform**: signed fare quotes, surge pricing with explicit rider consent, immutable event log, GPS breadcrumbs, double-entry style ledger, 20% commission, evidence-based dispute auto-resolution, AI-written fare explanations and dispute summaries (optional).

---

## 2. Tech Stack

| Layer | Tool |
|---|---|
| Framework | Next.js 14 (App Router) + TypeScript |
| UI | Tailwind CSS |
| Maps, search | Google Maps JavaScript API + Places (browser key) |
| Routing, traffic ETA | Google **Routes API** (server key) |
| Database | PostgreSQL + Prisma |
| Auth | NextAuth (credentials, JWT sessions) + bcrypt |
| Real time | Socket.IO (separate small Node server) with a polling fallback |
| Payments | Razorpay (test mode) |
| AI text | OpenRouter (explanations and summaries only) |
| Validation | Zod |
| Tests | Vitest |

---

## 3. Architecture

```mermaid
flowchart LR
    R[Rider browser] --> N[Next.js app<br/>pages + API routes]
    D[Driver browser] --> N
    A[Admin browser] --> N
    R <-->|live events| S[Socket.IO server]
    D <-->|live events| S
    N -->|POST /internal/emit| S
    N --> DB[(PostgreSQL)]
    N --> G[Google Routes API]
    N --> P[Razorpay]
    N --> O[OpenRouter LLM]
```

- **Monolith first.** Pricing, matching, disputes and payments are separate modules under `src/lib`, so each can become a service later.
- **The server is the source of truth for money.** The client never sends a price, only a `quoteId`.
- **Realtime is best effort.** The API pushes events to the socket server, and the pages also poll every 4 s, so the app still works if the socket server is down.

### Why OpenRouter is not used for routing
OpenRouter is an LLM gateway. It cannot compute a road route, and an LLM guessing a route would be wrong and unsafe for pricing. Routes, distance and traffic ETA come from the **Google Routes API**. OpenRouter is used only for language tasks: explaining a fare in two friendly sentences and summarising a dispute for an admin. If the key is missing or the call fails, the app falls back to a fixed sentence, so nothing depends on the LLM.

---

## 4. Ride Lifecycle

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> ACCEPTED: driver accepts
    REQUESTED --> CANCELLED
    REQUESTED --> NO_DRIVER
    ACCEPTED --> ARRIVED: within 300 m of pickup
    ACCEPTED --> CANCELLED
    ARRIVED --> STARTED: OTP verified
    ARRIVED --> CANCELLED
    STARTED --> COMPLETED
    COMPLETED --> [*]
```

Every transition uses a conditional update (`WHERE status = <expected>`), so two requests can never push a ride into an invalid or duplicated state. Accepting a ride is the same: only one driver's update succeeds.

```mermaid
sequenceDiagram
    participant R as Rider
    participant API as Next.js API
    participant S as Socket server
    participant D as Driver
    R->>API: POST /api/fare/quote
    API->>API: Google Routes (1 call), signed quotes per vehicle
    R->>API: POST /api/rides (quoteId, surge consent)
    API->>API: verify signature, burn quote, create ride
    API->>S: ride:offer to nearest drivers
    D->>API: POST /api/rides/:id/accept
    loop every 5 s
        D->>API: PATCH /api/driver/location
        API->>S: driver:location to rider
    end
    D->>API: arrived, start (OTP), complete
    API->>R: final fare, pay, rate, dispute
```

---

## 5. Fair Pricing and Dispute Handling

Most disputes happen when the price changes after the rider agreed. RideX avoids that by **locking the price before the ride and recording evidence during it**.

### 5.1 Signed, expiring fare quote
- `POST /api/fare/quote` makes **one** Google Routes call and creates a `FareQuote` per vehicle type.
- Each quote stores the breakdown (base, distance, time, surge, booking fee), the pricing-rule version and an HMAC **signature** over the key fields.
- A quote is valid for 3 minutes, can be used **once**, and is verified on booking. A tampered price is rejected.

### 5.2 Rules for traffic, surge and changes

| Situation | Rule |
|---|---|
| Traffic gets worse after booking | Rider still pays the quoted fare |
| Traffic is heavy **before** booking | Reflected in the quote through the traffic-aware duration and a surge step |
| High demand | Surge from requests / online drivers over 10 min, in 0.25 steps, capped at 2x |
| Surge above 1x | Rider must tick a consent box. The API refuses to book without it, and the time is stored |
| Driver takes a detour | Fare does not increase, the rider can dispute |
| Rider makes the driver wait | Waiting fee after 3 min grace at ₹2/min, capped at +20% of the quote |

### 5.3 Evidence recorded for every ride
- `RideEvent`: append-only timestamps (requested, accepted, arrived, started, completed, cancelled, paid).
- `RideLocation`: driver GPS breadcrumbs every ~5 s while on a ride.
- The signed quote, pricing version and surge acknowledgement.
- `LedgerEntry`: append-only money records (fare, commission, refund).

### 5.4 Auto-resolution (`src/lib/disputes.ts`)
A rider can raise a dispute within 48 hours (max 2 per ride). Rules run first, and the LLM only writes the summary.

| Reason | Evidence check | Outcome |
|---|---|---|
| Any | Trip never started | Full refund if paid |
| OVERCHARGED | Charged more than quote + justified waiting fee | Refund the difference |
| OVERCHARGED | Surge applied without recorded consent | Refund the surge amount |
| OVERCHARGED | Fare equals the locked quote | Rejected, with an explanation |
| DETOUR | GPS strayed more than 2 km from the planned route | 25% refund |
| DETOUR | GPS stayed on route | Rejected |
| NO_SHOW | No ARRIVED event or no GPS within 300 m of pickup | Full refund |
| OTHER, or not enough GPS data, or refund call failed | | Sent to admin review |

Online refunds go through the Razorpay Refund API and are written to the ledger.

---

## 6. Payments

1. Driver completes the trip. The server computes the final fare (quote + capped waiting fee) and creates a `Payment`.
2. **Cash**: marked paid, and the platform commission is deducted from the driver wallet.
3. **Online**: the rider taps Pay. The server creates a Razorpay **order using the amount from the database**, never from the client.
4. After checkout the server verifies the **signature**. The **webhook** (`payment.captured` / `order.paid`) is the source of truth. Both paths are idempotent.
5. Settlement (`settleRide`) writes ledger entries once per ride: rider debit, driver share (80%), platform commission (20%).

Money is stored as integer **paise**, never floats.

---

## 7. Driver Matching

1. On booking, find drivers that are APPROVED, online, same vehicle type, seen in the last 30 s, and not on another ride.
2. Compute Haversine distance to pickup, keep drivers within 5 km, sort nearest first.
3. Notify the nearest 3 (socket event, plus drivers also poll `/api/driver/offers`).
4. The first valid accept wins through a conditional database update.

---

## 8. Real-Time Tracking

The Socket.IO server authenticates each connection with a short-lived **HMAC-signed token** from `/api/socket/token`, and a user can only join their own `user:<id>` room. The Next.js API pushes events through a secret-protected `POST /internal/emit` endpoint.

| Event | To | Payload |
|---|---|---|
| `ride:offer` | Driver | rideId, addresses, fare, distance |
| `ride:status` | Rider and driver | rideId, status |
| `driver:location` | Rider | rideId, lat, lng |

Google bills per request, so live movement never calls Google. The driver's GPS goes over your own server, and the route is fetched **once per quote**.

---

## 9. Database Schema

Defined in `prisma/schema.prisma`:

`User`, `DriverProfile`, `PricingRule`, `FareQuote`, `Ride`, `RideEvent`, `RideLocation`, `Payment`, `LedgerEntry`, `Rating`, `Dispute`.

```
User 1─1 DriverProfile 1─N Ride
User 1─N FareQuote 1─1 Ride 1─N RideEvent / RideLocation / Dispute
Ride 1─1 Payment, 1─1 Rating
```

---

## 10. API Reference

All responses use `{ success, data, error }`. Inputs are validated with Zod.

| Method | Endpoint | Role | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create rider or driver |
| * | `/api/auth/[...nextauth]` | Public | Login (NextAuth) |
| GET | `/api/socket/token` | Any | Short-lived socket token |
| POST | `/api/fare/quote` | Rider | Signed quotes for all vehicle types |
| POST | `/api/rides` | Rider | Book from a quote |
| GET | `/api/rides` | Any | Ride history |
| GET | `/api/rides/:id` | Rider, driver, admin | Ride details (OTP only for rider) |
| POST | `/api/rides/:id/accept` | Driver | Accept |
| POST | `/api/rides/:id/arrived` | Driver | Arrived (GPS checked) |
| POST | `/api/rides/:id/start` | Driver | Start with OTP |
| POST | `/api/rides/:id/complete` | Driver | Complete, compute final fare |
| POST | `/api/rides/:id/cancel` | Rider, driver | Cancel |
| POST | `/api/rides/:id/rate` | Rider | Rate driver |
| POST | `/api/rides/:id/dispute` | Rider | Raise dispute, auto-resolve |
| GET/PATCH | `/api/driver/status` | Driver | Status, go online/offline |
| PATCH | `/api/driver/location` | Driver | Send GPS |
| GET | `/api/driver/offers` | Driver | Nearby requests (polling fallback) |
| POST | `/api/payments/order` | Rider | Create Razorpay order |
| POST | `/api/payments/verify` | Rider | Verify checkout signature |
| POST | `/api/payments/webhook` | Razorpay | Source of truth for payment |
| GET | `/api/admin/drivers` | Admin | List drivers |
| PATCH | `/api/admin/drivers/:id` | Admin | Approve or reject |

---

## 11. Project Structure

```
prisma/            schema.prisma, seed.ts (pricing rules + admin)
socket-server/     Socket.IO server (separate process)
src/app/           pages: /, /login, /register, /rider, /rider/ride/[id], /driver, /admin
src/app/api/       route handlers (see table above)
src/components/    MapShell, PlaceInput, Nav, Providers
src/hooks/         useSocket
src/lib/           fare, disputes, matching, googleRoutes, openrouter, razorpay,
                   rides (events, settlement), rideStateMachine, geo, realtime,
                   auth, api (handler wrapper), validators, prisma
tests/             unit tests (fare, quote signature, geo, state machine)
```

---

## 12. API Keys: What You Need

| Key | Where to get it | Notes |
|---|---|---|
| `DATABASE_URL` | Neon or Supabase (free) | PostgreSQL |
| `NEXTAUTH_SECRET`, `QUOTE_SIGNING_SECRET`, `SOCKET_INTERNAL_SECRET` | `openssl rand -base64 32` | Generate yourself |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Google Cloud Console | Enable **Maps JavaScript API** and **Places API**. Restrict by **HTTP referrer** |
| `GOOGLE_MAPS_SERVER_KEY` | Google Cloud Console | Enable **Routes API**. Restrict by API (and IP in production). Never expose |
| `OPENROUTER_API_KEY` | openrouter.ai/keys | Optional. Text explanations only |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay dashboard, **Test mode** | `rzp_test_...`, no KYC needed |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay, Webhooks | Point to `/api/payments/webhook` |

Google Maps Platform needs a billing account (card) even for the free monthly allowance. Set a **budget alert** and **daily quotas** in Cloud Console. The prices, free limits and billing rules change over time, so check the official pricing page.

> **Never commit real keys.** `.env` is git-ignored. If a key was ever pasted into a chat, issue, or commit, treat it as leaked and rotate it.

---

## 13. Getting Started

**Prerequisites:** Node 20+, a PostgreSQL database, and the keys above.

```bash
git clone https://github.com/harshit6ioy/uber-clone.git
cd uber-clone
npm install

cp .env.example .env        # fill in the values

npx prisma migrate dev --name init
npm run db:seed             # pricing rules + admin (admin@ridex.dev / admin12345)

npm run dev                 # terminal 1: http://localhost:3000
npm run socket              # terminal 2: socket server on :4000
```

`npm run lint` runs the TypeScript check and `npm test` runs the unit tests.

> Change the seeded admin password before deploying anywhere public.

### Deploying
- Next.js app: Vercel or any Node host.
- Socket server: Render, Railway or a VPS. Vercel cannot hold WebSocket connections. Set `NEXT_PUBLIC_SOCKET_URL` to its URL and use the same `SOCKET_INTERNAL_SECRET` on both.
- Remember to add your deployed domain to the Google browser key's allowed referrers.

---

## 14. Testing the Full Flow

Use three browser profiles (or one normal and two incognito):

1. Log in as **admin** (`admin@ridex.dev`).
2. Register a **driver**, then approve them in `/admin`.
3. As the driver, open `/driver`, allow location and go **online**. In Chrome DevTools, open Sensors to fake a GPS position near your pickup.
4. Register a **rider**, search pickup and drop, tap **See prices**, pick a vehicle and **Book**.
5. Accept as the driver, tap **I have arrived**, enter the rider's OTP, then **Complete trip**.
6. As the rider, pay (cash, or Razorpay test: UPI `success@razorpay`), rate, and try **Report a problem** to see the auto-resolver.

---

## 15. Security Notes

- Passwords hashed with bcrypt, JWT sessions, role checks on every route.
- The client never sends a price. Quotes are HMAC-signed, expire, and are single-use.
- Razorpay: server-created orders, signature verification, webhook signature check on the raw body, idempotent settlement.
- The ride OTP is shown only to the rider and checked on the server.
- Socket tokens are signed and short-lived. Users can only join their own room. The internal emit endpoint needs a shared secret.
- Money is stored as integer paise and every money movement is a ledger row.
- Keep the Google server key server-side only, and restrict both Google keys.
- Still to add before production: rate limiting on login and quotes, CSRF review, password reset, audit of admin actions.

---

## 16. Known Limitations and Scaling Path

This is a learning project, not production software. Honest gaps:

| Today | Production approach |
|---|---|
| Driver position in PostgreSQL, Haversine over online drivers | Redis GEO or PostGIS / H3 cells |
| Matching inside the booking request, no retry or expiry job | Queue (BullMQ) with timeouts and radius expansion, mark `NO_DRIVER` |
| One socket server | Several servers with the Redis adapter |
| Route deviation check uses polyline vertices | Proper point-to-segment distance, Roads API snapping |
| Cash/online only, no payouts | Razorpay Route / Stripe Connect for driver payouts |
| Admin screen covers driver approval only | Disputes queue, analytics, pricing editor |
| Not run end to end against live services in CI | Playwright E2E with two browser contexts |

Unit tests cover fare maths, surge and waiting caps, quote signatures, geo helpers and the ride state machine. API routes and the UI have not been exercised against live Google, Razorpay or OpenRouter accounts yet.

---

## 17. Interview Cheat Sheet

**How do you avoid fare disputes?** The price is a signed server-side quote shown before booking, valid for 3 minutes and usable once. Surge needs explicit consent, stored with a timestamp. Traffic after booking never changes it.

**What if the quote is tampered with?** The booking API recomputes the HMAC over the stored fields and rejects any mismatch. The client only sends a quote id.

**Two drivers accept at once?** A conditional `updateMany` where `status = REQUESTED AND driverId IS NULL`. Only one row updates.

**How is a dispute decided?** Rules compare evidence (quote, events, GPS trail, consent record). The LLM never decides, it only writes the summary.

**Why not call Google for live tracking?** It would be slow and expensive. The driver's GPS streams over our socket, and Google is called once per quote.

**Why is the webhook the source of truth for payments?** The browser callback can fail or be forged. The signed server-to-server webhook is reliable, and settlement is idempotent.

**Why integers for money?** Floats round incorrectly. Paise as integers are exact.

**How would it scale?** Redis GEO for locations, queued matching, socket servers behind the Redis adapter, read replicas, and sharding by city.

---

MIT License
