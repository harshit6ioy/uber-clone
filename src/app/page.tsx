import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const steps = [
  { title: "Drop two pins", text: "Search an address or tap the map for pickup and drop." },
  { title: "See the fare first", text: "Bike, Auto and Car fares from the real road route." },
  {
    title: "Share your OTP",
    text: "A nearby driver accepts. The trip starts only with your code.",
  },
  { title: "Ride, pay, rate", text: "Follow the car live, pay the fare you saw, rate the driver." },
];

const roles = [
  {
    tag: "Rider",
    title: "Book in under a minute",
    points: [
      "Upfront Bike, Auto and Car fares",
      "Live driver tracking",
      "Trip history and ratings",
    ],
  },
  {
    tag: "Driver",
    title: "Go online, earn on your terms",
    points: [
      "Ride offers from nearby riders",
      "OTP check before every trip",
      "Daily earnings at a glance",
    ],
  },
  {
    tag: "Admin",
    title: "Keep the fleet honest",
    points: ["Approve new drivers", "Watch every ride live", "Edit prices per vehicle"],
  },
];

const demoAccounts = [
  { role: "Rider", email: "rider@ridex.dev" },
  { role: "Driver · Bike", email: "driver.bike@ridex.dev" },
  { role: "Driver · Auto", email: "driver.auto@ridex.dev" },
  { role: "Driver · Car", email: "driver.car@ridex.dev" },
];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <a
            href="#how"
            className="hidden px-3 text-sm font-semibold text-muted hover:text-ink sm:block"
          >
            How it works
          </a>
          <ThemeToggle />
          <Link href="/login" className={buttonClass("ghost", "hidden sm:inline-flex")}>
            Log in
          </Link>
          <Link href="/register" className={buttonClass("primary")}>
            Sign up
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* ---------- Hero ---------- */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-8 pb-20 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface px-3 py-1 font-mono text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-pickup" /> Bike · Auto · Car in New Delhi
            </p>
            <h1 className="mt-6 text-5xl leading-[0.95] font-extrabold text-ink sm:text-7xl">
              Get there.
              <br />
              Pay what you{" "}
              <span className="relative whitespace-nowrap">
                <span className="absolute inset-x-[-0.1em] bottom-[0.08em] h-[0.38em] -rotate-1 rounded-sm bg-brand" />
                <span className="relative">saw.</span>
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-lg text-muted">
              Set your pickup and drop on the map, compare upfront fares, and watch your driver
              arrive in real time. No surge maths, no haggling at the curb.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className={buttonClass("primary", "px-6 py-3 text-base")}>
                Book your first ride
              </Link>
              <Link href="/register" className={buttonClass("secondary", "px-6 py-3 text-base")}>
                Drive with RideX
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-semibold text-brand-ink underline-offset-4 hover:underline"
              >
                Log in
              </Link>
            </p>
          </div>

          <BookingPreview />
        </section>

        {/* ---------- How it works ---------- */}
        <section id="how" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-3xl font-bold text-ink sm:text-4xl">How a trip works</h2>
            <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s.title} className="relative">
                  <span className="font-mono text-sm font-semibold text-brand-ink">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="mt-2 mb-4 h-px border-t-2 border-dashed border-line-strong" />
                  <h3 className="text-lg font-bold text-ink">{s.title}</h3>
                  <p className="mt-1 text-sm text-muted">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------- Roles ---------- */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="max-w-xl text-3xl font-bold text-ink sm:text-4xl">
            One platform, three seats.
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {roles.map((r, i) => (
              <article
                key={r.tag}
                className={`rounded-2xl border p-6 ${i === 1 ? "border-transparent bg-ink text-canvas" : "border-line bg-surface text-ink"}`}
              >
                <p
                  className={`font-mono text-xs tracking-wider uppercase ${i === 1 ? "text-brand dark:text-[#8a5800]" : "text-brand-ink"}`}
                >
                  {r.tag}
                </p>
                <h3 className="mt-3 text-xl font-bold">{r.title}</h3>
                <ul className="mt-4 space-y-2 text-sm">
                  {r.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <span className={i === 1 ? "opacity-80" : "text-muted"}>{p}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* ---------- Demo accounts ---------- */}
        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="grid overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-[1fr_1.3fr]">
            <div className="bg-brand p-6 text-on-brand sm:p-8">
              <h2 className="text-2xl font-bold">Take it for a spin</h2>
              <p className="mt-2 text-sm opacity-80">
                Open two browsers (or a phone and a laptop). Log in as a rider in one and a driver
                in the other, then book a ride around New Delhi.
              </p>
              <p className="mt-4 text-sm">
                Password for every demo account:
                <br />
                <span className="mt-1 inline-block rounded-md bg-on-brand px-2 py-1 font-mono font-semibold text-brand">
                  Password@123
                </span>
              </p>
            </div>
            <div className="p-6 sm:p-8">
              <ul className="divide-y divide-line">
                {demoAccounts.map((a) => (
                  <li key={a.email} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-sm text-muted">{a.role}</span>
                    <span className="font-mono text-sm text-ink">{a.email}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted">
                Drivers must be online and near the pickup. No phone GPS? Use your browser&apos;s
                location override.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <Logo className="text-base" />
          <p>
            A learning project built with Next.js, Prisma, PostgreSQL, Socket.IO and OpenStreetMap.
          </p>
        </div>
      </footer>
    </div>
  );
}

/** Static picture of the booking screen, drawn with HTML so it follows the theme. */
function BookingPreview() {
  const options = [
    { name: "Bike", eta: "2 min", fare: "₹46" },
    { name: "Auto", eta: "4 min", fare: "₹71", selected: true },
    { name: "Car", eta: "6 min", fare: "₹118" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      {/* "map" */}
      <div className="absolute inset-0 -rotate-2 rounded-[2rem] border border-line bg-sunken">
        <svg viewBox="0 0 400 520" className="h-full w-full" preserveAspectRatio="none">
          <g className="stroke-line-strong" strokeWidth="1">
            {[60, 140, 220, 300, 380, 460].map((y) => (
              <line key={y} x1="0" x2="400" y1={y} y2={y} />
            ))}
            {[70, 170, 270, 350].map((x) => (
              <line key={x} y1="0" y2="520" x1={x} x2={x} />
            ))}
          </g>
          <path
            d="M80 120 C 160 120, 150 220, 230 230 S 300 330, 330 90"
            fill="none"
            className="stroke-brand"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="80" cy="120" r="10" className="fill-pickup stroke-surface" strokeWidth="4" />
          <circle cx="330" cy="90" r="10" className="fill-drop stroke-surface" strokeWidth="4" />
        </svg>
      </div>

      {/* bottom sheet */}
      <div className="relative mt-40 rounded-3xl border border-line bg-surface p-5 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.35)]">
        <div className="space-y-2 rounded-2xl bg-sunken p-3 text-sm">
          <p className="flex items-center gap-2 text-ink">
            <span className="h-2.5 w-2.5 rounded-full bg-pickup" /> Connaught Place
          </p>
          <p className="flex items-center gap-2 text-ink">
            <span className="h-2.5 w-2.5 rounded-sm bg-drop" /> India Gate
          </p>
        </div>
        <ul className="mt-3 space-y-2">
          {options.map((o) => (
            <li
              key={o.name}
              className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${o.selected ? "border-ink bg-brand-soft" : "border-line"}`}
            >
              <span>
                <span className="block text-sm font-semibold text-ink">{o.name}</span>
                <span className="block text-xs text-muted">{o.eta} away</span>
              </span>
              <span className="font-display text-lg font-bold text-ink tabular-nums">{o.fare}</span>
            </li>
          ))}
        </ul>
        <div className={buttonClass("primary", "mt-4 w-full")}>Book Auto · ₹71</div>
      </div>
    </div>
  );
}
