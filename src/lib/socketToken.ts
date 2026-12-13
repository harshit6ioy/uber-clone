import crypto from "crypto";

const secret = () => process.env.SOCKET_INTERNAL_SECRET ?? "";
const sign = (data: string) => crypto.createHmac("sha256", secret()).update(data).digest("hex");

export function makeSocketToken(userId: string, ttlMs = 60 * 60_000) {
  const exp = Date.now() + ttlMs;
  const data = `${userId}.${exp}`;
  return `${data}.${sign(data)}`;
}

export function readSocketToken(token: string): string | null {
  const [userId, exp, sig] = token.split(".");
  if (!userId || !exp || !sig) return null;
  const expected = sign(`${userId}.${exp}`);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return Number(exp) > Date.now() ? userId : null;
}
