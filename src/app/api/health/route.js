import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { AppError, handle, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";

// GET /api/health → confirms the app can reach the database.
export const GET = handle(async () => {
  // Cache Components (Next 16): GET handlers prerender unless they read
  // request-time data. connection() marks this handler as always dynamic.
  await connection();
  try {
    const pricingRules = await prisma.pricingRule.count();
    return ok({ status: "ok", database: "up", pricingRules });
  } catch (err) {
    unstable_rethrow(err);
    console.error("[health] database check failed", err);
    throw new AppError("UPSTREAM_ERROR", "Database is not reachable");
  }
});
