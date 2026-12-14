import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { driverProfileSelect } from "@/lib/driver";
import { prisma } from "@/lib/prisma";
import { toRideDTO } from "@/lib/ride-dto";
import { getActiveRide } from "@/lib/rides";

// GET /api/driver/me → the driver's profile (null before onboarding) + active trip
export const GET = handle(async () => {
  const user = await requireRole("DRIVER");
  const driverProfile = await prisma.driverProfile.findUnique({
    where: { userId: user.id },
    select: driverProfileSelect,
  });
  const activeRide = driverProfile ? await getActiveRide(user) : null;
  return ok({
    driverProfile,
    activeRide: activeRide
      ? toRideDTO(activeRide, { ...user, driverProfileId: driverProfile?.id })
      : null,
  });
});
