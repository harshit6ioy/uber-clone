import http from "http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodePolyline } from "@ridex/shared";

let server, seen;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seen = { url: req.url, ua: req.headers["user-agent"] };
    res.setHeader("Content-Type", "application/json");
    if (req.url.includes("0,0;0,1")) return res.end(JSON.stringify({ code: "NoRoute", message: "Impossible route" }));
    res.end(
      JSON.stringify({
        code: "Ok",
        routes: [{ distance: 12345.6, duration: 1500.4, geometry: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" }],
      }),
    );
  });
  await new Promise((r) => server.listen(0, r));
  process.env.OSRM_URL = `http://127.0.0.1:${server.address().port}/`;
});
afterAll(() => server.close());

describe("OSRM routing", () => {
  it("asks OSRM with lng,lat order and returns metres, seconds and an encoded polyline", async () => {
    const { computeRoute } = await import("../src/osrm.js");
    const r = await computeRoute({ lat: 28.61, lng: 77.2 }, { lat: 28.7, lng: 77.1 });
    expect(seen.url).toContain("/route/v1/driving/77.2,28.61;77.1,28.7");
    expect(seen.url).toContain("geometries=polyline");
    expect(seen.ua).toMatch(/RideX/);
    expect(r.distanceM).toBe(12346);
    expect(r.durationSec).toBe(1500);
    expect(r.staticDurationSec).toBe(r.durationSec); // OSRM has no live traffic
    expect(decodePolyline(r.polyline)).toHaveLength(3); // the polyline is drawable by our map code
  });

  it("reports an unroutable pair as an error", async () => {
    const { computeRoute } = await import("../src/osrm.js");
    await expect(computeRoute({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).rejects.toThrow(/No drivable route/);
  });

  it("parseOsrm rejects empty responses", async () => {
    const { parseOsrm } = await import("../src/osrm.js");
    expect(() => parseOsrm({ code: "Ok", routes: [] })).toThrow();
    expect(() => parseOsrm(null)).toThrow();
  });
});
