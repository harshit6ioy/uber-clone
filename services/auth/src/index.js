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
import { verifyGoogleIdToken } from "./google.js";
import { sendOtpMail } from "./mailer.js";
import { consumeOtp, issueOtp } from "./otp.js";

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

// Local development helper: with OTP_DEV_ECHO=true the code is also returned in the API response, so the UI can show it
// and you can demo sign-up without an email account. NEVER switch this on for a public site.
const DEV_ECHO = () => process.env.OTP_DEV_ECHO === "true";

/** Creates the code, sends it, and says how it was delivered. */
async function sendCode(email, purpose) {
  const code = await issueOtp(db, { email, purpose });
  const delivery = await sendOtpMail({ to: email, code, purpose });
  return { delivery, ...(DEV_ECHO() ? { devCode: code } : {}) };
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, avatarUrl: u.avatarUrl ?? null });

function sessionFor(user) {
  const token = jwt.sign({ role: user.role, name: user.name }, JWT_SECRET(), {
    subject: user.id,
    expiresIn: "12h",
    algorithm: "HS256",
  });
  return { token, user: publicUser(user) };
}

app.post(
  "/auth/register",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const b = registerSchema.parse(req.body);
    if (b.role === "DRIVER" && !(b.vehicleType && b.vehicleNo && b.vehicleName))
      throw new HttpError(422, "Drivers must provide vehicle type, number and name");
    const email = b.email.toLowerCase();
    const existing = await db.find("User", { email });
    // A verified account is never touched. An UNVERIFIED one was never usable (nobody proved the email is theirs),
    // so signing up again simply replaces it. That also lets someone who lost their code start over.
    if (existing?.emailVerified) throw new HttpError(409, "Email already registered");
    const password = await bcrypt.hash(b.password, 10);
    const user = await db
      .tx(async (t) => {
        if (existing) {
          await t.query(`DELETE FROM "DriverProfile" WHERE "userId" = $1`, [existing.id]);
          await t.query(`DELETE FROM "User" WHERE "id" = $1`, [existing.id]);
        }
        const u = await t.insert("User", { name: b.name, email, role: b.role, password, emailVerified: false });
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
    const sent = await sendCode(email, "SIGNUP");
    ok(res, { id: user.id, role: user.role, verificationRequired: true, ...sent }, 201);
  }),
);

app.post(
  "/auth/login",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await db.find("User", { email: email.toLowerCase() });
    // Same error for unknown email, Google-only account and wrong password, so accounts can't be enumerated.
    if (!user || !user.password || !(await bcrypt.compare(password, user.password)))
      throw new HttpError(401, "Invalid email or password");
    if (!user.emailVerified)
      throw new HttpError(403, "Please verify your email first. We can send you a new code.", "EMAIL_NOT_VERIFIED");
    ok(res, sessionFor(user));
  }),
);

// ---- Email one-time codes: verify a new account, or sign in without a password ----
const otpSchema = z.object({ email: z.string().email(), purpose: z.enum(["SIGNUP", "LOGIN"]) });

app.post(
  "/auth/otp/request",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const { email: raw, purpose } = otpSchema.parse(req.body);
    const email = raw.toLowerCase();
    const user = await db.find("User", { email });
    // SIGNUP codes are for accounts waiting to be verified. LOGIN codes are for verified accounts only
    // (otherwise someone could register YOUR email with their password, and your first code would unlock it).
    const eligible = user && (purpose === "SIGNUP" ? !user.emailVerified : user.emailVerified);
    // Always the same answer, so this endpoint can't be used to discover who has an account.
    if (!eligible) return ok(res, { sent: true, delivery: "unknown" });
    const sent = await sendCode(email, purpose);
    ok(res, { sent: true, ...sent });
  }),
);

app.post(
  "/auth/otp/verify",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const b = otpSchema.extend({ code: z.string().min(1).max(12) }).parse(req.body);
    const email = b.email.toLowerCase();
    const user = await db.find("User", { email });
    const eligible = user && (b.purpose === "SIGNUP" ? !user.emailVerified : user.emailVerified);
    if (!eligible) throw new HttpError(400, "That code is wrong or has expired.", "OTP_INVALID");
    await consumeOtp(db, { email, purpose: b.purpose, code: b.code.trim() });
    const [verified] = await db.updateWhere("User", { id: user.id }, { emailVerified: true });
    ok(res, sessionFor(verified));
  }),
);

// ---- Sign in with Google ----
app.post(
  "/auth/google",
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const { idToken } = z.object({ idToken: z.string().min(20).max(5000) }).parse(req.body);
    const g = await verifyGoogleIdToken(idToken);
    let user = await db.find("User", { googleId: g.googleId });
    if (!user) {
      const byEmail = await db.find("User", { email: g.email });
      if (byEmail?.emailVerified) {
        // Same person (Google confirmed they own this address): link the accounts.
        [user] = await db.updateWhere(
          "User",
          { id: byEmail.id },
          { googleId: g.googleId, avatarUrl: byEmail.avatarUrl ?? g.picture },
        );
      } else if (byEmail) {
        // A pending sign-up with this email was created by someone who never proved they own it. Google just did,
        // so take the account over and throw away the password that person chose.
        [user] = await db.updateWhere(
          "User",
          { id: byEmail.id },
          { googleId: g.googleId, emailVerified: true, password: null, avatarUrl: g.picture },
        );
      } else {
        // New people who arrive with Google start as riders. Drivers register with the form (vehicle details needed).
        user = await db
          .insert("User", {
            name: g.name,
            email: g.email,
            role: "RIDER",
            googleId: g.googleId,
            emailVerified: true,
            avatarUrl: g.picture,
          })
          .catch(async (e) => {
            if (isUniqueViolation(e)) return db.find("User", { googleId: g.googleId }); // two tabs at once
            throw e;
          });
      }
    }
    ok(res, sessionFor(user));
  }),
);

app.get(
  "/auth/me",
  gatewayAuth(),
  wrap(async (req, res) => {
    const u = await db.maybe(`SELECT "id", "name", "email", "role", "avatarUrl" FROM "User" WHERE "id" = $1`, [
      req.user.id,
    ]);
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
    emailVerified: true,
    password: await bcrypt.hash(process.env.ADMIN_PASSWORD ?? "admin12345", 10),
  });
  console.log(`Seeded admin ${email}`);
}

if (DEV_ECHO())
  console.warn(
    "⚠  OTP_DEV_ECHO is on: one-time codes are returned in API responses. Fine for local demos, never for a public site.",
  );

const port = Number(process.env.AUTH_PORT ?? 4001);
seedAdmin()
  .catch((e) => console.error("admin seed failed", e.message))
  .finally(() => app.listen(port, () => console.log(`auth-service on :${port}`)));
