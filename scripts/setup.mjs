// One-command local setup:  npm run setup
//   1. creates .env with random secrets (only if it does not exist)
//   2. waits for Postgres and Redis
//   (The databases and tables are created automatically the first time each service starts.)
// Flags: --env-only  only create .env
import crypto from "crypto";
import fs from "fs";
import net from "net";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env");
const SECRETS = [
  "JWT_SECRET",
  "GATEWAY_SECRET",
  "INTERNAL_SECRET",
  "REALTIME_TOKEN_SECRET",
  "QUOTE_SIGNING_SECRET",
  "NEXTAUTH_SECRET",
];

function createEnv() {
  if (fs.existsSync(envFile)) return console.log("✔ .env already exists, keeping it");
  let text = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  for (const key of SECRETS)
    text = text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${crypto.randomBytes(32).toString("hex")}`);
  fs.writeFileSync(envFile, text);
  console.log("✔ Created .env with fresh random secrets");
}

const canConnect = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ port, host: "127.0.0.1" });
    s.on("connect", () => (s.destroy(), resolve(true)));
    s.on("error", () => resolve(false));
  });

async function waitFor(name, port, seconds = 60) {
  for (let i = 0; i < seconds; i++) {
    if (await canConnect(port)) return console.log(`✔ ${name} is reachable on port ${port}`);
    if (i === 0) console.log(`… waiting for ${name} on port ${port}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.error(
    `\n✖ Could not reach ${name} on port ${port}.\n  Start it with:  npm run infra   (needs Docker)\n  or install ${name} yourself (see README), then run  npm run setup  again.`,
  );
  process.exit(1);
}

createEnv();
if (process.argv.includes("--env-only")) process.exit(0);

await waitFor("PostgreSQL", 5432);
await waitFor("Redis", 6379);
console.log(
  "\n✔ Setup complete. Start everything with:  npm run dev\n  Then open http://localhost:3000  (admin login: admin@ridex.dev / admin12345)",
);
