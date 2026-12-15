import type { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { OFFER_TIMEOUT_MS } from "@/lib/constants";

// The only way rides leave the API: toRideDTO() decides what each viewer may see.

export const rideInclude = {
  rider: { select: { id: true, name: true, phone: true } },
  driver: {
    select: {
      id: true,
      userId: true,
      vehicleType: true,
      vehicleNo: true,
      vehicleName: true,
      ratingAvg: true,
      ratingCount: true,
      lat: true,
      lng: true,
      user: { select: { name: true, phone: true } },
    },
  },
  rating: { select: { score: true, comment: true } },
} satisfies Prisma.RideInclude;

export type RideWithRelations = Prisma.RideGetPayload<{ include: typeof rideInclude }>;

export type Viewer = { id: string; role: Role; driverProfileId?: string | null };

const OTP_VISIBLE = ["ACCEPTED", "ARRIVED"];
// Phone numbers are shared only while the ride is going on. As soon as it is
// COMPLETED or CANCELLED the API stops returning them, so a driver can't keep
// a rider's number after the trip (and the other way round).
const CONTACT_VISIBLE = ["ACCEPTED", "ARRIVED", "STARTED"];
// The rider shares their live position only until pickup; after that they are in the car.
const RIDER_LOCATION_VISIBLE = ["ACCEPTED", "ARRIVED"];

export function toRideDTO(ride: RideWithRelations, viewer: Viewer) {
  const isRider = viewer.id === ride.riderId;
  const isAssignedDriver = Boolean(ride.driver && viewer.id === ride.driver.userId);
  const isAdmin = viewer.role === "ADMIN";
  const inProgress = CONTACT_VISIBLE.includes(ride.status);
  const showRiderLocation =
    (isRider || isAssignedDriver) &&
    RIDER_LOCATION_VISIBLE.includes(ride.status) &&
    ride.riderLat != null &&
    ride.riderLng != null;

  return {
    id: ride.id,
    status: ride.status,
    vehicleType: ride.vehicleType,
    pickup: { lat: ride.pickupLat, lng: ride.pickupLng, address: ride.pickupAddress },
    drop: { lat: ride.dropLat, lng: ride.dropLng, address: ride.dropAddress },
    distanceKm: ride.distanceKm,
    durationMin: ride.durationMin,
    fare: ride.fare, // total, including the boost
    boostAmount: ride.boostAmount,
    scheduledFor: ride.scheduledFor,
    surgeMultiplier: ride.surgeMultiplier,
    paymentMethod: ride.paymentMethod,
    routeGeometry: ride.routeGeometry,
    // The OTP is the rider's secret: only they see it, and only before the trip starts.
    otp: isRider && OTP_VISIBLE.includes(ride.status) ? ride.otp : undefined,
    rider: {
      id: ride.rider.id,
      name: ride.rider.name,
      phone: (isAssignedDriver && inProgress) || isAdmin ? ride.rider.phone : null,
      location: showRiderLocation
        ? { lat: ride.riderLat!, lng: ride.riderLng!, at: ride.riderLocationAt }
        : null,
    },
    driver: ride.driver
      ? {
          id: ride.driver.id,
          name: ride.driver.user.name,
          phone: (isRider && inProgress) || isAdmin ? ride.driver.user.phone : null,
          rating: { avg: ride.driver.ratingAvg, count: ride.driver.ratingCount },
          vehicleType: ride.driver.vehicleType,
          vehicleNo: ride.driver.vehicleNo,
          vehicleName: ride.driver.vehicleName,
          // Live position only matters while the trip is in progress.
          lat: inProgress ? ride.driver.lat : null,
          lng: inProgress ? ride.driver.lng : null,
        }
      : null,
    rating: ride.rating,
    requestedAt: ride.requestedAt,
    acceptedAt: ride.acceptedAt,
    arrivedAt: ride.arrivedAt,
    startedAt: ride.startedAt,
    completedAt: ride.completedAt,
    cancelledAt: ride.cancelledAt,
    cancelledBy: ride.cancelledBy,
    cancelReason: ride.cancelReason,
    offerExpiresAt:
      ride.status === "REQUESTED"
        ? new Date(ride.requestedAt.getTime() + OFFER_TIMEOUT_MS)
        : undefined,
  };
}

export type RideDTO = ReturnType<typeof toRideDTO>;
