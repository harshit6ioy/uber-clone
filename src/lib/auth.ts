import bcrypt from "bcryptjs";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { prisma } from "@/lib/prisma";
import { loginLimiter } from "@/lib/rate-limit";
import { LoginSchema } from "@/lib/validators/auth";

// Compare against a real hash even for unknown emails, so response time
// doesn't reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync("ridex-dummy-password", 10);

/** Returns the user for valid credentials, otherwise null. */
export async function verifyCredentials(raw: unknown) {
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, password: true, isActive: true },
  });
  const valid = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !user.password || !valid || !user.isActive) return null;

  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const authOptions: NextAuthOptions = {
  // JWT sessions: no Account/Session tables needed (see ARCHITECTURE.md §13 #6).
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        const ip =
          (req?.headers?.["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ??
          "local";
        const email = String(credentials?.email ?? "").toLowerCase();
        if (!loginLimiter(`${ip}:${email}`).allowed) {
          throw new Error("Too many login attempts. Try again in 15 minutes.");
        }
        return verifyCredentials(credentials);
      },
    }),
    ...(googleEnabled
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google") return true;
      const email = user.email?.toLowerCase();
      if (!email) return false;

      // Google sign-ups become riders (one role per account).
      const dbUser = await prisma.user.upsert({
        where: { email },
        update: {},
        create: { email, name: user.name ?? email.split("@")[0], role: "RIDER" },
        select: { id: true, role: true, isActive: true },
      });
      if (!dbUser.isActive) return false;
      user.id = dbUser.id;
      user.role = dbUser.role;
      return true;
    },

    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      // useSession().update() re-reads the role (e.g. after admin changes).
      if (trigger === "update" && token.id) {
        const fresh = await prisma.user.findUnique({
          where: { id: token.id },
          select: { role: true, name: true },
        });
        if (fresh) {
          token.role = fresh.role;
          token.name = fresh.name;
        }
      }
      return token;
    },

    async session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      return session;
    },
  },
};

export const isGoogleEnabled = googleEnabled;
