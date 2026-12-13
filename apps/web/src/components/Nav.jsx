"use client";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";

export default function Nav() {
  const { data } = useSession();
  const role = data?.user.role;
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between p-4">
        <Link href="/" className="text-lg font-bold">
          🚖 RideX
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          {role === "RIDER" && <Link href="/rider">Book</Link>}
          {role === "DRIVER" && <Link href="/driver">Drive</Link>}
          {role === "ADMIN" && <Link href="/admin">Admin</Link>}
          {data ? (
            <button className="btn-ghost" onClick={() => signOut({ callbackUrl: "/" })}>
              Sign out ({data.user.name})
            </button>
          ) : (
            <>
              <Link href="/login">Log in</Link>
              <Link href="/register" className="btn">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
