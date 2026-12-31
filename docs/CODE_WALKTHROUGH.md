# RideX code walkthrough (for interviews)

This is a guided tour of the code in the order you would explain it in an
interview. Each part says **which file to open**, **what happens**, and **the
one-line answer** to the question an interviewer is likely to ask.

For the full design (schema, every endpoint, every socket event) see
[ARCHITECTURE.md](ARCHITECTURE.md). This file is the short version.

---

## 1. The 30-second pitch

> RideX is an Uber-like app with three roles: rider, driver and admin. It's a
> Next.js app (pages + REST API) with a Postgres database through Prisma, plus
> a small Socket.IO server for live updates. A rider picks pickup and drop on a
> map, the server calculates the route and fare, offers the ride to the 3
> nearest online drivers, and the first driver to accept wins. The driver's GPS
> streams to the rider's map, the rider gives the driver a 4-digit OTP to start
> the trip, and after completion the rider rates the driver.

## 2. The big picture: two servers, one database

```
 Browser (React)
   │  REST: fetch("/api/...")            │  WebSocket (live updates only)
   ▼                                     ▼
 Next.js app  ──POST /internal/emit──▶  Socket.IO server (socket-server/)
   │  (pages + API routes)                 │  (rooms, GPS relay)
   ▼                                     ▼
            PostgreSQL (Neon) via Prisma
```

**Rule to remember: REST changes data, sockets only announce it.**
Every change (book, accept, start, complete...) is an HTTP request to Next.js.
Next.js writes to the database **first**, then asks the socket server to tell
the right people. If the socket server is down, nothing breaks: every screen
also re-fetches (polls) every few seconds. Sockets just make it instant.

On your own computer `npm run dev` starts both servers in one terminal
(`scripts/dev.js`). They are still two separate programs, because Socket.IO
needs a connection that stays open and hosts like Vercel don't support that.

## 3. How one API request flows

Open `src/app/api/rides/[id]/accept/route.js`. Every route handler looks like this:

```js
export const POST = handle(async (_req, { params }) => {
  const user = await requireRole("DRIVER"); // 1. who are you? (401/403)
  const ride = await acceptRide(Id.parse((await params).id), user.id); // 2. validate + business rule
  return ok({ ride: toRideDTO(ride, await viewerFor(user)) }); // 3. safe response
});
```

| Step                       | File                    | What it does                                                                                                            |
| -------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `handle()`                 | `src/lib/api.js`        | Catches any error and turns it into `{ success: false, error: { code, message } }` with the right HTTP status.          |
| `requireRole()`            | `src/lib/auth-guard.js` | Reads the login session, then re-checks role and `isActive` **in the database** (so a blocked user is stopped at once). |
| `Id.parse()` / Zod schemas | `src/lib/validators/`   | Rejects bad input with `400 VALIDATION_ERROR`. The same schemas are used by the forms.                                  |
| `acceptRide()`             | `src/lib/rides.js`      | The business rule. Route files stay thin; logic lives in `src/lib/`.                                                    |
| `toRideDTO()`              | `src/lib/ride-dto.js`   | Decides what this viewer may see (hides the OTP from the driver, hides phone numbers from strangers).                   |

Every response has the same shape: `{ success, data, error }`.

## 4. Login and roles

- **Files:** `src/lib/auth.js`, `src/lib/auth-guard.js`, `src/lib/roles.js`, `src/proxy.js`
- Login uses NextAuth with email + password (bcrypt hashes) or Google.
  The session is a signed JWT cookie, so there is no session table.
- `src/proxy.js` redirects pages: a rider opening `/admin` is sent to `/rider`.
  **This is only for user experience.** The real security check is
  `requireRole()` inside every API route.
- Unknown emails are still compared against a dummy hash, so the response time
  doesn't reveal which emails have accounts.

**Q: Why check the role in the API if the proxy already redirects?**
Because anyone can call the API directly with `curl`. The proxy only protects
pages; the API must protect itself.

## 5. Booking a ride (rider)

**Screen:** `src/components/ride/BookRide.jsx` → **API:** `POST /api/rides` → **logic:** `createRide()` in `src/lib/rides.js`

1. The rider searches an address (server calls Nominatim) or taps the map.
2. As soon as pickup and drop are set, the screen calls `/api/fare/estimate`
   to show the price for Bike, Auto and Car.
3. On "Request", `createRide()`:
   1. checks the rider has no other ride going,
   2. **recomputes** the route (OSRM) and fare on the server,
   3. finds nearby drivers (next section),
   4. saves the ride with a random 4-digit OTP,
   5. sends a `ride:offer` socket event to the 3 nearest drivers.

**Fare formula** (`src/lib/fare.js`):
`max(minFare, base + perKm × km + perMin × min)`, rounded up to the rupee.

