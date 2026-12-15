import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { UpdateProfileSchema } from "@/lib/validators/auth";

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

// PATCH /api/me { phone } → add or change your mobile number (needed to book a ride).
export const PATCH = handle(async (req) => {
  const me = await requireUser();
  const { phone } = UpdateProfileSchema.parse(await req.json().catch(() => ({})));
  const user = await prisma.user.update({
    where: { id: me.id },
    data: { phone },
    select: { id: true, phone: true },
  });
  return ok(user);
});
