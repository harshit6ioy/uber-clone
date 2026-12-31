# CLAUDE.md: RideX project instructions

These are permanent instructions for anyone (human or AI) working on this repository. Read this file and `docs/ARCHITECTURE.md` before changing code.

## What this project is

RideX is an educational Uber-like ride-booking app with three roles: **Rider**, **Driver**, **Admin**. It must be a real, working full-stack app, simple enough for a fresher to explain in an interview.

- `README.md`: product overview and interview story.
- `docs/CODE_WALKTHROUGH.md`: plain-English tour of the code for interviews. Keep it in sync when a flow it describes changes.
- `docs/ARCHITECTURE.md`: the **source of truth** for schema, API contracts, socket events, state machine, folder structure and roadmap. If code and that doc disagree, fix one of them in the same change.

## Golden rules

1. **Keep it simple.** Do not add Redis, BullMQ, Kafka, Docker, Kubernetes, microservices, PostGIS, GraphQL, tRPC, state libraries (Redux/Zustand) or a UI kit without explicit approval. Prefer plain, readable code over clever abstractions.
2. **Work phase by phase** (ARCHITECTURE.md §12). Don't build features from a later phase early. Finish the phase gate before moving on.
3. **REST changes state, sockets announce it.** Every ride status change goes through a Next.js route handler that writes to the DB first, then calls `emitToRooms()`. The socket server never changes ride data (it only stores driver location).
4. **The server is authoritative.** Fares, distances, OTPs and statuses are computed or checked on the server. Never trust values sent by the client.
5. **Money is integer paise.** Never use floats for money. Format only in the UI with `formatINR()`.
6. **Every ride transition is a conditional `updateMany`** with `status: { in: allowedFrom(target) }` (see `src/lib/ride-state.js`). `count === 0` means conflict → 409.
7. **Ask before** adding a dependency, changing the Prisma schema beyond the doc, changing an API contract, or deviating from the architecture. Update `docs/ARCHITECTURE.md` when a change is approved.

## Stack and versions

- Next.js 16 App Router + plain JavaScript (`.js` / `.jsx`, ES modules) (route protection in `src/proxy.js`; `params` is a Promise; run ESLint with `eslint .`, not `next lint`), React 19, Tailwind CSS.
- Prisma 7 (`prisma-client-js` generator, client generated into `node_modules`, `@prisma/adapter-pg`, `prisma.config.js`). Import the client only from `@/lib/prisma`.
- next-auth v4, JWT strategy, Credentials + Google. No Prisma adapter.
- Socket.IO 4 server in `socket-server/` (same `package.json`, run directly with `node`, so files it imports from `src/lib/` use relative paths ending in `.js`, not `@/`).
- Zod 4, TanStack Query 5, Leaflet + react-leaflet, bcryptjs, jose, Vitest.

## Commands

```bash
npm run dev            # Next.js on :3000 + Socket.IO server on :4000 (scripts/dev.js)
npm run dev:web        # only Next.js
npm run dev:socket     # only the Socket.IO server
npm run check          # lint + tests (must pass before any commit)
npm run test           # vitest
npm run db:migrate     # prisma migrate dev --name <change>
npm run db:seed        # pricing rules, admin, demo users (idempotent)
npm run db:studio
npm run simulate:driver -- --email driver.car@ridex.dev --auto-accept   # fake driver that drives real roads
```

## Next.js 16 specifics (read `AGENTS.md` too)

- The installed Next.js docs in `node_modules/next/dist/docs/` are the reference; they beat memory of older versions.
- `cacheComponents` is ON. Nothing is cached unless marked `"use cache"`. Do **not** use `export const dynamic` / `revalidate` (build error).
- A `GET` route handler that reads the DB must call `await connection()` (from `next/server`) first, or it gets prerendered at build time.
- Never swallow Next.js internal errors in a `try/catch`: call `unstable_rethrow(err)` first (`handle()` in `src/lib/api.js` already does).
- `params` and `searchParams` are Promises: `const { id } = await params`.
- Client hooks that read the URL (`usePathname`, `useParams`, `useSearchParams`) must sit inside `<Suspense>`, or the build fails on dynamic routes.
- Visited pages stay mounted but hidden (React `<Activity>`); effects clean up and re-run when you return. Third-party DOM widgets (Leaflet) must be torn down on hide: always render maps through `LazyMap`. Clear cached "active ride" data when a trip ends so dashboards don't redirect back.
- Route protection lives in `src/proxy.js` (not `middleware.js`). Lint with `eslint .` (`next lint` is gone).

## Auth specifics

- Pages read the session on the client (`useSession`) inside role layouts; protection is `src/proxy.js` + `routeDecision()` in `src/lib/roles.js`. API routes always call `requireUser()`/`requireRole()`, which re-read role and `isActive` from the DB.
- `NEXTAUTH_URL` must match the URL/port you open in the browser, or client-side `signIn()` posts to the wrong origin.
- Seeded logins (dev): `admin@ridex.dev` / `SEED_ADMIN_PASSWORD`; `rider@ridex.dev`, `driver.{bike,auto,car}@ridex.dev` / `Password@123`.

## Code conventions

### Route handlers

- Location: `src/app/api/**/route.js`. Keep handlers thin: validate → authorize → call a `lib/` function → respond.
- Always use the helpers in `src/lib/api.js`:
  ```js
  export const POST = handle(async (req, { params }) => {
    const user = await requireRole("DRIVER");
    const { id } = await params; // params is a Promise in Next 15+
    const body = StartRideSchema.parse(await req.json());
    const ride = await startRide(id, user, body.otp);
    return ok({ ride: toRideDTO(ride, user) });
  });
  ```
