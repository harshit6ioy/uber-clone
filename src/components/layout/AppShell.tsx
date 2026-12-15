"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { signOut, useSession } from "next-auth/react";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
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
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-3">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-md border border-line-strong px-1.5 py-0.5 font-mono text-[11px] font-medium tracking-wider text-muted uppercase">
              {area}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted sm:inline">{session?.user?.name}</span>
            <ThemeToggle />
            <Button
              variant="secondary"
              className="px-4"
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
    <nav className="mx-auto flex max-w-6xl gap-5 overflow-x-auto px-4 pt-2">
      {nav.map((item) => {
        const active =
          pathname === item.href || (item.href !== nav[0].href && pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`-mb-px whitespace-nowrap border-b-2 py-2 text-sm font-semibold transition ${active ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
