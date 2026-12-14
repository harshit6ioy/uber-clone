import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { createSocketServer } from "./server";

// Entry point: `npm run dev:socket` locally, `npm run start:socket` on Render.

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Copy it from .env.example.`);
    process.exit(1);
  }
  return value;
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: required("DATABASE_URL") }),
});

const server = createSocketServer({
  corsOrigin: (process.env.CORS_ORIGIN ?? "http://localhost:3000").split(",").map((s) => s.trim()),
  jwtSecret: required("SOCKET_JWT_SECRET"),
  internalSecret: required("SOCKET_INTERNAL_SECRET"),
  prisma,
});

const port = Number(process.env.PORT ?? 4000);
server.listen(port).then((p) => console.log(`✔ RideX socket server on :${p}`));

async function shutdown() {
  await server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
