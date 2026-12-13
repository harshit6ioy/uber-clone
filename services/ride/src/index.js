import "@ridex/shared/env";
import crypto from "crypto";
import express from "express";
import { z } from "zod";
import {
  callService,
  canTransition,
  emitRealtime,
  errorHandler,
  finalFare,
  gatewayAuth,
  haversineKm,
  HttpError,
  internalOnly,
  isUniqueViolation,
  notFound,
  ok,
  publishEvent,
  subscribe,
  urls,
  wrap,
} from "@ridex/shared";
import { db } from "./db.js";
import { driverEta } from "./eta.js";
import { ACTIVE, demandRatios, findNearbyDrivers } from "./matching.js";
import { GeoBusyError, reversePlace, searchPlaces } from "./geo.js";

const app = express();

app.use(express.json({ limit: "100kb" }));

app.get("/health", (_q, r) => r.json({ ok: true, service: "ride" }));
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const asRider = gatewayAuth({ roles: ["RIDER"] });
const asDriver = gatewayAuth({ roles: ["DRIVER"] });
const anyUser = gatewayAuth();
const logEvent = (rideId, type, payload) => db.insert("RideEvent", { rideId, type, payload: payload ?? null });

async function notifyRide(ride, status, extra = {}) {
  const payload = { rideId: ride.id, status, ...extra };
  await Promise.all([
    emitRealtime(`user:${ride.riderId}`, "ride:status", payload),
    ride.driverId ? emitRealtime(`user:${ride.driverId}`, "ride:status", payload) : null,
  ]);
}

/** Load a ride the caller is allowed to see. */
async function loadRide(id, user) {
  const ride = await db.find("Ride", { id });
  if (!ride) throw new HttpError(404, "Ride not found");
  if (ride.riderId !== user.id && ride.driverId !== user.id && user.role !== "ADMIN")
    throw new HttpError(403, "Forbidden");
  return ride;
}

// ---------------- Rider ----------------
app.post(
  "/rides",
  asRider,
  wrap(async (req, res) => {
    const b = z
      .object({
        quoteId: z.string().min(1),
        acknowledgeSurge: z.boolean().default(false),
        paymentMethod: z.enum(["CASH", "ONLINE"]).default("CASH"),
      })
      .parse(req.body);
    const riderId = req.user.id;
    if (await db.find("Ride", { riderId, status: ["REQUESTED", ...ACTIVE] }))
      throw new HttpError(409, "You already have an active ride");
    // The payment service validates signature, expiry, ownership, surge consent, and burns the quote atomically.
    const q = await callService(urls.payment(), `/internal/quotes/${encodeURIComponent(b.quoteId)}/consume`, {
      body: { riderId, acknowledgeSurge: b.acknowledgeSurge },
    });
    const ride = await db.insert("Ride", {
      riderId,
      quoteId: q.id,
      vehicleType: q.vehicleType,
      otp: String(crypto.randomInt(1000, 10000)),
      pickupLat: q.pickupLat,
      pickupLng: q.pickupLng,
      pickupAddress: q.pickupAddress,
      dropLat: q.dropLat,
      dropLng: q.dropLng,
      dropAddress: q.dropAddress,
      polyline: q.polyline,
      distanceM: q.distanceM,
      durationSec: q.durationSec,
      quotedFare: q.total,
      surgeMultiplier: q.surgeMultiplier,
      surgeAmount: q.surgeAmount,
      surgeAcknowledgedAt: q.surgeAcknowledgedAt ? new Date(q.surgeAcknowledgedAt) : null,
      paymentMethod: b.paymentMethod,
    });
    await logEvent(ride.id, "REQUESTED", { quotedFare: q.total, surge: q.surgeMultiplier });
    const nearby = await findNearbyDrivers(q.pickupLat, q.pickupLng, q.vehicleType);
    await Promise.all(
      nearby.map((n) =>
        emitRealtime(`user:${n.userId}`, "ride:offer", {
          rideId: ride.id,
          pickupAddress: q.pickupAddress,
          dropAddress: q.dropAddress,
          fare: q.total,
          distanceToPickupKm: Number(n.km.toFixed(2)),
        }),
      ),
    );
    ok(res, { id: ride.id, otp: ride.otp, driversNotified: nearby.length }, 201);
  }),
);

