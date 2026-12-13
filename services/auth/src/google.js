import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError } from "@ridex/shared";

// "Sign in with Google": the web app gets a Google ID token (a signed JWT) after the user consents.
// We never trust what the web app CLAIMS: we verify the token's signature against Google's public keys,
// its audience (our client id), issuer, expiry and that Google verified the email address.
const JWKS_URL = process.env.GOOGLE_JWKS_URL ?? "https://www.googleapis.com/oauth2/v3/certs";
let remote;
const defaultJwks = () => (remote ??= createRemoteJWKSet(new URL(JWKS_URL), { timeoutDuration: 5000 }));

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID);

/** `jwks` and `clientId` can be injected for tests. */
export async function verifyGoogleIdToken(
  idToken,
  { jwks = defaultJwks(), clientId = process.env.GOOGLE_CLIENT_ID } = {},
) {
  if (!clientId) throw new HttpError(503, "Google sign-in is not set up on this server.", "GOOGLE_NOT_CONFIGURED");
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, jwks, {
      audience: clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      algorithms: ["RS256"],
    }));
  } catch {
    throw new HttpError(401, "Google sign-in could not be verified.", "GOOGLE_INVALID");
  }
  if (!payload.sub || typeof payload.email !== "string" || payload.email_verified !== true)
    throw new HttpError(401, "Your Google email address is not verified.", "GOOGLE_EMAIL_UNVERIFIED");
  const email = payload.email.toLowerCase();
  return {
    googleId: String(payload.sub),
    email,
    name: String(payload.name ?? email.split("@")[0]).slice(0, 60) || "Rider",
    picture: typeof payload.picture === "string" ? payload.picture : null,
  };
}
