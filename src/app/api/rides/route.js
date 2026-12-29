import { AppError, handle, ok } from "@/lib/api";
import { requireRole, requireUser } from "@/lib/auth-guard";
import { rideRequestLimiter } from "@/lib/rate-limit";
import { toRideDTO } from "@/lib/ride-dto";
import { createRide, listRides } from "@/lib/rides";
import { CreateRideSchema, RidesQuery } from "@/lib/validators/ride";
import { viewerFor } from "@/lib/viewer";

// POST /api/rides { pickup, drop, vehicleType } → create + offer to nearest drivers
export const POST = handle(async (req) => {
  const user = await requireRole("RIDER");
  if (!rideRequestLimiter(user.id).allowed) {
    throw new AppError("RATE_LIMITED", "Too many ride requests. Try again in a few minutes.");
  }
  const input = CreateRideSchema.parse(await req.json());
  const { ride, offeredCount } = await createRide(user.id, input);
  return ok({ ride: toRideDTO(ride, user), offeredCount }, { status: 201 });
});

// GET /api/rides?status=&page=&limit= → ride history for the caller's role
export const GET = handle(async (req) => {
  const user = await requireUser();
  const { page, limit, status } = RidesQuery.parse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  const { items, total } = await listRides(user, { page, limit, status });
  const viewer = await viewerFor(user);
  return ok({ items: items.map((r) => toRideDTO(r, viewer)), page, limit, total });
});