app.get(
  "/rides",
  anyUser,
  wrap(async (req, res) => {
    const u = req.user;
    const [col, id] = u.role === "DRIVER" ? ["driverId", u.id] : u.role === "RIDER" ? ["riderId", u.id] : [null, null];
    const rides = col
      ? await db.rows(`SELECT * FROM "Ride" WHERE "${col}" = $1 ORDER BY "requestedAt" DESC LIMIT 50`, [id])
      : await db.rows(`SELECT * FROM "Ride" ORDER BY "requestedAt" DESC LIMIT 50`);
    ok(
      res,
      rides.map(({ otp, ...r }) => ({ ...r, quote: { pickupAddress: r.pickupAddress, dropAddress: r.dropAddress } })),
    );
  }),
);

app.get(
  "/rides/:id",
  anyUser,
  wrap(async (req, res) => {
    const user = req.user;
    const ride = await loadRide(req.params.id, user);
    const { otp, ...rest } = ride;
    // Enrich from other services. These are best effort: a slow neighbour must not break the ride screen.
    const [presence, profile, driverUser, payment, rating] = await Promise.all([
      ride.driverId ? db.find("DriverPresence", { userId: ride.driverId }) : null,
      ride.driverId ? callService(urls.auth(), `/internal/drivers/${ride.driverId}`).catch(() => null) : null,
      ride.driverId ? callService(urls.auth(), `/internal/users/${ride.driverId}`).catch(() => null) : null,
      ride.status === "COMPLETED"
        ? callService(urls.payment(), `/internal/payments/by-ride/${ride.id}`).catch(() => null)
        : null,
      db.find("Rating", { rideId: ride.id }),
    ]);
    ok(res, {
      ...rest,
      otp: ride.riderId === user.id ? otp : undefined, // only the rider sees the OTP
      quote: {
        pickupLat: ride.pickupLat,
        pickupLng: ride.pickupLng,
        pickupAddress: ride.pickupAddress,
        dropLat: ride.dropLat,
        dropLng: ride.dropLng,
        dropAddress: ride.dropAddress,
        polyline: ride.polyline,
      },
      driver: ride.driverId
        ? {
            name: driverUser?.name ?? "Driver",
            vehicleName: profile?.vehicleName ?? "",
            vehicleNo: profile?.vehicleNo ?? "",
            rating: presence?.rating ?? 5,
            lat: presence?.lat ?? null,
            lng: presence?.lng ?? null,
          }
        : null,
      eta: await driverEta(ride, presence).catch(() => null), // "driver arrives in 5 min"
      payment: payment ? { status: payment.status, amount: payment.amount } : null,
      rating,
    });
  }),
);

app.post(
  "/rides/:id/cancel",
  gatewayAuth({ roles: ["RIDER", "DRIVER"] }),
  wrap(async (req, res) => {
    const ride = await loadRide(req.params.id, req.user);
    if (!canTransition(ride.status, "CANCELLED")) throw new HttpError(409, `Cannot cancel a ${ride.status} ride`);
    const by = ride.riderId === req.user.id ? "RIDER" : "DRIVER";
    const changed = await db.updateWhere(
      "Ride",
      { id: ride.id, status: ride.status },
      { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: by },
    );
    if (changed.length === 0) throw new HttpError(409, "Ride state changed, try again");
    await logEvent(ride.id, "CANCELLED", { by });
    await notifyRide(ride, "CANCELLED");
    ok(res, { status: "CANCELLED" });
  }),
);

