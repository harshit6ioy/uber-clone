/**
 * Driver simulator: makes a seeded driver go online and drive along real roads.
 *
 *   npm run simulate:driver -- --email driver.car@ridex.dev [--speed 2]
 *
 * - No trip: stays online at its position (so it can be matched) and accepts nothing.
 *   Accept the ride from the driver's browser, or pass --auto-accept.
 * - ACCEPTED / ARRIVED: drives from its position to the pickup.
 * - STARTED: drives from the pickup to the drop.
 * Location goes over Socket.IO exactly like the driver's browser does.
 */
import "dotenv/config";
import { io } from "socket.io-client";
import { prisma } from "../src/lib/prisma";
import { getRoute } from "../src/lib/osrm";
import { signSocketToken } from "../src/lib/socket-token";

type Point = { lat: number; lng: number };

const args = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const email = arg("email", "driver.car@ridex.dev")!;
const speed = Number(arg("speed", "1")); // route points per tick
const autoAccept = args.includes("--auto-accept");
const TICK_MS = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const user = await prisma.user.findUnique({ where: { email }, include: { driver: true } });
  if (!user?.driver) throw new Error(`${email} is not an onboarded driver`);
  if (user.driver.status !== "APPROVED") throw new Error(`${email} is not approved`);
  const profileId = user.driver.id;
  let pos: Point = { lat: user.driver.lat ?? 28.6315, lng: user.driver.lng ?? 77.2167 };

  await prisma.driverProfile.update({
    where: { id: profileId },
    data: { isOnline: true, lat: pos.lat, lng: pos.lng, lastSeenAt: new Date() },
  });

  const url = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";
  const { token } = await signSocketToken(
    { userId: user.id, role: "DRIVER", driverProfileId: profileId },
    process.env.SOCKET_JWT_SECRET!,
  );
  const socket = io(url, { auth: { token }, transports: ["websocket"] });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  console.log(`✔ ${user.name} online at ${pos.lat.toFixed(4)},${pos.lng.toFixed(4)} via ${url}`);

  if (autoAccept) {
    socket.on("ride:offer", async (offer: { rideId: string; fare: number }) => {
      const res = await prisma.ride.updateMany({
        where: {
          id: offer.rideId,
          status: "REQUESTED",
          driverId: null,
          offeredDriverIds: { has: profileId },
        },
        data: { status: "ACCEPTED", driverId: profileId, acceptedAt: new Date() },
      });
      console.log(res.count ? `✔ auto-accepted ${offer.rideId}` : `✗ ${offer.rideId} was taken`);
    });
  }

  let path: Point[] = [];
  let pathFor = "";
  let joined = "";

  for (;;) {
    const ride = await prisma.ride.findFirst({
      where: { driverId: profileId, status: { in: ["ACCEPTED", "ARRIVED", "STARTED"] } },
    });

    if (ride && joined !== ride.id) {
      socket.emit("ride:join", { rideId: ride.id });
      joined = ride.id;
    }

    const target: Point | null = !ride
      ? null
      : ride.status === "STARTED"
        ? { lat: ride.dropLat, lng: ride.dropLng }
        : { lat: ride.pickupLat, lng: ride.pickupLng };
    const key = ride ? `${ride.id}:${ride.status === "STARTED" ? "drop" : "pickup"}` : "";

    if (target && key !== pathFor) {
      const route = await getRoute(pos, target);
      path = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
      pathFor = key;
      console.log(
        `→ driving ${route.distanceKm} km to ${key.split(":")[1]} (${path.length} points)`,
      );
    }
    if (path.length > 0) {
      pos = path.splice(0, Math.max(1, speed)).at(-1)!;
      if (path.length === 0) console.log(`✔ reached ${pathFor.split(":")[1]}`);
    }

    socket.emit("driver:location", { ...pos, ...(ride ? { rideId: ride.id } : {}) });
    await sleep(TICK_MS);
  }
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await prisma.$disconnect();
  process.exit(1);
});
