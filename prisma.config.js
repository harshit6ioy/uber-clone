import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 CLI config. Migrations use the DIRECT (non-pooled) URL;
// the app itself connects with the pooled DATABASE_URL (see src/lib/prisma.js).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  datasource: {
    // Fall back to DATABASE_URL so `prisma generate` works in CI without a DB.
    // DATABASE_URL_UNPOOLED is what the Vercel + Neon integration names the direct URL.
    url:
      process.env.DIRECT_URL ?? process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
});
