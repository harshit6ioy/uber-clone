import crypto from "crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";

export type Role = "RIDER" | "DRIVER" | "ADMIN";
export interface AuthedUser { id: string; role: Role; name?: string }

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: AuthedUser } }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data, error: null });

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Wrap async route handlers so thrown errors reach the error middleware. */
export const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res).catch(next); };

function secretHeader(req: Request, header: string, envName: string) {
  const want = process.env[envName];
  const got = req.header(header) ?? "";
  if (!want) throw new HttpError(500, `${envName} is not configured`);
  return safeEqual(got, want);
}

/**
 * Only the API gateway may call a public route. The gateway verifies the JWT, strips any
 * client-supplied identity headers, and adds x-user-* plus a shared secret.
 */
export function gatewayAuth(opts: { roles?: Role[]; optional?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    try {
      if (!secretHeader(req, "x-gateway-secret", "GATEWAY_SECRET")) throw new HttpError(403, "Requests must come through the gateway");
      const id = req.header("x-user-id");
      const role = req.header("x-user-role") as Role | undefined;
      if (id && role) req.user = { id, role, name: req.header("x-user-name") ?? undefined };
      if (!req.user && !opts.optional) throw new HttpError(401, "Not signed in");
      if (opts.roles && (!req.user || !opts.roles.includes(req.user.role))) throw new HttpError(403, "Forbidden");
      next();
    } catch (e) { next(e); }
  };
}

/** Service-to-service endpoints. Never routed by the gateway. */
export const internalOnly: RequestHandler = (req, _res, next) => {
  try {
    if (!secretHeader(req, "x-internal-secret", "INTERNAL_SECRET")) throw new HttpError(403, "Internal endpoint");
    next();
  } catch (e) { next(e); }
};

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ success: false, data: null, error: err.message });
  if (err instanceof ZodError)
    return res.status(422).json({ success: false, data: null, error: err.errors.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
  console.error(err);
  return res.status(500).json({ success: false, data: null, error: "Internal server error" });
}

export const notFound: RequestHandler = (_req, res) =>
  res.status(404).json({ success: false, data: null, error: "Not found" });

/** Service-to-service JSON call with timeout. Throws HttpError carrying the upstream status. */
export async function callService<T = any>(
  baseUrl: string,
  path: string,
  opts: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new HttpError(res.status === 200 ? 502 : res.status, json?.error ?? `Upstream ${res.status}`);
  return json.data as T;
}

export const urls = {
  auth: () => process.env.AUTH_SERVICE_URL ?? "http://localhost:4001",
  ride: () => process.env.RIDE_SERVICE_URL ?? "http://localhost:4002",
  payment: () => process.env.PAYMENT_SERVICE_URL ?? "http://localhost:4003",
  realtime: () => process.env.REALTIME_SERVICE_URL ?? "http://localhost:4004",
};
