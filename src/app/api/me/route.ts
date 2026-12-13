import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

// GET /api/me → current user + driver profile (if any).
export const GET = handle(async () => {
  const me = await requireUser(); // reads cookies, so this route is always dynamic

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: me.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      driver: {
        select: {
          id: true,
          status: true,
          isOnline: true,
          vehicleType: true,
          vehicleNo: true,
          vehicleName: true,
          rejectionReason: true,
        },
      },
    },
  });

  const { driver, ...rest } = user;
  return ok({ ...rest, driverProfile: driver });
});
