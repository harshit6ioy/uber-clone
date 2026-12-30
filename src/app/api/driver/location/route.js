import { AppError, handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { requireDriverProfile } from "@/lib/driver";
import { prisma } from "@/lib/prisma";
import { DriverLocationSchema } from "@/lib/validators/driver";

// PATCH /api/driver/location { lat, lng } → save last known position.
// Phase 6 sends this over Socket.IO; this endpoint stays as the fallback.
export const PATCH = handle(async (req) => {
  const user = await requireRole("DRIVER");
  const { lat, lng } = DriverLocationSchema.parse(await req.json());
  const profile = await requireDriverProfile(user.id);
  if (!profile.isOnline) throw new AppError("FORBIDDEN", "Go online to share your location");

  await prisma.driverProfile.update({
    where: { id: profile.id },
    data: { lat, lng, lastSeenAt: new Date() },
  });
  return ok({ ok: true });
});