app.post(
  "/rides/:id/rate",
  asRider,
  wrap(async (req, res) => {
    const b = z
      .object({ score: z.number().int().min(1).max(5), comment: z.string().max(300).optional() })
      .parse(req.body);
    const ride = await loadRide(req.params.id, req.user);
    if (ride.riderId !== req.user.id || ride.status !== "COMPLETED" || !ride.driverId)
      throw new HttpError(409, "Only completed rides can be rated");
    const rating = await db
      .insert("Rating", { rideId: ride.id, score: b.score, comment: b.comment ?? null })
      .catch((e) => {
        if (isUniqueViolation(e)) throw new HttpError(409, "Already rated");
        throw e;
      });
    // Running average, calculated inside the database so two ratings at once cannot overwrite each other.
    await db.query(
      `UPDATE "DriverPresence"
          SET "rating" = ("rating" * "ratingCount" + $2) / ("ratingCount" + 1), "ratingCount" = "ratingCount" + 1
        WHERE "userId" = $1`,
      [ride.driverId, b.score],
    );
    ok(res, rating, 201);
  }),
);

// ---------------- Driver ----------------
app.get(
  "/driver/status",
  asDriver,
  wrap(async (req, res) => {
    const id = req.user.id;
    const [profile, presence, wallet] = await Promise.all([
      callService(urls.auth(), `/internal/drivers/${id}`),
      db.find("DriverPresence", { userId: id }),
      callService(urls.payment(), `/internal/wallet/${id}`).catch(() => ({ walletPaise: 0 })),
    ]);
    ok(res, {
      status: profile.status,
      isOnline: presence?.isOnline ?? false,
      walletPaise: wallet.walletPaise,
      rating: presence?.rating ?? 5,
    });
  }),
);

app.patch(
  "/driver/status",
  asDriver,
  wrap(async (req, res) => {
    const { isOnline } = z.object({ isOnline: z.boolean() }).parse(req.body);
    const profile = await callService(urls.auth(), `/internal/drivers/${req.user.id}`);
    if (profile.status !== "APPROVED") throw new HttpError(403, "Your account is awaiting admin approval");
    const p = await db.one(
      `INSERT INTO "DriverPresence" ("userId", "vehicleType", "isOnline") VALUES ($1, $2, $3)
       ON CONFLICT ("userId") DO UPDATE SET "isOnline" = EXCLUDED."isOnline", "vehicleType" = EXCLUDED."vehicleType"
       RETURNING *`,
      [req.user.id, profile.vehicleType, isOnline],
    );
    ok(res, { isOnline: p.isOnline });
  }),
);

app.patch(
  "/driver/location",
  asDriver,
  wrap(async (req, res) => {
    const b = z.object({ lat, lng }).parse(req.body);
    const moved = await db.updateWhere(
      "DriverPresence",
      { userId: req.user.id },
      { lat: b.lat, lng: b.lng, lastSeenAt: new Date() },
    );
    if (moved.length === 0) throw new HttpError(409, "Go online first");
    const ride = await db.find("Ride", { driverId: req.user.id, status: ACTIVE });
    if (ride) {
      await db.insert("RideLocation", { rideId: ride.id, lat: b.lat, lng: b.lng }); // dispute evidence
      await emitRealtime(`user:${ride.riderId}`, "driver:location", { rideId: ride.id, lat: b.lat, lng: b.lng });
    }
    ok(res, { saved: true });
  }),
);

