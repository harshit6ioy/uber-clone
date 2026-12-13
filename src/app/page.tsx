import Link from "next/link";

const roles = [
  {
    title: "Rider",
    text: "Pick a pickup and drop-off, compare Bike, Auto and Car fares, and track your driver live.",
  },
  {
    title: "Driver",
    text: "Go online, accept nearby rides, start trips with an OTP and watch your earnings.",
  },
  { title: "Admin", text: "Approve drivers, manage users and monitor every ride." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-10 px-6 py-16">
      <header className="space-y-4">
        <p className="text-sm font-semibold tracking-wide text-emerald-600 uppercase">RideX</p>
        <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl">
          Book a ride in seconds.
        </h1>
        <p className="max-w-2xl text-lg text-zinc-600">
          An Uber-like ride-booking app built with Next.js, Prisma, PostgreSQL, Socket.IO and
          OpenStreetMap.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        {roles.map((r) => (
          <div key={r.title} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-zinc-900">{r.title}</h2>
            <p className="mt-2 text-sm text-zinc-600">{r.text}</p>
          </div>
        ))}
      </section>

      <footer className="flex flex-wrap items-center gap-4 text-sm text-zinc-500">
        <span>Phase 1: foundation. Login and booking arrive in the next phases.</span>
        <Link href="/api/health" className="font-medium text-emerald-700 underline">
          API health
        </Link>
      </footer>
    </main>
  );
}
