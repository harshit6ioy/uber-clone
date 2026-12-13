"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import Logo from "./Logo";

const LINKS = {
  RIDER: [{ href: "/rider", label: "Book a ride" }],
  DRIVER: [{ href: "/driver", label: "Drive" }],
  ADMIN: [{ href: "/admin", label: "Drivers" }],
};

export function Avatar({ name, image, size = 32 }) {
  const initial = (name ?? "?").trim().charAt(0).toUpperCase() || "?";
  // eslint-disable-next-line @next/next/no-img-element
  if (image)
    return (
      <img
        src={image}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-route/15 font-display font-bold text-route"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {initial}
    </span>
  );
}

export default function Nav() {
  const { data } = useSession();
  const pathname = usePathname();
  const role = data?.user?.role;
  return (
    <header className="sticky top-0 z-[2000] border-b border-line bg-ink/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" aria-label="RideX home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          {(LINKS[role] ?? []).map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname.startsWith(l.href) ? "page" : undefined}
              className={`rounded-full px-4 py-2 font-semibold transition ${
                pathname.startsWith(l.href) ? "bg-surface-raised text-snow" : "text-mute hover:text-snow"
              }`}
            >
              {l.label}
            </Link>
          ))}
          {data ? (
            <div className="ml-1 flex items-center gap-2 border-l border-line pl-3">
              <Avatar name={data.user.name} image={data.user.image} />
              <span className="hidden max-w-[10rem] truncate font-semibold sm:inline">{data.user.name}</span>
              <button className="btn-ghost !px-4 !py-1.5" onClick={() => signOut({ callbackUrl: "/" })}>
                Sign out
              </button>
            </div>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-4 py-2 font-semibold text-mute transition hover:text-snow">
                Log in
              </Link>
              <Link href="/register" className="btn !py-2">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
