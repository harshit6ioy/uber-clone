import { z } from "zod";

// Server-side environment variables, validated once at startup.
// Add every new variable here AND to .env.example.
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url().optional(),

  NEXTAUTH_URL: z.string().url().optional(),
  NEXTAUTH_SECRET: z.string().min(16).optional(), // required from Phase 2
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // Real-time (Phase 6)
  SOCKET_INTERNAL_URL: z.string().url().optional(),
  SOCKET_INTERNAL_SECRET: z.string().optional(),
  SOCKET_JWT_SECRET: z.string().optional(),

  // Maps (Phase 3)
  OSRM_URL: z.string().url().default("https://router.project-osrm.org"),
  NOMINATIM_URL: z.string().url().default("https://nominatim.openstreetmap.org"),
  NOMINATIM_USER_AGENT: z.string().default("RideX-demo/1.0"),
  NOMINATIM_COUNTRY_CODES: z.string().optional(),
  // Fallback for "nearest colony" when the exact spot has no named street or area.
  OVERPASS_URL: z.string().url().default("https://overpass-api.de/api/interpreter"),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Lazily parsed so importing this file never crashes a build step. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
