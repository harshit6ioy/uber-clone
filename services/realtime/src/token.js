import crypto from "crypto";
import { safeEqual } from "@ridex/shared";

const secret = () => {
  const s = process.env.REALTIME_TOKEN_SECRET;
  if (!s) throw new Error("REALTIME_TOKEN_SECRET is required");
  return s;
};

const sign = (d) => crypto.createHmac("sha256", secret()).update(d).digest("hex");

export function makeSocketToken(userId, ttlMs = 60 * 60_000) {
  const data = `${userId}.${Date.now() + ttlMs}`;
  return `${data}.${sign(data)}`;
}

export function readSocketToken(token) {
  const [userId, exp, sig] = token.split(".");
  if (!userId || !exp || !sig || !safeEqual(sig, sign(`${userId}.${exp}`))) return null;
  return Number(exp) > Date.now() ? userId : null;
}
