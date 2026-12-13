import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api";
import { registerSchema } from "@/lib/validators";
import { ZodError } from "zod";

export async function POST(req: Request) {
  try {
    const b = registerSchema.parse(await req.json());
    if (b.role === "DRIVER" && !(b.vehicleType && b.vehicleNo && b.vehicleName))
      return fail("Drivers must provide vehicle type, number and name", 422);
    const email = b.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) return fail("Email already registered", 409);
    const user = await prisma.user.create({
      data: {
        name: b.name, email, role: b.role, password: await bcrypt.hash(b.password, 10),
        ...(b.role === "DRIVER" && {
          driver: { create: { vehicleType: b.vehicleType!, vehicleNo: b.vehicleNo!, vehicleName: b.vehicleName! } },
        }),
      },
    });
    return ok({ id: user.id, role: user.role }, 201);
  } catch (e) {
    if (e instanceof ZodError) return fail(e.errors.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "), 422);
    console.error(e);
    return fail("Internal server error", 500);
  }
}
