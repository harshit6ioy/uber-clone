import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { assertCanChangeOnline, driverHasActiveRide, requireDriverProfile } from "@/lib/driver";
import { prisma } from "@/lib/prisma";
import { DriverStatusSchema } from "@/lib/validators/driver";

// PATCH /api/driver/status { isOnline } → go online (approved only) or offline (not mid-trip).
export const PATCH = handle(async (req) => {
  const user = await requireRole("DRIVER");
  const { isOnline } = DriverStatusSchema.parse(await req.json());
  const profile = await requireDriverProfile(user.id);

  assertCanChangeOnline(profile, isOnline, !isOnline && (await driverHasActiveRide(profile.id)));

  await prisma.driverProfile.update({ where: { id: profile.id }, data: { isOnline } });
  return ok({ isOnline });
});
