import { connection } from "next/server";
import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { getEarnings } from "@/lib/rides";
import { EarningsQuery } from "@/lib/validators/earnings";

// GET /api/driver/earnings?range=today|week|month|all → totals in paise + daily rows
export const GET = handle(async (req) => {
  await connection();
  const user = await requireRole("DRIVER");
  const { range } = EarningsQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  return ok(await getEarnings(user.id, range));
});
