import { spawn, spawnSync } from "node:child_process";

// `npm run dev`: starts the Next.js app (:3000) and the Socket.IO server (:4000)
// in one terminal. They are still two separate programs, exactly as in production.
// Extra arguments go to Next.js, e.g. `npm run dev -- -p 3001`.

// PORT is meant for Next.js here; the socket server reads its own port from .env.
const socketEnv = { ...process.env };
delete socketEnv.PORT;

// Run both files with node directly (no shell), so it works the same on Windows.
const start = (args, env = process.env) =>
  spawn(process.execPath, args, { stdio: "inherit", env });

const web = start(["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)]);
const socket = start(["--watch", "socket-server/index.js"], socketEnv);

function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    // Windows doesn't pass the stop on to a program's own children, so end the whole tree.
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

// The app can't be used without Next.js, so when it stops, stop the socket server too.
// The other way round is fine: without sockets the pages fall back to polling.
web.on("exit", (code) => {
  process.exitCode = code ?? 0;
  stop(socket);
});

// Ctrl+C already reaches both programs through the terminal. Listening for it keeps
// this script alive until they have closed.
process.on("SIGINT", () => {});
process.on("SIGTERM", () => {
  stop(web);
  stop(socket);
});
