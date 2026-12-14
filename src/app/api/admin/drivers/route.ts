import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { AdminDriversQuery } from "@/lib/validators/driver";

// GET /api/admin/drivers?status=PENDING&page=1&limit=20
export const GET = handle(async (req) => {
  await requireRole("ADMIN");
  const { status, page, limit } = AdminDriversQuery.parse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  const where = status ? { status } : {};

  const [items, total] = await Promise.all([
    prisma.driverProfile.findMany({
      where,
      orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" }, // oldest pending first
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        status: true,
        rejectionReason: true,
        vehicleType: true,
        vehicleNo: true,
        vehicleName: true,
        isOnline: true,
        createdAt: true,
        approvedAt: true,
        user: { select: { name: true, email: true, phone: true } },
      },
    }),
    prisma.driverProfile.count({ where }),
  ]);

  return ok({ items, page, limit, total });
});