- Response envelope is always `{ success, data, error }`. Throw `AppError(code, status, message)` for expected failures; `handle()` turns Zod errors into `VALIDATION_ERROR` and unknown errors into `INTERNAL_ERROR` (logged, no stack to client).
- Use the error codes listed in ARCHITECTURE.md §5.1 only. Add new ones there first.
- Authorization lives in the handler (`requireUser` / `requireRole` + ownership checks). `proxy.js` / `middleware.js` only redirects pages and is never the only check.
- Return rides only through `toRideDTO(ride, viewer)` so the OTP and phone numbers are never leaked.

### Validation

- All Zod schemas live in `src/lib/validators/` and are reused by the UI forms.
- Validate every request body, query string and socket payload.

### Database

- Change the schema only through `prisma migrate dev --name <meaningful_name>`; commit the migration.
- Never edit an applied migration. Keep the seed idempotent (`upsert`).
- Select only the fields you need for lists. Paginate lists (`page`, `limit ≤ 50`).
- Use `prisma.$transaction` when two writes must succeed together (e.g. rating + driver average).

### Real-time

- Event payloads are documented in `src/lib/socket-events.js`; room names come from its `rooms` helper only.
- `emitToRooms()` must never throw into the request; log and continue.
- Browser code uses `useSocket` / `useSocketEvent` / `useRideRealtime` (src/hooks); socket events only update the TanStack Query cache.
- The socket server (`socket-server/server.js`) imports shared code with relative paths and is tested in-process with a fake Prisma (`socket-server/server.test.js`).
- Every page that uses sockets also uses TanStack Query polling (`refetchInterval` ~10 s while a ride is active) so the app works if the socket server is down or asleep.

### Maps

- Leaflet components are client-only: `"use client"` and load `MapView` with `next/dynamic(..., { ssr: false })`. Fix default marker icons explicitly.
- OSRM coordinates are **`lng,lat`**. Leaflet uses `[lat, lng]`. Convert in `lib/osrm.js` only.
- Never call Nominatim or OSRM from the browser. Use `/api/geocode/*` and `/api/fare/estimate`.
- Nominatim: search on submit (no autocomplete), cache, ≤1 req/s, identifying `User-Agent`.
- Behind a corporate/cloud HTTPS proxy, Node's built-in `fetch` ignores `HTTPS_PROXY`; start the server with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21).
- Reuse `estimateFares()` (`src/lib/fare-estimate.js`) and `findNearbyDrivers()` (`src/lib/matching.js`) instead of re-implementing fare or matching logic.

### Frontend

- Server Components by default; add `"use client"` only for interactivity, maps, sockets and forms.
- Data fetching in client components goes through TanStack Query hooks in `src/hooks/`.
- Mobile-first Tailwind. Every page has loading, empty and error states.
- Keep components small; shared UI pieces go in `src/components/ui/`.

### JavaScript and style

- JavaScript only: `.js` for logic, `.jsx` for files with JSX. Zod checks data at the edges; describe non-obvious object shapes in a short comment.
- Named exports, `camelCase` functions, `PascalCase` components, `SCREAMING_SNAKE_CASE` constants in `src/lib/constants.js`.
- Prefer small pure functions in `src/lib/` (easy to unit test and explain).
- Comments explain _why_, not _what_. Add a short comment on any interview-worthy decision (race-safe accept, lazy expiry, paise).

## Testing rules

- DB integration tests (`*.int.test.js`) run only with `RUN_DB_TESTS=1` (CI sets it). Locally: `RUN_DB_TESTS=1 DATABASE_URL=... npx vitest run src/lib/rides.int.test.js`.
- Pure logic in `src/lib/` gets a colocated `*.test.js` (Vitest): fare, haversine, matching filter, state machine, OTP, DTO masking, validators.
- Mock `fetch` for OSRM/Nominatim tests; never hit real external APIs in tests.
- Before marking a phase done: `npm run check` passes **and** the phase's manual scenario (ARCHITECTURE.md §12) works in two browsers (rider + driver, one incognito).
- When a bug is fixed, add a test that would have caught it if the logic is testable.

## Security rules

- Never commit `.env`. Add every new variable to `.env.example` and `src/lib/env.js`.
- Hash passwords with bcryptjs; never return `password` from any query (use `select`).
- Compare OTP and internal secrets with `crypto.timingSafeEqual`.
- Deactivated users (`isActive=false`) must be refused at login and on writes.

## Git workflow

- Branch per phase or feature: `phase-3/fare-estimate`, `fix/accept-race`.
- Conventional Commits: `feat(rides): add race-safe accept`, `fix(map): ...`, `docs: ...`, `test: ...`.
- Small commits; each one should build. Run `npm run check` before committing.
- Update `README.md` / `docs/ARCHITECTURE.md` in the same PR when behavior or setup changes.

## Definition of done (any task)

1. Matches the contract in `docs/ARCHITECTURE.md` (or the doc was updated with approval).
2. Validated input, role + ownership checks, correct error codes.
3. Loading/empty/error UI states handled; works on a phone-width screen.
4. Tests added where logic is testable; `npm run check` green.
5. Manually verified end to end for the affected role(s).
6. Docs updated if setup, env vars, endpoints or events changed.