**Q: Why not use the fare the browser showed?**
The browser can be edited by the user. The server is the only thing we trust
for money, distance and OTP.

**Q: Why is money stored in paise (integers)?**
Floats can't store 0.1 exactly (`0.1 + 0.2 !== 0.3`). Integers can't drift.
We only format to ₹ in the UI with `formatINR()`.

## 6. Finding nearby drivers

**File:** `src/lib/matching.js`

Two steps:

1. **Database filter:** online, approved, not blocked, seen in the last 30 s,
   not already on a trip, and inside a lat/lng "box" around the pickup.
2. **Exact distance in code:** Haversine formula (`src/lib/haversine.js`) for
   those few drivers, keep the ones within 5 km, sort nearest first.

**Q: What is Haversine?** The straight-line distance between two points on a
sphere (the Earth), from their latitude and longitude.

**Q: Why the box first?** The box is a cheap range check the database can do
with an index, so we only run the exact math on a handful of drivers.

## 7. The race condition: two drivers accept at once

**File:** `acceptRide()` in `src/lib/rides.js`. This is the most important
interview question in the project.

```js
const result = await prisma.ride.updateMany({
  where: { id: rideId, status: "REQUESTED", driverId: null /* offered to me, not expired */ },
  data: { status: "ACCEPTED", driverId: myProfileId, acceptedAt: new Date() },
});
if (result.count === 0) throw new AppError("RIDE_TAKEN", "This ride is no longer available"); // 409
```

The check ("is it still REQUESTED?") and the write happen in **one SQL
statement**. Postgres runs the two drivers' statements one after the other, so
the second one finds `status = 'ACCEPTED'`, updates 0 rows, and gets `409`.

**Q: Why not read the ride, check the status in JS, then update?**
Between the read and the write, the other driver could accept. That gap is the
race condition. One conditional update has no gap.

**Extra safety:** unique database indexes allow only one active ride per rider
and per driver (`prisma/migrations/..._one_active_ride`). If two requests slip
past the code checks at the same instant, Postgres rejects the second one.
An integration test (`src/lib/rides.int.test.js`) fires two accepts at once
and checks exactly one wins.

## 8. The ride state machine

**File:** `src/lib/ride-state.js`

```
REQUESTED → ACCEPTED → ARRIVED → STARTED → COMPLETED
    │           │          │
    ├→ NO_DRIVER└──→ CANCELLED ←┘
    └→ CANCELLED
```

The allowed moves are a plain table (`ALLOWED`). Every status change uses the
same conditional-update trick as accept: `status: { in: allowedFrom(next) }`.
So you can't complete a ride that hasn't started, even with `curl`: you get
`409 INVALID_TRANSITION`.

**Q: What if nobody accepts?** After 60 s the ride becomes `NO_DRIVER`. We
don't run a timer for this. Whenever someone reads the ride we check "is it
older than 60 s?" and update it then (`expireIfStale`). This is called
**lazy expiry**: no background job, and it still works after a server restart.

## 9. Live tracking (Socket.IO)

**Files:** `socket-server/server.js`, `src/hooks/useSocket.js`,
`src/hooks/useLocationSharing.js`, `src/hooks/useRideRealtime.js`,
`src/lib/realtime.js`

1. The browser gets a short-lived token from `GET /api/socket/token` and
   connects to the socket server with it.
2. Each user joins a private room `user:<id>`. Rider and assigned driver also
   join `ride:<rideId>` (the server checks they belong to that ride).
3. The driver's phone sends `driver:location` every ~2 s. The socket server
   forwards it to the ride room, so the rider's map moves, and saves it to the
   DB at most every 4 s (so matching knows where drivers are).
4. When the API changes a ride, `emitToRooms()` (`src/lib/realtime.js`) calls
   `POST /internal/emit` on the socket server with a shared secret, and the
   socket server forwards the event to the rooms.
5. In the browser, socket events only refresh the TanStack Query cache. The
   same queries also poll every ~10 s, so the app works without sockets.

6. **The rider's location goes the other way, through REST.** While waiting
   for pickup (ACCEPTED/ARRIVED), the rider's page (`useRiderLocationSharing`)
   sends `PATCH /api/rides/:id/rider-location` every ~5 s. The API saves it on
   the ride and calls `emitToRooms()` with `rider:location`, so the driver's
   map shows a blue dot. Once the trip starts they are in the same car, so
   sharing stops and `toRideDTO` stops returning it.

**Q: Why a separate socket server?** Vercel-style serverless functions can't
hold long-lived WebSocket connections. A small always-on Node process can.

## 9b. Phone numbers, boost, scheduled rides and reviews

**Files:** `src/lib/ride-dto.js`, `src/lib/rides.js`, `src/lib/schedule.js`

