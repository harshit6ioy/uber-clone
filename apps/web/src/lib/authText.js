// Plain-language messages for the short error codes the auth service and NextAuth pass around.
const MESSAGES = {
  INVALID: "That email and password don't match.",
  OTP_INVALID: "That code is wrong or has expired. Check the latest email, or send a new code.",
  OTP_LOCKED: "Too many wrong tries. Send a new code and try again.",
  OTP_COOLDOWN: "Please wait a few seconds before asking for another code.",
  OTP_RATE_LIMIT: "Too many codes requested. Try again in a while.",
  RATE_LIMIT: "Too many attempts. Wait a minute and try again.",
  EMAIL_NOT_VERIFIED: "This email isn't verified yet. Send yourself a code to finish signing up.",
  EMAIL_SEND_FAILED: "We couldn't send the email. Try again in a moment.",
  GOOGLE_INVALID: "Google sign-in didn't work. Try again, or use an email code.",
  GOOGLE_NOT_CONFIGURED: "Google sign-in isn't set up on this server yet.",
  GOOGLE_EMAIL_UNVERIFIED: "Google says that email address isn't verified, so we can't use it.",
  FAILED: "Something went wrong. Try again.",
  CredentialsSignin: "That didn't work. Check what you typed and try again.",
  OAuthSignin: "Google sign-in didn't start. Try again.",
  OAuthCallback: "Google sign-in didn't finish. Try again.",
  OAuthAccountNotLinked: "That email already uses another sign-in method.",
  Callback: "Sign-in failed. Try again.",
};

export const authMessage = (code) => MESSAGES[code] ?? MESSAGES.FAILED;

export const HOME_FOR = { DRIVER: "/driver", ADMIN: "/admin", RIDER: "/rider" };

/** POST JSON to our own API and return { ok, status, json }. Never throws on a bad answer. */
export async function postJson(url, body) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return { ok: Boolean(json?.success), status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}
