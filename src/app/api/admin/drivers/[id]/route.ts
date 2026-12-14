import { AppError, handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { Id } from "@/lib/validators/common";
import { DriverDecisionSchema } from "@/lib/validators/driver";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/admin/drivers/:id { status: "APPROVED" | "REJECTED", reason? }
export const PATCH = handle(async (req, { params }: Ctx) => {
  await requireRole("ADMIN");
  const id = Id.parse((await params).id);
  const { status, reason } = DriverDecisionSchema.parse(await req.json());

  const exists = await prisma.driverProfile.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw new AppError("NOT_FOUND", "Driver not found");

  const driverProfile = await prisma.driverProfile.update({
    where: { id },
    data:
      status === "APPROVED"
        ? { status, rejectionReason: null, approvedAt: new Date() }
        : { status, rejectionReason: reason, approvedAt: null, isOnline: false }, // rejected → forced offline
    select: { id: true, status: true, rejectionReason: true, approvedAt: true, isOnline: true },
  });
  // Phase 6: emit driver:approval to the driver over Socket.IO.
  return ok({ driverProfile });
});
