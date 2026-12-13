import http from "http";
import crypto from "crypto";
import { Server } from "socket.io";

const PORT = Number(process.env.SOCKET_PORT || 4000);
const SECRET = process.env.SOCKET_INTERNAL_SECRET || "";
const ORIGIN = process.env.NEXTAUTH_URL || "http://localhost:3000";

if (!SECRET) console.warn("SOCKET_INTERNAL_SECRET is empty. Set it in production!");

const sign = (d: string) => crypto.createHmac("sha256", SECRET).update(d).digest("hex");
function readToken(token: string): string | null {
  const [userId, exp, sig] = token.split(".");
  if (!userId || !exp || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(`${userId}.${exp}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return Number(exp) > Date.now() ? userId : null;
}

const httpServer = http.createServer((req, res) => {
  // Internal endpoint: Next.js API -> socket server
  if (req.method === "POST" && req.url === "/internal/emit") {
    const given = Buffer.from(String(req.headers["x-internal-secret"] ?? ""));
    const want = Buffer.from(SECRET);
    if (!SECRET || given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
      res.writeHead(401).end();
      return;
    }
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on("end", () => {
      try {
        const { room, event, payload } = JSON.parse(body);
        io.to(room).emit(event, payload);
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end();
      }
    });
    return;
  }
  if (req.url === "/health") { res.writeHead(200).end("ok"); return; }
  res.writeHead(404).end();
});

const io = new Server(httpServer, { cors: { origin: ORIGIN, credentials: true } });

// Authenticate every connection with a short-lived signed token.
io.use((socket, next) => {
  const userId = readToken(String(socket.handshake.auth?.token ?? ""));
  if (!userId) return next(new Error("unauthorized"));
  socket.data.userId = userId;
  next();
});

io.on("connection", (socket) => {
  // A user may only ever join their OWN private room.
  socket.join(`user:${socket.data.userId}`);
});

httpServer.listen(PORT, () => console.log(`Socket server on :${PORT}`));
