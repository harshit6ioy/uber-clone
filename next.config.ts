import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Small servers (1 GB RAM) can run out of memory type-checking during
  // `next build`. deploy/aws/*.sh sets RIDEX_SKIP_TYPECHECK=1 there; that's safe
  // because CI runs `tsc --noEmit` on every push before code reaches main.
  typescript: { ignoreBuildErrors: process.env.RIDEX_SKIP_TYPECHECK === "1" },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
