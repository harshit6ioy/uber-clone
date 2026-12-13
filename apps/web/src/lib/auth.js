import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

export const GATEWAY_URL = process.env.GATEWAY_URL ?? "http://localhost:4000";

export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** Calls the gateway from the web SERVER. The browser never sees the gateway token. */
async function gateway(path, body, req) {
  const res = await fetch(`${GATEWAY_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": String(req?.headers?.["x-forwarded-for"] ?? ""),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

/**
 * Turn a gateway answer into a NextAuth user, or throw an Error whose message is a short code the login
 * screen understands (NextAuth passes `error` back to signIn(..., { redirect: false })).
 */
function toUser({ status, json }) {
  if (status === 429) throw new Error("RATE_LIMIT");
  if (!json?.success) throw new Error(json?.code ?? (status === 401 ? "INVALID" : "FAILED"));
  const { token, user } = json.data;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.avatarUrl,
    role: user.role,
    accessToken: token,
  };
}

/**
 * The web app has NO database. Every sign-in method (password, email code, Google) ends the same way:
 * the auth-service returns a signed JWT, and it lives only in the encrypted, httpOnly NextAuth cookie.
 */
export const authOptions = {
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      id: "credentials",
      name: "Email and password",
      credentials: { email: {}, password: {} },
      async authorize(creds, req) {
        if (!creds?.email || !creds?.password) return null;
        return toUser(await gateway("/auth/login", { email: creds.email, password: creds.password }, req));
      },
    }),
    Credentials({
      id: "otp",
      name: "Email code",
      credentials: { email: {}, code: {}, purpose: {} },
      async authorize(creds, req) {
        if (!creds?.email || !creds?.code) return null;
        const purpose = creds.purpose === "SIGNUP" ? "SIGNUP" : "LOGIN";
        return toUser(await gateway("/auth/otp/verify", { email: creds.email, code: creds.code, purpose }, req));
      },
    }),
    // Only registered when the keys exist, so the "Continue with Google" button appears by itself once configured.
    ...(googleEnabled()
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            authorization: { params: { prompt: "select_account" } },
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ account, user }) {
      if (account?.provider !== "google") return true;
      // Hand Google's signed ID token to our auth-service. It verifies the signature itself; we do not trust
      // anything the browser or this server merely "says" about who the person is.
      if (!account.id_token) return "/login?error=GOOGLE_INVALID";
      let r;
      try {
        r = await gateway("/auth/google", { idToken: account.id_token });
      } catch {
        return "/login?error=FAILED";
      }
      if (!r.json?.success) return `/login?error=${encodeURIComponent(r.json?.code ?? "FAILED")}`;
      Object.assign(user, toUser(r)); // jwt() below receives this object
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.accessToken = user.accessToken;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      return session; // accessToken intentionally NOT copied to the session
    },
  },
};
