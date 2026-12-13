import crypto from "crypto";
import { HttpError } from "@ridex/shared";

// One-time email codes: 6 digits, valid 10 minutes, 5 wrong guesses allowed, single use.
// Only an HMAC of the code is stored (a leaked database does not leak usable codes), and a new code
// invalidates all older ones for the same email and purpose.
export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_COOLDOWN_MS = 30_000; // minimum gap between two codes for the same email
export const OTP_MAX_PER_HOUR = 5;

const secret = () => process.env.OTP_SECRET || process.env.JWT_SECRET || "";

export const generateCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

export function hashCode(email, purpose, code) {
  const s = secret();
  if (!s) throw new Error("OTP_SECRET (or JWT_SECRET) is required");
  return crypto.createHmac("sha256", s).update(`${email}|${purpose}|${code}`).digest("hex");
}

const safeEqualHex = (a, b) => {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Creates a fresh code and returns it so the caller can send it. Enforces the cooldown and hourly cap. */
export async function issueOtp(db, { email, purpose, now = new Date() }) {
  const recent = await db.rows(
    `SELECT "createdAt" FROM "OtpCode" WHERE "email" = $1 AND "purpose" = $2 AND "createdAt" > $3 ORDER BY "createdAt" DESC`,
    [email, purpose, new Date(now.getTime() - 3_600_000)],
  );
  if (recent.length >= OTP_MAX_PER_HOUR)
    throw new HttpError(429, "Too many codes requested. Try again in a while.", "OTP_RATE_LIMIT");
  const last = recent[0] && new Date(recent[0].createdAt).getTime();
  if (last && now.getTime() - last < OTP_COOLDOWN_MS) {
    const wait = Math.ceil((OTP_COOLDOWN_MS - (now.getTime() - last)) / 1000);
    throw new HttpError(429, `Please wait ${wait}s before asking for another code.`, "OTP_COOLDOWN");
  }
  const code = generateCode();
  await db.tx(async (t) => {
    await t.query(`UPDATE "OtpCode" SET "usedAt" = $3 WHERE "email" = $1 AND "purpose" = $2 AND "usedAt" IS NULL`, [
      email,
      purpose,
      now,
    ]);
    await t.insert("OtpCode", {
      email,
      purpose,
      codeHash: hashCode(email, purpose, code),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      createdAt: now,
    });
  });
  return code;
}

/** Throws unless `code` is the newest, unused, unexpired code for this email and purpose. Consumes it on success. */
export async function consumeOtp(db, { email, purpose, code, now = new Date() }) {
  const bad = () => new HttpError(400, "That code is wrong or has expired.", "OTP_INVALID");
  if (!/^\d{6}$/.test(code)) throw bad();
  const row = await db.maybe(
    `SELECT * FROM "OtpCode"
      WHERE "email" = $1 AND "purpose" = $2 AND "usedAt" IS NULL AND "expiresAt" > $3
      ORDER BY "createdAt" DESC LIMIT 1`,
    [email, purpose, now],
  );
  if (!row) throw bad();
  if (row.attempts >= OTP_MAX_ATTEMPTS)
    throw new HttpError(429, "Too many wrong codes. Ask for a new one.", "OTP_LOCKED");
  if (!safeEqualHex(row.codeHash, hashCode(email, purpose, code))) {
    await db.query(`UPDATE "OtpCode" SET "attempts" = "attempts" + 1 WHERE "id" = $1`, [row.id]);
    throw bad();
  }
  // Single use, even if two requests arrive together: only one UPDATE can flip usedAt from NULL.
  const [used] = await db.updateWhere("OtpCode", { id: row.id, usedAt: null }, { usedAt: now });
  if (!used) throw bad();
}
