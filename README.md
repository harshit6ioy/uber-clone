# 🚖 RideX: Uber Clone as Microservices

A ride-hailing platform split into five backend services behind an API gateway. **Riders** book rides, **drivers** accept them, and the rider watches the driver arrive on a live map. The main idea is **fair pricing**: the price is locked and signed before booking, and fare disputes are settled automatically from recorded evidence.

> Educational project. Not affiliated with Uber. Payments run in **Razorpay test mode** only.

---

## ⚡ Quick Start (run it on your computer)

You need **Node.js 20+** and **Docker** (Docker only runs the database and Redis for you). No API keys are required to start: maps are free (OpenStreetMap) and **cash payments work out of the box**.

```bash
git clone https://github.com/harshit6ioy/uber-clone.git
cd uber-clone

npm install        # 1. install everything
npm run infra      # 2. start PostgreSQL + Redis in Docker
npm run setup      # 3. creates .env (random secrets) and checks the database is up
npm run dev        # 4. starts all 6 processes (auth, ride, payment, realtime, gateway, web)
```

Open **http://localhost:3000**. Admin login: `admin@ridex.dev` / `admin12345`.

**Signing in.** Three ways, all ending in the same session: **email + password**, **a 6-digit code emailed to you** (no password needed), and **Continue with Google**. New accounts must verify their email with a code. Out of the box there is no email server, so the app runs in **demo mode**: the code is shown on screen (and printed in the terminal). See [Sign-in setup](#sign-in-setup-email-codes-and-google).

The databases and tables are created **automatically** the first time each service starts. There is no migration or code-generation step.

**Check that everything works** (with `npm run dev` running, in a second terminal): `npm run smoke` runs a full ride (sign-up, driver approval, fare quote, booking, OTP, GPS, completion, cash payment, rating, disputes) through the gateway and prints a ✔/✖ line for each of 42 checks. It needs internet for the free map servers.

**Try it:** sign up as a driver, approve them in `/admin`, go online, then sign up as a rider in another browser (or incognito) and book a ride. Full steps are in [Testing the Full Flow](#13-testing-the-full-flow).

Upgrading from an older copy? Run `git pull`, `npm install`, then `npm run setup` again. It only **adds** the new settings to your `.env` and never touches existing ones. Restart `npm run dev`.

Optional, add later in `.env`: `NOMINATIM_USER_AGENT` (put your email, the map search service asks for it), `RAZORPAY_*` keys for online payments (test mode), and `OPENROUTER_API_KEY` for AI fare explanations.

**Problems?**

- _"Could not reach PostgreSQL/Redis"_: run `npm run infra` and make sure Docker is running. No Docker? Install PostgreSQL 14+ and Redis yourself (macOS: `brew install postgresql redis`; Ubuntu: `sudo apt install postgresql redis-server`; Windows: use WSL2 with the Ubuntu commands). Keep Postgres on port 5432 with user `postgres` / password `postgres` (or change the three `*_DATABASE_URL` lines in `.env`). The databases are created for you.
- _Port already in use_: stop whatever uses 3000, 4000-4004, 5432 or 6379.
- Stop the database and Redis with `npm run infra:stop`.

---

## Table of Contents

1. [Architecture](#1-architecture)
2. [The Services](#2-the-services)
3. [How Services Communicate](#3-how-services-communicate)
4. [Data Ownership](#4-data-ownership)
5. [Security Model](#5-security-model)
6. [Ride Lifecycle](#6-ride-lifecycle)
7. [Fair Pricing and Disputes](#7-fair-pricing-and-disputes)
8. [Payments](#8-payments)
9. [API Reference](#9-api-reference)
10. [Project Structure](#10-project-structure)
11. [API Keys](#11-api-keys)
12. [Running It](#12-running-it)
13. [Testing the Full Flow](#13-testing-the-full-flow)
14. [Trade-offs and Known Limitations](#14-trade-offs-and-known-limitations)
15. [Interview Cheat Sheet](#15-interview-cheat-sheet)

---

## 1. Architecture

```mermaid
flowchart LR
    B[Browser] --> W[Web<br/>Next.js UI]
    W -->|/api/* + JWT| G[API Gateway :4000]
    B <-.->|websocket| RT[Realtime :4004]

    G --> A[Auth service :4001]
    G --> R[Ride service :4002]
    G --> P[Payment service :4003]
    G --> RT

    R -->|quote consume, wallet, payment status| P
    R -->|driver + user info| A
    P -->|demand, ride evidence| R

    A --> ADB[(authdb)]
    R --> RDB[(ridedb)]
    P --> PDB[(paydb)]

    R & P & A -. publish .-> BUS[(Redis pub/sub)]
    BUS -. realtime / events .-> RT
    BUS -. ride.completed .-> P
    BUS -. driver.status_changed .-> R

    P --> OSRM[OSRM routing]
    R --> NOM[Nominatim search]
    B -.->|map tiles| OSM[OpenStreetMap tiles]
    P --> RZ[Razorpay]
    P --> OR[OpenRouter LLM]
```

- **One public door.** The browser only talks to the web app. The web server forwards `/api/*` to the **gateway**, adding the user's JWT. Backend services are not reachable from outside.
- **Database per service.** Each service owns its tables. Services never read each other's databases, only call each other's APIs.
- **Two ways to talk.** Synchronous REST for "I need an answer now", Redis pub/sub for "something happened".

---

## 2. The Services

| Service      | Port | Owns                                                               | Responsibilities                                                                                                    |
| ------------ | ---- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| **gateway**  | 4000 | nothing                                                            | Verifies the JWT, strips spoofed headers, rate limits, routes requests by URL prefix                                |
| **auth**     | 4001 | `authdb`: users, driver profiles                                   | Register, login (issues the JWT), driver approval, user/driver lookups                                              |
| **ride**     | 4002 | `ridedb`: rides, events, GPS breadcrumbs, ratings, driver presence | Booking, matching, ride state machine, driver location, ride history, no-driver timeout, address search (Nominatim) |
| **payment**  | 4003 | `paydb`: pricing rules, quotes, payments, ledger, disputes         | Signed fare quotes (route from OSRM), Razorpay, settlement and commission, dispute auto-resolution                  |
| **realtime** | 4004 | nothing                                                            | WebSocket server, short-lived socket tokens, fans out events published on Redis                                     |
| **web**      | 3000 | nothing (no database)                                              | UI and a server-side proxy to the gateway                                                                           |

### Why this split (and not more)

Five services follow real boundaries: identity, the ride itself, money, and live delivery. Matching stays inside the ride service because it needs ride and driver state on every request, so splitting it would only add network hops. Pricing, payments and disputes share one service because a dispute resolution directly refunds a payment.

---

## 3. How Services Communicate

### Synchronous REST (service to service)

These are `/internal/*` endpoints protected by `INTERNAL_SECRET`. The gateway never routes them.

| Caller         | Endpoint                                                         | Why                                                         |
| -------------- | ---------------------------------------------------------------- | ----------------------------------------------------------- |
| ride → payment | `POST /internal/quotes/:id/consume`                              | Validate the signed quote and burn it so it can't be reused |
| ride → payment | `GET /internal/wallet/:userId`, `/internal/payments/by-ride/:id` | Show driver wallet and payment status                       |
| ride → auth    | `GET /internal/drivers/:userId`, `/internal/users/:id`           | Check approval status, get names and vehicle                |
| payment → ride | `GET /internal/demand`                                           | Demand per vehicle type for surge                           |
| payment → ride | `GET /internal/rides/:id/evidence`                               | Events and GPS trail for disputes                           |

Calls have a 5 s timeout. Enrichment calls (names, wallet, payment status) are **best effort**, so a slow neighbour degrades the screen instead of breaking it.

### Asynchronous events (Redis pub/sub)

| Channel    | Event                    | Publisher → Subscriber | Effect                                  |
| ---------- | ------------------------ | ---------------------- | --------------------------------------- |
| `events`   | `ride.completed`         | ride → payment         | Creates the payment, settles cash rides |
| `events`   | `driver.status_changed`  | auth → ride            | A rejected driver is forced offline     |
| `realtime` | `{room, event, payload}` | any service → realtime | Pushed to the user's websocket          |

### Ride completion flow

```mermaid
sequenceDiagram
    participant D as Driver
    participant G as Gateway
    participant R as Ride service
    participant P as Payment service
    participant RT as Realtime
    D->>G: POST /rides/:id/complete (JWT)
    G->>R: forwarded with x-user-id + gateway secret
    R->>R: final fare = quote + capped waiting fee
    R-->>P: publish ride.completed
    R-->>RT: publish ride:status
    P->>P: create Payment, settle ledger (cash)
    RT-->>D: websocket update to rider and driver
```

---

## 4. Data Ownership

Because each service has its own database, **there are no cross-service foreign keys**. Services store the other side's ID as a plain string.

- A **ride** stores a _snapshot_ of the locked quote (addresses, polyline, fare, surge consent). It never needs the payment database to show or dispute a ride.
- A **driver** is identified everywhere by their auth-service `userId`. Live state (online, GPS, rating) lives in the ride service as `DriverPresence`.
- The **driver wallet** is not a column. It is the sum of that driver's `DRIVER_WALLET` ledger rows in the payment service.

---

## 5. Security Model

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant S as Service
    C->>G: request + Bearer JWT (and a fake x-user-id: attacker)
    G->>G: delete any x-user-*, x-gateway-secret headers sent by the client
    G->>G: verify JWT (HS256, expiry)
    G->>S: x-user-id/role from the JWT + x-gateway-secret
    S->>S: check gateway secret, then role
```

- Services only accept requests carrying the **gateway secret**, so identity headers can't be forged by calling a service directly.
- The raw JWT never reaches services. In the browser it lives only inside the encrypted **httpOnly** NextAuth cookie and is never readable by page JavaScript.
- Gateway rate limits: 10 requests/min on login, register, email-code and Google routes, 300/min overall.
- **Email codes:** 6 digits, stored only as an HMAC hash, valid 10 minutes, 5 wrong tries, single use (an atomic update, so two parallel requests cannot both succeed), a newer code cancels the older one, 30 s between codes and 5 per hour. Asking for a code always gets the same answer, so it can't be used to find out who has an account. Sign-up codes only work for accounts still waiting to be verified, and login codes only for verified ones, so nobody can pre-register your email and use your first code.
- **Google:** the web app passes Google's signed ID token to the auth service, which checks the signature against Google's public keys, the audience (your client ID), the issuer, the expiry and `email_verified`. Nothing the browser merely claims is trusted. An existing verified account with the same email is linked; a pending, never-verified sign-up with that email is taken over (its password is removed); otherwise a rider account is created. Drivers sign up with the form because we need their vehicle details.
- `OTP_DEV_ECHO=true` (demo mode) returns the code in the API response so the project runs without an email server. **Never enable it on a public site**; the auth service prints a warning at start.
- Quotes are HMAC-signed, expire after 3 minutes, are single-use, and the client never sends a price.
- Razorpay: server-created orders, checkout signature check, webhook signature check on the raw body, idempotent settlement.
- Websocket tokens are signed and short-lived. A user can only join their own room.
- The gateway test suite checks: no token, bad signature, expired token, spoofed headers (on private and public routes), `/internal` not exposed, and prefix-matching leaks.

---

## 6. Ride Lifecycle

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> ACCEPTED: driver accepts
    REQUESTED --> CANCELLED
    REQUESTED --> NO_DRIVER: nobody accepts in 2 min
    ACCEPTED --> ARRIVED: within 300 m of pickup
    ACCEPTED --> CANCELLED
    ARRIVED --> STARTED: OTP verified
    ARRIVED --> CANCELLED
    STARTED --> COMPLETED
    COMPLETED --> [*]
```

Every transition is a conditional update (`WHERE status = <expected>`), so duplicate or racing requests can't corrupt the state. Accepting uses the same trick, so two drivers can never win the same ride.

**Matching:** nearest online, approved, free drivers of the right vehicle type (seen in the last 30 s, within 5 km, by Haversine distance). The nearest 3 get an offer over the websocket, and drivers also poll `/driver/offers` as a fallback.

---

## 7. Fair Pricing and Disputes

Most disputes happen when the price changes after the rider agreed. RideX **locks the price before the ride and records evidence during it.**

### Signed quote

`POST /fare/quote` makes **one** OSRM routing call and creates a signed `FareQuote` per vehicle type. Each stores the breakdown, the pricing version and an HMAC signature. On booking, the ride service asks the payment service to consume it: signature, owner, expiry, single use and surge consent are all checked server-side.

| Situation                     | Rule                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Traffic worsens after booking | Rider still pays the quoted fare                                                                                                                                                            |
| High demand before booking    | Reflected in the quote as a surge step (0.25 increments, capped at 2x)                                                                                                                      |
| Live traffic                  | **Not modelled.** OSRM gives a free-flow travel time, so the ETA ("driver arrives in 5 min") follows the driver's live GPS but ignores current traffic, and traffic never changes the price |
| Surge above 1x                | Rider must tick a consent box. Booking is refused without it, and the time is stored                                                                                                        |
| Driver takes a detour         | Fare does not increase, rider can dispute                                                                                                                                                   |
| Rider makes the driver wait   | Waiting fee after 3 min at ₹2/min, capped at +20% of the quote                                                                                                                              |

### Evidence recorded for every ride

Append-only `RideEvent` timestamps, driver GPS breadcrumbs every ~5 s, the signed quote with surge consent, and an append-only `LedgerEntry` money log.

### Auto-resolution (payment service)

A rider can dispute within 48 hours (max 2 per ride). The payment service fetches the evidence from the ride service. Rules decide, and the LLM only writes the summary.

| Reason                                            | Evidence check                                    | Outcome                      |
| ------------------------------------------------- | ------------------------------------------------- | ---------------------------- |
| Any                                               | Trip never started                                | Full refund if paid          |
| OVERCHARGED                                       | Charged more than quote + justified waiting fee   | Refund the difference        |
| OVERCHARGED                                       | Surge applied without recorded consent            | Refund the surge amount      |
| OVERCHARGED                                       | Fare equals the locked quote                      | Rejected with an explanation |
| DETOUR                                            | GPS strayed more than 2 km from the route         | 25% refund                   |
| NO_SHOW                                           | No ARRIVED event or no GPS within 300 m of pickup | Full refund                  |
| OTHER, too little GPS data, or refund call failed |                                                   | Sent to admin review         |

### Why OpenRouter does not do routing

OpenRouter is an LLM gateway and cannot compute a road route. Distance, route and travel time come from **OSRM** (OpenStreetMap data). The LLM is used only to explain a fare in plain words and summarise a dispute. If the key is missing or the call fails, a fixed sentence is used.

---

## 8. Payments

1. The driver completes the trip. The ride service computes the final fare and publishes `ride.completed`.
2. The payment service creates the `Payment`. **Cash** is marked paid and settled at once.
3. **Online:** the rider taps Pay. The server creates a Razorpay order using the amount **from the database**, never from the client.
4. After checkout the server verifies the signature. The **webhook** is the source of truth, and both paths are idempotent.
5. Settlement writes ledger rows once per ride: rider debit, driver share (80%), platform commission (20%). For cash rides the commission is debited from the driver wallet.

Money is stored as integer **paise**. If the `ride.completed` event is ever missed, `/payments/order` rebuilds the payment from the ride service (the source of truth).

---

## 9. API Reference

Public URL = `http://localhost:3000/api/<path>` (web) or `http://localhost:4000/<path>` (gateway). Responses use `{ success, data, error }`.

| Method     | Path                                             | Role                 | Service  |
| ---------- | ------------------------------------------------ | -------------------- | -------- |
| POST       | `/auth/register`, `/auth/login`                  | Public               | auth     |
| POST       | `/auth/otp/request`, `/auth/otp/verify`          | Public               | auth     |
| POST       | `/auth/google`                                   | Public               | auth     |
| GET        | `/auth/me`                                       | Any                  | auth     |
| GET        | `/admin/drivers`                                 | Admin                | auth     |
| PATCH      | `/admin/drivers/:id`                             | Admin                | auth     |
| POST       | `/fare/quote`                                    | Rider                | payment  |
| POST       | `/rides`                                         | Rider                | ride     |
| GET        | `/rides`, `/rides/:id`                           | Rider, driver        | ride     |
| POST       | `/rides/:id/accept` `arrived` `start` `complete` | Driver               | ride     |
| POST       | `/rides/:id/cancel`                              | Rider, driver        | ride     |
| POST       | `/rides/:id/rate`                                | Rider                | ride     |
| GET, PATCH | `/driver/status`                                 | Driver               | ride     |
| PATCH      | `/driver/location`                               | Driver               | ride     |
| GET        | `/driver/offers`                                 | Driver               | ride     |
| POST       | `/payments/order`, `/payments/verify`            | Rider                | payment  |
| POST       | `/payments/webhook`                              | Razorpay (signature) | payment  |
| POST       | `/disputes`                                      | Rider                | payment  |
| GET        | `/realtime/token`                                | Any                  | realtime |
| GET        | `/geo/search?q=`                                 | Any                  | ride     |
| GET        | `/geo/reverse?lat=&lng=`                         | Any                  | ride     |

---

## 10. Project Structure

Everything is plain JavaScript (ES modules for the services, JSX for the web app).

```
apps/web/            Next.js UI + server-side proxy to the gateway (no database)
services/
  gateway/           JWT verification, header sanitising, rate limit, routing  (+ tests)
  auth/              schema.sql, register/login/admin, internal lookups
  ride/              schema.sql, booking, matching, state machine, driver presence
  payment/           schema.sql, quotes, payments, ledger, disputes, OSRM/OpenRouter/Razorpay
  realtime/          socket.io + Redis subscriber
packages/shared/     http helpers (auth middleware, errors, service calls), tiny PostgreSQL helper (db.js), Redis bus, fare maths, geo, state machine (+ tests)
scripts/             setup.mjs (create .env) and smoke.mjs (end-to-end check of the whole system)
infra/init-db.sql    creates one database per service
Dockerfile.service   one image recipe for every backend service
docker-compose.yml   runs postgres, redis, 5 services and the web app
```

---

## 11. API Keys

| Key                                                                                                                   | Where                             | Notes                                                             |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------- |
| `JWT_SECRET`, `GATEWAY_SECRET`, `INTERNAL_SECRET`, `REALTIME_TOKEN_SECRET`, `QUOTE_SIGNING_SECRET`, `NEXTAUTH_SECRET` | `openssl rand -hex 32` each       | Use a different value for each                                    |
| `OPENROUTER_API_KEY`                                                                                                  | openrouter.ai/keys                | Optional                                                          |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`                                                   | Razorpay dashboard, **Test mode** | `rzp_test_...`, no KYC. Webhook URL: `<gateway>/payments/webhook` |

**Maps need no API keys and no billing account.** The map stack is free and open source:

| Need                                 | Tool                                                                                                                                                                                    | Config (all optional)                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Interactive map                      | **Leaflet** (`react-leaflet`)                                                                                                                                                           |                                                                                       |
| Map tiles                            | **Dark** (CARTO), **Light** (OpenStreetMap) and **Satellite** (Esri imagery + labels). The user switches with the buttons on the map, and the choice is remembered. Dark is the default | `NEXT_PUBLIC_TILE_URL` changes the Light style only                                   |
| Address search and reverse geocoding | **Nominatim** (ride service)                                                                                                                                                            | `NOMINATIM_URL`, `NOMINATIM_USER_AGENT`, `NOMINATIM_EMAIL`, `NOMINATIM_COUNTRY_CODES` |
| Route, distance, travel time         | **OSRM** (payment service for quotes, ride service for the live ETA)                                                                                                                    | `OSRM_URL`                                                                            |

### Sign-in setup (email codes and Google)

**Email codes (SMTP).** Without SMTP the code is printed in the auth terminal and, with `OTP_DEV_ECHO=true`, shown on the page. To send real email, fill these in `.env` (Gmail example: turn on 2-step verification, then create an _app password_ at myaccount.google.com/apppasswords):

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=you@gmail.com
SMTP_PASS=your-16-letter-app-password
SMTP_FROM="RideX <you@gmail.com>"
OTP_DEV_ECHO=false
```

**Google sign-in (free, no billing).**

1. Open [console.cloud.google.com](https://console.cloud.google.com), create a project, then _APIs & Services → OAuth consent screen_ (External, add yourself as a test user).
2. _Credentials → Create credentials → OAuth client ID → Web application_.
3. Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`.
4. Copy the client ID and secret into `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart `npm run dev`.

Until both are set, the Google button stays visible and explains what is missing.

### Using the free public servers responsibly

These are community servers meant for light use. The code follows their rules, but read them before you share the app widely:

- **Nominatim** ([policy](https://operations.osmfoundation.org/policies/nominatim/)): max 1 request per second (the ride service queues requests and caches results for an hour), an identifying `User-Agent` (**set `NOMINATIM_USER_AGENT` with your email**), and no search-as-you-type. So the search box searches when the user presses Enter or _Search_.
- **Map tiles**: all three styles are free and need no key, with attribution shown on the map. OSM tiles ([policy](https://operations.osmfoundation.org/policies/tiles/)), CARTO's dark basemap (free for non-commercial use) and Esri's satellite imagery are meant for development and small apps. Heavy or commercial use needs your own tile server or a provider whose terms allow it.
- **OSRM demo server**: for light use, car routing only, no live traffic. The live ETA makes at most one routing call per active ride every 5 seconds. To go beyond a demo, self-host OSRM with a regional OpenStreetMap extract and set `OSRM_URL`.
- Self-hosting Nominatim, OSRM and a tile server is free software but needs your own server.

> **Never commit real keys.** `.env` is git-ignored. A key pasted into a chat, issue or commit should be treated as leaked and rotated.

---

## 12. Running It

### Option A: Local processes (recommended for development)

Follow the [Quick Start](#-quick-start-run-it-on-your-computer). The commands:

| Command                                                                                     | What it does                                                                                 |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run infra` / `npm run infra:stop`                                                      | Start / stop PostgreSQL and Redis in Docker                                                  |
| `npm run setup`                                                                             | Create `.env` with random secrets and check Postgres/Redis are reachable (safe to re-run)    |
| `npm run dev`                                                                               | Run all six processes in one terminal, with colored logs. Code changes reload automatically  |
| `npm run smoke`                                                                             | End-to-end check of a complete ride through the gateway (run while `npm run dev` is running) |
| `npm run dev:auth` (or `dev:ride`, `dev:payment`, `dev:realtime`, `dev:gateway`, `dev:web`) | Run one process on its own                                                                   |

### Option B: Docker Compose (everything in containers)

```bash
npm run setup -- --env-only   # creates .env with random secrets
docker compose up --build
```

Open http://localhost:3000. The admin is `admin@ridex.dev` / `admin12345` (set `ADMIN_EMAIL` / `ADMIN_PASSWORD` to change it). Databases and tables are created on start, and pricing rules and the admin are seeded automatically.

`npm test` runs the unit and gateway tests. `npm run format` formats the code with Prettier.

---

## 13. Testing the Full Flow

Use three browser profiles (or normal + two incognito):

1. Log in as the admin.
2. Register a **driver**, approve them at `/admin`.
3. As the driver, open `/driver`, allow location and go **online**. Use Chrome DevTools → Sensors to fake GPS near your pickup.
4. Register a **rider**, search pickup and drop, **See prices**, pick a vehicle and **Book**.
5. Accept as the driver, **I have arrived**, enter the rider's OTP, **Complete trip**.
6. As the rider, pay (cash, or Razorpay test UPI `success@razorpay`), rate, and try **Report a problem** to see the auto-resolver.

Try breaking it: stop the `payment` service and book a ride (you'll get a clean error), or stop `realtime` (the pages keep working through polling).

---

## 14. Trade-offs and Known Limitations

**Microservices cost more than a monolith.** For a small team or a first version, one deployable is simpler and faster. This split exists to demonstrate the patterns, and it adds real costs: network failures, data spread across databases, and harder debugging.

| Limitation                                                                                                                                                                    | What production would do                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Redis pub/sub is **not durable**: an event is lost if the subscriber is down. Mitigated for payments by rebuilding from the ride service on demand                            | Redis Streams, RabbitMQ or Kafka with retries, plus the **outbox pattern**    |
| Booking burns the quote in the payment service, then creates the ride. If ride creation fails, the quote is lost (rider simply re-quotes). No distributed transaction or saga | Saga with compensation, or a reservation step                                 |
| Services share one Postgres server (separate databases). Tables come from an idempotent `schema.sql` run at start, so changing a column later needs a hand-written `ALTER`    | Separate instances, versioned migrations (node-pg-migrate, Flyway, Liquibase) |
| Backend images install the whole workspace                                                                                                                                    | Install and prune only what each service needs                                |
| Plain JavaScript, so there are no compile-time type checks. Request bodies are validated at runtime with Zod                                                                  | Add TypeScript or JSDoc types for safer refactoring                           |
| Realtime is one instance. Websockets connect directly to it                                                                                                                   | Several instances with the Redis adapter, sticky sessions                     |
| Driver position in PostgreSQL, Haversine over online drivers                                                                                                                  | Redis GEO or H3 cells                                                         |
| Free public OSM servers (Nominatim, OSRM demo, tiles) have usage limits and no SLA. OSRM has no live traffic                                                                  | Self-host them or use a paid provider                                         |
| No distributed tracing (a request id is added by the gateway but not propagated or logged)                                                                                    | OpenTelemetry                                                                 |
| No service discovery, circuit breakers or retries beyond a timeout                                                                                                            | Service mesh or a client library with circuit breaking                        |
| Admin screen covers driver approval only, no payouts                                                                                                                          | Dispute queue, analytics, payouts (Razorpay Route / Stripe Connect)           |

**What has been verified** (run in a sandbox against a real PostgreSQL 16 and Redis 7):

- `npm test`: 63 tests (email-code rules on a real database, Google token checks, driver ETA and its cache/fallback, fare maths, surge and waiting caps, quote signatures, geo helpers, state machine, OSRM parsing, the Nominatim queue/cache, gateway authentication and header spoofing, SQL-injection guards of the DB helper).
- `npm run smoke`: 42 end-to-end checks through the gateway on a real database: registration with email verification, wrong/reused/mismatched codes, passwordless code login, no account enumeration, forged Google token rejection, login, admin approval, quote, booking, burn-once quotes, two-drivers-one-ride, OTP, GPS evidence, completion at exactly the quoted price, cash payment and ledger, driver wallet, ratings, automatic disputes, and access control between users.
- Extra scenario runs: surge needs the rider's consent, expired and tampered quotes are rejected, a capped waiting fee is added and an overcharge dispute still resolves correctly, the no-driver timeout, the signed payment webhook (wrong signature rejected, three concurrent replays settle only once), and a rider's websocket receiving live status and driver-location events.
- The web app in a real browser: register, log in, search addresses, see fares and the surge notice, book, and land on the live ride page, with no browser errors. The ETA card and the "N min" bubble over the car update as the driver moves, the car stays inside the visible map, and the Dark / Light / Satellite buttons switch tile servers and attribution and are remembered after a reload.

- Sign-in in a real browser: sign-up with a code (wrong code rejected, then accepted), login with an emailed code, the unverified-account path (verification code offered), the Google button's "not set up" notice, driver approval from the admin screen, and a driver accepting a ride while the rider's page shows the driver, code and ETA. Desktop and phone sizes were checked with screenshots and there were no browser errors.
- Google ID-token checking against a local stand-in for Google's key server: a correctly signed token creates a rider, and an unverified email, wrong audience and forged token are all refused.

**What has not:** a real Google login (needs your client ID and a browser that can reach Google) and real email delivery (needs your SMTP details) were not possible in my sandbox. The Google token check and the code flow are tested, but the consent screen, redirect and your SMTP provider are unseen. The real OSRM, Nominatim and the OpenStreetMap, CARTO and Esri tile servers were not reachable from my sandbox, so I could not see how the maps actually look (only that each style requests the right tile server). OSRM and Nominatim were replaced by small local fakes (the real servers' request format is covered by unit tests, but real addresses, real routes and map tiles are unseen). Razorpay and OpenRouter were never called (the webhook is tested with a self-signed payload; creating a real order needs your test keys). The Docker images were never built and `docker compose up` was never run here (the Compose file parses). The built-in `npm run smoke` is the quickest way to find out on your machine.

---

## 15. Interview Cheat Sheet

**Why microservices here?** Clear boundaries (identity, ride, money, live delivery), independent scaling of the realtime and ride services, and fault isolation. I'd also say honestly that a monolith is the better first version, and that I kept five services, not more.

**How do services authenticate each other?** The gateway verifies the JWT and strips any client-sent identity headers, then adds `x-user-*` plus a gateway secret. Service-to-service calls use a separate internal secret on `/internal/*` routes that the gateway never exposes.

**How do you keep data consistent without joins?** Each ride stores a snapshot of the locked quote, IDs are plain strings, and the wallet is derived from an append-only ledger. Cross-service writes use events with idempotent consumers.

**What if the payment service is down when a ride completes?** The event is published and could be missed. The rider's pay request rebuilds the payment from the ride service. In production I'd use a durable broker and the outbox pattern.

**Two drivers accept at once?** A conditional `updateMany` where `status = REQUESTED AND driverId IS NULL`. Only one row updates.

**How does Google sign-in stay safe?** The browser never tells us who someone is. NextAuth gets Google's signed ID token, our auth service verifies its signature with Google's public keys plus audience, issuer, expiry and `email_verified`, and only then issues our own JWT. Accounts link by verified email.

**How do email codes resist abuse?** Hashed (HMAC) codes, 10-minute expiry, attempt limit, single use via an atomic update, resend cooldown and hourly cap, the same response whether or not the account exists, and separate sign-up and login purposes.

**How do you avoid fare disputes?** A signed, expiring, single-use quote with explicit surge consent. Evidence (events, GPS, consent time) decides disputes through rules. The LLM only writes the summary.

**Why not call a routing API for live tracking?** It would be slow, rate-limited and wasteful. The driver's GPS goes over our own socket. OSRM is called once per quote, plus at most once every 5 seconds per active ride for the "arrives in N min" ETA (cached, refreshed early only if the driver moved 200 m, with a straight-line fallback if OSRM is down). Nominatim is called only when a user searches, through a 1 request/second queue with caching.

**Why integers for money?** Floats round incorrectly. Paise as integers are exact.

---

MIT License
