import Link from "next/link";
import HeroMap from "@/components/HeroMap";
import Logo from "@/components/Logo";

const STEPS = [
  ["Say where you're going", "Type an address or tap the map. Prices for bike, auto and car appear in a few seconds."],
  ["See the whole fare", "Base, distance, time and any busy-time surge, itemised. You get three minutes to decide."],
  ["Watch your driver arrive", "The car moves on the map and the minutes left count down as it gets closer."],
  ["Pay what you were shown", "Share the 4-digit code to start. The price you booked is the price you pay."],
];

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-12 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-20">
        <div>
          <h1 className="text-5xl font-extrabold leading-[1.02] sm:text-6xl lg:text-7xl">
            The price you see is the price you pay.
          </h1>
          <p className="mt-6 max-w-lg text-lg text-mute">
            RideX locks your fare before you book, shows your driver moving on the map, and settles fare arguments with
            GPS evidence instead of a support queue.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register?role=RIDER" className="btn btn-lg">
              Book a ride
            </Link>
            <Link href="/register?role=DRIVER" className="btn-ghost !px-7 !py-3.5 !text-base">
              Drive with us
            </Link>
          </div>
        </div>
        <div className="relative">
          <HeroMap className="aspect-[4/3] w-full" />
          <div
            className="ticket absolute -bottom-8 right-3 w-64 text-sm shadow-2xl shadow-black/60 sm:right-6"
            style={{ "--stub": "2.75rem" }}
          >
            <div className="num px-4 pb-4 pt-4">
              <p className="text-xs text-mute">Fare locked at booking</p>
              <p className="font-display text-3xl font-extrabold">₹186</p>
              <p className="mt-1 text-xs text-mute">Base 40 + distance 98 + time 36 + fee 12</p>
            </div>
            <div className="ticket-stub flex items-center px-4 text-xs text-go">🔒 Won&apos;t change in traffic</div>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-ink-2">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="max-w-xl text-3xl font-extrabold sm:text-4xl">How a ride works</h2>
          <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="relative pl-12">
                <span className="num absolute left-0 top-0 grid h-9 w-9 place-items-center rounded-full bg-taxi font-display text-lg font-extrabold text-ink">
                  {i + 1}
                </span>
                <h3 className="text-lg font-bold leading-snug">{title}</h3>
                <p className="mt-2 text-sm text-mute">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20">
        <h2 className="max-w-2xl text-3xl font-extrabold sm:text-4xl">Three things we do differently</h2>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          <article className="card">
            <p className="text-sm text-mute">Locked fare</p>
            <p className="num mt-2 font-display text-4xl font-extrabold">₹186 stays ₹186</p>
            <p className="mt-3 text-sm text-mute">
              The quote is signed by our server, so neither the app nor the driver can change it afterwards. If demand
              pushes the price up, you must tick a box to accept it first.
            </p>
          </article>
          <article className="card border-route/30">
            <p className="text-sm text-mute">Live arrival time</p>
            <p className="num mt-2 font-display text-4xl font-extrabold text-route">5 min, then 4, then 3</p>
            <p className="mt-3 text-sm text-mute">
              Your driver&apos;s position updates every few seconds and the minutes are worked out from the real road,
              not the straight line.
            </p>
          </article>
          <article className="card">
            <p className="text-sm text-mute">Fair disputes</p>
            <p className="mt-2 font-display text-4xl font-extrabold">Checked in seconds</p>
            <p className="mt-3 text-sm text-mute">
              If you say the trip was overcharged, we compare the GPS trail with the route you booked. A real detour is
              refunded automatically. A fair fare is explained in plain words.
            </p>
          </article>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-20">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl bg-taxi p-8 text-ink">
            <h2 className="text-3xl font-extrabold">Need to get somewhere?</h2>
            <p className="mt-2 max-w-sm font-medium">Sign up with Google or an email code. No password to remember.</p>
            <Link
              href="/register?role=RIDER"
              className="mt-6 inline-flex rounded-full bg-ink px-6 py-3 text-sm font-bold text-taxi transition hover:bg-ink-2"
            >
              Create a rider account
            </Link>
          </div>
          <div className="rounded-3xl border border-line bg-surface p-8">
            <h2 className="text-3xl font-extrabold">Own a bike, auto or car?</h2>
            <p className="mt-2 max-w-sm text-mute">
              Turn on the switch, accept rides near you and get paid into your wallet.
            </p>
            <Link href="/register?role=DRIVER" className="btn-ghost mt-6 !px-6 !py-3">
              Become a driver
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-mute">
          <Logo size={22} />
          <p>A learning project. Maps by OpenStreetMap contributors.</p>
        </div>
      </footer>
    </>
  );
}
