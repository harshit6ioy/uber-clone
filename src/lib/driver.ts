import type { DriverStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api";
import { ACTIVE_RIDE_STATUSES } from "@/lib/constants";
import { prisma } from "@/lib/prisma";

export const driverProfileSelect = {
  id: true,
  status: true,
  rejectionReason: true,
  isOnline: true,
  vehicleType: true,
  vehicleNo: true,
  vehicleName: true,
  lat: true,
  lng: true,
  lastSeenAt: true,
  ratingAvg: true,
  ratingCount: true,
  approvedAt: true,
  createdAt: true,
} as const;

/** Pure rule check for the online/offline toggle (unit tested). */
export function assertCanChangeOnline(
  profile: { status: DriverStatus; isOnline: boolean },
  wantOnline: boolean,
  hasActiveRide: boolean,
) {
  if (wantOnline && profile.status !== "APPROVED") {
    throw new AppError(
      "FORBIDDEN",
      profile.status === "PENDING"
        ? "Your account is waiting for admin approval"
        : "Your driver application was rejected",
    );
  }
  if (!wantOnline && hasActiveRide) {
    throw new AppError("ACTIVE_RIDE_EXISTS", "Finish your current trip before going offline");
  }
}

/** The caller's driver profile, or a clear 404 telling them to onboard first. */
export async function requireDriverProfile(userId: string) {
  const profile = await prisma.driverProfile.findUnique({
    where: { userId },
    select: driverProfileSelect,
  });
  if (!profile) throw new AppError("NOT_FOUND", "Add your vehicle details first");
  return profile;
}

export async function driverHasActiveRide(driverProfileId: string) {
  const count = await prisma.ride.count({
    where: { driverId: driverProfileId, status: { in: [...ACTIVE_RIDE_STATUSES] } },
  });
  return count > 0;
}
