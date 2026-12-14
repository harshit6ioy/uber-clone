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

/*
 * THE SOCKET.IO SERVER
 * ====================
 * A separate small Node process (port 4000) that keeps live connections open.
 * It does only three things:
 *   1. Puts each logged-in user in a private room "user:<id>", and lets the
 *      rider and driver of a ride join "ride:<rideId>".
 *   2. Relays the driver's GPS position to the rider ("driver:location") and
 *      saves it to the DB every few seconds, so matching can find the driver.
 *   3. Exposes POST /internal/emit. The Next.js API calls it after it changes
 *      a ride, and this server forwards the event to the right rooms.
 *
 * It NEVER changes ride data. Ride status only changes through the REST API.
 * That keeps one source of truth (the database) and makes sockets optional.
 */

export type SocketServerOptions = {
  corsOrigin: string[];
  jwtSecret: string;
  internalSecret: string;
  prisma: PrismaClient;
  locationDbIntervalMs?: number;
  log?: (...args: unknown[]) => void;
};

/** Optional reply callback a client can pass with an event (Socket.IO "acknowledgement"). */
type Ack = (res: { ok: true } | { ok: false; error: string }) => void;
/** What we remember per connection: who it is and when we last saved their GPS. */
type Data = { user: SocketUser; lastDbWrite: number | null };

/** Constant-time string compare, so response timing can't leak the secret. */
function secretsMatch(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reads a small JSON request body (max 64 KB). */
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
  const dbWriteIntervalMs = opts.locationDbIntervalMs ?? 4000;

  // ── Plain HTTP routes: a health check and the internal "please broadcast" endpoint ──
  const httpServer = createServer(async (req, res) => {
    const path = req.url?.split("?")[0];
    if (req.method === "GET" && path === "/health") {
      return send(res, 200, { ok: true, connections: io.engine.clientsCount });
    }
    if (req.method === "POST" && path === "/internal/emit") {
      return handleInternalEmit(req, res);
    }
    // Socket.IO answers its own /socket.io/ paths; anything else is 404.
    if (!path?.startsWith("/socket.io")) send(res, 404, { ok: false });
  });

  /** Called by the Next.js API (src/lib/realtime.ts) after it writes to the DB. */
  async function handleInternalEmit(req: IncomingMessage, res: ServerResponse) {
    // Only our own API knows this shared secret; browsers can't call this route.
    const secret = String(req.headers["x-internal-secret"] ?? "");
    if (!secretsMatch(secret, opts.internalSecret)) return send(res, 401, { ok: false });
    try {
      const { rooms: targetRooms, event, payload } = InternalEmitSchema.parse(await readJson(req));
      // A socket that is in several of these rooms still gets the event only once.
      io.to(targetRooms).emit(event, payload);
      return send(res, 200, { ok: true });
    } catch {
      return send(res, 400, { ok: false });
    }
  }

  const io = new Server(httpServer, {
    cors: { origin: opts.corsOrigin, credentials: true },
    pingInterval: 20_000,
  });

  // ── Login check for every new connection ──
  // The browser first gets a short-lived token from GET /api/socket/token,
  // then connects with { auth: { token } }. A bad token means no connection.
  io.use(async (socket, next) => {
    const user = await verifySocketToken(socket.handshake.auth?.token, opts.jwtSecret);
    if (!user) return next(new Error("UNAUTHORIZED"));
    (socket.data as Data).user = user;
    (socket.data as Data).lastDbWrite = null;
    next();
  });

  // ── One connected browser tab ──
  io.on("connection", (socket: Socket) => {
    const data = socket.data as Data;
    const { user } = data;

    // Private room for this user: offers and status updates for them go here.
    void socket.join(rooms.user(user.userId));

    socket.on("ride:join", (raw: unknown, ack?: Ack) => onRideJoin(raw, ack));
    socket.on("ride:leave", onRideLeave);
    socket.on("driver:location", onDriverLocation);

    /** Rider or assigned driver opens the trip screen and joins the ride room. */
    async function onRideJoin(raw: unknown, ack?: Ack) {
      const reply: Ack = typeof ack === "function" ? ack : () => undefined;
      const parsed = RideJoinSchema.safeParse(raw);
      if (!parsed.success) return reply({ ok: false, error: "INVALID" });

      const ride = await opts.prisma.ride.findUnique({
        where: { id: parsed.data.rideId },
        select: { riderId: true, driver: { select: { userId: true } } },
      });
      // Only the rider and the assigned driver may join, so nobody else can
      // watch a stranger's driver moving on the map.
      const isRider = ride?.riderId === user.userId;
      const isAssignedDriver = ride?.driver?.userId === user.userId;
      if (!ride || !(isRider || isAssignedDriver)) return reply({ ok: false, error: "FORBIDDEN" });

      await socket.join(rooms.ride(parsed.data.rideId));
      reply({ ok: true });
    }

    function onRideLeave(raw: unknown) {
      const parsed = RideJoinSchema.safeParse(raw);
      if (parsed.success) void socket.leave(rooms.ride(parsed.data.rideId));
    }

    /** A driver's phone sends its GPS position every ~2 seconds. */
    async function onDriverLocation(raw: unknown) {
      if (user.role !== "DRIVER" || !user.driverProfileId) return;
      const parsed = DriverLocationEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const { lat, lng, heading, rideId } = parsed.data;
      const now = new Date();

      // 1. Forward to the rider, but only if this driver is in that ride's room
      //    (they could join only if they are its assigned driver).
      if (rideId && socket.rooms.has(rooms.ride(rideId))) {
        socket
          .to(rooms.ride(rideId))
          .emit("driver:location", { rideId, lat, lng, heading, at: now.toISOString() });
      }

      // 2. Save to the DB, but at most once every few seconds per driver, so a
      //    busy app doesn't write to the database on every GPS tick.
      if (!shouldSend(data.lastDbWrite, now.getTime(), dbWriteIntervalMs)) return;
      data.lastDbWrite = now.getTime();
      try {
        await opts.prisma.driverProfile.updateMany({
          where: { id: user.driverProfileId, isOnline: true },
          data: { lat, lng, lastSeenAt: now },
        });
      } catch (err) {
        log("[socket] location save failed", (err as Error).message);
      }
    }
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
