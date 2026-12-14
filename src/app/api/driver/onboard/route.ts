import { Prisma } from "@/generated/prisma/client";
import { AppError, handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { driverProfileSelect } from "@/lib/driver";
import { prisma } from "@/lib/prisma";
import { OnboardSchema } from "@/lib/validators/driver";

// POST /api/driver/onboard → create the vehicle profile (PENDING approval).
// A REJECTED driver can re-submit; that resets the profile to PENDING.
export const POST = handle(async (req) => {
  const user = await requireRole("DRIVER");
  const input = OnboardSchema.parse(await req.json());

  const existing = await prisma.driverProfile.findUnique({
    where: { userId: user.id },
    select: { status: true },
  });
  if (existing && existing.status !== "REJECTED") {
    throw new AppError("CONFLICT", "Your vehicle is already submitted");
  }

  try {
    const driverProfile = existing
      ? await prisma.driverProfile.update({
          where: { userId: user.id },
          data: { ...input, status: "PENDING", rejectionReason: null, isOnline: false },
          select: driverProfileSelect,
        })
      : await prisma.driverProfile.create({
          data: { ...input, userId: user.id },
          select: driverProfileSelect,
        });
    return ok({ driverProfile }, { status: existing ? 200 : 201 });
  } catch (err) {
    // P2002 = unique constraint (vehicleNo already registered by someone else)
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "This vehicle number is already registered");
    }
    throw err;
  }
});
