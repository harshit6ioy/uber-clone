import bcrypt from "bcryptjs";
import { AppError, handle, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { clientIp, registerLimiter } from "@/lib/rate-limit";
import { RegisterSchema } from "@/lib/validators/auth";

// POST /api/auth/register → create a RIDER or DRIVER account.
// Drivers add vehicle details later (Phase 4 onboarding).
export const POST = handle(async (req) => {
  if (!registerLimiter(clientIp(req)).allowed) {
    throw new AppError("RATE_LIMITED", "Too many sign-ups from this network. Try again later.");
  }

  const input = RegisterSchema.parse(await req.json());

  const exists = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (exists) throw new AppError("CONFLICT", "An account with this email already exists");

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      phone: input.phone,
      role: input.role,
      password: await bcrypt.hash(input.password, 10),
    },
    select: { id: true, name: true, email: true, role: true },
  });

  return ok(user, { status: 201 });
});
