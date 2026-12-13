import { prisma } from "@/lib/prisma";
import { handler, ok } from "@/lib/api";
import { z } from "zod";

export const PATCH = handler<{ params: { id: string } }>(["ADMIN"], async (req, { params }) => {
  const { status } = z.object({ status: z.enum(["APPROVED", "REJECTED"]) }).parse(await req.json());
  const d = await prisma.driverProfile.update({ where: { id: params.id }, data: { status, ...(status === "REJECTED" && { isOnline: false }) } });
  return ok({ id: d.id, status: d.status });
});
