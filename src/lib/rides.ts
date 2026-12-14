import type { Role } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api";
import {
  ACTIVE_RIDE_STATUSES,
  MAX_OFFERS,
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
import { rooms } from "@/lib/socket-events";
import type { CreateRideInput, RateRideInput } from "@/lib/validators/ride";

// Ride business rules live here; route handlers stay thin.
// Every status change is ONE conditional updateMany: the WHERE clause re-checks
// the current status, so concurrent requests can't both succeed.

export type Actor = { id: string; role: Role };

const offerCutoff = (now = Date.now()) => new Date(now - OFFER_TIMEOUT_MS);

/** Postgres unique violation (Prisma P2002), e.g. from the one-active-ride indexes. */
function isUniqueViolation(err: unknown) {
  return (err as { code?: string } | null)?.code === "P2002";
}

async function loadRide(id: string): Promise<RideWithRelations> {
  const ride = await prisma.ride.findUnique({ where: { id }, include: rideInclude });
  if (!ride) throw new AppError("NOT_FOUND", "Ride not found");
  return ride;
}

async function driverProfileFor(userId: string) {
  const profile = await prisma.driverProfile.findUnique({
    where: { userId },
    select: { id: true, status: true, isOnline: true },
  });
  if (!profile) throw new AppError("FORBIDDEN", "Add your vehicle details first");
  return profile;
}

function closeOffers(
  ride: { id: string; offeredDriverIds: string[] },
  reason: "TAKEN" | "CANCELLED" | "EXPIRED",
  exceptProfileId?: string,
) {
  const ids = ride.offeredDriverIds.filter((id) => id !== exceptProfileId);
  if (ids.length === 0) return;
  void prisma.driverProfile
    .findMany({ where: { id: { in: ids } }, select: { userId: true } })
    .then((drivers) =>
      emitToRooms(
        drivers.map((d) => rooms.user(d.userId)),
        "ride:offer:closed",
        { rideId: ride.id, reason },
      ),
    );
}

function announceStatus(ride: RideWithRelations) {
  const roomList = [rooms.ride(ride.id), rooms.user(ride.riderId)];
  if (ride.driver) roomList.push(rooms.user(ride.driver.userId));
  void emitToRooms(roomList, "ride:status", {
    rideId: ride.id,
    status: ride.status,
    at: new Date().toISOString(),
    cancelledBy: ride.cancelledBy,
  });
}

/** REQUESTED rides older than the offer timeout become NO_DRIVER (lazy expiry). */
export async function expireIfStale(rideId: string): Promise<boolean> {
  const res = await prisma.ride.updateMany({
    where: { id: rideId, status: "REQUESTED", requestedAt: { lt: offerCutoff() } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  if (res.count === 0) return false;
  const ride = await loadRide(rideId);
  announceStatus(ride);
  closeOffers(ride, "EXPIRED");
  return true;
}

export async function createRide(riderId: string, input: CreateRideInput) {
  const active = await prisma.ride.findFirst({
    where: { riderId, status: { in: [...RIDER_ACTIVE_STATUSES] } },
    select: { id: true, status: true, requestedAt: true },
  });
  if (active && !(active.status === "REQUESTED" && (await expireIfStale(active.id)))) {
    throw new AppError("ACTIVE_RIDE_EXISTS", "You already have a ride in progress", {
      rideId: active.id,
    });
  }

  // Never trust the client's fare: recompute route and price on the server.
  const [route, rules, nearby] = await Promise.all([
    getRoute(input.pickup, input.drop),
    getPricingRules(),
    findNearbyDrivers(input.pickup, input.vehicleType),
  ]);
  const offered = nearby.slice(0, MAX_OFFERS);
  const now = new Date();

  const ride = await prisma.ride
    .create({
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
        fare: calculateFare(rules[input.vehicleType], route.distanceKm, route.durationMin),
        otp: generateOtp(),
        offeredDriverIds: offered.map((d) => d.id),
        requestedAt: now,
        // Nobody nearby: record the attempt honestly instead of waiting 60 s.
        ...(offered.length === 0
          ? { status: "NO_DRIVER", cancelledAt: now, cancelledBy: "SYSTEM" }
          : {}),
      },
      include: rideInclude,
    })
    .catch((err) => {
      // Two "Request" taps at the same instant: the database index lets only one through.
      if (isUniqueViolation(err)) {
        throw new AppError("ACTIVE_RIDE_EXISTS", "You already have a ride in progress");
      }
      throw err;
    });

  const expiresAt = new Date(now.getTime() + OFFER_TIMEOUT_MS).toISOString();
  for (const d of offered) {
    void emitToRooms([rooms.user(d.userId)], "ride:offer", {
      rideId: ride.id,
      vehicleType: ride.vehicleType,
      pickup: { lat: ride.pickupLat, lng: ride.pickupLng, address: ride.pickupAddress },
      drop: { lat: ride.dropLat, lng: ride.dropLng, address: ride.dropAddress },
      distanceKm: ride.distanceKm,
      durationMin: ride.durationMin,
      fare: ride.fare,
      pickupDistanceKm: Math.round(d.distanceKm * 10) / 10,
      expiresAt,
    });
  }
  return { ride, offeredCount: offered.length };
}

export async function acceptRide(rideId: string, driverUserId: string) {
  const profile = await driverProfileFor(driverUserId);
  if (profile.status !== "APPROVED" || !profile.isOnline) {
    throw new AppError("FORBIDDEN", "Go online to accept rides");
  }
  const busy = await prisma.ride.count({
    where: { driverId: profile.id, status: { in: [...ACTIVE_RIDE_STATUSES] } },
  });
  if (busy > 0) throw new AppError("ACTIVE_RIDE_EXISTS", "Finish your current trip first");

  // The race-safe step: only one driver's update can match status=REQUESTED + driverId=null.
  const result = await prisma.ride
    .updateMany({
      where: {
        id: rideId,
        status: "REQUESTED",
        driverId: null,
        offeredDriverIds: { has: profile.id },
        requestedAt: { gte: offerCutoff() },
      },
      data: { status: "ACCEPTED", driverId: profile.id, acceptedAt: new Date() },
    })
    .catch((err) => {
      // Same driver accepting two rides at once: the database index keeps only one.
      if (isUniqueViolation(err)) {
        throw new AppError("ACTIVE_RIDE_EXISTS", "Finish your current trip first");
      }
      throw err;
    });
  if (result.count === 0) {
    await expireIfStale(rideId);
    throw new AppError("RIDE_TAKEN", "This ride is no longer available");
  }

  const ride = await loadRide(rideId);
  void emitToRooms([rooms.user(ride.riderId)], "ride:accepted", { rideId });
  announceStatus(ride);
  closeOffers(ride, "TAKEN", profile.id);
  return ride;
}

export async function rejectRide(rideId: string, driverUserId: string) {
  const profile = await driverProfileFor(driverUserId);
  // array_remove is atomic, so two drivers rejecting at once can't overwrite each other.
  await prisma.$executeRaw`
    UPDATE "Ride" SET "offeredDriverIds" = array_remove("offeredDriverIds", ${profile.id})
    WHERE id = ${rideId} AND status = 'REQUESTED'`;
  // Everyone said no → tell the rider now instead of waiting for the timeout.
  const emptied = await prisma.ride.updateMany({
    where: { id: rideId, status: "REQUESTED", offeredDriverIds: { isEmpty: true } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  if (emptied.count > 0) announceStatus(await loadRide(rideId));
}

export async function cancelRide(rideId: string, actor: Actor, reason?: string) {
  const ride = await loadRide(rideId);
  let who: "RIDER" | "DRIVER";
  if (actor.role === "RIDER" && ride.riderId === actor.id) who = "RIDER";
  else if (actor.role === "DRIVER" && ride.driver?.userId === actor.id) who = "DRIVER";
  else throw new AppError("FORBIDDEN", "This isn't your ride");

  const result = await prisma.ride.updateMany({
    where: {
      id: rideId,
      status: { in: [...CANCELLABLE_BY[who]] },
    },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: who, cancelReason: reason },
  });
  if (result.count === 0) {
    throw new AppError("INVALID_TRANSITION", "This ride can't be cancelled now");
  }

  const updated = await loadRide(rideId);
  announceStatus(updated);
  if (ride.status === "REQUESTED") closeOffers(ride, "CANCELLED");
  return updated;
}

/** Ride the viewer may read; offered drivers may read a REQUESTED ride. */
export async function getRideFor(rideId: string, actor: Actor) {
  await expireIfStale(rideId);
  const ride = await loadRide(rideId);
  if (actor.role === "ADMIN" || ride.riderId === actor.id || ride.driver?.userId === actor.id) {
    return ride;
  }
  if (actor.role === "DRIVER" && ride.status === "REQUESTED") {
    const profile = await driverProfileFor(actor.id);
    if (ride.offeredDriverIds.includes(profile.id)) return ride;
  }
  throw new AppError("NOT_FOUND", "Ride not found"); // don't reveal that it exists
}

export async function getActiveRide(actor: Actor) {
  let ride: RideWithRelations | null = null;
  if (actor.role === "RIDER") {
    ride = await prisma.ride.findFirst({
      where: { riderId: actor.id, status: { in: [...RIDER_ACTIVE_STATUSES] } },
      orderBy: { requestedAt: "desc" },
      include: rideInclude,
    });
    if (ride?.status === "REQUESTED" && (await expireIfStale(ride.id)))
      ride = await loadRide(ride.id);
    if (ride && ride.status === "NO_DRIVER") return null;
  } else if (actor.role === "DRIVER") {
    ride = await prisma.ride.findFirst({
      where: { driver: { userId: actor.id }, status: { in: [...ACTIVE_RIDE_STATUSES] } },
      include: rideInclude,
    });
  }
  return ride;
}

/** Open offers for a driver (polling fallback for the ride:offer socket event). */
export async function listOffers(driverUserId: string) {
  const profile = await driverProfileFor(driverUserId);
  const rides = await prisma.ride.findMany({
    where: {
      status: "REQUESTED",
      offeredDriverIds: { has: profile.id },
      requestedAt: { gte: offerCutoff() },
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
      requestedAt: true,
    },
  });
  const me = await prisma.driverProfile.findUnique({
    where: { id: profile.id },
    select: { lat: true, lng: true },
  });
  return rides.map((r) => ({
    rideId: r.id,
    vehicleType: r.vehicleType,
    pickup: { lat: r.pickupLat, lng: r.pickupLng, address: r.pickupAddress },
    drop: { lat: r.dropLat, lng: r.dropLng, address: r.dropAddress },
    distanceKm: r.distanceKm,
    durationMin: r.durationMin,
    fare: r.fare,
    pickupDistanceKm:
      me?.lat != null && me.lng != null
        ? Math.round(
            haversineKm({ lat: me.lat, lng: me.lng }, { lat: r.pickupLat, lng: r.pickupLng }) * 10,
          ) / 10
        : null,
    expiresAt: new Date(r.requestedAt.getTime() + OFFER_TIMEOUT_MS).toISOString(),
  }));
}

export async function listRides(
  actor: Actor,
  opts: { page: number; limit: number; status?: RideWithRelations["status"] },
) {
  const where =
    actor.role === "RIDER"
      ? { riderId: actor.id }
      : actor.role === "DRIVER"
        ? { driver: { userId: actor.id } }
        : {};
  const fullWhere = { ...where, ...(opts.status ? { status: opts.status } : {}) };
  const [items, total] = await Promise.all([
    prisma.ride.findMany({
      where: fullWhere,
      orderBy: { requestedAt: "desc" },
      skip: (opts.page - 1) * opts.limit,
      take: opts.limit,
      include: rideInclude,
    }),
    prisma.ride.count({ where: fullWhere }),
  ]);
  return { items, total };
}

// ---- Trip lifecycle (assigned driver only): ACCEPTED → ARRIVED → STARTED → COMPLETED ----

const otpLimiter = createRateLimiter({ limit: OTP_MAX_ATTEMPTS, windowMs: OTP_WINDOW_MS });

/** Loads the ride and checks the caller is its assigned driver. */
async function rideForDriver(rideId: string, driverUserId: string) {
  const ride = await loadRide(rideId);
  if (ride.driver?.userId !== driverUserId) throw new AppError("NOT_FOUND", "Ride not found");
  return ride;
}

async function moveTo(
  ride: RideWithRelations,
  to: "ARRIVED" | "STARTED" | "COMPLETED",
  stamp: "arrivedAt" | "startedAt" | "completedAt",
  message: string,
) {
  const result = await prisma.ride.updateMany({
    where: { id: ride.id, driverId: ride.driver!.id, status: { in: allowedFrom(to) } },
    data: { status: to, [stamp]: new Date() },
  });
  if (result.count === 0) throw new AppError("INVALID_TRANSITION", message);
  const updated = await loadRide(ride.id);
  announceStatus(updated);
  return updated;
}

export async function markArrived(rideId: string, driverUserId: string) {
  const ride = await rideForDriver(rideId, driverUserId);
  return moveTo(ride, "ARRIVED", "arrivedAt", "This ride can't be marked arrived now");
}

export async function startRide(rideId: string, driverUserId: string, otp: string) {
  const ride = await rideForDriver(rideId, driverUserId);
  if (ride.status !== "ARRIVED") {
    throw new AppError("INVALID_TRANSITION", "Mark yourself arrived before starting the trip");
  }
  // 4 digits = 10,000 guesses, so a few tries per ride and then a pause.
  if (!otpLimiter(ride.id).allowed) {
    throw new AppError("RATE_LIMITED", "Too many wrong codes. Ask the rider and try again later");
  }
  if (!otpMatches(ride.otp, otp)) throw new AppError("INVALID_OTP", "That code is not correct");
  return moveTo(ride, "STARTED", "startedAt", "This trip can't be started now");
}

export async function completeRide(rideId: string, driverUserId: string) {
  const ride = await rideForDriver(rideId, driverUserId);
  return moveTo(ride, "COMPLETED", "completedAt", "This trip can't be completed now");
}

export async function rateRide(rideId: string, riderId: string, input: RateRideInput) {
  const ride = await loadRide(rideId);
  if (ride.riderId !== riderId) throw new AppError("NOT_FOUND", "Ride not found");
  if (ride.status !== "COMPLETED" || !ride.driver) {
    throw new AppError("INVALID_TRANSITION", "You can rate a ride after it's completed");
  }
  if (ride.rating) throw new AppError("CONFLICT", "You already rated this ride");
  const driverId = ride.driver.id;

  try {
    return await prisma.$transaction(async (tx) => {
      const rating = await tx.rating.create({
        data: { rideId, riderId, driverId, score: input.score, comment: input.comment || null },
        select: { score: true, comment: true },
      });
      // Same formula as nextAverage() in rating.ts, done atomically by Postgres.
      await tx.$executeRaw`
        UPDATE "DriverProfile"
        SET "ratingAvg" = ("ratingAvg" * "ratingCount" + ${input.score}) / ("ratingCount" + 1),
            "ratingCount" = "ratingCount" + 1
        WHERE id = ${driverId}`;
      return rating;
    });
  } catch (err) {
    // rideId is unique on Rating: a double-click loses here instead of counting twice.
    if (isUniqueViolation(err)) {
      throw new AppError("CONFLICT", "You already rated this ride");
    }
    throw err;
  }
}

export async function getEarnings(driverUserId: string, range: EarningsRange) {
  const profile = await prisma.driverProfile.findUnique({
    where: { userId: driverUserId },
    select: { id: true, ratingAvg: true, ratingCount: true },
  });
  if (!profile) throw new AppError("FORBIDDEN", "Add your vehicle details first");
  const since = rangeStart(range);
  const trips = await prisma.ride.findMany({
    where: {
      driverId: profile.id,
      status: "COMPLETED",
      ...(since ? { completedAt: { gte: since } } : {}),
    },
    select: { fare: true, completedAt: true },
  });
  return {
    range,
    ...summarize(trips),
    ratingAvg: profile.ratingAvg,
    ratingCount: profile.ratingCount,
  };
}

/**
 * Bulk version of expireIfStale for admin screens, so old REQUESTED rides
 * don't show as "searching" forever. Riders' pages already expire their own ride.
 */
export async function expireStaleRequests() {
  const res = await prisma.ride.updateMany({
    where: { status: "REQUESTED", requestedAt: { lt: offerCutoff() } },
    data: { status: "NO_DRIVER", cancelledAt: new Date(), cancelledBy: "SYSTEM" },
  });
  return res.count;
}
