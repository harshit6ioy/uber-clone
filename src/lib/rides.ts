import type { RideStatus, Role } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api";
import {
  ACTIVE_RIDE_STATUSES,
  DRIVER_REVIEWS_SHOWN,
  MAX_OFFERS,
  MAX_OFFERS_BOOSTED,
  MAX_SCHEDULED_PER_RIDER,
  OFFER_TIMEOUT_MS,
  OTP_MAX_ATTEMPTS,
  OTP_WINDOW_MS,
  RIDER_ACTIVE_STATUSES,
} from "@/lib/constants";
import { type EarningsRange, rangeStart, summarize } from "@/lib/earnings";
import { calculateFare } from "@/lib/fare";
import { haversineKm } from "@/lib/haversine";
import { findNearbyDrivers } from "@/lib/matching";
import { getRoute } from "@/lib/osrm";
import { generateOtp, otpMatches } from "@/lib/otp";
import { getPricingRules } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";
import { createRateLimiter } from "@/lib/rate-limit";
import { emitToRooms } from "@/lib/realtime";
import { rideInclude, type RideWithRelations } from "@/lib/ride-dto";
import { allowedFrom, CANCELLABLE_BY } from "@/lib/ride-state";
import { dispatchCutoff, isMissed } from "@/lib/schedule";
import { rooms, type RideOfferPayload } from "@/lib/socket-events";
import type { PointInput } from "@/lib/validators/common";
import type { CreateRideInput, RateRideInput } from "@/lib/validators/ride";

/*
 * RIDE BUSINESS RULES
 * ===================
 * Every ride feature lives in this file. Route handlers in src/app/api only
 * check who is calling and then call one of these functions.
 *
 * The ride moves through these statuses (see src/lib/ride-state.ts):
 *
 *   (SCHEDULED) ──due──> REQUESTED ──accept──> ACCEPTED ──arrived──> ARRIVED ──OTP──> STARTED ──> COMPLETED
 *                            │                    │                     │
 *                            └──> NO_DRIVER       └───── CANCELLED <────┘
 *
 * The one idea to remember: every status change is ONE conditional update.
 *
 *     UPDATE "Ride" SET status = 'ACCEPTED' WHERE id = ? AND status = 'REQUESTED'
 *
 * The WHERE clause re-checks the current status inside the database. If two
 * requests race (two drivers tap Accept together), Postgres runs them one after
 * another, so only the first one finds status = 'REQUESTED'. The second one
 * updates 0 rows and we answer "409 ride taken". No locks, no extra tables.
 *
 * After a successful write we "announce" it over Socket.IO (emitToRooms).
 * The database is always written first; the socket message is only a nudge.
 *
 * Sections in this file:
 *   1. Small helpers
 *   2. Lazy expiry of old requests
 *   3. Booking a ride (rider), now or for later
 *   3b. Dispatching scheduled rides when they are due
 *   4. Accepting / rejecting offers (driver)
 *   5. Cancelling
 *   6. Reading rides
 *   7. Trip lifecycle: arrived → started (OTP) → completed (driver)
 *   8. Rating and earnings
 *   9. Rider's live location and the driver's reviews
 */

export type Actor = { id: string; role: Role };

// ─────────────────────────────────────────────────────────────────────────────
// 1. Small helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Offers older than this moment have expired (a driver has 60 s to accept). */
function oldestValidRequestTime(now = Date.now()) {
  return new Date(now - OFFER_TIMEOUT_MS);
}

/** When an offer made at `requestedAt` stops being valid, as an ISO string. */
function offerExpiryTime(requestedAt: Date) {
  return new Date(requestedAt.getTime() + OFFER_TIMEOUT_MS).toISOString();
}

