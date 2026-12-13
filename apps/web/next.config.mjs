import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// Use the single .env at the repo root (Next.js only reads one inside apps/web). Does nothing if the file is missing, e.g. in Docker.
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });

/** @type {import('next').NextConfig} */
const nextConfig = { reactStrictMode: true };
export default nextConfig;
