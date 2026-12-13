// Runs a command with the repo's root .env loaded. Prisma only reads a .env next to the schema,
// so we load ../.env ourselves. Usage: node ../../infra/with-env.js <command> [args...]
import dotenv from "dotenv";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env") });

const [cmd, ...args] = process.argv.slice(2);
const r = spawnSync(cmd, args, { stdio: "inherit", shell: true, env: process.env });
process.exit(r.status ?? 1);