function roundToOneDecimal(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * Prisma error P2002 = "unique constraint failed". Our database has unique
 * indexes that allow only one active ride per rider and per driver, so this is
 * the last line of defence when two requests arrive at the exact same moment.
 */
function isUniqueViolation(err: unknown) {
  return (err as { code?: string } | null)?.code === "P2002";
}

/** Loads a ride with its rider, driver and rating, or answers 404. */
async function findRideOrThrow(rideId: string): Promise<RideWithRelations> {
  const ride = await prisma.ride.findUnique({ where: { id: rideId }, include: rideInclude });
  if (!ride) throw new AppError("NOT_FOUND", "Ride not found");
  return ride;
}

/** A driver must have added vehicle details (a DriverProfile) before doing anything. */
async function findDriverProfileOrThrow(driverUserId: string) {
  const profile = await prisma.driverProfile.findUnique({
    where: { userId: driverUserId },
    select: { id: true, status: true, isOnline: true },
  });
  if (!profile) throw new AppError("FORBIDDEN", "Add your vehicle details first");
  return profile;
}

/** The ride fields a driver sees on an offer card (same shape for socket and REST). */
function describeOffer(ride: {
  id: string;
  vehicleType: RideOfferPayload["vehicleType"];
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
  dropLat: number;
  dropLng: number;
  dropAddress: string;
  distanceKm: number;
  durationMin: number;
  fare: number;
  boostAmount: number;
  requestedAt: Date;
}) {
  return {
    rideId: ride.id,
    vehicleType: ride.vehicleType,
    pickup: { lat: ride.pickupLat, lng: ride.pickupLng, address: ride.pickupAddress },
    drop: { lat: ride.dropLat, lng: ride.dropLng, address: ride.dropAddress },
    distanceKm: ride.distanceKm,
    durationMin: ride.durationMin,
    fare: ride.fare,
    boostAmount: ride.boostAmount,
    expiresAt: offerExpiryTime(ride.requestedAt),
  };
}

/** Tells everyone watching the ride (rider, driver, ride room) its new status. */
function broadcastRideStatus(ride: RideWithRelations) {
  const roomList = [rooms.ride(ride.id), rooms.user(ride.riderId)];
  if (ride.driver) roomList.push(rooms.user(ride.driver.userId));

  // `void`: we don't wait for the socket server. The DB write already happened,
  // and every screen also polls, so a missed message only delays the update.
  void emitToRooms(roomList, "ride:status", {
    rideId: ride.id,
    status: ride.status,
    at: new Date().toISOString(),
    cancelledBy: ride.cancelledBy,
  });
}

/**
 * Removes the offer card from the screens of the drivers who were offered this
 * ride (because it was taken, cancelled or expired). `exceptDriverProfileId` is
 * the driver who accepted it; they move to the trip screen instead.
 */
function tellDriversOfferClosed(
  ride: { id: string; offeredDriverIds: string[] },
  reason: "TAKEN" | "CANCELLED" | "EXPIRED",
  exceptDriverProfileId?: string,
) {
  const profileIds = ride.offeredDriverIds.filter((id) => id !== exceptDriverProfileId);
  if (profileIds.length === 0) return;

  // offeredDriverIds holds DriverProfile ids, but socket rooms are per User id.
  void prisma.driverProfile
    .findMany({ where: { id: { in: profileIds } }, select: { userId: true } })
    .then((drivers) =>
      emitToRooms(
        drivers.map((driver) => rooms.user(driver.userId)),
        "ride:offer:closed",
        { rideId: ride.id, reason },
      ),
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Lazy expiry of old requests
// ─────────────────────────────────────────────────────────────────────────────
//
// A ride that nobody accepts within 60 s should become NO_DRIVER. Instead of a
// background timer or job queue, we check "is it too old?" whenever someone
// reads the ride. Simple, and correct even if the server restarts.

/** If this REQUESTED ride is older than the offer timeout, mark it NO_DRIVER. Returns true if it did. */
export async function expireIfStale(rideId: string): Promise<boolean> {
  const result = await prisma.ride.updateMany({
    where: { id: rideId, status: "REQUESTED", requestedAt: { lt: oldestValidRequestTime() } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  if (result.count === 0) return false;

  const ride = await findRideOrThrow(rideId);
  broadcastRideStatus(ride);
  tellDriversOfferClosed(ride, "EXPIRED");
  return true;
}

/**
 * Same as expireIfStale but for every old request at once. Used by the admin
 * screens so old rides don't show "searching" forever.
 */
export async function expireStaleRequests() {
  const result = await prisma.ride.updateMany({
    where: { status: "REQUESTED", requestedAt: { lt: oldestValidRequestTime() } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  return result.count;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Booking a ride (rider)
// ─────────────────────────────────────────────────────────────────────────────

/** A rider may only have one ride going at a time. */
async function ensureRiderHasNoActiveRide(riderId: string) {
  const activeRide = await prisma.ride.findFirst({
    where: { riderId, status: { in: [...RIDER_ACTIVE_STATUSES] } },
    select: { id: true, status: true },
  });
  if (!activeRide) return;

  // An old unanswered request doesn't count: expire it and let the rider book again.
  const wasStaleRequest = activeRide.status === "REQUESTED" && (await expireIfStale(activeRide.id));
  if (wasStaleRequest) return;

  throw new AppError("ACTIVE_RIDE_EXISTS", "You already have a ride in progress", {
    rideId: activeRide.id,
  });
}

/** The driver will call the rider at pickup, so a booking needs a phone number. */
async function ensureRiderHasPhone(riderId: string) {
  const rider = await prisma.user.findUnique({ where: { id: riderId }, select: { phone: true } });
  if (!rider?.phone) {
    throw new AppError("PHONE_REQUIRED", "Add your mobile number so your driver can call you");
  }
}

/** A rider may keep only a few rides booked for later. */
async function ensureScheduledLimit(riderId: string) {
  const upcoming = await prisma.ride.count({ where: { riderId, status: "SCHEDULED" } });
  if (upcoming >= MAX_SCHEDULED_PER_RIDER) {
    throw new AppError(
      "CONFLICT",
      `You can have up to ${MAX_SCHEDULED_PER_RIDER} scheduled rides. Cancel one first.`,
    );
  }
}

/** Sends a "ride:offer" to each driver; boosted rides reach a few more drivers. */
function sendOffers(ride: RideWithRelations, drivers: { userId: string; distanceKm: number }[]) {
  const offer = describeOffer(ride);
  for (const driver of drivers) {
    void emitToRooms([rooms.user(driver.userId)], "ride:offer", {
      ...offer,
      pickupDistanceKm: roundToOneDecimal(driver.distanceKm),
    });
  }
}

/** How many drivers get the offer. Adding a boost widens the net from 3 to 5. */
function offerLimit(boostAmount: number) {
  return boostAmount > 0 ? MAX_OFFERS_BOOSTED : MAX_OFFERS;
}

/**
 * Rider books a ride:
 *   1. make sure they have a phone number and no other ride going
 *   2. on the server, get the route and price it (plus any boost the rider added)
 *   3a. booked for later: save it as SCHEDULED and stop. It is offered to
 *       drivers 10 minutes before the pickup time (see section 3b).
 *   3b. riding now: find nearby drivers, save the ride (with a fresh OTP) and
 *       the list of drivers offered it, then send each a "ride:offer" event
 */
export async function createRide(riderId: string, input: CreateRideInput) {
  const scheduledFor = input.scheduledFor ?? null;

  // Step 1
  await ensureRiderHasPhone(riderId);
  if (scheduledFor) await ensureScheduledLimit(riderId);
  else await ensureRiderHasNoActiveRide(riderId);

  // Step 2. Never trust a fare sent by the browser: compute everything here.
  // The boost arrives in rupees (10/20/30, checked by Zod) and is stored in paise.
  const boostAmount = input.boostRupees * 100;
  const [route, pricingRules, nearbyDrivers] = await Promise.all([
    getRoute(input.pickup, input.drop),
    getPricingRules(),
    // Drivers near now don't matter for a ride hours away: we search again at dispatch.
    scheduledFor ? Promise.resolve([]) : findNearbyDrivers(input.pickup, input.vehicleType),
  ]);
  const fare =
    calculateFare(pricingRules[input.vehicleType], route.distanceKm, route.durationMin) +
    boostAmount;
  const offeredDrivers = nearbyDrivers.slice(0, offerLimit(boostAmount)); // nearest first
  const now = new Date();
  const nobodyNearby = !scheduledFor && offeredDrivers.length === 0;

  let ride: RideWithRelations;
  try {
    ride = await prisma.ride.create({
      data: {
        riderId,
        vehicleType: input.vehicleType,
        pickupLat: input.pickup.lat,
        pickupLng: input.pickup.lng,
        pickupAddress: input.pickup.address,
        dropLat: input.drop.lat,
        dropLng: input.drop.lng,
        dropAddress: input.drop.address,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        routeGeometry: route.geometry,
        fare,
        boostAmount,
        otp: generateOtp(),
        offeredDriverIds: offeredDrivers.map((driver) => driver.id),
        requestedAt: now,
        // Step 3a
        ...(scheduledFor ? { status: "SCHEDULED", scheduledFor } : {}),
        // Nobody nearby: save the attempt as NO_DRIVER right away instead of waiting 60 s.
        ...(nobodyNearby ? { status: "NO_DRIVER", cancelledAt: now, cancelledBy: "SYSTEM" } : {}),
      },
      include: rideInclude,
    });
  } catch (err) {
    // Two "Request" taps at the same instant: the unique index lets only one through.
    if (isUniqueViolation(err)) {
      throw new AppError("ACTIVE_RIDE_EXISTS", "You already have a ride in progress");
    }
    throw err;
  }

  // Step 3b
  sendOffers(ride, offeredDrivers);
  return { ride, offeredCount: offeredDrivers.length };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3b. Dispatching scheduled rides when they are due
// ─────────────────────────────────────────────────────────────────────────────
//
// No cron job: online drivers ask for offers every few seconds, riders open
// their ride page, and each of those reads first calls this function. If a
// scheduled ride's pickup time is within 10 minutes, it becomes a normal
// REQUESTED ride and is offered to nearby drivers, exactly like "ride now".

/** Turns one due SCHEDULED ride into REQUESTED (or NO_DRIVER). Safe if two servers race. */
async function dispatchScheduledRide(ride: {
  id: string;
  riderId: string;
  pickupLat: number;
  pickupLng: number;
  vehicleType: RideOfferPayload["vehicleType"];
  boostAmount: number;
  scheduledFor: Date | null;
}) {
  const now = new Date();
  const missed = ride.scheduledFor != null && isMissed(ride.scheduledFor, now);
  const drivers = missed
    ? []
    : (
        await findNearbyDrivers({ lat: ride.pickupLat, lng: ride.pickupLng }, ride.vehicleType)
      ).slice(0, offerLimit(ride.boostAmount));

  // Too late, or nobody around: close it as NO_DRIVER so the rider can rebook.
  if (drivers.length === 0) {
    const closed = await prisma.ride.updateMany({
      where: { id: ride.id, status: "SCHEDULED" },
      data: { status: "NO_DRIVER", cancelledAt: now, cancelledBy: "SYSTEM" },
    });
    if (closed.count > 0) broadcastRideStatus(await findRideOrThrow(ride.id));
    return;
  }

  // Same race-safe pattern as accept: only the first caller finds it SCHEDULED.
  // requestedAt is reset to now so the driver gets the usual 60 s to accept.
  let result: { count: number };
  try {
    result = await prisma.ride.updateMany({
      where: { id: ride.id, status: { in: allowedFrom("REQUESTED") } },
      data: {
        status: "REQUESTED",
        requestedAt: now,
        offeredDriverIds: drivers.map((driver) => driver.id),
      },
    });
  } catch (err) {
    // The rider is already on another ride (one active ride per rider).
    if (!isUniqueViolation(err)) throw err;
    await prisma.ride.updateMany({
      where: { id: ride.id, status: "SCHEDULED" },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledBy: "SYSTEM",
        cancelReason: "You were already on another ride at the scheduled time",
      },
    });
    broadcastRideStatus(await findRideOrThrow(ride.id));
    return;
  }
  if (result.count === 0) return; // someone else dispatched (or the rider cancelled) it

  const updated = await findRideOrThrow(ride.id);
  broadcastRideStatus(updated);
  sendOffers(updated, drivers);
}

/** Dispatches every scheduled ride whose pickup time is near. Cheap when none are due. */
export async function dispatchDueScheduledRides(now = new Date()) {
  const due = await prisma.ride.findMany({
    where: { status: "SCHEDULED", scheduledFor: { lte: dispatchCutoff(now) } },
    orderBy: { scheduledFor: "asc" },
    take: 10, // a handful per call keeps each request quick; the next poll gets the rest
    select: {
      id: true,
      riderId: true,
      pickupLat: true,
      pickupLng: true,
      vehicleType: true,
      boostAmount: true,
      scheduledFor: true,
    },
  });
  for (const ride of due) await dispatchScheduledRide(ride);
  return due.length;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Accepting / rejecting offers (driver)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Driver accepts an offer. This is the classic race condition question:
 * "what if two drivers accept the same ride at the same time?"
 * Answer: the conditional update below. Only one of them can win.
 */
export async function acceptRide(rideId: string, driverUserId: string) {
  const profile = await findDriverProfileOrThrow(driverUserId);
  if (profile.status !== "APPROVED" || !profile.isOnline) {
    throw new AppError("FORBIDDEN", "Go online to accept rides");
  }

  const driverActiveRides = await prisma.ride.count({
    where: { driverId: profile.id, status: { in: [...ACTIVE_RIDE_STATUSES] } },
  });
  if (driverActiveRides > 0) {
    throw new AppError("ACTIVE_RIDE_EXISTS", "Finish your current trip first");
  }

  // The race-safe step. The WHERE clause says: "only if the ride is still
  // waiting, has no driver yet, was offered to me, and hasn't expired".
  // If another driver got there first, 0 rows match.
  let result: { count: number };
  try {
    result = await prisma.ride.updateMany({
      where: {
        id: rideId,
        status: "REQUESTED",
        driverId: null,
        offeredDriverIds: { has: profile.id },
        requestedAt: { gte: oldestValidRequestTime() },
      },
      data: { status: "ACCEPTED", driverId: profile.id, acceptedAt: new Date() },
    });
  } catch (err) {
    // Same driver accepting two different rides at once: the unique index keeps only one.
    if (isUniqueViolation(err)) {
      throw new AppError("ACTIVE_RIDE_EXISTS", "Finish your current trip first");
    }
    throw err;
  }

  if (result.count === 0) {
    await expireIfStale(rideId); // maybe it lost because it was too old
    throw new AppError("RIDE_TAKEN", "This ride is no longer available");
  }

  // We won. Tell the rider, update everyone's screen, and close the other drivers' cards.
  const ride = await findRideOrThrow(rideId);
  void emitToRooms([rooms.user(ride.riderId)], "ride:accepted", { rideId });
  broadcastRideStatus(ride);
  tellDriversOfferClosed(ride, "TAKEN", profile.id);
  return ride;
}

/** Driver says no. If every offered driver says no, the rider hears "no driver" right away. */
export async function rejectRide(rideId: string, driverUserId: string) {
  const profile = await findDriverProfileOrThrow(driverUserId);

  // Remove this driver from the offer list. Postgres' array_remove runs as one
  // atomic statement, so two drivers rejecting together can't undo each other.
  await prisma.$executeRaw`
    UPDATE "Ride" SET "offeredDriverIds" = array_remove("offeredDriverIds", ${profile.id})
    WHERE id = ${rideId} AND status = 'REQUESTED'`;

  // Nobody left to ask? Then the ride becomes NO_DRIVER now instead of after the timeout.
  const result = await prisma.ride.updateMany({
    where: { id: rideId, status: "REQUESTED", offeredDriverIds: { isEmpty: true } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  if (result.count > 0) broadcastRideStatus(await findRideOrThrow(rideId));
}

/** Open offers for a driver. The REST fallback for the "ride:offer" socket event. */
export async function listOffers(driverUserId: string) {
  const profile = await findDriverProfileOrThrow(driverUserId);
  await dispatchDueScheduledRides(); // a scheduled ride may have just become due

  const openRides = await prisma.ride.findMany({
    where: {
      status: "REQUESTED",
      offeredDriverIds: { has: profile.id },
      requestedAt: { gte: oldestValidRequestTime() },
    },
    orderBy: { requestedAt: "asc" },
    select: {
      id: true,
      vehicleType: true,
      pickupLat: true,
      pickupLng: true,
      pickupAddress: true,
      dropLat: true,
      dropLng: true,
      dropAddress: true,
      distanceKm: true,
      durationMin: true,
      fare: true,
      boostAmount: true,
      requestedAt: true,
    },
  });

  // The driver's last saved GPS position, to show "pickup is 1.2 km away".
  const driverPosition = await prisma.driverProfile.findUnique({
    where: { id: profile.id },
    select: { lat: true, lng: true },
  });
  const driverLat = driverPosition?.lat;
  const driverLng = driverPosition?.lng;

  return openRides.map((ride) => {
    let pickupDistanceKm: number | null = null;
    if (driverLat != null && driverLng != null) {
      const km = haversineKm(
        { lat: driverLat, lng: driverLng },
        { lat: ride.pickupLat, lng: ride.pickupLng },
      );
      pickupDistanceKm = roundToOneDecimal(km);
    }
    const { expiresAt, ...offer } = describeOffer(ride);
    return { ...offer, pickupDistanceKm, expiresAt };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Cancelling
// ─────────────────────────────────────────────────────────────────────────────

/** Is the caller this ride's rider or its assigned driver? Anyone else may not cancel. */
function whoIsCancelling(ride: RideWithRelations, actor: Actor): "RIDER" | "DRIVER" {
  if (actor.role === "RIDER" && ride.riderId === actor.id) return "RIDER";
  if (actor.role === "DRIVER" && ride.driver?.userId === actor.id) return "DRIVER";
  throw new AppError("FORBIDDEN", "This isn't your ride");
}

export async function cancelRide(rideId: string, actor: Actor, reason?: string) {
  const ride = await findRideOrThrow(rideId);
  const cancelledBy = whoIsCancelling(ride, actor);

  // Riders can cancel before the trip starts; drivers only after accepting.
  // Once STARTED, nobody can cancel (see CANCELLABLE_BY in ride-state.ts).
  const result = await prisma.ride.updateMany({
    where: { id: rideId, status: { in: [...CANCELLABLE_BY[cancelledBy]] } },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelledBy, cancelReason: reason },
  });
  if (result.count === 0) {
    throw new AppError("INVALID_TRANSITION", "This ride can't be cancelled now");
  }

  const updated = await findRideOrThrow(rideId);
  broadcastRideStatus(updated);
  // If it was still looking for a driver, remove the offer from drivers' screens.
  // (A SCHEDULED ride was never offered, so there is nothing to remove.)
  if (ride.status === "REQUESTED") tellDriversOfferClosed(ride, "CANCELLED");
  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Reading rides
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One ride, if the caller is allowed to see it: the admin, its rider, its
 * driver, or a driver it is currently offered to.
 */
export async function getRideFor(rideId: string, actor: Actor) {
  await dispatchDueScheduledRides();
  await expireIfStale(rideId);
  const ride = await findRideOrThrow(rideId);

  const isAdmin = actor.role === "ADMIN";
  const isRider = ride.riderId === actor.id;
  const isAssignedDriver = ride.driver?.userId === actor.id;
  if (isAdmin || isRider || isAssignedDriver) return ride;

  if (actor.role === "DRIVER" && ride.status === "REQUESTED") {
    const profile = await findDriverProfileOrThrow(actor.id);
    if (ride.offeredDriverIds.includes(profile.id)) return ride;
  }
  // 404 rather than 403, so strangers can't even learn that the ride exists.
  throw new AppError("NOT_FOUND", "Ride not found");
}

/** The ride the caller is in the middle of, or null. Dashboards use it to redirect. */
export async function getActiveRide(actor: Actor): Promise<RideWithRelations | null> {
  if (actor.role === "RIDER") return getRiderActiveRide(actor.id);
  if (actor.role === "DRIVER") return getDriverActiveRide(actor.id);
  return null;
}

async function getRiderActiveRide(riderId: string) {
  await dispatchDueScheduledRides(); // their booked-for-later ride may be starting now
  let ride = await prisma.ride.findFirst({
    where: { riderId, status: { in: [...RIDER_ACTIVE_STATUSES] } },
    orderBy: { requestedAt: "desc" },
    include: rideInclude,
  });
  if (ride?.status === "REQUESTED" && (await expireIfStale(ride.id))) {
    ride = await findRideOrThrow(ride.id);
  }
  // A request that just expired is over, so it is not "active".
  if (ride?.status === "NO_DRIVER") return null;
  return ride;
}

async function getDriverActiveRide(driverUserId: string) {
  return prisma.ride.findFirst({
    where: { driver: { userId: driverUserId }, status: { in: [...ACTIVE_RIDE_STATUSES] } },
    include: rideInclude,
  });
}

/** Ride history, newest first. Riders see their rides, drivers theirs, admins all. */
export async function listRides(
  actor: Actor,
  opts: { page: number; limit: number; status?: RideStatus },
) {
  const where: { riderId?: string; driver?: { userId: string }; status?: RideStatus } = {};
  if (actor.role === "RIDER") where.riderId = actor.id;
  if (actor.role === "DRIVER") where.driver = { userId: actor.id };
  if (opts.status) where.status = opts.status;

  const [items, total] = await Promise.all([
    prisma.ride.findMany({
      where,
      orderBy: { requestedAt: "desc" },
      skip: (opts.page - 1) * opts.limit,
      take: opts.limit,
      include: rideInclude,
    }),
    prisma.ride.count({ where }),
  ]);
  return { items, total };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Trip lifecycle (assigned driver only): ACCEPTED → ARRIVED → STARTED → COMPLETED
// ─────────────────────────────────────────────────────────────────────────────

// A 4-digit OTP has only 10,000 values, so we allow 5 wrong tries per ride
// every 10 minutes. Without this, a script could guess the code in seconds.
const otpAttemptLimiter = createRateLimiter({ limit: OTP_MAX_ATTEMPTS, windowMs: OTP_WINDOW_MS });

/** Loads the ride and checks the caller is the driver assigned to it. */
async function findRideForAssignedDriver(rideId: string, driverUserId: string) {
  const ride = await findRideOrThrow(rideId);
  if (ride.driver?.userId !== driverUserId) throw new AppError("NOT_FOUND", "Ride not found");
  return ride;
}

/**
 * Moves a trip one step forward, e.g. ARRIVED → STARTED, and records the time.
 * allowedFrom("STARTED") returns ["ARRIVED"], so the update only works if the
 * ride is really in the step before. Otherwise: 409 INVALID_TRANSITION.
 */
async function moveTripForward(
  ride: RideWithRelations,
  nextStatus: "ARRIVED" | "STARTED" | "COMPLETED",
  timestampField: "arrivedAt" | "startedAt" | "completedAt",
  errorMessage: string,
) {
  const result = await prisma.ride.updateMany({
    where: { id: ride.id, driverId: ride.driver!.id, status: { in: allowedFrom(nextStatus) } },
    data: { status: nextStatus, [timestampField]: new Date() },
  });
  if (result.count === 0) throw new AppError("INVALID_TRANSITION", errorMessage);

  const updated = await findRideOrThrow(ride.id);
  broadcastRideStatus(updated);
  return updated;
}

export async function markArrived(rideId: string, driverUserId: string) {
  const ride = await findRideForAssignedDriver(rideId, driverUserId);
  return moveTripForward(ride, "ARRIVED", "arrivedAt", "This ride can't be marked arrived now");
}

/** The driver types the rider's 4-digit OTP to prove they picked up the right person. */
export async function startRide(rideId: string, driverUserId: string, otp: string) {
  const ride = await findRideForAssignedDriver(rideId, driverUserId);
  if (ride.status !== "ARRIVED") {
    throw new AppError("INVALID_TRANSITION", "Mark yourself arrived before starting the trip");
  }
  if (!otpAttemptLimiter(ride.id).allowed) {
    throw new AppError("RATE_LIMITED", "Too many wrong codes. Ask the rider and try again later");
  }
  // otpMatches uses a constant-time compare, so timing can't leak the digits.
  if (!otpMatches(ride.otp, otp)) {
    throw new AppError("INVALID_OTP", "That code is not correct");
  }
  return moveTripForward(ride, "STARTED", "startedAt", "This trip can't be started now");
}

export async function completeRide(rideId: string, driverUserId: string) {
  const ride = await findRideForAssignedDriver(rideId, driverUserId);
  return moveTripForward(ride, "COMPLETED", "completedAt", "This trip can't be completed now");
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Rating and earnings
// ─────────────────────────────────────────────────────────────────────────────

/** Rider rates the driver once, after the trip is completed. */
export async function rateRide(rideId: string, riderId: string, input: RateRideInput) {
  const ride = await findRideOrThrow(rideId);
  if (ride.riderId !== riderId) throw new AppError("NOT_FOUND", "Ride not found");
  if (ride.status !== "COMPLETED" || !ride.driver) {
    throw new AppError("INVALID_TRANSITION", "You can rate a ride after it's completed");
  }
  if (ride.rating) throw new AppError("CONFLICT", "You already rated this ride");
  const driverId = ride.driver.id;

  try {
    // A transaction: the rating row and the driver's new average are saved
    // together, or not at all.
    return await prisma.$transaction(async (tx) => {
      const rating = await tx.rating.create({
        data: { rideId, riderId, driverId, score: input.score, comment: input.comment || null },
        select: { score: true, comment: true },
      });
      // New average = (old average × old count + new score) / (old count + 1).
      // Same formula as nextAverage() in rating.ts, but done inside Postgres so
      // two ratings saved at once can't overwrite each other.
      await tx.$executeRaw`
        UPDATE "DriverProfile"
        SET "ratingAvg" = ("ratingAvg" * "ratingCount" + ${input.score}) / ("ratingCount" + 1),
            "ratingCount" = "ratingCount" + 1
        WHERE id = ${driverId}`;
      return rating;
    });
  } catch (err) {
    // rideId is unique on Rating: a double-click fails here instead of counting twice.
    if (isUniqueViolation(err)) {
      throw new AppError("CONFLICT", "You already rated this ride");
    }
    throw err;
  }
}

/** Driver's earnings for today, this week, or all time (amounts in paise). */
export async function getEarnings(driverUserId: string, range: EarningsRange) {
  const profile = await prisma.driverProfile.findUnique({
    where: { userId: driverUserId },
    select: { id: true, ratingAvg: true, ratingCount: true },
  });
  if (!profile) throw new AppError("FORBIDDEN", "Add your vehicle details first");

  const since = rangeStart(range); // null means "all time"
  const completedTrips = await prisma.ride.findMany({
    where: {
      driverId: profile.id,
      status: "COMPLETED",
      ...(since ? { completedAt: { gte: since } } : {}),
    },
    select: { fare: true, completedAt: true },
  });

  return {
    range,
    ...summarize(completedTrips),
    ratingAvg: profile.ratingAvg,
    ratingCount: profile.ratingCount,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Rider's live location and the driver's reviews
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The rider's phone sends its GPS position every few seconds while waiting for
 * pickup. We save it on the ride (so a refresh or the polling fallback still
 * shows it) and then announce it to the ride room, so the driver's map moves.
 * Same rule as every other change: write to the DB first, then emit.
 */
export async function updateRiderLocation(rideId: string, riderId: string, point: PointInput) {
  const now = new Date();
  const result = await prisma.ride.updateMany({
    where: { id: rideId, riderId, status: { in: ["ACCEPTED", "ARRIVED"] } },
    data: { riderLat: point.lat, riderLng: point.lng, riderLocationAt: now },
  });
  if (result.count === 0) {
    throw new AppError("INVALID_TRANSITION", "Location is shared only while waiting for pickup");
  }
  void emitToRooms([rooms.ride(rideId)], "rider:location", {
    rideId,
    lat: point.lat,
    lng: point.lng,
    at: now.toISOString(),
  });
}

/** The latest reviews of this ride's driver, for the rider to see while they wait. */
export async function getDriverReviews(rideId: string, riderId: string) {
  const ride = await prisma.ride.findUnique({
    where: { id: rideId },
    select: { riderId: true, driverId: true },
  });
  if (!ride || ride.riderId !== riderId) throw new AppError("NOT_FOUND", "Ride not found");
  if (!ride.driverId) return [];

  const reviews = await prisma.rating.findMany({
    where: { driverId: ride.driverId },
    orderBy: { createdAt: "desc" },
    take: DRIVER_REVIEWS_SHOWN,
    // Only the first name of the reviewer: enough to feel real, not a privacy leak.
    select: { score: true, comment: true, createdAt: true, rider: { select: { name: true } } },
  });
  return reviews.map((review) => ({
    score: review.score,
    comment: review.comment,
    createdAt: review.createdAt,
    riderFirstName: review.rider.name.split(" ")[0],
  }));
}