- **Phone numbers:** every account needs one (sign-up asks; Google users add it
  before their first booking, `PATCH /api/me`). `toRideDTO` returns the other
  person's number only while the ride is ACCEPTED, ARRIVED or STARTED. After
  COMPLETED or CANCELLED the API simply stops sending it, so a driver can't
  call a rider later. Rule enforced on the server, not just hidden in the UI.
- **Fare boost:** the rider picks +₹10/20/30. The server checks it is one of
  those values, stores it in paise (`boostAmount`) and adds it to `fare`. A
  boosted ride is offered to 5 drivers instead of 3, and the offer card shows
  "incl. +₹20 boost". The driver keeps it (earnings sum `fare`).
- **Scheduled rides:** saved as `SCHEDULED` with a `scheduledFor` time. No
  cron: when online drivers poll for offers (every 3 s) the server first
  checks for rides due in the next 10 minutes and turns them into normal
  `REQUESTED` rides with one conditional update (same race-safe trick as
  accept). Missed by 15+ minutes → `NO_DRIVER`.
- **Reviews:** while choosing a vehicle the fare estimate shows the average
  ★ of nearby drivers; once a driver accepts, the rider sees that driver's 3
  latest reviews (`GET /api/rides/:id/driver-reviews`, first names only).

**Q: Why not a job queue for scheduled rides?** It would need Redis or a cron
service. Lazy dispatch reuses requests that already happen and is correct
after restarts. At scale I'd move it to a scheduled job.

## 10. Starting the trip with the OTP

**File:** `startRide()` in `src/lib/rides.js`, `src/lib/otp.js`

- The OTP is created on the server with a secure random generator and shown
  **only to the rider** (`toRideDTO` hides it from everyone else).
- The driver types it in. The server compares with `timingSafeEqual`
  (constant time, so timing can't leak digits).
- A 4-digit code has only 10,000 values, so a ride allows 5 wrong tries per
  10 minutes (rate limiter), then answers `429`.

## 11. Rating and earnings

- `rateRide()` saves the rating and updates the driver's average **in one
  transaction**. The new average is computed inside Postgres:
  `(avg × count + score) / (count + 1)`, so two ratings at once can't
  overwrite each other. A unique index on `rideId` stops double ratings.
- `getEarnings()` sums completed fares for today / this week / all time
  (days are counted in India time, `src/lib/earnings.js`).

## 12. Admin

**Files:** `src/lib/admin.js`, `src/components/admin/*`

Approve or reject drivers (only approved drivers get offers), block users
(blocked users can't log in or call the API), watch all rides, edit prices,
and see simple stats (counts and a 7-day chart).

## 13. Testing

- `npm run check` = ESLint + Vitest. CI runs it on every push.
- **Unit tests** sit next to the file they test (`fare.test.js`,
  `ride-state.test.js`, `matching.test.js`, `otp.test.js`, `ride-dto.test.js`...).
  They test pure functions, no database.
- **Integration tests** (`*.int.test.js`) run against a real Postgres in CI:
  the accept race, OTP lockout, cancel rules, one active ride per rider.
- `socket-server/server.test.js` starts the socket server in-process with a
  fake database and checks rooms, auth and location relay.
- External APIs (OSRM, Nominatim) are mocked in tests.

## 14. "What would you change at scale?"

Good honest answers, each one small:

- **Rate limits and caches** are kept in memory per server. With many servers,
  move them to Redis.
- **Driver search** uses a lat/lng box + Haversine. At city scale, use PostGIS
  or a geohash index.
- **Socket server** is one process. With many, add the Socket.IO Redis adapter
  so rooms work across processes.
- **Ride expiry** is lazy. A small scheduled job could also clean up rides
  nobody looks at.
- **Payments** are cash only; a real app would add a payment gateway.

## 15. Where to find things quickly

| I want to explain...                   | Open                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| All ride rules in one place            | `src/lib/rides.js` (read the comment at the top)                               |
| Allowed status changes                 | `src/lib/ride-state.js`                                                        |
| Fare formula                           | `src/lib/fare.js`                                                              |
| Nearby drivers                         | `src/lib/matching.js`, `src/lib/haversine.js`                                  |
| What each user may see                 | `src/lib/ride-dto.js`                                                          |
| Error format and codes                 | `src/lib/api.js`                                                               |
| Login and roles                        | `src/lib/auth.js`, `src/lib/auth-guard.js`, `src/proxy.js`                     |
| Live updates                           | `socket-server/server.js`, `src/lib/realtime.js`, `src/hooks/useSocket.js`     |
| Tunable numbers (5 km, 60 s, 3 offers) | `src/lib/constants.js`                                                         |
| Database tables                        | `prisma/schema.prisma`                                                         |
| Colours and light/dark theme           | `src/app/globals.css`, `src/lib/theme.js`, `src/components/ui/ThemeToggle.jsx` |
