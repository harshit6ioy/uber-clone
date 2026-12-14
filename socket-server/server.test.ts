import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import { signSocketToken, type SocketUser } from "../src/lib/socket-token";
import { createSocketServer } from "./server";

const JWT = "jwt-secret-for-tests-0123";
const INTERNAL = "internal-secret-for-tests";
const RIDE = "cride00000000000000000001";

// Fake Prisma: just the two calls the socket server makes.
const prisma = {
  ride: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      where.id === RIDE ? { riderId: "rider1", driver: { userId: "driver1" } } : null,
    ),
  },
  driverProfile: { updateMany: vi.fn(async () => ({ count: 1 })) },
};

const server = createSocketServer({
  corsOrigin: ["http://localhost:3000"],
  jwtSecret: JWT,
  internalSecret: INTERNAL,
  prisma: prisma as never,
  locationDbIntervalMs: 1000,
  log: () => undefined,
});
let base = "";
const clients: Socket[] = [];

async function client(user: SocketUser | null, token?: string): Promise<Socket> {
  const auth = { token: token ?? (user ? (await signSocketToken(user, JWT)).token : "") };
  const s = connect(base, { auth, transports: ["websocket"], reconnection: false, forceNew: true });
  clients.push(s);
  return s;
}
const connected = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    s.once("connect", () => resolve());
    s.once("connect_error", reject);
  });
const next = <T>(s: Socket, event: string, ms = 1000) =>
  new Promise<T | "timeout">((resolve) => {
    const t = setTimeout(() => resolve("timeout"), ms);
    s.once(event, (p: T) => {
      clearTimeout(t);
      resolve(p);
    });
  });
const join = (s: Socket, rideId: string) =>
  new Promise<{ ok: boolean; error?: string }>((resolve) =>
    s.emit("ride:join", { rideId }, resolve),
  );
const emit = (body: unknown, secret = INTERNAL) =>
  fetch(`${base}/internal/emit`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": secret },
    body: JSON.stringify(body),
  });

const rider = { userId: "rider1", role: "RIDER" as const, driverProfileId: null };
const driver = { userId: "driver1", role: "DRIVER" as const, driverProfileId: "dp1" };
const stranger = { userId: "rider2", role: "RIDER" as const, driverProfileId: null };

beforeAll(async () => {
  const port = await server.listen(0);
  base = `http://localhost:${port}`;
});
afterAll(async () => {
  clients.forEach((c) => c.disconnect());
  await server.close();
});

describe("socket server", () => {
  it("answers health checks", async () => {
    const res = await fetch(`${base}/health`);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("rejects connections without a valid token", async () => {
    await expect(connected(await client(null, "forged"))).rejects.toThrow("UNAUTHORIZED");
  });

  it("only accepts /internal/emit with the shared secret and valid body", async () => {
    expect(
      (await emit({ rooms: ["user:x"], event: "ride:status", payload: {} }, "wrong")).status,
    ).toBe(401);
    expect((await emit({ rooms: ["bad room!"], event: "ride:status", payload: {} })).status).toBe(
      400,
    );
    expect((await emit({ rooms: ["user:x"], event: "hack", payload: {} })).status).toBe(400);
  });

  it("delivers internal emits to the user's private room", async () => {
    const r = await client(rider);
    await connected(r);
    const got = next(r, "ride:status");
    expect(
      (
        await emit({
          rooms: ["user:rider1"],
          event: "ride:status",
          payload: { rideId: RIDE, status: "ACCEPTED" },
        })
      ).status,
    ).toBe(200);
    expect(await got).toMatchObject({ status: "ACCEPTED" });
  });

  it("lets only the ride's rider and driver join the ride room", async () => {
    const [r, d, x] = await Promise.all([client(rider), client(driver), client(stranger)]);
    await Promise.all([r, d, x].map(connected));
    expect(await join(r, RIDE)).toEqual({ ok: true });
    expect(await join(d, RIDE)).toEqual({ ok: true });
    expect(await join(x, RIDE)).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(await join(x, "not-an-id")).toEqual({ ok: false, error: "INVALID" });
  });

  it("relays driver location to the ride room and throttles DB writes", async () => {
    prisma.driverProfile.updateMany.mockClear();
    const [r, d, x] = await Promise.all([client(rider), client(driver), client(stranger)]);
    await Promise.all([r, d, x].map(connected));
    await join(r, RIDE);
    await join(d, RIDE);
    const riderGot = next<{ lat: number }>(r, "driver:location");
    const strangerGot = next(x, "driver:location", 300);
    d.emit("driver:location", { lat: 28.6, lng: 77.2, rideId: RIDE });
    d.emit("driver:location", { lat: 28.61, lng: 77.21, rideId: RIDE });
    expect(await riderGot).toMatchObject({ rideId: RIDE, lat: 28.6 });
    expect(await strangerGot).toBe("timeout");
    await new Promise((res) => setTimeout(res, 100));
    expect(prisma.driverProfile.updateMany).toHaveBeenCalledTimes(1); // second update throttled
  });

  it("ignores location from riders and relays only to rooms the driver joined", async () => {
    prisma.driverProfile.updateMany.mockClear();
    const [r, d2] = await Promise.all([
      client(rider),
      client({ ...driver, userId: "driver9", driverProfileId: "dp9" }),
    ]);
    await Promise.all([r, d2].map(connected));
    await join(r, RIDE);
    const got = next(r, "driver:location", 300);
    r.emit("driver:location", { lat: 1, lng: 1, rideId: RIDE }); // rider spoofing
    d2.emit("driver:location", { lat: 1, lng: 1, rideId: RIDE }); // driver not on this ride
    expect(await got).toBe("timeout");
    await new Promise((res) => setTimeout(res, 100));
    expect(prisma.driverProfile.updateMany).toHaveBeenCalledTimes(1); // only driver9's own position
  });
});
