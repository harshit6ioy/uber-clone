import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

/** Login/register frame: a brand panel on wide screens, just the form on phones. */
export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <BrandPanel />
      <div className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Logo className="lg:invisible" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">
            <h1 className="text-3xl font-bold text-ink sm:text-4xl">{title}</h1>
            <p className="mt-2 text-muted">{subtitle}</p>
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </div>
    </main>
  );
}

function BrandPanel() {
  return (
    // Always dark, in both themes: it is a poster, not part of the page surface.
    <aside className="relative hidden overflow-hidden bg-[#16140f] p-10 text-[#f3efe5] lg:flex lg:flex-col lg:justify-between">
      <Logo onDark />
      <RouteDoodle />
      <div className="relative">
        <p className="font-display text-4xl leading-tight font-bold tracking-tight">
          Pickup to drop,
          <br />
          <span className="text-brand">no haggling.</span>
        </p>
        <p className="mt-4 max-w-sm text-[#a29a89]">
          Upfront fares for bikes, autos and cars, a 4-digit OTP to start every trip, and your
          driver live on the map.
        </p>
      </div>
    </aside>
  );
}

/** A hand-drawn-style route between two pins, purely decorative. */
function RouteDoodle() {
  return (
    <svg
      viewBox="0 0 400 300"
      className="pointer-events-none absolute inset-x-0 top-1/2 w-full -translate-y-1/2 opacity-90"
      aria-hidden
    >
      <g stroke="#2e2b25" strokeWidth="1">
        {[40, 100, 160, 220, 280].map((y) => (
          <line key={y} x1="0" x2="400" y1={y} y2={y} />
        ))}
        {[50, 130, 210, 290, 370].map((x) => (
          <line key={x} y1="0" y2="300" x1={x} x2={x} />
        ))}
      </g>
      <path
        d="M70 230 C 120 230, 120 160, 180 160 S 250 90, 320 70"
        fill="none"
        stroke="#ffc21a"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="1 12"
      />
      <circle cx="70" cy="230" r="9" fill="#2fc677" stroke="#16140f" strokeWidth="3" />
      <circle cx="320" cy="70" r="9" fill="#ff6b5f" stroke="#16140f" strokeWidth="3" />
    </svg>
  );
}
