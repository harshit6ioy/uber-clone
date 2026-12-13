import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_PRICING } from "./pricing";

// Idempotent seed: safe to run many times (everything is an upsert).
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

// Demo drivers sit near the default map centre (New Delhi, Connaught Place).
const DEMO_CENTER = { lat: 28.6315, lng: 77.2167 };

async function main() {
  for (const rule of DEFAULT_PRICING) {
    await prisma.pricingRule.upsert({
      where: { vehicleType: rule.vehicleType },
      update: {},
      create: rule,
    });
  }
  console.log(`✔ pricing rules: ${DEFAULT_PRICING.length}`);

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 8) {
    throw new Error("Set SEED_ADMIN_PASSWORD (min 8 chars) in .env before seeding.");
  }
  await prisma.user.upsert({
    where: { email: "admin@ridex.dev" },
    update: {},
    create: {
      name: "RideX Admin",
      email: "admin@ridex.dev",
      password: await bcrypt.hash(adminPassword, 10),
      role: "ADMIN",
    },
  });
  console.log("✔ admin: admin@ridex.dev");

  if (process.env.NODE_ENV === "production") return; // no demo users in prod

  const demoPassword = await bcrypt.hash("Password@123", 10);
  await prisma.user.upsert({
    where: { email: "rider@ridex.dev" },
    update: {},
    create: {
      name: "Riya Rider",
      email: "rider@ridex.dev",
      password: demoPassword,
      phone: "9876500001",
    },
  });

  const drivers = [
    {
      key: "bike",
      name: "Bilal Bike",
      vehicleType: "BIKE",
      vehicleNo: "DL01AB1001",
      vehicleName: "Honda Activa",
      dLat: 0.004,
      dLng: 0.003,
    },
    {
      key: "auto",
      name: "Arjun Auto",
      vehicleType: "AUTO",
      vehicleNo: "DL01AU2002",
      vehicleName: "Bajaj RE",
      dLat: -0.005,
      dLng: 0.004,
    },
    {
      key: "car",
      name: "Kabir Car",
      vehicleType: "CAR",
      vehicleNo: "DL01CA3003",
      vehicleName: "Maruti Swift",
      dLat: 0.006,
      dLng: -0.005,
    },
  ] as const;

  for (const [i, d] of drivers.entries()) {
    await prisma.user.upsert({
      where: { email: `driver.${d.key}@ridex.dev` },
      update: {},
      create: {
        name: d.name,
        email: `driver.${d.key}@ridex.dev`,
        password: demoPassword,
        phone: `98765000${10 + i}`,
        role: "DRIVER",
        driver: {
          create: {
            status: "APPROVED",
            approvedAt: new Date(),
            vehicleType: d.vehicleType,
            vehicleNo: d.vehicleNo,
            vehicleName: d.vehicleName,
            lat: DEMO_CENTER.lat + d.dLat,
            lng: DEMO_CENTER.lng + d.dLng,
          },
        },
      },
    });
  }
  console.log("✔ demo users: rider@ridex.dev + 3 approved drivers (password: Password@123)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
