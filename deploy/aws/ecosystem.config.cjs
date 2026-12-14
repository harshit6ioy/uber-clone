// PM2 runs both RideX processes on one server and restarts them if they crash
// or the machine reboots. Started by deploy/aws/setup.sh.
const path = require("node:path");

const root = path.resolve(__dirname, "../..");

module.exports = {
  apps: [
    {
      name: "ridex-web", // Next.js pages + API
      cwd: root,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      env: { NODE_ENV: "production" },
      max_memory_restart: "800M",
    },
    {
      name: "ridex-socket", // Socket.IO live updates
      cwd: root,
      script: "node_modules/tsx/dist/cli.mjs",
      args: "socket-server/index.ts",
      env: { NODE_ENV: "production", PORT: "4000" },
      max_memory_restart: "300M",
    },
  ],
};
