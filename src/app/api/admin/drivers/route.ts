import { prisma } from "@/lib/prisma";
import { handler, ok } from "@/lib/api";

export const GET = handler(["ADMIN"], async () => {
  const drivers = await prisma.driverProfile.findMany({
    orderBy: { status: "asc" }, include: { user: { select: { name: true, email: true } } },
  });
  return ok(drivers);
});
