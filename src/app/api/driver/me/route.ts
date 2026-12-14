import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { driverProfileSelect } from "@/lib/driver";
import { prisma } from "@/lib/prisma";

// GET /api/driver/me → the driver's profile (null before onboarding).
// activeRide is added in Phase 5.
export const GET = handle(async () => {
  const user = await requireRole("DRIVER");
  const driverProfile = await prisma.driverProfile.findUnique({
    where: { userId: user.id },
    select: driverProfileSelect,
  });
  return ok({ driverProfile, activeRide: null });
});
