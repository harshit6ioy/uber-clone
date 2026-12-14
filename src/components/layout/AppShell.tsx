"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { signOut, useSession } from "next-auth/react";
import { Button } from "@/components/ui/Button";
import { disconnectSocket } from "@/hooks/useSocket";

export type NavItem = { href: string; label: string };

/** Header + nav shared by the rider, driver and admin areas. */
export function AppShell({
  area,
  nav,
  children,
}: {
  area: string;
  nav: NavItem[];
  children: React.ReactNode;
}) {
  const { data: session } = useSession();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2">
            <Link href="/" className="text-lg font-bold text-emerald-600">
              RideX
            </Link>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
              {area}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-zinc-600 sm:inline">{session?.user?.name}</span>
            <Button
              variant="secondary"
              onClick={() => {
                disconnectSocket();
                void signOut({ callbackUrl: "/login" });
              }}
            >
              Log out
            </Button>
          </div>
        </div>
        <Suspense fallback={<NavLinks nav={nav} pathname="" />}>
          <CurrentNav nav={nav} />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

// usePathname() is request data in Next 16, so it lives behind a Suspense boundary.
function CurrentNav({ nav }: { nav: NavItem[] }) {
  return <NavLinks nav={nav} pathname={usePathname()} />;
}

function NavLinks({ nav, pathname }: { nav: NavItem[]; pathname: string }) {
  return (
    <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
      {nav.map((item) => {
        const active =
          pathname === item.href || (item.href !== nav[0].href && pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${active ? "bg-emerald-50 text-emerald-700" : "text-zinc-600 hover:bg-zinc-100"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
