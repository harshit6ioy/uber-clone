import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { verifyGoogleIdToken } from "../src/google.js";

const CLIENT = "test-client.apps.googleusercontent.com";
let priv, jwks, otherPriv;

async function token(
  claims = {},
  { key = priv, alg = "RS256", aud = CLIENT, iss = "https://accounts.google.com", exp = "5m" } = {},
) {
  return new SignJWT({
    email: "Rider@Example.com",
    email_verified: true,
    name: "Rita Rider",
    picture: "https://x/p.png",
    ...claims,
  })
    .setProtectedHeader({ alg, kid: "k1" })
    .setSubject("1234567890")
    .setAudience(aud)
    .setIssuer(iss)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  priv = pair.privateKey;
  const jwk = await exportJWK(pair.publicKey);
  jwks = createLocalJWKSet({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] });
  otherPriv = (await generateKeyPair("RS256")).privateKey; // an attacker's key
});

const verify = (t) => verifyGoogleIdToken(t, { jwks, clientId: CLIENT });

describe("Google ID token verification", () => {
  it("accepts a valid token and normalises the email", async () => {
    const g = await verify(await token());
    expect(g).toMatchObject({ googleId: "1234567890", email: "rider@example.com", name: "Rita Rider" });
  });
  it("accepts the bare 'accounts.google.com' issuer too", async () => {
    await expect(verify(await token({}, { iss: "accounts.google.com" }))).resolves.toBeTruthy();
  });
  it("rejects a token made for another app (audience)", async () => {
    await expect(verify(await token({}, { aud: "someone-else" }))).rejects.toMatchObject({
      status: 401,
      code: "GOOGLE_INVALID",
    });
  });
  it("rejects the wrong issuer", async () => {
    await expect(verify(await token({}, { iss: "https://evil.example" }))).rejects.toMatchObject({ status: 401 });
  });
  it("rejects an expired token", async () => {
    await expect(verify(await token({}, { exp: Math.floor(Date.now() / 1000) - 60 }))).rejects.toMatchObject({
      status: 401,
    });
  });
  it("rejects a token signed by someone other than Google", async () => {
    await expect(verify(await token({}, { key: otherPriv }))).rejects.toMatchObject({
      status: 401,
      code: "GOOGLE_INVALID",
    });
  });
  it("rejects an unverified Google email", async () => {
    await expect(verify(await token({ email_verified: false }))).rejects.toMatchObject({
      code: "GOOGLE_EMAIL_UNVERIFIED",
    });
  });
  it("rejects a token without an email", async () => {
    await expect(verify(await token({ email: undefined }))).rejects.toMatchObject({ status: 401 });
  });
  it("rejects garbage", async () => {
    await expect(verify("not.a.jwt")).rejects.toMatchObject({ status: 401 });
  });
  it("says so when Google sign-in is not configured", async () => {
    await expect(verifyGoogleIdToken("x".repeat(30), { jwks, clientId: "" })).rejects.toMatchObject({
      status: 503,
      code: "GOOGLE_NOT_CONFIGURED",
    });
  });
});
