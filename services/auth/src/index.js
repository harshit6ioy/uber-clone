import "@ridex/shared/env";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  errorHandler,
  gatewayAuth,
  HttpError,
  internalOnly,
  isUniqueViolation,
  notFound,
  ok,
  publishEvent,
  wrap,
} from "@ridex/shared";
import { db } from "./db.js";

const app = express();

app.use(express.json({ limit: "100kb" }));

app.get("/health", (_q, r) => r.json({ ok: true, service: "auth" }));
const JWT_SECRET = () => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is required");
  return s;
};

const registerSchema = z.object({
  name: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  role: z.enum(["RIDER", "DRIVER"]),
  vehicleType: z.enum(["BIKE", "AUTO", "CAR"]).optional(),
  vehicleNo: z.string().min(4).max(20).optional(),
  vehicleName: z.string().min(2).max(40).optional(),
});

app.post(
  "/auth/register",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const b = registerSchema.parse(req.body);
    if (b.role === "DRIVER" && !(b.vehicleType && b.vehicleNo && b.vehicleName))
      throw new HttpError(422, "Drivers must provide vehicle type, number and name");
    const email = b.email.toLowerCase();
    if (await db.find("User", { email })) throw new HttpError(409, "Email already registered");
    const password = await bcrypt.hash(b.password, 10);
    // User + driver profile are created together or not at all.
    const user = await db
      .tx(async (t) => {
        const u = await t.insert("User", { name: b.name, email, role: b.role, password });
        if (b.role === "DRIVER")
          await t.insert("DriverProfile", {
            userId: u.id,
            vehicleType: b.vehicleType,
            vehicleNo: b.vehicleNo,
            vehicleName: b.vehicleName,
          });
        return u;
      })
      .catch((e) => {
        if (isUniqueViolation(e)) throw new HttpError(409, "Email already registered"); // two sign-ups at the same time
        throw e;
      });
    ok(res, { id: user.id, role: user.role }, 201);
  }),
);

app.post(
  "/auth/login",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await db.find("User", { email: email.toLowerCase() });
    // Same error for unknown email and wrong password, so accounts can't be enumerated.
    if (!user || !(await bcrypt.compare(password, user.password)))
      throw new HttpError(401, "Invalid email or password");
    const token = jwt.sign({ role: user.role, name: user.name }, JWT_SECRET(), {
      subject: user.id,
      expiresIn: "12h",
      algorithm: "HS256",
    });
    ok(res, { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }),
);

app.get(
  "/auth/me",
  gatewayAuth(),
  wrap(async (req, res) => {
    const u = await db.maybe(`SELECT "id", "name", "email", "role" FROM "User" WHERE "id" = $1`, [req.user.id]);
    if (!u) throw new HttpError(404, "User not found");
    ok(res, u);
  }),
);

// ---- Admin: driver approval ----
app.get(
  "/admin/drivers",
  gatewayAuth({ roles: ["ADMIN"] }),
  wrap(async (_req, res) => {
    ok(
      res,
      await db.rows(
        `SELECT d.*, json_build_object('name', u."name", 'email', u."email") AS "user"
           FROM "DriverProfile" d JOIN "User" u ON u."id" = d."userId"
          ORDER BY d."status" ASC, u."name" ASC`,
      ),
    );
  }),
);

app.patch(
  "/admin/drivers/:id",
  gatewayAuth({ roles: ["ADMIN"] }),
  wrap(async (req, res) => {
    const { status } = z.object({ status: z.enum(["APPROVED", "REJECTED"]) }).parse(req.body);
    const [d] = await db.updateWhere("DriverProfile", { id: req.params.id }, { status });
    if (!d) throw new HttpError(404, "Driver not found");
    await publishEvent("driver.status_changed", { userId: d.userId, status: d.status }); // ride-service takes rejected drivers offline
    ok(res, { id: d.id, status: d.status });
  }),
);

// ---- Internal (service to service) ----
app.get(
  "/internal/users/:id",
  internalOnly,
  wrap(async (req, res) => {
    const u = await db.maybe(`SELECT "id", "name", "role" FROM "User" WHERE "id" = $1`, [req.params.id]);
    if (!u) throw new HttpError(404, "User not found");
    ok(res, u);
  }),
);

app.get(
  "/internal/drivers/:userId",
  internalOnly,
  wrap(async (req, res) => {
    const d = await db.find("DriverProfile", { userId: req.params.userId });
    if (!d) throw new HttpError(404, "Driver not found");
    ok(res, {
      userId: d.userId,
      status: d.status,
      vehicleType: d.vehicleType,
      vehicleNo: d.vehicleNo,
      vehicleName: d.vehicleName,
    });
  }),
);

app.use(notFound);

app.use(errorHandler);

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL ?? "admin@ridex.dev").toLowerCase();
  if (await db.find("User", { email })) return;
  await db.insert("User", {
    name: "Admin",
    email,
    role: "ADMIN",
    password: await bcrypt.hash(process.env.ADMIN_PASSWORD ?? "admin12345", 10),
  });
  console.log(`Seeded admin ${email}`);
}

const port = Number(process.env.AUTH_PORT ?? 4001);
seedAdmin()
  .catch((e) => console.error("admin seed failed", e.message))
  .finally(() => app.listen(port, () => console.log(`auth-service on :${port}`)));
