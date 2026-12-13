import http from "http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { driverEta, estimateFallback } from "../src/eta.js";

let server;
let calls = 0;
let down = false;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    calls++;
    res.setHeader("Content-Type", "application/json");
    if (down) return res.writeHead(500).end("{}");
    res.end(JSON.stringify({ code: "Ok", routes: [{ distance: 2400, duration: 310, geometry: "" }] }));
  });
  await new Promise((r) => server.listen(0, r));
  process.env.OSRM_URL = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server.close());

const ride = (over = {}) => ({
  id: `r${Math.random()}`,
  status: "ACCEPTED",
  pickupLat: 12.97,
  pickupLng: 77.71,
  dropLat: 12.95,
  dropLng: 77.7,
  ...over,
});
const presence = (over = {}) => ({ lat: 12.96, lng: 77.72, lastSeenAt: new Date(), ...over });

describe("driver ETA", () => {
  it("uses the routing server and rounds minutes up", async () => {
    const e = await driverEta(ride(), presence());
    expect(e).toMatchObject({ minutes: 6, distanceM: 2400, to: "pickup", source: "route", stale: false }); // 310 s -> 6 min
  });
  it("aims at the drop-off once the trip has started", async () => {
    expect((await driverEta(ride({ status: "STARTED" }), presence())).to).toBe("drop");
  });
  it("is 0 minutes when the driver has arrived, and nothing for finished rides", async () => {
    expect(await driverEta(ride({ status: "ARRIVED" }), presence())).toMatchObject({ minutes: 0, source: "arrived" });
    expect(await driverEta(ride({ status: "COMPLETED" }), presence())).toBeNull();
    expect(await driverEta(ride({ status: "REQUESTED" }), presence())).toBeNull();
  });
  it("returns nothing until the driver has sent a location", async () => {
    expect(await driverEta(ride(), presence({ lat: null, lng: null }))).toBeNull();
    expect(await driverEta(ride(), null)).toBeNull();
  });
  it("calls the routing server at most once per few seconds for one ride", async () => {
    const r = ride();
    calls = 0;
    await driverEta(r, presence());
    await driverEta(r, presence());
    await driverEta(r, presence());
    expect(calls).toBe(1);
  });
  it("refreshes early when the driver has driven a long way, but not within 2 seconds", async () => {
    const r = ride();
    const t = Date.now();
    calls = 0;
    await driverEta(r, presence(), t);
    await driverEta(r, presence({ lat: 12.9, lng: 77.72 }), t + 1000); // moved a lot, but only 1 s later: cached
    expect(calls).toBe(1);
    await driverEta(r, presence({ lat: 12.9, lng: 77.72 }), t + 3000); // 3 s later and 6 km away: refresh
    expect(calls).toBe(2);
    await driverEta(r, presence({ lat: 12.9001, lng: 77.72 }), t + 4000); // barely moved: cached
    expect(calls).toBe(2);
  });
  it("falls back to a straight-line estimate when the routing server is down", async () => {
    down = true;
    const e = await driverEta(ride(), presence());
    down = false;
    expect(e.source).toBe("estimate");
    expect(e.minutes).toBeGreaterThanOrEqual(1);
  });
  it("flags a driver whose GPS has stopped updating", async () => {
    const e = await driverEta(ride(), presence({ lastSeenAt: new Date(Date.now() - 5 * 60_000) }));
    expect(e.stale).toBe(true);
  });
  it("fallback maths: ~1 km of road at 25 km/h is about 2.4 minutes", () => {
    const f = estimateFallback({ lat: 0, lng: 0 }, { lat: 0, lng: 0.00665 }); // ~0.74 km straight, x1.35 = 1 km
    expect(f.distanceM).toBeGreaterThan(900);
    expect(f.distanceM).toBeLessThan(1100);
    expect(f.durationSec).toBeGreaterThan(130);
    expect(f.durationSec).toBeLessThan(160);
  });
});
