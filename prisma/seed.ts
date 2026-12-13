import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  // Amounts in paise (₹1 = 100 paise)
  const rules = [
    { vehicleType: "BIKE", baseFare: 2000, perKm: 600, perMin: 50, minFare: 3000 },
    { vehicleType: "AUTO", baseFare: 3000, perKm: 1000, perMin: 100, minFare: 5000 },
    { vehicleType: "CAR", baseFare: 5000, perKm: 1400, perMin: 150, minFare: 9000 },
  ] as const;
  for (const r of rules) {
    await prisma.pricingRule.upsert({
      where: { vehicleType: r.vehicleType },
      update: r,
      create: r,
    });
  }
  const adminPw = await bcrypt.hash("admin12345", 10);
  await prisma.user.upsert({
    where: { email: "admin@ridex.dev" },
    update: {},
    create: { name: "Admin", email: "admin@ridex.dev", password: adminPw, role: "ADMIN" },
  });
  console.log("Seeded pricing rules and admin (admin@ridex.dev / admin12345)");
}

main().finally(() => prisma.$disconnect());
