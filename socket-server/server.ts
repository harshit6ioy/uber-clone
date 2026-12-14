import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Server, type Socket } from "socket.io";
import type { PrismaClient } from "../src/generated/prisma/client";
import { verifySocketToken, type SocketUser } from "../src/lib/socket-token";
import { rooms } from "../src/lib/socket-events";
import { shouldSend } from "../src/lib/throttle";
import {
  DriverLocationEventSchema,
  InternalEmitSchema,
  RideJoinSchema,
} from "../src/lib/validators/socket";

// The Socket.IO server: connections, rooms and live driver location only.
// It never changes ride status; the Next.js API does that and calls /internal/emit.

export type SocketServerOptions = {
  corsOrigin: string[];
  jwtSecret: string;
  internalSecret: string;
  prisma: PrismaClient;
  locationDbIntervalMs?: number;
  log?: (...args: unknown[]) => void;
};

type Ack = (res: { ok: true } | { ok: false; error: string }) => void;
type Data = { user: SocketUser; lastDbWrite: number | null };

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function readJson(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > limit) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createSocketServer(opts: SocketServerOptions) {
  const log = opts.log ?? console.log;
  const dbInterval = opts.locationDbIntervalMs ?? 4000;

  const httpServer = createServer(async (req, res) => {
    const url = req.url?.split("?")[0];
    if (req.method === "GET" && url === "/health") {
      return send(res, 200, { ok: true, connections: io.engine.clientsCount });
    }
    if (req.method === "POST" && url === "/internal/emit") {
      const secret = String(req.headers["x-internal-secret"] ?? "");
      if (!sameSecret(secret, opts.internalSecret)) return send(res, 401, { ok: false });
      try {
        const { rooms: target, event, payload } = InternalEmitSchema.parse(await readJson(req));
        // Socket.IO delivers once per socket even if it is in several of these rooms.
        io.to(target).emit(event, payload);
        return send(res, 200, { ok: true });
      } catch {
        return send(res, 400, { ok: false });
      }
    }
    // Let Socket.IO handle its own paths; anything else is 404.
    if (!url?.startsWith("/socket.io")) send(res, 404, { ok: false });
  });

  const io = new Server(httpServer, {
    cors: { origin: opts.corsOrigin, credentials: true },
    pingInterval: 20_000,
  });

  // Handshake: browser sends { auth: { token } } from GET /api/socket/token.
  io.use(async (socket, next) => {
    const user = await verifySocketToken(socket.handshake.auth?.token, opts.jwtSecret);
    if (!user) return next(new Error("UNAUTHORIZED"));
    (socket.data as Data).user = user;
    (socket.data as Data).lastDbWrite = null;
    next();
  });

  io.on("connection", (socket: Socket) => {
    const data = socket.data as Data;
    const { user } = data;
    void socket.join(rooms.user(user.userId));

    socket.on("ride:join", async (raw: unknown, ack?: Ack) => {
      const reply: Ack = typeof ack === "function" ? ack : () => undefined;
      const parsed = RideJoinSchema.safeParse(raw);
      if (!parsed.success) return reply({ ok: false, error: "INVALID" });
      const ride = await opts.prisma.ride.findUnique({
        where: { id: parsed.data.rideId },
        select: { riderId: true, driver: { select: { userId: true } } },
      });
      // Only the rider and the assigned driver may join the ride room.
      const allowed = ride && (ride.riderId === user.userId || ride.driver?.userId === user.userId);
      if (!allowed) return reply({ ok: false, error: "FORBIDDEN" });
      await socket.join(rooms.ride(parsed.data.rideId));
      reply({ ok: true });
    });

    socket.on("ride:leave", (raw: unknown) => {
      const parsed = RideJoinSchema.safeParse(raw);
      if (parsed.success) void socket.leave(rooms.ride(parsed.data.rideId));
    });

    socket.on("driver:location", async (raw: unknown) => {
      if (user.role !== "DRIVER" || !user.driverProfileId) return;
      const parsed = DriverLocationEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const { lat, lng, heading, rideId } = parsed.data;
      const at = new Date();

      // Relay to the rider only if this driver joined (= is assigned to) that ride.
      if (rideId && socket.rooms.has(rooms.ride(rideId))) {
        socket
          .to(rooms.ride(rideId))
          .emit("driver:location", { rideId, lat, lng, heading, at: at.toISOString() });
      }

      // Save to the DB at most every few seconds per driver (matching reads this).
      if (!shouldSend(data.lastDbWrite, at.getTime(), dbInterval)) return;
      data.lastDbWrite = at.getTime();
      try {
        await opts.prisma.driverProfile.updateMany({
          where: { id: user.driverProfileId, isOnline: true },
          data: { lat, lng, lastSeenAt: at },
        });
      } catch (err) {
        log("[socket] location save failed", (err as Error).message);
      }
    });
  });

  return {
    httpServer,
    io,
    listen: (port: number) =>
      new Promise<number>((resolve) =>
        httpServer.listen(port, () => {
          const addr = httpServer.address();
          resolve(typeof addr === "object" && addr ? addr.port : port);
        }),
      ),
    close: () => new Promise<void>((resolve) => io.close(() => resolve())),
  };
}
