import { handle, ok } from "@/lib/api";
import { listAllRides } from "@/lib/admin";
import { requireRole } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { AdminRidesQuery } from "@/lib/validators/admin";

// GET /api/admin/rides?status=ACTIVE|<RideStatus>&page=&limit= → ride monitor (no OTPs)
export const GET = handle(async (req) => {
  const admin = await requireRole("ADMIN");
  const query = AdminRidesQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const { items, total } = await listAllRides(query);
  return ok({
    items: items.map((r) => toRideDTO(r, admin)),
    page: query.page,
    limit: query.limit,
    total,
  });
});