app.get(
  "/driver/offers",
  asDriver,
  wrap(async (req, res) => {
    const d = await db.find("DriverPresence", { userId: req.user.id });
    if (!d?.isOnline || d.lat == null || d.lng == null) return ok(res, []);
    const rides = await db.rows(
      `SELECT * FROM "Ride" WHERE "status" = 'REQUESTED' AND "vehicleType" = $1 AND "requestedAt" >= $2 LIMIT 20`,
      [d.vehicleType, new Date(Date.now() - 120_000)],
    );
    ok(
      res,
      rides
        .map((r) => ({
          rideId: r.id,
          pickupAddress: r.pickupAddress,
          dropAddress: r.dropAddress,
          fare: r.quotedFare,
          distanceToPickupKm: Number(haversineKm(d.lat, d.lng, r.pickupLat, r.pickupLng).toFixed(2)),
        }))
        .filter((r) => r.distanceToPickupKm <= 5)
        .sort((a, b) => a.distanceToPickupKm - b.distanceToPickupKm),
    );
  }),
);

app.post(
  "/rides/:id/accept",
  asDriver,
  wrap(async (req, res) => {
    const d = await db.find("DriverPresence", { userId: req.user.id });
    if (!d?.isOnline) throw new HttpError(403, "Go online first");
    if (await db.find("Ride", { driverId: d.userId, status: ACTIVE }))
      throw new HttpError(409, "Finish your current ride first");
    // Only one driver can win: one conditional UPDATE decides it, the database is the referee.
    const [ride] = await db.updateWhere(
      "Ride",
      { id: req.params.id, status: "REQUESTED", driverId: null, vehicleType: d.vehicleType },
      { status: "ACCEPTED", driverId: d.userId, acceptedAt: new Date() },
    );
    if (!ride) throw new HttpError(409, "Ride already taken or unavailable");
    await logEvent(ride.id, "ACCEPTED", { driverId: d.userId });
    await notifyRide(ride, "ACCEPTED");
    ok(res, { id: ride.id, status: ride.status });
  }),
);

async function driverRide(id, userId) {
  const ride = await db.find("Ride", { id });
  if (!ride || ride.driverId !== userId) throw new HttpError(404, "Ride not found");
  return ride;
}

app.post(
  "/rides/:id/arrived",
  asDriver,
  wrap(async (req, res) => {
    const ride = await driverRide(req.params.id, req.user.id);
    const d = await db.find("DriverPresence", { userId: req.user.id });
    if (d?.lat == null || d.lng == null) throw new HttpError(400, "Share your location first");
    if (haversineKm(d.lat, d.lng, ride.pickupLat, ride.pickupLng) > 0.3)
      throw new HttpError(400, "You are not at the pickup point yet (must be within 300 m)");
    const changed = await db.updateWhere(
      "Ride",
      { id: ride.id, status: "ACCEPTED" },
      { status: "ARRIVED", arrivedAt: new Date() },
    );
    if (changed.length === 0) throw new HttpError(409, "Invalid ride state");
    await logEvent(ride.id, "ARRIVED");
    await notifyRide(ride, "ARRIVED");
    ok(res, { status: "ARRIVED" });
  }),
);

app.post(
  "/rides/:id/start",
  asDriver,
  wrap(async (req, res) => {
    const { otp } = z.object({ otp: z.string().length(4) }).parse(req.body);
    const ride = await driverRide(req.params.id, req.user.id);
    if (ride.otp !== otp) throw new HttpError(400, "Wrong OTP");
    const changed = await db.updateWhere(
      "Ride",
      { id: ride.id, status: "ARRIVED" },
      { status: "STARTED", startedAt: new Date() },
    );
    if (changed.length === 0) throw new HttpError(409, "Invalid ride state");
    await logEvent(ride.id, "STARTED");
    await notifyRide(ride, "STARTED");
    ok(res, { status: "STARTED" });
  }),
);

