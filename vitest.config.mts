import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Unit tests never connect, but importing @/lib/prisma needs a URL to build the client.
    env: { DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test" },
    include: ["src/**/*.test.ts", "socket-server/**/*.test.ts", "prisma/**/*.test.ts"],
  },
});
