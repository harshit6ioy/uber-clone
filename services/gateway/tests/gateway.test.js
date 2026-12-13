import http from "http";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildGateway } from "../src/app.js";

const JWT = "jwt-test-secret";
const GW = "gateway-test-secret";
let upstream, gateway, base;

// A fake service that echoes back what the gateway sent it.
beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: { url: req.url, headers: req.headers, body }, error: null }));
    });
  });
  await new Promise((r) => upstream.listen(0, r));
  const t = `http://127.0.0.1:${upstream.address().port}`;
  const app = buildGateway({
    jwtSecret: JWT,
    gatewaySecret: GW,
    targets: { auth: t, ride: t, payment: t, realtime: t },
  });
  gateway = http.createServer(app);
  await new Promise((r) => gateway.listen(0, r));
  base = `http://127.0.0.1:${gateway.address().port}`;
});
afterAll(() => {
  upstream.close();
  gateway.close();
});

const token = (role = "RIDER", sub = "user-1") =>
  jwt.sign({ role, name: "Asha" }, JWT, { subject: sub, expiresIn: "1h" });
const get = (path, headers = {}) => fetch(base + path, { headers });
describe("gateway", () => {
  it("rejects requests without a token", async () => {
    expect((await get("/rides")).status).toBe(401);
  });
  it("rejects a token signed with the wrong secret", async () => {
    const bad = jwt.sign({ role: "ADMIN" }, "other", { subject: "u" });
    expect((await get("/rides", { Authorization: `Bearer ${bad}` })).status).toBe(401);
  });
  it("rejects an expired token", async () => {
    const old = jwt.sign({ role: "RIDER" }, JWT, { subject: "u", expiresIn: -10 });
    expect((await get("/rides", { Authorization: `Bearer ${old}` })).status).toBe(401);
  });
  it("forwards verified identity and the gateway secret, and hides the raw token", async () => {
    const j = await (await get("/rides/abc?x=1", { Authorization: `Bearer ${token("DRIVER", "drv-9")}` })).json();
    expect(j.data.url).toBe("/rides/abc?x=1");
    expect(j.data.headers["x-user-id"]).toBe("drv-9");
    expect(j.data.headers["x-user-role"]).toBe("DRIVER");
    expect(j.data.headers["x-gateway-secret"]).toBe(GW);
    expect(j.data.headers["authorization"]).toBeUndefined();
  });
  it("ignores identity headers spoofed by the client", async () => {
    const j = await (
      await get("/rides", {
        Authorization: `Bearer ${token("RIDER", "real")}`,
        "x-user-id": "attacker",
        "x-user-role": "ADMIN",
        "x-internal-secret": "guess",
      })
    ).json();
    expect(j.data.headers["x-user-id"]).toBe("real");
    expect(j.data.headers["x-user-role"]).toBe("RIDER");
    expect(j.data.headers["x-internal-secret"]).toBeUndefined();
  });
  it("does not trust spoofed identity on public routes either", async () => {
    const res = await fetch(base + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "attacker", "x-user-role": "ADMIN" },
      body: JSON.stringify({ email: "a@b.c", password: "x" }),
    });
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.data.headers["x-user-id"]).toBeUndefined();
    expect(j.data.body).toContain("a@b.c"); // body is proxied intact
  });
  it("does not expose internal service endpoints", async () => {
    const t = { Authorization: `Bearer ${token()}` };
    expect((await get("/internal/users/1", t)).status).toBe(404);
    expect((await get("/rides/../internal/users/1", t)).status).not.toBe(200);
  });
  it("only proxies real prefixes (no startsWith leaks)", async () => {
    expect((await get("/ridesecret", { Authorization: `Bearer ${token()}` })).status).toBe(404);
  });
  it("allows only the whitelisted public routes without a token", async () => {
    expect((await fetch(base + "/payments/webhook", { method: "POST", body: "{}" })).status).toBe(200);
    expect((await get("/payments/order")).status).toBe(401);
    expect((await get("/health")).status).toBe(200);
  });
  it("lets the sign-in routes (password, email code, Google) through without a token, and nothing near them", async () => {
    for (const path of ["/auth/login", "/auth/register", "/auth/otp/request", "/auth/otp/verify", "/auth/google"])
      expect((await fetch(base + path, { method: "POST", body: "{}" })).status, path).not.toBe(401);
    expect((await get("/auth/me")).status).toBe(401);
    expect((await fetch(base + "/auth/otp/other", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await fetch(base + "/auth/googlex", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await fetch(base + "/auth/otp/request", { method: "GET" })).status).toBe(401);
  });
});
