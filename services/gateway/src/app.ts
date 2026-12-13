import crypto from "crypto";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { createProxyMiddleware } from "http-proxy-middleware";

export interface GatewayConfig {
  jwtSecret: string;
  gatewaySecret: string;
  targets: { auth: string; ride: string; payment: string; realtime: string };
}

/** Which URL prefix goes to which service. Anything else (including /internal/*) is a 404. */
const ROUTES: { prefix: string; service: keyof GatewayConfig["targets"] }[] = [
  { prefix: "/auth", service: "auth" },
  { prefix: "/admin", service: "auth" },
  { prefix: "/rides", service: "ride" },
  { prefix: "/driver", service: "ride" },
  { prefix: "/fare", service: "payment" },
  { prefix: "/payments", service: "payment" },
  { prefix: "/disputes", service: "payment" },
  { prefix: "/realtime", service: "realtime" },
];

/** Routes callable without a JWT. Everything else needs a valid Bearer token. */
const PUBLIC = new Set(["POST /auth/register", "POST /auth/login", "POST /payments/webhook"]);

const IDENTITY_HEADERS = ["x-user-id", "x-user-role", "x-user-name", "x-gateway-secret", "x-internal-secret"];

export function buildGateway(cfg: GatewayConfig) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // the Next.js server forwards the real client IP
  app.use(helmet());

  app.get("/health", (_req, res) => res.json({ ok: true, service: "gateway" }));

  // Rate limits: strict on credential endpoints, generous elsewhere.
  app.use(["/auth/login", "/auth/register"], rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
    message: { success: false, data: null, error: "Too many attempts. Try again in a minute." } }));
  app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false,
    message: { success: false, data: null, error: "Too many requests" } }));

  // Authenticate, and make identity headers trustworthy.
  app.use((req, res, next) => {
    for (const h of IDENTITY_HEADERS) delete req.headers[h]; // never trust client-sent identity
    req.headers["x-request-id"] = crypto.randomUUID();
    req.headers["x-gateway-secret"] = cfg.gatewaySecret;

    const path = req.path.replace(/\/+$/, "") || "/";
    if (PUBLIC.has(`${req.method} ${path}`)) return next();

    const m = /^Bearer (.+)$/.exec(req.header("authorization") ?? "");
    if (!m) return res.status(401).json({ success: false, data: null, error: "Not signed in" });
    try {
      const p = jwt.verify(m[1], cfg.jwtSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload & { role?: string; name?: string };
      if (!p.sub || !p.role) throw new Error("bad claims");
      req.headers["x-user-id"] = p.sub;
      req.headers["x-user-role"] = p.role;
      req.headers["x-user-name"] = encodeURIComponent(p.name ?? "");
      delete req.headers["authorization"]; // services never see the raw token
      next();
    } catch {
      res.status(401).json({ success: false, data: null, error: "Session expired. Please sign in again." });
    }
  });

  for (const r of ROUTES) {
    app.use(createProxyMiddleware({
      target: cfg.targets[r.service],
      changeOrigin: true,
      pathFilter: (p) => p === r.prefix || p.startsWith(r.prefix + "/"),
      proxyTimeout: 15_000,
      on: {
        error: (_err, _req, res) => {
          if ("writeHead" in res && !res.headersSent) {
            res.writeHead(502, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, data: null, error: `${r.service} service unavailable` }));
          }
        },
      },
    }));
  }

  app.use((_req, res) => res.status(404).json({ success: false, data: null, error: "Not found" }));
  return app;
}
