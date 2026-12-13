import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@ridex/shared";
import { renderOtpMail } from "../src/mailer.js";
import { consumeOtp, generateCode, hashCode, issueOtp, OTP_COOLDOWN_MS, OTP_TTL_MS } from "../src/otp.js";

process.env.OTP_SECRET = "test-otp-secret";

describe("code basics (no database needed)", () => {
  it("makes 6-digit codes, keeping leading zeros", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });
  it("hashes depend on email, purpose and code (so a code can't be reused elsewhere)", () => {
    const h = hashCode("a@x.dev", "LOGIN", "123456");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCode("a@x.dev", "LOGIN", "123456")).toBe(h);
    expect(hashCode("b@x.dev", "LOGIN", "123456")).not.toBe(h);
    expect(hashCode("a@x.dev", "SIGNUP", "123456")).not.toBe(h);
    expect(hashCode("a@x.dev", "LOGIN", "654321")).not.toBe(h);
    expect(h).not.toContain("123456");
  });
  it("the email contains the code in subject, text and html", () => {
    const m = renderOtpMail("424242", "SIGNUP");
    expect(m.subject).toContain("424242");
    expect(m.text).toContain("424242");
    expect(m.html).toContain("424242");
  });
});

// The rules below run against a real PostgreSQL (use `npm run infra`). They are skipped if none is reachable.
const URL_ = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/ridex_auth_test";
let available = false;
try {
  const c = new pg.Client({ connectionString: URL_.replace(/\/[^/]+$/, "/postgres"), connectionTimeoutMillis: 1500 });
  await c.connect();
  await c.end();
  available = true;
} catch {
  /* no database: the DB tests are skipped */
}

describe.skipIf(!available)("one-time code rules (real database)", () => {
  let db;
  const email = "rule@test.dev";
  const t0 = new Date("2026-01-01T10:00:00Z");
  const at = (ms) => new Date(t0.getTime() + ms);

  beforeAll(async () => {
    db = createDb(URL_);
    await db.migrate(new URL("../schema.sql", import.meta.url));
  });
  beforeEach(() => db.query(`DELETE FROM "OtpCode"`));
  afterAll(() => db?.close());

  it("a fresh code works once", async () => {
    const code = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    await expect(consumeOtp(db, { email, purpose: "LOGIN", code, now: at(1000) })).resolves.toBeUndefined();
    await expect(consumeOtp(db, { email, purpose: "LOGIN", code, now: at(2000) })).rejects.toMatchObject({
      code: "OTP_INVALID",
    });
  });
  it("never stores the code itself", async () => {
    const code = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    const row = await db.one(`SELECT * FROM "OtpCode"`);
    expect(JSON.stringify(row)).not.toContain(code);
  });
  it("expires after 10 minutes", async () => {
    const code = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    await expect(consumeOtp(db, { email, purpose: "LOGIN", code, now: at(OTP_TTL_MS + 1000) })).rejects.toMatchObject({
      code: "OTP_INVALID",
    });
  });
  it("a code for SIGNUP does not work for LOGIN, or for another email", async () => {
    const code = await issueOtp(db, { email, purpose: "SIGNUP", now: t0 });
    await expect(consumeOtp(db, { email, purpose: "LOGIN", code, now: at(1000) })).rejects.toMatchObject({
      code: "OTP_INVALID",
    });
    await expect(
      consumeOtp(db, { email: "other@test.dev", purpose: "SIGNUP", code, now: at(1000) }),
    ).rejects.toMatchObject({ code: "OTP_INVALID" });
  });
  it("locks after 5 wrong guesses, even if the right code is then tried", async () => {
    const code = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++)
      await expect(consumeOtp(db, { email, purpose: "LOGIN", code: wrong, now: at(1000 + i) })).rejects.toMatchObject({
        code: "OTP_INVALID",
      });
    await expect(consumeOtp(db, { email, purpose: "LOGIN", code, now: at(9000) })).rejects.toMatchObject({
      status: 429,
      code: "OTP_LOCKED",
    });
  });
  it("a newer code invalidates the older one", async () => {
    const first = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    let second = await issueOtp(db, { email, purpose: "LOGIN", now: at(OTP_COOLDOWN_MS + 1) });
    while (second === first) second = await issueOtp(db, { email, purpose: "LOGIN", now: at(OTP_COOLDOWN_MS * 3) });
    await expect(
      consumeOtp(db, { email, purpose: "LOGIN", code: first, now: at(OTP_COOLDOWN_MS + 5) }),
    ).rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(
      consumeOtp(db, { email, purpose: "LOGIN", code: second, now: at(OTP_COOLDOWN_MS + 6) }),
    ).resolves.toBeUndefined();
  });
  it("two simultaneous tries with the right code: exactly one wins", async () => {
    const code = await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    const results = await Promise.allSettled(
      [1, 2, 3, 4].map(() => consumeOtp(db, { email, purpose: "LOGIN", code, now: at(1000) })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("30 second cooldown between codes, and at most 5 per hour", async () => {
    await issueOtp(db, { email, purpose: "LOGIN", now: t0 });
    await expect(issueOtp(db, { email, purpose: "LOGIN", now: at(10_000) })).rejects.toMatchObject({
      code: "OTP_COOLDOWN",
    });
    for (let i = 1; i < 5; i++) await issueOtp(db, { email, purpose: "LOGIN", now: at(i * (OTP_COOLDOWN_MS + 1000)) });
    await expect(
      issueOtp(db, { email, purpose: "LOGIN", now: at(5 * (OTP_COOLDOWN_MS + 1000)) }),
    ).rejects.toMatchObject({ code: "OTP_RATE_LIMIT" });
  });
});