app.post(
  "/rides/:id/complete",
  asDriver,
  wrap(async (req, res) => {
    const ride = await driverRide(req.params.id, req.user.id);
    if (ride.status !== "STARTED") throw new HttpError(409, "Ride has not started");
    // Rider pays the quote. Only a justified, capped waiting fee can be added.
    const waitMin =
      ride.arrivedAt && ride.startedAt ? (ride.startedAt.getTime() - ride.arrivedAt.getTime()) / 60000 : 0;
    const { waitFee, total } = finalFare(ride.quotedFare, waitMin);
    const changed = await db.updateWhere(
      "Ride",
      { id: ride.id, status: "STARTED" },
      { status: "COMPLETED", completedAt: new Date(), finalFare: total, waitFee },
    );
    if (changed.length === 0) throw new HttpError(409, "Invalid ride state");
    await logEvent(ride.id, "COMPLETED", { quoted: ride.quotedFare, waitFee, final: total });
    // The payment service creates the payment and settles cash rides when it receives this event.
    await publishEvent("ride.completed", {
      rideId: ride.id,
      riderId: ride.riderId,
      driverId: ride.driverId,
      finalFare: total,
      paymentMethod: ride.paymentMethod,
    });
    await notifyRide(ride, "COMPLETED", { finalFare: total });
    ok(res, { status: "COMPLETED", finalFare: total, waitFee });
  }),
);

// ---------------- Geocoding (Nominatim / OpenStreetMap) ----------------
const geoErrors = (e) => {
  if (e instanceof GeoBusyError) throw new HttpError(429, e.message);
  console.error(e);
  throw new HttpError(502, "Address search is unavailable right now");
};

app.get(
  "/geo/search",
  anyUser,
  wrap(async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(3).max(200) }).parse(req.query);
    ok(res, await searchPlaces(q).catch(geoErrors));
  }),
);

app.get(
  "/geo/reverse",
  anyUser,
  wrap(async (req, res) => {
    const { lat: la, lng: lo } = z
      .object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
      .parse(req.query);
    const place = await reversePlace(la, lo).catch(geoErrors);
    ok(res, place ?? { lat: la, lng: lo, address: `${la.toFixed(5)}, ${lo.toFixed(5)}` });
  }),
);

// ---------------- Internal ----------------
app.get(
  "/internal/demand",
  internalOnly,
  wrap(async (_req, res) => ok(res, await demandRatios())),
);

app.get(
  "/internal/rides/:id/evidence",
  internalOnly,
  wrap(async (req, res) => {
    const ride = await db.find("Ride", { id: req.params.id });
    if (!ride) throw new HttpError(404, "Ride not found");
    const [events, locations] = await Promise.all([
      db.rows(`SELECT * FROM "RideEvent" WHERE "rideId" = $1 ORDER BY "createdAt" ASC`, [ride.id]),
      db.rows(`SELECT * FROM "RideLocation" WHERE "rideId" = $1 ORDER BY "createdAt" ASC LIMIT 2000`, [ride.id]),
    ]);
    const { otp, ...safe } = ride;
    ok(res, { ride: safe, events, locations });
  }),
);

app.use(notFound);

app.use(errorHandler);

// ---------------- Background work ----------------
// Admin rejects a driver -> force them offline.
subscribe("events", async (m) => {
  if (m?.type === "driver.status_changed" && m.data?.status !== "APPROVED")
    await db.updateWhere("DriverPresence", { userId: m.data.userId }, { isOnline: false });
});

// Requests nobody accepted within 2 minutes become NO_DRIVER.
setInterval(async () => {
  try {
    const stale = await db.rows(`SELECT * FROM "Ride" WHERE "status" = 'REQUESTED' AND "requestedAt" < $1 LIMIT 50`, [
      new Date(Date.now() - 120_000),
    ]);
    for (const ride of stale) {
      const changed = await db.updateWhere("Ride", { id: ride.id, status: "REQUESTED" }, { status: "NO_DRIVER" });
      if (changed.length) {
        await logEvent(ride.id, "NO_DRIVER");
        await notifyRide(ride, "NO_DRIVER");
      }
    }
  } catch (e) {
    console.error("sweep failed", e);
  }
}, 15_000);

const port = Number(process.env.RIDE_PORT ?? 4002);

app.listen(port, () => console.log(`ride-service on :${port}`));
