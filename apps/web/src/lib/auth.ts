import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";

export const GATEWAY_URL = process.env.GATEWAY_URL ?? "http://localhost:4000";

/**
 * The web app has NO database. Login calls the gateway -> auth-service, which returns a signed JWT.
 * That JWT lives only in the encrypted, httpOnly NextAuth cookie and is never exposed to browser JavaScript.
 */
export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Email",
      credentials: { email: {}, password: {} },
      async authorize(creds, req) {
        if (!creds?.email || !creds?.password) return null;
        const res = await fetch(`${GATEWAY_URL}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": String(req?.headers?.["x-forwarded-for"] ?? "") },
          body: JSON.stringify({ email: creds.email, password: creds.password }),
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) return null;
        const { token, user } = json.data;
        return { id: user.id, name: user.name, email: user.email, role: user.role, accessToken: token } as never;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as unknown as { id: string; role: "RIDER" | "DRIVER" | "ADMIN"; accessToken: string };
        token.id = u.id; token.role = u.role; token.accessToken = u.accessToken;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id as string;
      session.user.role = token.role as "RIDER" | "DRIVER" | "ADMIN";
      return session; // accessToken intentionally NOT copied to the session
    },
  },
};
