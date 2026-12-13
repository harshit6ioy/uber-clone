import http from "http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let server, calls, geo;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    calls.push({ url: req.url, ua: req.headers["user-agent"], at: Date.now() });
    res.setHeader("Content-Type", "application/json");
    if (req.url.startsWith("/search") && req.url.includes("broken")) {
      res.statusCode = 503;
      return res.end("{}");
    }
    if (req.url.startsWith("/search"))
      return res.end(
        JSON.stringify([
          { lat: "28.6139", lon: "77.2090", display_name: "New Delhi, India" },
          { lat: "x", lon: "y", display_name: "bad row" },
        ]),
      );
    res.end(JSON.stringify({ lat: "28.6", lon: "77.2", display_name: "Somewhere, Delhi" }));
  });
  await new Promise((r) => server.listen(0, r));
  process.env.NOMINATIM_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.NOMINATIM_MIN_GAP_MS = "120";
  process.env.NOMINATIM_COUNTRY_CODES = "in";
  process.env.NOMINATIM_USER_AGENT = "RideX-test/1.0 (test@example.com)";
  geo = await import("../src/geo.js");
});
afterAll(() => server.close());
beforeEach(() => {
  calls = [];
  geo._resetForTests();
});

describe("Nominatim geocoding", () => {
  it("maps results to {lat,lng,address}, drops invalid rows, and identifies the app", async () => {
    const r = await geo.searchPlaces("connaught place");
    expect(r).toEqual([{ lat: 28.6139, lng: 77.209, address: "New Delhi, India" }]);
    expect(calls[0].ua).toContain("RideX-test");
    expect(calls[0].url).toContain("countrycodes=in");
  });

  it("caches repeated searches (Nominatim policy)", async () => {
    await geo.searchPlaces("india gate");
    await geo.searchPlaces("india gate");
    expect(calls).toHaveLength(1);
  });

  it("never sends more than one upstream request per gap, even when asked at once", async () => {
    await Promise.all(["aaa one", "bbb two", "ccc three"].map((q) => geo.searchPlaces(q)));
    expect(calls).toHaveLength(3);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(110);
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(110);
  });

  it("reverse geocodes and rounds coordinates so nearby clicks share the cache", async () => {
    const a = await geo.reversePlace(28.60001, 77.20001);
    await geo.reversePlace(28.60002, 77.20002);
    expect(a.address).toBe("Somewhere, Delhi");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("lat=28.6000");
  });

  it("rejects instead of piling up when overloaded", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 14 }, (_, i) => geo.searchPlaces(`place number ${i}`)),
    );
    expect(results.some((r) => r.status === "rejected" && r.reason instanceof geo.GeoBusyError)).toBe(true);
  }, 20000);

  it("surfaces upstream failures", async () => {
    await expect(geo.searchPlaces("broken query")).rejects.toThrow(/Nominatim 503/);
  });
});
