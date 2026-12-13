import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { z } from "zod";

export const PATCH = handler(["DRIVER"], async (req, _c, user) => {
  const { isOnline } = z.object({ isOnline: z.boolean() }).parse(await req.json());
  const d = await prisma.driverProfile.findUnique({ where: { userId: user.id } });
  if (!d) throw new HttpError(404, "Driver profile not found");
  if (d.status !== "APPROVED") throw new HttpError(403, "Your account is awaiting admin approval");
  const u = await prisma.driverProfile.update({ where: { id: d.id }, data: { isOnline } });
  return ok({ isOnline: u.isOnline });
});

export const GET = handler(["DRIVER"], async (_r, _c, user) => {
  const d = await prisma.driverProfile.findUnique({ where: { userId: user.id } });
  if (!d) throw new HttpError(404, "Driver profile not found");
  return ok({ status: d.status, isOnline: d.isOnline, walletPaise: d.walletPaise, rating: d.rating });
});
